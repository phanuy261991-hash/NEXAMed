import { Injectable } from '@nestjs/common';
import type { NarcoticCommitment, Prescription, PrescriptionDocument, Prisma } from '@prisma/client';
import { prescriptionDrugName, prescriptionRouteName } from '@nexamed/core';
import type { DoseMode, DrugControlType, UsageTiming } from '@nexamed/shared';

export interface PrescriptionItemWithDrug {
  id: string;
  /** `null` = dòng "kê thuốc tự do, không qua danh mục" — xem `freeTextDrugName`. */
  drugId: string | null;
  drugName: string;
  /** Tên ghi trên đơn (TT 26/2025): bản chụp lúc ký; đơn nháp ghép theo danh mục hiện tại; đơn ký trước khi có bản chụp giữ `drugName`. */
  printName: string;
  /** Tên ghép theo danh mục HIỆN TẠI: `composedName` cho đơn (nguồn chụp lúc ký), `patientName` cho nhãn thuốc và phiếu hướng dẫn. */
  composedName: string;
  patientName: string;
  routeCode: string | null;
  routeName: string | null;
  usageTiming: UsageTiming | null;
  /** Có giá trị CHỈ khi `drugId=null`. */
  freeTextDrugName: string | null;
  activeIngredient: string | null;
  /** Tên hoạt chất CHUẨN theo cấu trúc (`drug_ingredient` → catalog `ACTIVE_INGREDIENT`) — rỗng với thuốc chưa khai cấu trúc
   * và dòng tự do. Dùng cho PRE-02 (trùng hoạt chất), KHÔNG hiển thị ra DTO. */
  ingredientNames: string[];
  /** Tên khác của các hoạt chất đó + tên/tên khác Nhóm dị ứng chéo của chúng (#338) — chỉ cho PRE-03, KHÔNG hiển thị ra DTO. */
  ingredientAliases: string[];
  /** Tên khác CỦA CHÍNH hoạt chất (không gồm tên nhóm) + mã Nhóm dị ứng chéo — dùng kiểm tương tác thuốc (#338), KHÔNG hiển thị ra DTO. */
  ingredientAltNames: string[];
  ingredientGroupCodes: string[];
  /** Chi tiết từng hoạt chất (tên, tên khác, nhóm dị ứng chéo) — chỉ để viết lời giải thích cảnh báo dị nguyên (#338), KHÔNG hiển thị ra DTO. */
  ingredientDetails: { name: string; altNames: string[]; groupName: string | null; groupAltNames: string[] }[];
  doseMorning: number;
  doseNoon: number;
  doseAfternoon: number;
  doseEvening: number;
  /** `null` khi dòng kiểu "Khi cần" (#267). */
  durationDays: number | null;
  doseMode: DoseMode;
  singleDose: number | null;
  /** Đơn vị liều + dung tích CHỤP lúc lưu (#267) — `null` = liều tính theo chính đơn vị nhỏ nhất. */
  doseUnitName: string | null;
  dosePerBaseUnit: number | null;
  quantity: number;
  /** Đơn vị nhỏ nhất của thuốc (`drug.baseUnitCode`) — CHỈ hiển thị, docs/DECISIONS.md #196. `null`
   * cho dòng tự do hoặc thuốc chưa khai đơn vị cơ sở. */
  unitCode: string | null;
  instruction: string | null;
  /** `drug.is_splittable` (#241) — `true` cho dòng tự do (không có khái niệm chia nhỏ). */
  isSplittable: boolean;
  /** Phân loại kiểm soát + cờ Đông y của thuốc — đầu vào của `resolvePrescriptionKind()` (#242). `null`/`false` cho dòng tự do. */
  controlType: DrugControlType | null;
  isTraditional: boolean;
  /** Mã thuốc quốc gia 20 ký tự (`drug.national_code`) — cần khi gửi đơn lên cổng liên thông (#242 GĐ3); `null` = chưa khai hoặc dòng tự do. */
  nationalCode: string | null;
  /** Đơn pháp lý chứa dòng này (#242) — `null` khi còn nháp hoặc đơn ký trước ngày bật chế độ chuẩn. */
  documentId: string | null;
}

