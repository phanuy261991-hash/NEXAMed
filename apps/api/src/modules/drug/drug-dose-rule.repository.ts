import { Injectable } from '@nestjs/common';
import type { DrugDoseRule, Prisma } from '@prisma/client';
import type { DoseRule } from '@nexamed/core';
import type { DrugDoseRuleInput, DrugDoseRuleItem } from '@nexamed/shared';

/** Số liều/hàm lượng/trần lưu SỐ NGUYÊN ×1000 (số liệu y tế, như `drug_ingredient.strength_value`); cân nặng lưu gram. */
export const toMilli = (v: number | null): number | null => (v === null ? null : Math.round(v * 1000));
export const fromMilli = (v: number | null): number | null => (v === null ? null : v / 1000);

/** Hàng CSDL → mục trả về cho màn hình thuốc (đơn vị đời thường: mg, mg/kg, kg, giờ). */
export function toDoseRuleItem(row: DrugDoseRule): DrugDoseRuleItem {
  return {
    id: row.id,
    sortOrder: row.sortOrder,
    label: row.label ?? '',
    ageFrom: row.ageFromValue !== null && row.ageFromUnit !== null ? { value: row.ageFromValue, unit: row.ageFromUnit } : null,
    ageTo: row.ageToValue !== null && row.ageToUnit !== null ? { value: row.ageToValue, unit: row.ageToUnit } : null,
    weightFromKg: row.weightFromGram === null ? null : row.weightFromGram / 1000,
    weightToKg: row.weightToGram === null ? null : row.weightToGram / 1000,
    kind: row.kind,
    doseLow: fromMilli(row.doseLow),
    doseHigh: fromMilli(row.doseHigh),
    dosesPerDayMin: row.dosesPerDayMin,
    dosesPerDayMax: row.dosesPerDayMax,
    minIntervalHours: row.minIntervalHours,
    maxPerDoseMg: fromMilli(row.maxPerDose),
    maxPerDay: fromMilli(row.maxPerDay),
  };
}

/** Mục trả về → quy tắc cho hàm thuần `packages/core` (`evaluateDoseCheck`, `findOverlappingDoseRules`). */
export function toCoreDoseRule(item: DrugDoseRuleItem): DoseRule {
  return {
    id: item.id,
    label: item.label,
    ageFrom: item.ageFrom,
    ageTo: item.ageTo,
    weightFromKg: item.weightFromKg,
    weightToKg: item.weightToKg,
    kind: item.kind,
    doseLow: item.doseLow,
    doseHigh: item.doseHigh,
    dosesPerDayMin: item.dosesPerDayMin,
    dosesPerDayMax: item.dosesPerDayMax,
    minIntervalHours: item.minIntervalHours,
    maxPerDoseMg: item.maxPerDoseMg,
    maxPerDay: item.maxPerDay,
  };
}

/** Chỗ DUY NHẤT gọi Prisma cho bảng `drug_dose_rule` ("Kiểm soát liều", docs/DECISIONS.md #334). */
@Injectable()
export class DrugDoseRuleRepository {
  /** Bulk-replace — cùng khuôn `DrugDosePresetRepository`: xoá mềm các dòng cũ rồi ghi lại theo thứ tự gửi lên. */
  async replaceForDrug(tx: Prisma.TransactionClient, tenantId: string, drugId: string, actorId: string, items: DrugDoseRuleInput[]): Promise<void> {
    await tx.drugDoseRule.updateMany({
      where: { tenantId, drugId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'replaced', updatedBy: actorId },
    });
    if (items.length === 0) return;
    await tx.drugDoseRule.createMany({
      data: items.map((r, index) => ({
        tenantId,
        drugId,
        sortOrder: index,
        label: r.label.trim() === '' ? null : r.label.trim(),
        ageFromValue: r.ageFrom?.value ?? null,
        ageFromUnit: r.ageFrom?.unit ?? null,
        ageToValue: r.ageTo?.value ?? null,
        ageToUnit: r.ageTo?.unit ?? null,
        weightFromGram: r.weightFromKg === null ? null : Math.round(r.weightFromKg * 1000),
        weightToGram: r.weightToKg === null ? null : Math.round(r.weightToKg * 1000),
        kind: r.kind,
        doseLow: toMilli(r.doseLow),
        doseHigh: toMilli(r.doseHigh),
        dosesPerDayMin: r.dosesPerDayMin,
        dosesPerDayMax: r.dosesPerDayMax,
        minIntervalHours: r.minIntervalHours,
        maxPerDose: toMilli(r.maxPerDoseMg),
        maxPerDay: toMilli(r.maxPerDay),
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }

  /** Các dòng quy tắc đang dùng của MỘT thuốc (kiểm chồng khoảng khi chỉ đổi hàm lượng). */
  listActiveForDrug(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<DrugDoseRule[]> {
    return tx.drugDoseRule.findMany({ where: { tenantId, drugId, deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  }

  /** Quy tắc đang dùng của nhiều thuốc (cho `DoseRulesReaderPort`) — kèm hàm lượng để đổi mg ↔ đơn vị liều. */
  async listForDrugs(tx: Prisma.TransactionClient, tenantId: string, drugIds: string[]) {
    if (drugIds.length === 0) return [];
    return tx.drug.findMany({
      where: { tenantId, id: { in: drugIds }, deletedAt: null, doseRules: { some: { deletedAt: null } } },
      select: {
        id: true,
        doseStrengthMg: true,
        doseStrengthPer: true,
        doseStepMilli: true,
        doseRules: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
      },
    });
  }
}
