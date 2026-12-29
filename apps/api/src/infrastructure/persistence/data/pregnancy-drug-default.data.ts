/**
 * Bộ quy tắc mặc định "Thuốc cho thai phụ và người cho con bú" (docs/DECISIONS.md #364). Mỗi dòng phải có nguồn tra được thật (Dược thư Quốc gia Việt Nam, nhãn thuốc FDA, WHO),
 * câu chữ tự viết, không chép nguyên văn. CHƯA có dữ liệu: để trống tới khi từng dòng được tra và đối chiếu, không điền theo trí nhớ.
 */
export interface PregnancyDrugSeed {
  /** Mã ổn định của dòng, không đổi giữa các bản. */
  readonly ref: string;
  readonly label: string;
  readonly names: readonly string[];
  readonly trimester1: 'CONTRAINDICATED' | 'CAUTION' | null;
  readonly trimester2: 'CONTRAINDICATED' | 'CAUTION' | null;
  readonly trimester3: 'CONTRAINDICATED' | 'CAUTION' | null;
  readonly breastfeeding: 'CONTRAINDICATED' | 'CAUTION' | null;
  readonly reason: string;
  readonly alternative: string | null;
  readonly source: string;
}

/** Số bản, hiện cho phòng khám lúc duyệt. Đổi nội dung bất kỳ dòng nào thì tăng số bản. */
export const PREGNANCY_DRUG_DEFAULT_VERSION = 'Bản 1, 01/2027';

export const PREGNANCY_DRUG_DEFAULT_SEED: readonly PregnancyDrugSeed[] = [];