/** Các cột theo Thông tư 26/2025 trên `prescription`. */
export interface PrescriptionLegalFields {
  escortName: string | null;
  escortRelation: string | null;
  stableConfirmed: boolean;
  treatmentTermN: string | null;
  treatmentTermH: string | null;
  narcoticStartDate: Date | null;
}

/** Phần cam kết của đơn “N” đi kèm đơn thuốc; số giấy tờ chỉ đọc ở `NarcoticCommitmentService`. */
export type PrescriptionCommitmentRow = Pick<NarcoticCommitment, 'signerType' | 'signerName' | 'signedDate' | 'signedCopyReceived'>;

/** Đơn thuốc pháp lý đang hiệu lực (mã chuẩn Bộ Y tế, #242) — thứ tự C, N, H, Y theo thời điểm tạo. */
export interface PrescriptionDocumentRow {
  id: string;
  kind: 'C' | 'N' | 'H' | 'Y';
  nationalCode: string;
  /** `false` = mã nội bộ của phòng khám chưa bật mã chuẩn. */
  isNational: boolean;
}

export interface PrescriptionWithItems extends Prescription {
  items: PrescriptionItemWithDrug[];
  documents: PrescriptionDocumentRow[];
  narcoticCommitment: PrescriptionCommitmentRow | null;
}

interface RawItemWithDrug {
  id: string;
  drugId: string | null;
  freeTextDrugName: string | null;
  // Cột NUMERIC(5,2) (#241) — Prisma trả Decimal, `mapItems()` đổi sang number.
  doseMorning: Prisma.Decimal;
  doseNoon: Prisma.Decimal;
  doseAfternoon: Prisma.Decimal;
  doseEvening: Prisma.Decimal;
  durationDays: number | null;
  doseMode: DoseMode;
  singleDose: Prisma.Decimal | null;
  doseUnitName: string | null;
  dosePerBaseUnit: Prisma.Decimal | null;
  quantity: number;
  instruction: string | null;
  documentId: string | null;
  routeCode: string | null;
  routeName: string | null;
  usageTiming: string | null;
  printName: string | null;
  drug: {
    name: string;
    concentration: string | null;
    activeIngredient: string | null;
    baseUnitCode: string | null;
    isSplittable: boolean;
    controlType: DrugControlType;
    isTraditional: boolean;
    nationalCode: string | null;
    ingredients: { activeIngredientCode: string; strengthValue: number; strengthUnitCode: string }[];
  } | null;
}

interface RawPrescriptionWithItems extends Prescription {
  items: RawItemWithDrug[];
  documents: PrescriptionDocument[];
  narcoticCommitments: PrescriptionCommitmentRow[];
}

function mapDocuments(rows: PrescriptionDocument[]): PrescriptionDocumentRow[] {
  return rows.map((d) => ({ id: d.id, kind: d.kind as PrescriptionDocumentRow['kind'], nationalCode: d.nationalCode, isNational: d.isNational }));
}

/** Dựng `PrescriptionWithItems` từ dòng thô (items + documents) — dùng chung mọi hàm đọc. */
/** Hoạt chất chuẩn của một thuốc: tên + các tên dùng để khớp dị nguyên (tên khác của chính nó và tên/tên khác nhóm dị ứng chéo). */
export interface IngredientInfo {
  name: string;
  aliases: string[];
  altNames: string[];
  groupCode: string | null;
  groupName: string | null;
  groupAltNames: string[];
}

/** Danh mục cần để ghép tên thuốc và soi hoạt chất: hoạt chất theo mã, ký hiệu đơn vị hàm lượng ("mg") theo mã. */
export interface IngredientCatalog {
  ingredientByCode: Map<string, IngredientInfo>;
  strengthUnitByCode: Map<string, string>;
}

export interface DrugNameSource {
  name: string;
  concentration: string | null;
  isTraditional: boolean;
  ingredients: { activeIngredientCode: string; strengthValue: number; strengthUnitCode: string }[];
}

