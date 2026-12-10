import type { DoseRule } from '../prescription/dose-check';

/**
 * Dữ liệu kiểm soát liều của MỘT thuốc (docs/DECISIONS.md #334): các dòng quy tắc phòng khám đã nhập + hàm lượng + bước liều.
 * `encounter` KHÔNG import module `drug` — đọc qua port này (cùng khuôn `StockAvailabilityPort`); adapter thật tự mở transaction riêng
 * nên PHẢI gọi TRƯỚC khi mở transaction chính (CLAUDE.md, #264).
 */
export interface DoseControlDrugData {
  rules: DoseRule[];
  /** mg hoạt chất trong MỘT đơn vị liều (1 viên, 1 mL...); `null` = thuốc chưa khai hàm lượng (chỉ kiểm tuổi). */
  mgPerDoseUnit: number | null;
  /** Bước liều nhỏ nhất của thuốc (mặc định ¼). */
  doseStep: number;
}

export interface DoseRulesReaderPort {
  /** Chỉ trả những thuốc CÓ ít nhất một dòng quy tắc (thuốc không có quy tắc không bị kiểm). Dữ liệu chung cả công ty, không theo chi nhánh. */
  getForDrugs(tenantId: string, drugIds: string[]): Promise<Record<string, DoseControlDrugData>>;
}

export const DOSE_RULES_READER_PORT = Symbol('DOSE_RULES_READER_PORT');
