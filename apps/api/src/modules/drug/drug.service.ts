import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConcurrentModificationError, DrugBaseUnitChangeBlockedError, DrugDoseRuleInvalidError, describeRuleAge, findOverlappingDoseRules, DrugBatchManagementChangeBlockedError, DrugDuplicateCodeError, DrugDuplicateShortcutCodeError } from '@nexamed/core';
import { areItemDosesOnDrugGrid, type CreateDrugRequest, type DrugDoseRuleInput, type DrugSummary, type ListDrugsQuery, type ListDrugsResponse, type UpdateDrugRequest } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { StockBalanceRepository } from '../inventory/stock-balance.repository';
import { DrugRepository, type DrugWithDetails } from './drug.repository';
import { BusinessCodeService } from '../clinic/business-code.service';
import { DrugIngredientRepository } from './drug-ingredient.repository';
import { DrugUnitRepository } from './drug-unit.repository';
import { DrugDosePresetRepository } from './drug-dose-preset.repository';
import { fromMilli } from '../../common/dose-rule-columns';
import { DrugDoseRuleRepository, toCoreDoseRule, toDoseRuleItem } from './drug-dose-rule.repository';

/** `drug_tenant_id_code_key`/`drug_tenant_id_shortcut_code_key` đều tạo bằng `CREATE UNIQUE INDEX`
 * viết tay trong migration (không phải `@@unique` do `prisma migrate dev` tự sinh) — Prisma KHÔNG
 * map được `err.meta.target` về tên cột cho index kiểu này (đã xác nhận thật qua test: `target`
 * rỗng dù mã lỗi P2002 đúng), cùng tình huống `patient.national_id_hash` (xem comment ở
 * `patient.service.ts`). Coi MỌI P2002 khi tạo/sửa drug là trùng `code` — an toàn vì gõ tắt
 * (`shortcutCode`) đã được CHỦ ĐỘNG kiểm tra trước (`assertShortcutCodeAvailable`, dưới) trước khi
 * chạm DB, nên chỉ còn khả năng va chạm thật từ `code` (hoặc race hiếm gặp trên `shortcutCode` giữa
 * 2 request gần như đồng thời — chấp nhận thông báo lệch "trùng mã" thay vì "trùng gõ tắt" cho
 * trường hợp cực hiếm này, cùng đánh đổi đã chấp nhận ở `patient`). */
function isDuplicateCodeViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** Kho Thuốc GĐ5 — chuẩn hoá gõ tắt trước khi lưu/so khớp: trim + viết thường (KHÔNG bỏ dấu — mã gõ
 * tắt do bác sĩ tự đặt, giữ nguyên ký tự họ gõ). Chuỗi rỗng sau trim coi như không đặt gõ tắt. */
function normalizeShortcutCode(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return raw ?? null;
  const trimmed = raw.trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
}

const toMilliOrNull = (v: number | null | undefined): number | null => (v === null || v === undefined ? null : Math.round(v * 1000));

/** Liều mẫu phải nằm trên lưới của thuốc (#334): thuốc không đặt bước 0,1 chỉ nhận bội của ¼ như trước. */
function assertPresetsOnDoseGrid(presets: { name: string; doseMorning: number; doseNoon: number; doseAfternoon: number; doseEvening: number }[], doseStep: number): void {
  const bad = presets.find((p) => !areItemDosesOnDrugGrid(p, doseStep));
  if (bad) throw new BadRequestException(`Liều mẫu "${bad.name}" không đúng bước liều của thuốc (¼ hoặc 0,1 nếu thuốc đặt bước 0,1).`);
}

/**
 * Quy tắc liều (#334) kiểm TRƯỚC khi ghi: (1) có quy tắc theo mg thì phải khai hàm lượng; (2) các dòng cùng thuốc không chồng khoảng tuổi + cân nặng (một bệnh nhân khớp hai dòng thì không biết áp dòng nào).
 * Thông báo nêu đúng hai dòng chồng nhau để phòng khám sửa.
 */
