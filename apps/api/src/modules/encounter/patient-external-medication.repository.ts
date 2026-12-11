import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { stripVietnameseDiacritics, type InteractionDrugLine } from '@nexamed/core';
import { loadIngredientInfoByCodes, type IngredientInfo } from './prescription.repository';

export interface ExternalMedicationRow {
  id: string;
  patientId: string;
  drugId: string | null;
  activeIngredientCode: string | null;
  displayName: string;
  /** Ngày kết thúc (UTC 00:00 của ngày lịch; cột `date`), `null` = dùng lâu dài. */
  untilDate: Date | null;
  note: string | null;
  stoppedAt: Date | null;
  createdAt: Date;
  createdBy: string;
  version: number;
}

export interface ExternalMedicationTarget {
  drugId: string | null;
  activeIngredientCode: string | null;
  displayName: string;
}

export interface ExternalMedicationOptionRow {
  kind: 'drug' | 'ingredient';
  value: string;
  name: string;
  detail: string | null;
}

const OPTION_LIMIT = 20;

/**
 * Thuốc bệnh nhân đang dùng NGOÀI phòng khám (docs/DECISIONS.md #338) — chỗ DUY NHẤT gọi Prisma cho bảng `patient_external_medication`. Dữ liệu theo BỆNH NHÂN nên
 * chỉ lọc `tenantId` (không chi nhánh). Cũng ĐỌC danh mục thuốc/hoạt chất để tìm gợi ý và quy ra tên hoạt chất cho kiểm tương tác (chỉ đọc, như `PatientBirthHistoryRepository` đọc `branch`).
 */