/** Ghép tên thuốc theo Thông tư 26/2025 từ cấu hình thuốc hiện tại (hoạt chất chuẩn + hàm lượng). */
export function composeDrugNames(
  drug: DrugNameSource,
  { ingredientByCode, strengthUnitByCode }: IngredientCatalog,
): { composedName: string; patientName: string } {
  const input = {
    name: drug.name,
    concentration: drug.concentration,
    isTraditional: drug.isTraditional,
    // Mã hoạt chất không còn trong danh mục thì tên trống, hàm ghép rơi về tên thương mại.
    ingredients: drug.ingredients.map((i) => ({
      name: ingredientByCode.get(i.activeIngredientCode)?.name ?? '',
      strengthText: i.strengthValue > 0 ? `${(i.strengthValue / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}${strengthUnitByCode.get(i.strengthUnitCode) ?? i.strengthUnitCode}` : null,
    })),
  };
  return { composedName: prescriptionDrugName(input), patientName: prescriptionDrugName(input, 'patient') };
}

function toPrescriptionWithItems(row: RawPrescriptionWithItems, catalog: IngredientCatalog): PrescriptionWithItems {
  return { ...row, items: mapItems(row.items, catalog, row.signedAt !== null), documents: mapDocuments(row.documents), narcoticCommitment: row.narcoticCommitments[0] ?? null };
}

function mapItems(rows: RawItemWithDrug[], catalog: IngredientCatalog, signed: boolean): PrescriptionItemWithDrug[] {
  const { ingredientByCode } = catalog;
  return rows.map((row) => {
    const drugName = row.drug?.name ?? row.freeTextDrugName!;
    const names = row.drug ? composeDrugNames(row.drug, catalog) : { composedName: drugName, patientName: drugName };
    return {
      id: row.id,
      drugId: row.drugId,
      freeTextDrugName: row.freeTextDrugName,
      drugName,
      printName: row.printName ?? (signed ? drugName : names.composedName),
      ...names,
      routeCode: row.routeCode,
      routeName: row.routeName,
      usageTiming: row.usageTiming as UsageTiming | null,
      activeIngredient: row.drug?.activeIngredient ?? null,
      ingredientNames: (row.drug?.ingredients ?? []).map((i) => ingredientByCode.get(i.activeIngredientCode)?.name).filter((n): n is string => n !== undefined),
      ingredientAliases: [...new Set((row.drug?.ingredients ?? []).flatMap((i) => ingredientByCode.get(i.activeIngredientCode)?.aliases ?? []))],
      ingredientAltNames: [...new Set((row.drug?.ingredients ?? []).flatMap((i) => ingredientByCode.get(i.activeIngredientCode)?.altNames ?? []))],
      ingredientGroupCodes: [...new Set((row.drug?.ingredients ?? []).map((i) => ingredientByCode.get(i.activeIngredientCode)?.groupCode).filter((g): g is string => g !== null && g !== undefined))],
      ingredientDetails: (row.drug?.ingredients ?? []).flatMap((i) => {
        const info = ingredientByCode.get(i.activeIngredientCode);
        return info ? [{ name: info.name, altNames: info.altNames, groupName: info.groupName, groupAltNames: info.groupAltNames }] : [];
      }),
      doseMorning: Number(row.doseMorning),
      doseNoon: Number(row.doseNoon),
      doseAfternoon: Number(row.doseAfternoon),
      doseEvening: Number(row.doseEvening),
      durationDays: row.durationDays,
      doseMode: row.doseMode,
      singleDose: row.singleDose === null ? null : Number(row.singleDose),
      doseUnitName: row.doseUnitName,
      dosePerBaseUnit: row.dosePerBaseUnit === null ? null : Number(row.dosePerBaseUnit),
      quantity: row.quantity,
      unitCode: row.drug?.baseUnitCode ?? null,
      instruction: row.instruction,
      isSplittable: row.drug?.isSplittable ?? true,
      controlType: row.drug?.controlType ?? null,
      isTraditional: row.drug?.isTraditional ?? false,
      nationalCode: row.drug?.nationalCode ?? null,
      documentId: row.documentId,
    };
  });
}

const ITEMS_INCLUDE = {
  where: { deletedAt: null as null },
  include: {
    drug: {
      select: {
        name: true,
        concentration: true,
        activeIngredient: true,
        baseUnitCode: true,
        isSplittable: true,
        controlType: true,
        isTraditional: true,
        nationalCode: true,
        ingredients: { where: { deletedAt: null as null }, select: { activeIngredientCode: true, strengthValue: true, strengthUnitCode: true } },
      },
    },
  },
  orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }, { id: 'asc' as const }],
};

