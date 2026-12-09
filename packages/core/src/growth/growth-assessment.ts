import type { GrowthBand, GrowthIndicator, GrowthTone } from '@nexamed/shared';

/**
 * Nhãn đánh giá theo ĐỊNH NGHĨA WHO (chủ dự án chốt 09/12/2026, docs/DECISIONS.md #332, `docs/product/pediatric-pack-plan.md` mục 3b).
 * Vòng đầu: WHO không đặt tên nhãn nên chỉ ghi mốc SD, không "đầu nhỏ/đầu to" để không chẩn đoán thay bác sĩ.
 * Nhãn chỉ để gợi ý đọc biểu đồ; kết luận thuộc về bác sĩ.
 */
export interface GrowthAssessment {
  label: string;
  tone: GrowthTone;
}

const NORMAL: GrowthAssessment = { label: 'Bình thường', tone: 'normal' };
const warn = (label: string): GrowthAssessment => ({ label, tone: 'warning' });
const danger = (label: string): GrowthAssessment => ({ label, tone: 'danger' });

export function assessGrowth(indicator: GrowthIndicator, band: GrowthBand, z: number): GrowthAssessment {
  switch (indicator) {
    case 'WEIGHT_FOR_AGE':
      if (z < -3) return danger('Nhẹ cân nặng');
      if (z < -2) return warn('Nhẹ cân');
      // WHO: cân nặng/tuổi cao chỉ là dấu hiệu cần xem thêm cân nặng/chiều dài hoặc BMI; không dùng để gán thừa cân từ 5 tuổi.
      if (band === '0-5' && z > 2) return warn('Cân nặng cao');
      return NORMAL;
    case 'LENGTH_HEIGHT_FOR_AGE':
      if (z < -3) return danger('Thấp còi nặng');
      if (z < -2) return warn('Thấp còi');
      if (band === '0-5' && z > 3) return warn('Rất cao');
      return NORMAL;
    case 'WEIGHT_FOR_LENGTH_HEIGHT':
    case 'BMI_FOR_AGE':
      if (z < -3) return danger('Gầy còm nặng');
      if (z < -2) return warn('Gầy còm');
      if (band === '0-5') {
        if (z > 3) return danger('Béo phì');
        if (z > 2) return warn('Thừa cân');
        if (z > 1) return warn('Nguy cơ thừa cân');
      } else {
        if (z > 2) return danger('Béo phì');
        if (z > 1) return warn('Thừa cân');
      }
      return NORMAL;
    case 'HEAD_CIRCUMFERENCE_FOR_AGE':
      if (z < -3) return danger('Dưới −3 SD');
      if (z < -2) return warn('Dưới −2 SD');
      if (z > 3) return danger('Trên +3 SD');
      if (z > 2) return warn('Trên +2 SD');
      return NORMAL;
  }
}

/** Giới hạn Z của WHO để coi một số đo là "không thể xảy ra" (nhập nhầm đơn vị…): chỉ cảnh báo kiểm tra lại, không chặn lưu. */
const IMPLAUSIBLE_Z: Record<GrowthIndicator, readonly [number, number]> = {
  WEIGHT_FOR_AGE: [-6, 5],
  LENGTH_HEIGHT_FOR_AGE: [-6, 6],
  HEAD_CIRCUMFERENCE_FOR_AGE: [-5, 5],
  BMI_FOR_AGE: [-5, 5],
  WEIGHT_FOR_LENGTH_HEIGHT: [-5, 5],
};

export function isImplausibleZ(indicator: GrowthIndicator, z: number): boolean {
  const [low, high] = IMPLAUSIBLE_Z[indicator];
  return z < low || z > high;
}