@Injectable()
export class PatientExternalMedicationRepository {
  /** Mọi dòng chưa ngừng của bệnh nhân (còn hạn hay không do tầng gọi quyết theo ngày hôm nay). Mới nhập trước. */
  listNotStopped(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<ExternalMedicationRow[]> {
    return tx.patientExternalMedication.findMany({ where: { tenantId, patientId, deletedAt: null, stoppedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<ExternalMedicationRow | null> {
    return tx.patientExternalMedication.findFirst({ where: { tenantId, patientId, id, deletedAt: null } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, target: ExternalMedicationTarget, untilDate: Date | null, note: string | null): Promise<ExternalMedicationRow> {
    return tx.patientExternalMedication.create({
      data: { tenantId, patientId, drugId: target.drugId, activeIngredientCode: target.activeIngredientCode, displayName: target.displayName, untilDate, note, createdBy: actorId, updatedBy: actorId },
    });
  }

  /** `updateMany` + kiểm `count` để có `version = ?` trong cùng WHERE (optimistic locking). "Ngừng dùng" giữ dòng lại làm lịch sử, không xoá. */
  async stopIfVersionMatches(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string, expectedVersion: number, actorId: string, stoppedAt: Date): Promise<number> {
    const result = await tx.patientExternalMedication.updateMany({
      where: { tenantId, patientId, id, version: expectedVersion, deletedAt: null, stoppedAt: null },
      data: { stoppedAt, stoppedBy: actorId, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Gộp hồ sơ (PAT-04): chuyển MỌI thuốc đang dùng ngoài phòng khám của hồ sơ nguồn sang hồ sơ đích (an toàn người bệnh: không để mất thuốc). Trả số dòng đã chuyển. */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<number> {
    const result = await tx.patientExternalMedication.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Thuốc trong danh mục (đang dùng, còn hiệu lực) theo id → tên hiển thị. `null` = không có / đã xoá. */
  async findDrugName(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<string | null> {
    const drug = await tx.drug.findFirst({ where: { tenantId, id: drugId, deletedAt: null, isActive: true, itemType: 'MEDICINE' }, select: { name: true } });
    return drug?.name ?? null;
  }

  /** Hoạt chất trong danh mục (đang dùng) theo mã → tên. `null` = không có / đã ẩn. */
  async findIngredientName(tx: Prisma.TransactionClient, tenantId: string, code: string): Promise<string | null> {
    const found = await tx.referenceCatalog.findFirst({ where: { tenantId, category: 'ACTIVE_INGREDIENT', code, isActive: true, deletedAt: null }, select: { name: true } });
    return found?.name ?? null;
  }

  /** Gợi ý cho ô "Thuốc hoặc hoạt chất": thuốc trong danh mục (tên/mã/hoạt chất/gõ tắt, không dấu) rồi hoạt chất (tên và tên khác, không dấu). Hoạt chất khớp đứng trước thuốc khi gõ đúng tên. */
  async searchOptions(tx: Prisma.TransactionClient, tenantId: string, q: string): Promise<ExternalMedicationOptionRow[]> {
    const text = q.trim();
    if (text.length === 0) return [];
    const normalized = stripVietnameseDiacritics(text);
    const [drugs, ingredients] = await Promise.all([
      tx.drug.findMany({
        where: {
          tenantId,
          deletedAt: null,
          isActive: true,
          itemType: 'MEDICINE',
          OR: [
            { name: { contains: text, mode: 'insensitive' } },
            { code: { contains: text, mode: 'insensitive' } },
            { activeIngredient: { contains: text, mode: 'insensitive' } },
            { searchKey: { contains: normalized } },
            { shortcutCode: { equals: normalized } },
          ],
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: OPTION_LIMIT,
        select: { id: true, name: true, activeIngredient: true },
      }),
      // Hoạt chất: `search_key` có sẵn trên reference_catalog (tên không dấu); tên khác (mảng) so ở tầng ứng dụng trên tập đã lọc theo tên — danh mục ~500 mục nên đọc trọn rồi lọc là rẻ.
      tx.referenceCatalog.findMany({ where: { tenantId, category: 'ACTIVE_INGREDIENT', isActive: true, deletedAt: null }, orderBy: { name: 'asc' }, select: { code: true, name: true, altNames: true } }),
    ]);
    const ingredientHits = ingredients
      .filter((i) => [i.name, ...i.altNames].some((n) => stripVietnameseDiacritics(n).includes(normalized)))
      .slice(0, OPTION_LIMIT)
      .map((i): ExternalMedicationOptionRow => ({ kind: 'ingredient', value: i.code, name: i.name, detail: i.altNames.length > 0 ? `Tên khác: ${i.altNames.join(', ')}` : null }));
    const drugHits = drugs.map((d): ExternalMedicationOptionRow => ({ kind: 'drug', value: d.id, name: d.name, detail: d.activeIngredient ? `Hoạt chất: ${d.activeIngredient}` : null }));
    return [...ingredientHits, ...drugHits].slice(0, OPTION_LIMIT);
  }

  /**
   * Quy các dòng thuốc ngoài phòng khám ra dòng kiểm tương tác (#338): tên hoạt chất có cấu trúc + tên khác + mã nhóm dị ứng chéo, `origin: 'external'`.
   * Thuốc chưa khai hoạt chất có cấu trúc dùng chữ hoạt chất cũ; không có gì để so → `names` rỗng (không kiểm được).
   */
  async toInteractionLines(tx: Prisma.TransactionClient, tenantId: string, rows: ExternalMedicationRow[]): Promise<InteractionDrugLine[]> {
    if (rows.length === 0) return [];
    const drugIds = [...new Set(rows.map((r) => r.drugId).filter((d): d is string => d !== null))];
    const drugs =
      drugIds.length === 0
        ? []
        : await tx.drug.findMany({ where: { tenantId, id: { in: drugIds } }, select: { id: true, activeIngredient: true, ingredients: { where: { deletedAt: null }, select: { activeIngredientCode: true } } } });
    const drugById = new Map(drugs.map((d) => [d.id, d]));
    const codes = [...rows.flatMap((r) => (r.activeIngredientCode ? [r.activeIngredientCode] : [])), ...drugs.flatMap((d) => d.ingredients.map((i) => i.activeIngredientCode))];
    const info = await loadIngredientInfoByCodes(tx, tenantId, codes);
    return rows.map((row): InteractionDrugLine => {
      const drug = row.drugId ? drugById.get(row.drugId) : undefined;
      const ingredientCodes = row.activeIngredientCode ? [row.activeIngredientCode] : (drug?.ingredients ?? []).map((i) => i.activeIngredientCode);
      const infos = ingredientCodes.map((c) => info.get(c)).filter((i): i is IngredientInfo => i !== undefined);
      const structured = infos.flatMap((i) => [i.name, ...i.altNames]);
      const legacy = drug?.activeIngredient?.trim();
      return {
        drugId: row.drugId,
        drugName: row.displayName,
        names: structured.length > 0 ? structured : legacy ? [legacy] : [],
        groupCodes: [...new Set(infos.map((i) => i.groupCode).filter((g): g is string => g !== null))],
        origin: 'external',
      };
    });
  }
}
