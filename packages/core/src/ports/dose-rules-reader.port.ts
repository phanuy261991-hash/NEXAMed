import type { DoseRule } from '../prescription/dose-check';
import type { IngredientDoseRule } from '../prescription/ingredient-dose';

/** Dữ liệu kiểm soát liều của MỘT thuốc có quy tắc riêng (docs/DECISIONS.md #334): các dòng quy tắc phòng khám đã nhập + hàm lượng + bước liều. */
export interface DoseControlDrugData {
  rules: DoseRule[];
  /** mg hoạt chất trong MỘT đơn vị liều (1 viên, 1 mL...); `null` = thuốc chưa khai hàm lượng (chỉ kiểm tuổi). */
  mgPerDoseUnit: number | null;
  /** Bước liều nhỏ nhất của thuốc (mặc định ¼). */
  doseStep: number;
}

/** Quy tắc liều trẻ em theo hoạt chất khớp một thuốc (#366), kèm mg của hoạt chất tính liều trong một đơn vị liều; `null` là chưa đủ căn cứ để đổi. */
export type DrugIngredientDoseRule = IngredientDoseRule & { mgPerDoseUnit: number | null };

/** Thuốc CHƯA có quy tắc riêng: kiểm theo hoạt chất cho trẻ dưới 16 tuổi. */
export interface IngredientDoseDrugData {
  /** Tên các hoạt chất của thuốc. */
  ingredientNames: string[];
  rules: DrugIngredientDoseRule[];
  doseStep: number;
}

export interface DoseRulesData {
  /** Thuốc có ít nhất một dòng quy tắc riêng; các thuốc này không dùng quy tắc của hoạt chất. */
  byDrug: Record<string, DoseControlDrugData>;
  /** Thuốc còn lại có khai hoạt chất. */
  ingredientByDrug: Record<string, IngredientDoseDrugData>;
  /** Phòng khám có ít nhất một quy tắc liều trẻ em đang áp dụng. */
  hasIngredientRules: boolean;
  /** Có bộ mặc định nhưng phòng khám chưa duyệt dòng nào. */
  defaultRulesPending: boolean;
}

export const NO_DOSE_RULES: DoseRulesData = { byDrug: {}, ingredientByDrug: {}, hasIngredientRules: false, defaultRulesPending: false };

/**
 * `encounter` KHÔNG import module `drug`, đọc qua port này (cùng khuôn `StockAvailabilityPort`); adapter thật tự mở transaction riêng
 * nên PHẢI gọi TRƯỚC khi mở transaction chính (CLAUDE.md, #264).
 */
export interface DoseRulesReaderPort {
  /** Dữ liệu chung cả công ty, không theo chi nhánh. */
  getForDrugs(tenantId: string, drugIds: string[]): Promise<DoseRulesData>;
}

export const DOSE_RULES_READER_PORT = Symbol('DOSE_RULES_READER_PORT');