export function assertDoseRulesValid(rules: ReturnType<typeof toCoreDoseRule>[], strengthMg: number | null): void {
  if (strengthMg === null && rules.some((r) => r.kind !== 'CONTRAINDICATED')) {
    throw new DrugDoseRuleInvalidError('Nhập hàm lượng của thuốc (mg trong mỗi đơn vị liều) để hệ thống đổi liều mg sang viên/mL.');
  }
  const byId = new Map(rules.map((r) => [r.id, r]));
  const [pair] = findOverlappingDoseRules(rules);
  if (pair) {
    const [a, b] = pair.map((id) => byId.get(id)!) as [typeof rules[number], typeof rules[number]];
    const name = (r: typeof a) => (r.label.trim() ? `“${r.label.trim()}”` : `(${describeRuleAge(r)})`);
    throw new DrugDoseRuleInvalidError(`Khoảng tuổi và cân nặng của dòng ${name(a)} chồng lên dòng ${name(b)}. Sửa lại để hai khoảng không giẫm lên nhau; chưa sửa thì chưa lưu được.`);
  }
}

/**
 * Danh mục Thuốc & Vật tư y tế (Sprint 4, S4-03; mở rộng Giai đoạn 1 của Kho Thuốc & Vật tư y tế —
 * docs/DECISIONS.md #146) — THEO TENANT, phòng khám tự nhập. GĐ1 vẫn CHỈ danh mục (không tồn kho,
 * xem comment ở packages/shared/src/drug.ts).
 */
