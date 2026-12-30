import type { DrugDoseRule } from '@prisma/client';
import type { DrugDoseRuleInput, DrugDoseRuleItem } from '@nexamed/shared';

/**
 * Đổi giữa đơn vị đời thường (mg, mg/kg, kg, giờ) và cột CSDL của một quy tắc liều, dùng chung cho `drug_dose_rule` (#334) và `ingredient_dose_rule` (#366).
 * Số liều/hàm lượng/mức tối đa lưu SỐ NGUYÊN ×1000 (số liệu y tế, như `drug_ingredient.strength_value`); cân nặng lưu gram.
 */
export const toMilli = (v: number | null): number | null => (v === null ? null : Math.round(v * 1000));
export const fromMilli = (v: number | null): number | null => (v === null ? null : v / 1000);

type DoseRuleRow = Pick<
  DrugDoseRule,
  | 'ageFromValue' | 'ageFromUnit' | 'ageToValue' | 'ageToUnit' | 'weightFromGram' | 'weightToGram' | 'kind' | 'doseLow' | 'doseHigh'
  | 'dosesPerDayMin' | 'dosesPerDayMax' | 'minIntervalHours' | 'maxPerDose' | 'maxPerDay'
>;
export type DoseRuleFields = Omit<DrugDoseRuleItem, 'id' | 'sortOrder' | 'label'>;

export function doseRuleFieldsOf(row: DoseRuleRow): DoseRuleFields {
  return {
    ageFrom: row.ageFromValue !== null && row.ageFromUnit !== null ? { value: row.ageFromValue, unit: row.ageFromUnit } : null,
    ageTo: row.ageToValue !== null && row.ageToUnit !== null ? { value: row.ageToValue, unit: row.ageToUnit } : null,
    weightFromKg: fromMilli(row.weightFromGram),
    weightToKg: fromMilli(row.weightToGram),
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

export function doseRuleColumnsOf(r: Omit<DrugDoseRuleInput, 'label'>): DoseRuleRow {
  return {
    ageFromValue: r.ageFrom?.value ?? null,
    ageFromUnit: r.ageFrom?.unit ?? null,
    ageToValue: r.ageTo?.value ?? null,
    ageToUnit: r.ageTo?.unit ?? null,
    weightFromGram: toMilli(r.weightFromKg),
    weightToGram: toMilli(r.weightToKg),
    kind: r.kind,
    doseLow: toMilli(r.doseLow),
    doseHigh: toMilli(r.doseHigh),
    dosesPerDayMin: r.dosesPerDayMin,
    dosesPerDayMax: r.dosesPerDayMax,
    minIntervalHours: r.minIntervalHours,
    maxPerDose: toMilli(r.maxPerDoseMg),
    maxPerDay: toMilli(r.maxPerDay),
  };
}