/** Đơn pháp lý đang hiệu lực kèm đơn thuốc (#242). */
const DOCUMENTS_INCLUDE = { where: { deletedAt: null as null }, orderBy: { createdAt: 'asc' as const } };
const COMMITMENT_INCLUDE = { where: { deletedAt: null as null }, take: 1, select: { signerType: true, signerName: true, signedDate: true, signedCopyReceived: true } };

/** Danh mục hoạt chất + đơn vị hàm lượng của MỌI thuốc vừa đọc, đọc một lần cho cả lô. */
export async function loadIngredientCatalog(tx: Prisma.TransactionClient, tenantId: string, drugs: (Pick<DrugNameSource, 'ingredients'> | null)[]): Promise<IngredientCatalog> {
  const ingredients = drugs.flatMap((d) => d?.ingredients ?? []);
  const unitCodes = [...new Set(ingredients.map((i) => i.strengthUnitCode))];
  const units =
    unitCodes.length === 0 ? [] : await tx.referenceCatalog.findMany({ where: { tenantId, category: 'UNIT', code: { in: unitCodes } }, select: { code: true, name: true, description: true } });
  return {
    ingredientByCode: await loadIngredientInfoByCodes(tx, tenantId, ingredients.map((i) => i.activeIngredientCode)),
    // Danh mục đơn vị ghi tên đầy đủ ("Miligam"), ký hiệu nằm ở mô tả ("mg"); mô tả là câu dài thì dùng tên.
    strengthUnitByCode: new Map(units.map((u) => [u.code, u.description && /^\S{1,6}$/.test(u.description) ? u.description : u.name])),
  };
}

/** Thông tin hoạt chất theo MÃ (tên, tên khác, nhóm dị ứng chéo) — dùng cho dòng đơn thuốc và thuốc bệnh nhân đang dùng (#338). Mã không có trong danh mục thì vắng khỏi kết quả. */
export async function loadIngredientInfoByCodes(tx: Prisma.TransactionClient, tenantId: string, rawCodes: string[]): Promise<Map<string, IngredientInfo>> {
  const codes = [...new Set(rawCodes)];
  if (codes.length === 0) return new Map();
  const found = await tx.referenceCatalog.findMany({
    where: { tenantId, category: 'ACTIVE_INGREDIENT', code: { in: codes } },
    select: { code: true, name: true, altNames: true, crossAllergyGroupCode: true },
  });
  // Nhóm dị ứng chéo (#338): tên + tên khác của nhóm là tên để khớp dị nguyên → báo mọi thuốc có hoạt chất trong nhóm.
  const groupCodes = [...new Set(found.map((c) => c.crossAllergyGroupCode).filter((g): g is string => g !== null))];
  const groups =
    groupCodes.length === 0
      ? []
      : await tx.referenceCatalog.findMany({
          where: { tenantId, category: 'CROSS_ALLERGY_GROUP', code: { in: groupCodes } },
          select: { code: true, name: true, altNames: true },
        });
  const groupByCode = new Map(groups.map((g) => [g.code, g]));
  return new Map(
    found.map((c) => {
      const group = c.crossAllergyGroupCode === null ? undefined : groupByCode.get(c.crossAllergyGroupCode);
      return [
        c.code,
        { name: c.name, aliases: [...c.altNames, ...(group ? [group.name, ...group.altNames] : [])], altNames: c.altNames, groupCode: c.crossAllergyGroupCode, groupName: group?.name ?? null, groupAltNames: group?.altNames ?? [] },
      ];
    }),
  );
}

export interface CreatePrescriptionItemData {
  drugId: string | null;
  freeTextDrugName: string | null;
  doseMorning: number;
  doseNoon: number;
  doseAfternoon: number;
  doseEvening: number;
  durationDays: number | null;
  doseMode: DoseMode;
  singleDose: number | null;
  doseUnitName: string | null;
  dosePerBaseUnit: number | null;
  quantity: number;
  instruction: string | null;
  routeCode: string | null;
  routeName: string | null;
  usageTiming: UsageTiming | null;
  sortOrder: number;
}

