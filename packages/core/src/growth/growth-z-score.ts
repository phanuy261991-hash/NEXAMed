import type { LmsTable } from './lms-table';

/**
 * Z-score, SD và phân vị theo phương pháp LMS của WHO (gói Nhi N2, docs/DECISIONS.md #332).
 * Z = ((X/M)^L − 1) / (L·S); L = 0 thì ln(X/M)/S. Hàm thuần, không phụ thuộc kiểu bảng.
 */
export interface Lms {
  l: number;
  m: number;
  s: number;
}

const EPS = 1e-9;

/** Tra LMS tại `key`, nội suy tuyến tính giữa hai dòng; null khi `key` nằm ngoài bảng. */
export function lookupLms(table: LmsTable, key: number): Lms | null {
  const rows = table.lms.length / 3;
  const pos = (key - table.start) / table.step;
  if (!Number.isFinite(pos) || pos < -EPS || pos > rows - 1 + EPS) return null;
  const clamped = Math.min(Math.max(pos, 0), rows - 1);
  const lo = Math.floor(clamped);
  const hi = Math.min(lo + 1, rows - 1);
  const f = clamped - lo;
  const at = (row: number, k: number) => table.lms[row * 3 + k] as number;
  return {
    l: at(lo, 0) + (at(hi, 0) - at(lo, 0)) * f,
    m: at(lo, 1) + (at(hi, 1) - at(lo, 1)) * f,
    s: at(lo, 2) + (at(hi, 2) - at(lo, 2)) * f,
  };
}

/** Giá trị X ứng với Z cho trước: M·(1 + L·S·Z)^(1/L) (L = 0: M·exp(S·Z)). */
export function valueAtZ({ l, m, s }: Lms, z: number): number {
  return Math.abs(l) < EPS ? m * Math.exp(s * z) : m * Math.pow(1 + l * s * z, 1 / l);
}

/** Z thô (chưa hiệu chỉnh) theo LMS. */
export function rawZScore({ l, m, s }: Lms, x: number): number {
  return Math.abs(l) < EPS ? Math.log(x / m) / s : (Math.pow(x / m, l) - 1) / (l * s);
}

/**
 * Z theo WHO. `tailCorrection = true` (cân nặng/tuổi, BMI/tuổi, cân nặng/chiều dài–cao) thì với |Z| > 3 dùng công thức hiệu chỉnh
 * theo khoảng cách SD3–SD2 vì phân phối lệch ở đuôi; chiều dài–cao/tuổi và vòng đầu/tuổi dùng Z thô.
 */
export function computeZScore(lms: Lms, x: number, tailCorrection: boolean): number | null {
  if (!(x > 0)) return null;
  const z = rawZScore(lms, x);
  if (!Number.isFinite(z)) return null;
  if (!tailCorrection || Math.abs(z) <= 3) return z;
  if (z > 3) {
    const sd3 = valueAtZ(lms, 3);
    const sd2 = valueAtZ(lms, 2);
    return 3 + (x - sd3) / (sd3 - sd2);
  }
  const sd3 = valueAtZ(lms, -3);
  const sd2 = valueAtZ(lms, -2);
  return -3 + (x - sd3) / (sd2 - sd3);
}

/** Hàm lỗi (Abramowitz–Stegun 7.1.26), sai số < 1,5e-7. */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-x * x));
}

/** Phân vị (0–100) của Z theo phân phối chuẩn. */
export function percentileFromZ(z: number): number {
  return 50 * (1 + erf(z / Math.SQRT2));
}
