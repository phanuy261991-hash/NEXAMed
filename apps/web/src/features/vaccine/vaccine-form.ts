/** Hằng dùng chung của các hộp/khối nhập liệu vắc-xin. Giới hạn độ dài khớp `packages/shared/src/vaccine.ts` (web không import giá trị từ shared). */
export const VACCINE_NAME_MAX = 200;
export const VACCINE_DISEASE_MAX = 300;
export const VACCINE_NOTE_MAX = 200;
/** Dặn dò sau tiêm riêng của vắc-xin (#341 lát 4c) — in dưới đoạn chung trên phiếu xác nhận sau tiêm. */
export const VACCINE_ADVICE_MAX = 2000;

/** Liên thông tiêm chủng quốc gia (#353). */
export const VACCINE_INTEROP_NAME_MAX = 150;
export const VACCINE_INTEROP_ANTIGEN_MAX = 255;

export const vaccineInputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-500';

/** "3 mũi", "3 + 1 nhắc lại", "Chưa có lịch" — cùng cách ghi với `formatVaccineDoseCount` của máy chủ. */
export function formatDoseCount(primary: number, booster: number): string {
  if (primary + booster === 0) return 'Chưa có lịch';
  if (booster === 0) return `${primary} mũi`;
  return primary === 0 ? `${booster} nhắc lại` : `${primary} + ${booster} nhắc lại`;
}