@Injectable()
export class DrugService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly drugRepository: DrugRepository,
    private readonly drugIngredientRepository: DrugIngredientRepository,
    private readonly drugUnitRepository: DrugUnitRepository,
    private readonly drugDosePresetRepository: DrugDosePresetRepository,
    private readonly drugDoseRuleRepository: DrugDoseRuleRepository,
    private readonly stockBalanceRepository: StockBalanceRepository,
    // Mã mặt hàng tự sinh khi client không truyền (#298 bổ sung 2) — cùng cách dịch vụ kỹ thuật sinh mã.
    private readonly businessCodeService: BusinessCodeService,
  ) {}

  async create(tenantId: string, actorId: string, dto: CreateDrugRequest, meta: RequestMeta): Promise<DrugSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const id = await this.createInTx(tx, tenantId, actorId, dto, meta);
      const withDetails = await this.drugRepository.findByIdWithDetails(tx, tenantId, id);
      return this.toSummary(withDetails!);
    });
  }

  /**
   * Tạo 1 mặt hàng TRONG transaction của người gọi (không mở transaction riêng) — dùng chung cho
   * `create()` và "Nhập Excel Thuốc & Vật tư" (#210, nhiều mặt hàng cùng 1 transaction: hỏng giữa chừng
   * thì rollback tất cả). Trả `id` mặt hàng vừa tạo.
   */
  async createInTx(tx: Prisma.TransactionClient, tenantId: string, actorId: string, dto: CreateDrugRequest, meta: RequestMeta): Promise<string> {
    // Vật tư y tế KHÔNG có hoạt chất/hàm lượng (yêu cầu chủ dự án) — Zod không biết được itemType
    // trước khi validate xong nên kiểm ở đây, không ở packages/shared.
    if (dto.itemType !== 'MEDICINE' && dto.ingredients.length > 0) {
      throw new BadRequestException(dto.itemType === 'VACCINE' ? 'Vắc-xin không khai hoạt chất/hàm lượng ở mặt hàng kho.' : 'Vật tư y tế không có hoạt chất/hàm lượng.');
    }

    const shortcutCode = normalizeShortcutCode(dto.shortcutCode);
    await this.assertShortcutCodeAvailable(tx, tenantId, shortcutCode, null);
    const code = dto.code?.trim() || (await this.businessCodeService.generate(tx, tenantId, actorId, 'DRUG', new Date()));

    let created;
    try {
      created = await this.drugRepository.create(tx, tenantId, actorId, {
        code,
        name: dto.name,
        itemType: dto.itemType,
        isBatchManaged: dto.isBatchManaged,
        baseUnitCode: dto.baseUnitCode,
        defaultSellPrice: dto.defaultSellPrice !== undefined ? BigInt(dto.defaultSellPrice) : null,
        unitPricingEnabled: dto.unitPricingEnabled,
        // "Chỉ dùng nội bộ" (#297) dùng chung Thuốc và Vật tư; "Tính chất sử dụng" chỉ có ý nghĩa với vật tư.
        internalUseOnly: dto.internalUseOnly,
        supplyUsageNature: dto.itemType === 'SUPPLY' ? (dto.supplyUsageNature ?? null) : null,
        drugGroupCode: dto.drugGroupCode ?? null,
        routeCode: dto.routeCode ?? null,
        nationalCode: dto.nationalCode ?? null,
        // Cột cũ (S4-03) — không còn ghi từ form mới (mở rộng #151 chuyển sang manufacturerCode),
        // vẫn nhận nếu client gửi (tương thích ngược, ví dụ script/API cũ).
        manufacturer: dto.manufacturer ?? null,
        // Bắt buộc cho CẢ 2 loại — KHÔNG ép theo itemType (khác 8 field MEDICINE-only dưới đây).
        manufacturerCode: dto.manufacturerCode,
        minStockAlert: dto.minStockAlert ?? null,
        maxStockAlert: dto.maxStockAlert ?? null,
        // CHỈ có ý nghĩa với MEDICINE — ép giá trị trung tính cho SUPPLY dù Zod có default an toàn,
        // tránh phụ thuộc vào việc frontend luôn ẩn field đúng (docs/DECISIONS.md #151).
        controlType: dto.itemType === 'MEDICINE' ? dto.controlType : 'NORMAL',
        isPrescriptionOnly: dto.itemType === 'MEDICINE' ? dto.isPrescriptionOnly : true,
        // "Cho phép chia nhỏ" (#241) — chỉ có ý nghĩa với thuốc, vật tư luôn true (trung tính).
        isSplittable: dto.itemType === 'MEDICINE' ? dto.isSplittable : true,
        // "Thuốc y học cổ truyền (Đông y)" (#242) — chỉ có ý nghĩa với thuốc, vật tư luôn false.
        isTraditional: dto.itemType === 'MEDICINE' ? dto.isTraditional : false,
        // "Cách kê liều" (#267) — chỉ có ý nghĩa với thuốc; vật tư luôn trung tính (theo buổi, không đơn vị liều).
        doseMode: dto.itemType === 'MEDICINE' ? dto.doseMode : 'SCHEDULED',
        doseUnitCode: dto.itemType === 'MEDICINE' ? (dto.doseUnitCode ?? null) : null,
        dosePerBaseUnit: dto.itemType === 'MEDICINE' ? (dto.dosePerBaseUnit ?? null) : null,
        // Kiểm soát liều (#334) — chỉ có ý nghĩa với thuốc.
        doseStrengthMg: dto.itemType === 'MEDICINE' ? toMilliOrNull(dto.doseStrengthMg) : null,
        doseStrengthPer: dto.itemType === 'MEDICINE' ? toMilliOrNull(dto.doseStrengthPer) : null,
        doseStepMilli: dto.itemType === 'MEDICINE' ? Math.round(dto.doseStep * 1000) : 250,
        // Số đăng ký, Nước SX, Điều kiện bảo quản, Vị trí lưu kho, Mã vạch: mở cho CẢ Vật tư (#297, hoàn thiện quản lý Vật tư y tế).
        registrationNumber: dto.registrationNumber ?? null,
        dosageForm: dto.itemType === 'MEDICINE' ? (dto.dosageForm ?? null) : null,
        countryOfOrigin: dto.countryOfOrigin ?? null,
        defaultDosage: dto.itemType === 'MEDICINE' ? (dto.defaultDosage ?? null) : null,
        usageInstruction: dto.itemType === 'MEDICINE' ? (dto.usageInstruction ?? null) : null,
        contraindications: dto.itemType === 'MEDICINE' ? (dto.contraindications ?? null) : null,
        storageConditions: dto.storageConditions ?? null,
        storageLocation: dto.storageLocation ?? null,
        barcode: dto.barcode ?? null,
        // "Quy cách đóng gói" — KHÔNG giới hạn MEDICINE như nhóm trường trên (đảo ngược hoãn #151):
        // vật tư y tế cũng đóng gói theo hộp/gói/thùng như thuốc, cùng phạm vi với Bảng quy đổi
        // đơn vị (`units`) vốn cũng không giới hạn itemType.
        packagingSpec: dto.packagingSpec ?? null,
        activeIngredient: dto.activeIngredient ?? null,
        unit: dto.unit ?? null,
        concentration: dto.concentration ?? null,
        shortcutCode,
      });
    } catch (err) {
      if (isDuplicateCodeViolation(err)) throw new DrugDuplicateCodeError();
      throw err;
    }

    await this.drugIngredientRepository.replaceForDrug(tx, tenantId, created.id, actorId, dto.ingredients);
    await this.drugUnitRepository.replaceForDrug(tx, tenantId, created.id, actorId, dto.units);
    if (dto.itemType === 'MEDICINE') {
      assertPresetsOnDoseGrid(dto.dosePresets, dto.doseStep);
      await this.drugDosePresetRepository.replaceForDrug(tx, tenantId, created.id, actorId, dto.dosePresets);
      assertDoseRulesValid(dto.doseRules.map((r, i) => ({ ...r, id: String(i) })), dto.doseStrengthMg ?? null);
      await this.drugDoseRuleRepository.replaceForDrug(tx, tenantId, created.id, actorId, dto.doseRules);
    }

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'drug.created',
      entityType: 'drug',
      entityId: created.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return created.id;
  }

  async list(tenantId: string, query: ListDrugsQuery): Promise<ListDrugsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const filters = {
        q: query.q,
        itemType: query.itemType,
        includeInactive: query.includeInactive,
        prescriptionOnly: query.prescriptionOnly,
        sellableOnly: query.sellableOnly,
      };
      const rows = await this.drugRepository.list(tx, tenantId, { ...filters, limit: query.limit, cursor: query.cursor });
      if (!query.limit) return { items: rows.map((r) => this.toSummary(r)) };
      // Phân trang (#325): lấy dư 1 dòng; trang đầu (không cursor) kèm tổng số dòng khớp bộ lọc.
      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const totalCount = query.cursor ? undefined : await this.drugRepository.count(tx, tenantId, filters);
      return {
        items: page.map((r) => this.toSummary(r)),
        nextCursor: hasMore ? page[page.length - 1]!.id : null,
        ...(totalCount !== undefined ? { totalCount } : {}),
      };
    });
  }

  async getById(tenantId: string, id: string): Promise<DrugSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const row = await this.drugRepository.findByIdWithDetails(tx, tenantId, id);
      if (!row) {
        throw new NotFoundException();
      }
      return this.toSummary(row);
    });
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateDrugRequest, meta: RequestMeta): Promise<DrugSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.drugRepository.findById(tx, tenantId, id);
      if (!existing) {
        throw new NotFoundException();
      }

      const nextItemType = dto.itemType ?? existing.itemType;
      const nextIngredients = dto.ingredients ?? null;
      if (nextItemType !== 'MEDICINE' && nextIngredients && nextIngredients.length > 0) {
        throw new BadRequestException(nextItemType === 'VACCINE' ? 'Vắc-xin không khai hoạt chất/hàm lượng ở mặt hàng kho.' : 'Vật tư y tế không có hoạt chất/hàm lượng.');
      }
      // Loại Vắc-xin gắn với danh mục vắc-xin và thẻ kho tiêm chủng — không đổi sang/khỏi loại này sau khi tạo.
      if (dto.itemType !== undefined && dto.itemType !== existing.itemType && (dto.itemType === 'VACCINE' || existing.itemType === 'VACCINE')) {
        throw new BadRequestException('Không đổi mặt hàng sang hoặc khỏi loại Vắc-xin. Hãy tạo mặt hàng mới.');
      }

      // Guard chặn đổi "Quản lý theo lô" khi mặt hàng còn tồn — đổi cờ để tồn cũ "kẹt" dưới khoá
      // lô/phi-lô cũ, không còn nhìn thấy được ở phát thuốc/nhập kho sau này (sự cố thật đã gặp với
      // dữ liệu test Playwright, 21/09/2026, xem `DrugBatchManagementChangeBlockedError`).
      if (dto.isBatchManaged !== undefined && dto.isBatchManaged !== existing.isBatchManaged) {
        const hasStock = await this.stockBalanceRepository.hasAnyStock(tx, tenantId, id);
        if (hasStock) {
          throw new DrugBatchManagementChangeBlockedError();
        }
      }

      // Guard chặn đổi "Đơn vị nhỏ nhất" khi còn tồn (#275): tồn/thẻ kho/giá vốn đều lưu theo đơn vị
      // cơ sở nên đổi mã đơn vị mà không đổi số lượng sẽ làm hiểu sai toàn bộ tồn. Hồ sơ cũ chưa có
      // đơn vị cơ sở (null) được gán lần đầu thoải mái — trước đó dòng nhập vốn coi đơn vị dòng là cơ sở.
      if (dto.baseUnitCode !== undefined && existing.baseUnitCode !== null && dto.baseUnitCode !== existing.baseUnitCode) {
        const hasStock = await this.stockBalanceRepository.hasAnyStock(tx, tenantId, id);
        if (hasStock) {
          throw new DrugBaseUnitChangeBlockedError();
        }
      }

      // Bảng quy đổi gửi lên không được lặp lại đơn vị nhỏ nhất ĐANG LƯU khi payload không kèm `baseUnitCode`
      // (Zod chỉ so được khi cả hai cùng có mặt).
      const nextBaseUnitCode = dto.baseUnitCode === undefined ? existing.baseUnitCode : dto.baseUnitCode;
      if (dto.units && nextBaseUnitCode && dto.units.some((u) => u.unitCode === nextBaseUnitCode)) {
        throw new BadRequestException('Bảng quy đổi có đơn vị trùng với đơn vị nhỏ nhất — chọn đơn vị khác.');
      }

      // Tắt "Chỉ dùng nội bộ" (hoặc xoá giá) mà mặt hàng chưa có giá bán thì bắt buộc nhập giá (#297). Chỉ kiểm khi người dùng CHỦ ĐỘNG đổi hai thứ này,
      // để mặt hàng cũ chưa có giá (GĐ1) vẫn sửa các trường khác được.
      const nextSellPrice = dto.defaultSellPrice === undefined ? existing.defaultSellPrice : dto.defaultSellPrice === null ? null : BigInt(dto.defaultSellPrice);
      const nextInternalUseOnly = dto.internalUseOnly ?? existing.internalUseOnly;
      if (!nextInternalUseOnly && nextSellPrice === null && (dto.internalUseOnly === false || dto.defaultSellPrice === null)) {
        throw new BadRequestException('Bắt buộc nhập giá bán (hoặc bật "Chỉ dùng nội bộ, không bán").');
      }
      // Mặt hàng nội bộ không có giá riêng từng đơn vị: bật cờ thì tự tắt công tắc giá theo đơn vị (dữ liệu giá bậc cũ được giữ nguyên, không dùng).
      const forceUnitPricingOff = dto.internalUseOnly === true && existing.unitPricingEnabled && dto.unitPricingEnabled === undefined;

      const nextShortcutCode = dto.shortcutCode === undefined ? undefined : normalizeShortcutCode(dto.shortcutCode);
      if (nextShortcutCode !== undefined) {
        await this.assertShortcutCodeAvailable(tx, tenantId, nextShortcutCode, id);
      }

      let count: number;
      try {
        count = await this.drugRepository.updateIfVersionMatches(tx, tenantId, id, dto.version, actorId, {
          code: dto.code,
          name: dto.name,
          itemType: dto.itemType,
          isBatchManaged: dto.isBatchManaged,
          baseUnitCode: dto.baseUnitCode,
          defaultSellPrice: dto.defaultSellPrice === undefined ? undefined : dto.defaultSellPrice === null ? null : BigInt(dto.defaultSellPrice),
          unitPricingEnabled: forceUnitPricingOff ? false : dto.unitPricingEnabled,
          internalUseOnly: dto.internalUseOnly,
          supplyUsageNature: dto.supplyUsageNature,
          drugGroupCode: dto.drugGroupCode,
          routeCode: dto.routeCode,
          nationalCode: dto.nationalCode,
          manufacturer: dto.manufacturer,
          manufacturerCode: dto.manufacturerCode,
          minStockAlert: dto.minStockAlert,
          maxStockAlert: dto.maxStockAlert,
          // undefined = không đổi (đúng khuôn mọi field optional khác) — CHỈ có ý nghĩa với MEDICINE,
          // frontend ẩn field cho SUPPLY nên không gửi lên; create() đã ép NORMAL/true khi tạo SUPPLY.
          controlType: dto.controlType,
          isPrescriptionOnly: dto.isPrescriptionOnly,
          isSplittable: dto.isSplittable,
          isTraditional: dto.isTraditional,
          doseMode: dto.doseMode,
          doseUnitCode: dto.doseUnitCode,
          dosePerBaseUnit: dto.dosePerBaseUnit,
          doseStrengthMg: dto.doseStrengthMg === undefined ? undefined : toMilliOrNull(dto.doseStrengthMg),
          doseStrengthPer: dto.doseStrengthPer === undefined ? undefined : toMilliOrNull(dto.doseStrengthPer),
          doseStepMilli: dto.doseStep === undefined ? undefined : Math.round(dto.doseStep * 1000),
          registrationNumber: dto.registrationNumber,
          dosageForm: dto.dosageForm,
          countryOfOrigin: dto.countryOfOrigin,
          defaultDosage: dto.defaultDosage,
          usageInstruction: dto.usageInstruction,
          contraindications: dto.contraindications,
          storageConditions: dto.storageConditions,
          storageLocation: dto.storageLocation,
          barcode: dto.barcode,
          packagingSpec: dto.packagingSpec,
          activeIngredient: dto.activeIngredient,
          unit: dto.unit,
          concentration: dto.concentration,
          isActive: dto.isActive,
          shortcutCode: nextShortcutCode,
        });
      } catch (err) {
        if (isDuplicateCodeViolation(err)) throw new DrugDuplicateCodeError();
        throw err;
      }
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      if (dto.ingredients !== undefined) {
        await this.drugIngredientRepository.replaceForDrug(tx, tenantId, id, actorId, dto.ingredients);
      }
      if (dto.units !== undefined) {
        await this.drugUnitRepository.replaceForDrug(tx, tenantId, id, actorId, dto.units);
      }
      if (dto.dosePresets !== undefined) {
        assertPresetsOnDoseGrid(dto.dosePresets, dto.doseStep ?? existing.doseStepMilli / 1000);
        await this.drugDosePresetRepository.replaceForDrug(tx, tenantId, id, actorId, dto.dosePresets);
      }
      // Kiểm soát liều (#334): đổi quy tắc HOẶC chỉ đổi hàm lượng đều phải kiểm lại cả bộ (chồng khoảng, thiếu hàm lượng) theo trạng thái SAU khi lưu.
      if (dto.doseRules !== undefined || dto.doseStrengthMg !== undefined) {
        const nextStrengthMg = dto.doseStrengthMg !== undefined ? (dto.doseStrengthMg ?? null) : fromMilli(existing.doseStrengthMg);
        const nextRules = dto.doseRules !== undefined ? dto.doseRules.map((r, i) => ({ ...r, id: String(i) })) : (await this.drugDoseRuleRepository.listActiveForDrug(tx, tenantId, id)).map((row) => toCoreDoseRule(toDoseRuleItem(row)));
        assertDoseRulesValid(nextRules, nextStrengthMg);
      }
      if (dto.doseRules !== undefined) {
        await this.drugDoseRuleRepository.replaceForDrug(tx, tenantId, id, actorId, dto.doseRules);
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug.updated',
        entityType: 'drug',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.drugRepository.findByIdWithDetails(tx, tenantId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toSummary(updated);
    });
  }

  /**
   * Nhập Excel (#335): thay hàm lượng/bước liều/bộ quy tắc liều của MỘT thuốc đã có (không đổi thông tin khác), trong transaction của lần nhập.
   * Trường `undefined` = giữ nguyên; `doseRules` có mặt = thay cả bộ. Kiểm lại chồng khoảng/thiếu hàm lượng theo trạng thái SAU khi lưu (phòng khi dữ liệu đổi giữa xem trước và xác nhận).
   */
  async applyDoseControlInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    id: string,
    input: { doseStrengthMg?: number; doseStrengthPer?: number; doseStep?: 0.25 | 0.5 | 0.1; doseRules?: DrugDoseRuleInput[] },
    meta: RequestMeta,
  ): Promise<void> {
    const existing = await this.drugRepository.findById(tx, tenantId, id);
    if (!existing || existing.itemType !== 'MEDICINE') throw new NotFoundException();
    const nextStrengthMg = input.doseStrengthMg !== undefined ? input.doseStrengthMg : fromMilli(existing.doseStrengthMg);
    if (input.doseRules !== undefined) {
      assertDoseRulesValid(input.doseRules.map((r, i) => ({ ...r, id: String(i) })), nextStrengthMg);
    }
    const count = await this.drugRepository.updateIfVersionMatches(tx, tenantId, id, existing.version, actorId, {
      doseStrengthMg: input.doseStrengthMg === undefined ? undefined : toMilliOrNull(input.doseStrengthMg),
      doseStrengthPer: input.doseStrengthPer === undefined ? undefined : toMilliOrNull(input.doseStrengthPer),
      doseStepMilli: input.doseStep === undefined ? undefined : Math.round(input.doseStep * 1000),
    });
    if (count === 0) throw new ConcurrentModificationError();
    if (input.doseRules !== undefined) {
      await this.drugDoseRuleRepository.replaceForDrug(tx, tenantId, id, actorId, input.doseRules);
    }
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'drug.dose_control_imported',
      entityType: 'drug',
      entityId: id,
      afterJson: { doseRuleCount: input.doseRules?.length ?? null },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  /** Kho Thuốc GĐ5 — kiểm tra CHỦ ĐỘNG trước khi ghi (không dựa vào bắt P2002, xem comment ở
   * `isDuplicateCodeViolation`). `excludeId` — bỏ qua chính bản ghi đang sửa (PATCH giữ nguyên gõ
   * tắt cũ của chính nó không bị coi là trùng). `null`/không đặt gõ tắt thì không cần kiểm. */
  private async assertShortcutCodeAvailable(tx: Prisma.TransactionClient, tenantId: string, shortcutCode: string | null, excludeId: string | null): Promise<void> {
    if (shortcutCode === null) return;
    const existing = await this.drugRepository.findByShortcutCode(tx, tenantId, shortcutCode);
    if (existing && existing.id !== excludeId) {
      throw new DrugDuplicateShortcutCodeError();
    }
  }

  private toSummary(drug: DrugWithDetails): DrugSummary {
    return {
      id: drug.id,
      code: drug.code,
      name: drug.name,
      itemType: drug.itemType,
      isBatchManaged: drug.isBatchManaged,
      baseUnitCode: drug.baseUnitCode,
      defaultSellPrice: drug.defaultSellPrice === null ? null : Number(drug.defaultSellPrice),
      unitPricingEnabled: drug.unitPricingEnabled,
      internalUseOnly: drug.internalUseOnly,
      supplyUsageNature: drug.supplyUsageNature,
      drugGroupCode: drug.drugGroupCode,
      routeCode: drug.routeCode,
      nationalCode: drug.nationalCode,
      manufacturer: drug.manufacturer,
      manufacturerCode: drug.manufacturerCode,
      minStockAlert: drug.minStockAlert,
      maxStockAlert: drug.maxStockAlert,
      controlType: drug.controlType,
      isPrescriptionOnly: drug.isPrescriptionOnly,
      isSplittable: drug.isSplittable,
      isTraditional: drug.isTraditional,
      doseMode: drug.doseMode,
      doseUnitCode: drug.doseUnitCode,
      dosePerBaseUnit: drug.dosePerBaseUnit === null ? null : Number(drug.dosePerBaseUnit),
      dosePresets: drug.dosePresets.map((p) => ({
        id: p.id,
        name: p.name,
        sortOrder: p.sortOrder,
        doseMorning: Number(p.doseMorning),
        doseNoon: Number(p.doseNoon),
        doseAfternoon: Number(p.doseAfternoon),
        doseEvening: Number(p.doseEvening),
      })),
      doseStrengthMg: fromMilli(drug.doseStrengthMg),
      doseStrengthPer: fromMilli(drug.doseStrengthPer),
      doseRules: drug.doseRules.map(toDoseRuleItem),
      doseStep: (drug.doseStepMilli / 1000) as DrugSummary['doseStep'],
      registrationNumber: drug.registrationNumber,
      dosageForm: drug.dosageForm,
      countryOfOrigin: drug.countryOfOrigin,
      defaultDosage: drug.defaultDosage,
      usageInstruction: drug.usageInstruction,
      contraindications: drug.contraindications,
      storageConditions: drug.storageConditions,
      storageLocation: drug.storageLocation,
      barcode: drug.barcode,
      packagingSpec: drug.packagingSpec,
      shortcutCode: drug.shortcutCode,
      lastPurchaseUnitCost: drug.lastPurchaseUnitCost === null ? null : Number(drug.lastPurchaseUnitCost),
      lastPurchaseAt: drug.lastPurchaseAt?.toISOString() ?? null,
      ingredients: drug.ingredients,
      units: drug.units.map((u) => ({ ...u, sellPrice: u.sellPrice === null ? null : Number(u.sellPrice) })),
      activeIngredient: drug.activeIngredient,
      unit: drug.unit,
      concentration: drug.concentration,
      isActive: drug.isActive,
      version: drug.version,
    };
  }
}
