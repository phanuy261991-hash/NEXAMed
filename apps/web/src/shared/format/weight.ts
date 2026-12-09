/**
 * Cân nặng hiển thị (kg) từ gram: bước nhập 100 g (Đa khoa) làm tròn kg như trước; bước nhỏ hơn (Nhi, 10 g) hiện tối đa 2 số lẻ kiểu Việt ("8,45").
 * `stepGram` là `weightStepGram` của khả năng chuyên khoa (`features/branch/specialty-capabilities.ts`).
 */
export function formatWeightKg(weightGram: number | null | undefined, stepGram: number): string | number | null {
  if (weightGram == null) return null;
  if (stepGram >= 100) return Math.round(weightGram / 1000);
  return String(Math.round(weightGram / 10) / 100).replace('.', ',');
}
