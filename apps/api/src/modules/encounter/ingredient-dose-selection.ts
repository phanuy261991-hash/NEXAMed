import { chooseIngredientDoseRule, isIngredientDoseAge, joinIngredientNames, type DoseCheckPatient, type DoseControlDrugData, type DoseRulesData } from '@nexamed/core';
import type { PrescriptionDoseCheck } from '@nexamed/shared';

type IngredientNotes = Pick<PrescriptionDoseCheck, 'ingredientRules' | 'unchecked' | 'defaultRulesPending'>;

export interface IngredientDoseSelection extends IngredientNotes {
  /** Quy tắc hoạt chất đã chọn cho từng thuốc, cùng khuôn với quy tắc riêng để tính chung một chỗ. */
  byDrug: Record<string, DoseControlDrugData>;
  ingredientNameByDrugId: Record<string, string>;
}

/**
 * Chọn quy tắc liều trẻ em theo hoạt chất cho các dòng thuốc CHƯA có quy tắc riêng (docs/DECISIONS.md #366). Người từ 16 tuổi không áp.
 * Chưa kiểm được thì nói rõ vì sao, để bác sĩ không hiểu nhầm "không cảnh báo" là "liều đúng".
 */
export function selectIngredientDose(items: readonly { id: string; drugId: string | null }[], data: DoseRulesData, patient: DoseCheckPatient): IngredientDoseSelection {
  const selection: IngredientDoseSelection = { byDrug: {}, ingredientNameByDrugId: {}, ingredientRules: [], unchecked: [], defaultRulesPending: false };
  if (!isIngredientDoseAge(patient)) return selection;
  selection.defaultRulesPending = data.defaultRulesPending;

  for (const { id: itemId, drugId } of items) {
    const drug = drugId === null ? undefined : data.ingredientByDrug[drugId];
    if (drugId === null || !drug) continue;
    const choice = chooseIngredientDoseRule(drug.rules, patient);
    if (choice.kind === 'NONE') {
      // Chưa duyệt bộ mặc định thì câu nhắc duyệt đã nói thay cho mọi thuốc.
      if (!data.defaultRulesPending) {
        selection.unchecked.push({ itemId, drugId, message: `Chưa có quy tắc liều trẻ em cho ${joinIngredientNames(drug.ingredientNames)}. Không có cảnh báo không có nghĩa là liều đúng.` });
      }
      continue;
    }
    if (choice.kind === 'NEEDS_WEIGHT') {
      selection.byDrug[drugId] = { rules: [...choice.rules], mgPerDoseUnit: null, doseStep: drug.doseStep };
      continue;
    }
    const { rule } = choice;
    const names = joinIngredientNames(rule.names);
    if (rule.kind !== 'CONTRAINDICATED' && rule.mgPerDoseUnit === null) {
      selection.unchecked.push({ itemId, drugId, message: `Thuốc này chưa khai hàm lượng để tính liều nên chưa kiểm được theo quy tắc của hoạt chất ${names}.` });
      continue;
    }
    selection.byDrug[drugId] = { rules: [rule], mgPerDoseUnit: rule.mgPerDoseUnit, doseStep: drug.doseStep };
    selection.ingredientNameByDrugId[drugId] = rule.kind === 'CONTRAINDICATED' ? names : rule.basisName;
    selection.ingredientRules.push({ itemId, drugId, ruleId: rule.id, message: `Theo quy tắc ${rule.tier === 'DEFAULT' ? 'mặc định' : 'phòng khám'} của hoạt chất ${names}.` });
  }
  return selection;
}