/** Cấu hình "Cách kê liều" của một thuốc (#267) — nguồn để máy chủ quyết kiểu kê, chụp đơn vị liều và tính số lượng lúc lưu dòng đơn. */
export interface DrugDoseConfig {
  /** "Chỉ dùng nội bộ, không bán" (#297) — mặt hàng này không được kê đơn. */
  internalUseOnly: boolean;
  /** Tên mặt hàng, chỉ để báo lỗi rõ ràng khi bị từ chối kê. */
  name: string;
  doseMode: DoseMode;
  doseUnitName: string | null;
  dosePerBaseUnit: number | null;
  /** Bước liều của thuốc (#334): 0,25 / 0,5 / 0,1 — quyết lưới liều được nhận (`isDoseOnDrugGrid`). */
  doseStep: number;
  /** Đường dùng khai ở danh mục thuốc: mặc định cho dòng đơn không gửi đường dùng. */
  routeCode: string | null;
  isToxic: boolean;
}

/** Chỗ DUY NHẤT gọi Prisma cho bảng `prescription`/`prescription_item` (Sprint 4, S4-01/02/04) — theo .claude/docs/coding-standards.md. */
@Injectable()
export class PrescriptionRepository {
  /** Tên hiển thị của các mã đơn vị tính (danh mục UNIT) — dùng cho thông điệp kiểm soát liều khi dòng đơn kê theo đơn vị nhỏ nhất (#334). */
  async findUnitNames(tx: Prisma.TransactionClient, tenantId: string, codes: string[]): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await tx.referenceCatalog.findMany({ where: { tenantId, category: 'UNIT', code: { in: codes } }, select: { code: true, name: true } });
    return new Map(rows.map((u) => [u.code, u.name]));
  }

  /** Cấu hình "Cách kê liều" của các thuốc trong danh mục (#267) — 1 truy vấn cho cả đơn. Thuốc không có trong kết quả = không tồn tại/đã xoá. */
  async findDrugDoseConfigs(tx: Prisma.TransactionClient, tenantId: string, drugIds: string[]): Promise<Map<string, DrugDoseConfig>> {
    if (drugIds.length === 0) return new Map();
    const rows = await tx.drug.findMany({
      where: { tenantId, id: { in: drugIds }, deletedAt: null },
      select: { id: true, name: true, internalUseOnly: true, doseMode: true, doseUnitCode: true, dosePerBaseUnit: true, doseStepMilli: true, routeCode: true, controlType: true },
    });
    // Đơn vị liều của thuốc lưu bằng MÃ danh mục "Đơn vị tính" — chụp vào dòng đơn bằng TÊN hiển thị (mã không còn nghĩa khi in). Không tìm thấy tên thì giữ mã.
    const unitCodes = [...new Set(rows.map((r) => r.doseUnitCode).filter((c): c is string => c !== null))];
    const unitNames = unitCodes.length > 0 ? await tx.referenceCatalog.findMany({ where: { tenantId, category: 'UNIT', code: { in: unitCodes } }, select: { code: true, name: true } }) : [];
    const nameByCode = new Map(unitNames.map((u) => [u.code, u.name]));
    return new Map(
      rows.map((r) => [
        r.id,
        { internalUseOnly: r.internalUseOnly, name: r.name, doseMode: r.doseMode, doseUnitName: r.doseUnitCode === null ? null : (nameByCode.get(r.doseUnitCode) ?? r.doseUnitCode), dosePerBaseUnit: r.dosePerBaseUnit === null ? null : Number(r.dosePerBaseUnit), doseStep: r.doseStepMilli / 1000, routeCode: r.routeCode, isToxic: r.controlType === 'TOXIC' },
      ]),
    );
  }

  /** Tên đường dùng ghi trên đơn theo mã danh mục (kể cả mã đã ẩn, vì thuốc cũ còn trỏ tới). Mã không có thì vắng khỏi kết quả. */
  async findRouteNames(tx: Prisma.TransactionClient, tenantId: string, codes: string[]): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await tx.referenceCatalog.findMany({ where: { tenantId, category: 'DRUG_ROUTE', code: { in: codes } }, select: { code: true, name: true, fullName: true } });
    return new Map(rows.map((r) => [r.code, prescriptionRouteName(r)]));
  }

  /** Chụp tên ghi trên đơn vào từng dòng lúc ký hoặc đính chính, để in lại đơn cũ không đổi theo danh mục. */
  async snapshotPrintNames(tx: Prisma.TransactionClient, tenantId: string, actorId: string, items: Pick<PrescriptionItemWithDrug, 'id' | 'composedName'>[]): Promise<void> {
    for (const item of items) {
      await tx.prescriptionItem.updateMany({
        where: { tenantId, id: item.id, deletedAt: null, printName: null },
        data: { printName: item.composedName, updatedBy: actorId, version: { increment: 1 } },
      });
    }
  }

  /** Đơn ĐANG HIỆU LỰC (nháp hoặc đã ký, chưa bị đính chính/xoá) của một lượt khám — tối đa 1 dòng (partial unique). */
  async findActiveForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<PrescriptionWithItems | null> {
    const row = (await tx.prescription.findFirst({
      where: { tenantId, encounterId, deletedAt: null },
      include: { items: ITEMS_INCLUDE, documents: DOCUMENTS_INCLUDE, narcoticCommitments: COMMITMENT_INCLUDE },
    })) as RawPrescriptionWithItems | null;
    if (!row) return null;
    return toPrescriptionWithItems(row, await loadIngredientCatalog(tx, tenantId, row.items.map((i) => i.drug)));
  }

  /** "Xuất bệnh án PDF" (S6-06) — đơn ĐANG HIỆU LỰC của NHIỀU lượt khám trong 1 query (partial
   * unique đảm bảo tối đa 1 dòng/lượt khám, đúng `findActiveForEncounter()`), nhóm theo `encounterId`. */
  async findActiveForEncounters(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, PrescriptionWithItems>> {
    if (encounterIds.length === 0) return new Map();
    const rows = (await tx.prescription.findMany({
      where: { tenantId, encounterId: { in: encounterIds }, deletedAt: null },
      include: { items: ITEMS_INCLUDE, documents: DOCUMENTS_INCLUDE, narcoticCommitments: COMMITMENT_INCLUDE },
    })) as RawPrescriptionWithItems[];
    const catalog = await loadIngredientCatalog(tx, tenantId, rows.flatMap((r) => r.items.map((i) => i.drug)));
    const result = new Map<string, PrescriptionWithItems>();
    for (const row of rows) {
      result.set(row.encounterId, toPrescriptionWithItems(row, catalog));
    }
    return result;
  }

  async findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<PrescriptionWithItems | null> {
    const row = (await tx.prescription.findFirst({
      where: { tenantId, id, deletedAt: null },
      include: { items: ITEMS_INCLUDE, documents: DOCUMENTS_INCLUDE, narcoticCommitments: COMMITMENT_INCLUDE },
    })) as RawPrescriptionWithItems | null;
    if (!row) return null;
    return toPrescriptionWithItems(row, await loadIngredientCatalog(tx, tenantId, row.items.map((i) => i.drug)));
  }

  /** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196, mockup đã duyệt) — đơn ĐÃ KÝ gần
   * nhất của CÙNG bệnh nhân, ở lượt khám KHÁC `excludeEncounterId`. Lọc qua quan hệ `encounter.
   * patientId` (không cần join thủ công) — `deletedAt: null` tự loại bản gốc đã bị đính chính. */
  async findMostRecentSignedForPatient(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    excludeEncounterId: string,
  ): Promise<PrescriptionWithItems | null> {
    const row = (await tx.prescription.findFirst({
      where: { tenantId, deletedAt: null, signedAt: { not: null }, encounterId: { not: excludeEncounterId }, encounter: { patientId } },
      orderBy: { signedAt: 'desc' },
      include: { items: ITEMS_INCLUDE, documents: DOCUMENTS_INCLUDE, narcoticCommitments: COMMITMENT_INCLUDE },
    })) as RawPrescriptionWithItems | null;
    if (!row) return null;
    return toPrescriptionWithItems(row, await loadIngredientCatalog(tx, tenantId, row.items.map((i) => i.drug)));
  }

  /**
   * Các đơn ĐÃ KÝ còn hiệu lực của một bệnh nhân (mọi chi nhánh — dữ liệu đi theo người bệnh), ở lượt khám KHÁC `excludeEncounterId`, ký từ `signedSince` — nguồn "thuốc đang dùng từ đơn phòng khám" (#338).
   * `deletedAt: null` tự loại bản gốc đã bị đính chính. Mới nhất trước.
   */
  async listSignedForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string, excludeEncounterId: string | null, signedSince: Date): Promise<PrescriptionWithItems[]> {
    const rows = (await tx.prescription.findMany({
      where: { tenantId, deletedAt: null, signedAt: { not: null, gte: signedSince }, ...(excludeEncounterId ? { encounterId: { not: excludeEncounterId } } : {}), encounter: { patientId, deletedAt: null } },
      orderBy: { signedAt: 'desc' },
      include: { items: ITEMS_INCLUDE, documents: DOCUMENTS_INCLUDE, narcoticCommitments: COMMITMENT_INCLUDE },
    })) as RawPrescriptionWithItems[];
    const catalog = await loadIngredientCatalog(tx, tenantId, rows.flatMap((r) => r.items.map((i) => i.drug)));
    return rows.map((row) => toPrescriptionWithItems(row, catalog));
  }

  /**
   * "Lời dặn của bác sĩ" riêng của đơn NHÁP (#241) — `null` = xoá. `signedAt: null` chặn ghi vào đơn đã ký (trigger DB là lớp cuối).
   * Tăng `version` như mọi UPDATE khác; không kèm điều kiện `version` vì lưu nháp vốn là "ghi đè toàn bộ" (cùng `replaceItems`).
   */
  async setDoctorAdvice(tx: Prisma.TransactionClient, tenantId: string, id: string, advice: string | null, actorId: string): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, signedAt: null, deletedAt: null },
      data: { doctorAdvice: advice, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  /** Thông tin theo Thông tư 26/2025 của đơn NHÁP (người đưa trẻ, bệnh ổn định, cấp tính/dài ngày) — cùng cách chặn đơn đã ký như `setDoctorAdvice`. */
  async setLegalFields(tx: Prisma.TransactionClient, tenantId: string, id: string, fields: Partial<PrescriptionLegalFields>, actorId: string): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, signedAt: null, deletedAt: null },
      data: { ...fields, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  /**
   * "Bỏ qua cảnh báo này cho đơn hiện tại" (#228) — ghi danh sách cảnh báo đã bỏ qua của đơn NHÁP (optimistic lock qua
   * `version`; `signedAt: null` thêm một lớp chặn nữa phía ứng dụng, trigger DB là lớp cuối). Trả số dòng đã cập nhật.
   */
  async setAcknowledgedWarnings(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    version: number,
    acknowledged: unknown[],
    actorId: string,
  ): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, version, signedAt: null, deletedAt: null },
      data: { acknowledgedWarnings: acknowledged as Prisma.InputJsonValue, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  createDraft(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string): Promise<Prescription> {
    return tx.prescription.create({
      data: { tenantId, encounterId, createdBy: actorId, updatedBy: actorId },
    });
  }

  /** Thay thế TOÀN BỘ dòng thuốc của đơn NHÁP — chỉ gọi khi `signedAt IS NULL` (kiểm ở service), cùng khuôn `DiagnosisRepository.replaceForEncounter()`. */
  async replaceItems(tx: Prisma.TransactionClient, tenantId: string, prescriptionId: string, actorId: string, items: CreatePrescriptionItemData[]): Promise<void> {
    await tx.prescriptionItem.updateMany({
      where: { tenantId, prescriptionId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'replaced', updatedBy: actorId },
    });
    if (items.length > 0) {
      await tx.prescriptionItem.createMany({
        data: items.map((item) => ({ tenantId, prescriptionId, ...item, createdBy: actorId, updatedBy: actorId })),
      });
    }
  }

  /** Tạo dòng thuốc cho đơn MỚI (đính chính) — khác `replaceItems()`: không có gì để xoá mềm trước, đơn vừa mới tạo. */
  async createItems(tx: Prisma.TransactionClient, tenantId: string, prescriptionId: string, actorId: string, items: CreatePrescriptionItemData[]): Promise<void> {
    if (items.length === 0) return;
    await tx.prescriptionItem.createMany({
      data: items.map((item) => ({ tenantId, prescriptionId, ...item, createdBy: actorId, updatedBy: actorId })),
    });
  }

  // ----- Đơn thuốc pháp lý (mã chuẩn Bộ Y tế, #242) -----

  /** Tạo một đơn pháp lý (một loại C/N/H/Y) của đơn thuốc — chỉ gọi lúc ký/đính chính, trong cùng transaction. */
  createDocument(
    tx: Prisma.TransactionClient,
    tenantId: string,
    prescriptionId: string,
    actorId: string,
    data: Omit<PrescriptionDocumentRow, 'id'>,
  ): Promise<PrescriptionDocument> {
    return tx.prescriptionDocument.create({ data: { tenantId, prescriptionId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  /** Gán các dòng thuốc vào một đơn pháp lý. Dòng của đơn nháp chưa ký chưa bị trigger chặn (trigger chỉ ở bảng `prescription`). */
  async assignItemsToDocument(tx: Prisma.TransactionClient, tenantId: string, itemIds: string[], documentId: string, actorId: string): Promise<void> {
    if (itemIds.length === 0) return;
    await tx.prescriptionItem.updateMany({
      where: { tenantId, id: { in: itemIds }, deletedAt: null },
      data: { documentId, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Soft-delete các đơn pháp lý của đơn bị đính chính — PHẢI chạy TRƯỚC khi tạo đơn pháp lý mới giữ cùng mã (partial unique theo mã chỉ tính bản đang hiệu lực). */
  async supersedeDocuments(tx: Prisma.TransactionClient, tenantId: string, prescriptionId: string, actorId: string): Promise<void> {
    await tx.prescriptionDocument.updateMany({
      where: { tenantId, prescriptionId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Ký đơn nháp — `WHERE signed_at IS NULL` chống ký trùng khi 2 request gần như đồng thời (cùng
   * tinh thần các `updateMany` có điều kiện khác trong dự án). `prescriptionNo` sinh lúc ký (#169),
   * không lúc tạo nháp — nháp có thể sửa/xoá nhiều lần, không cần mã. */
  async sign(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, signedAt: Date, signedBy: string, prescriptionNo: string, narcoticStartDate: Date | null): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, signedAt: null },
      data: { signedAt, signedBy, prescriptionNo, narcoticStartDate, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Idempotent — chỉ set lần đầu (`WHERE printed_at IS NULL`); gọi lại sau khi đã in không lỗi, không ghi đè thời điểm in đầu tiên. */
  async markPrintedIfNotYet(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, deletedAt: null, printedAt: null },
      data: { printedAt: new Date(), updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Soft-delete đơn ĐÃ KÝ khi bị thay thế bởi bản đính chính — `WHERE version = ?` chống đính chính trùng. */
  async supersede(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const result = await tx.prescription.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId },
    });
    return result.count;
  }

  /** Tạo đơn đính chính — ĐÃ KÝ NGAY lúc tạo (đính chính là một hành động xác nhận trọn vẹn, không
   * qua lại bước nháp). `prescriptionNo` GIỮ NGUYÊN mã của bản gốc bị đính chính (#169, chốt qua
   * AskUserQuestion) — đính chính là bản sửa của cùng 1 y lệnh, không phải đơn mới, không sinh mã mới. */
  createAmendment(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterId: string,
    actorId: string,
    data: { supersedesId: string; amendmentReason: string; signedAt: Date; signedBy: string; prescriptionNo: string | null; doctorAdvice: string | null } & PrescriptionLegalFields,
  ): Promise<Prescription> {
    return tx.prescription.create({
      data: { tenantId, encounterId, createdBy: actorId, updatedBy: actorId, ...data },
    });
  }

  /** "Đóng ca hôm nay" — popup tổng hợp (`DoctorAvailabilityService.getShiftSummary()`). Đếm "sự
   * kiện ký" trong ngày (đơn nháp ký lần đầu VÀ đính chính đều tính — đính chính là bản mới ĐÃ KÝ
   * NGAY, xem `createAmendment()`), lọc theo bác sĩ của LƯỢT KHÁM chứa đơn đó qua quan hệ Prisma. */
  async countSignedForDoctorToday(
    tx: Prisma.TransactionClient,
    tenantId: string,
    doctorId: string,
    range: { startUtc: Date; endUtc: Date },
  ): Promise<number> {
    return tx.prescription.count({
      where: { tenantId, deletedAt: null, signedAt: { gte: range.startUtc, lt: range.endUtc }, encounter: { doctorId } },
    });
  }
}
