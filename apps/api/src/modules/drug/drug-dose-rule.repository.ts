import { Injectable } from '@nestjs/common';
import type { DrugDoseRule, Prisma } from '@prisma/client';
import type { DoseRule } from '@nexamed/core';
import type { DrugDoseRuleInput, DrugDoseRuleItem } from '@nexamed/shared';
import { doseRuleColumnsOf, doseRuleFieldsOf } from '../../common/dose-rule-columns';

/** Hàng CSDL → mục trả về cho màn hình thuốc (đơn vị đời thường: mg, mg/kg, kg, giờ). */
export const toDoseRuleItem = (row: DrugDoseRule): DrugDoseRuleItem => ({ id: row.id, sortOrder: row.sortOrder, label: row.label ?? '', ...doseRuleFieldsOf(row) });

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
        ...doseRuleColumnsOf(r),
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }

  /** Các dòng quy tắc đang dùng của MỘT thuốc (kiểm chồng khoảng khi chỉ đổi hàm lượng). */
  listActiveForDrug(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<DrugDoseRule[]> {
    return tx.drugDoseRule.findMany({ where: { tenantId, drugId, deletedAt: null }, orderBy: { sortOrder: 'asc' } });
  }

  /** Quy tắc riêng, hàm lượng và hoạt chất của nhiều thuốc (cho `DoseRulesReaderPort`); thuốc chưa có quy tắc riêng thì `doseRules` rỗng. */
  async listForDrugs(tx: Prisma.TransactionClient, tenantId: string, drugIds: string[]) {
    if (drugIds.length === 0) return [];
    return tx.drug.findMany({
      where: { tenantId, id: { in: drugIds }, deletedAt: null },
      select: {
        id: true,
        doseStrengthMg: true,
        doseStrengthPer: true,
        doseStepMilli: true,
        baseUnitCode: true,
        dosePerBaseUnit: true,
        ingredients: { where: { deletedAt: null }, select: { activeIngredientCode: true, strengthValue: true, strengthUnitCode: true } },
        doseRules: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
      },
    });
  }
}
