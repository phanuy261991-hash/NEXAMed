import type { PrescriptionInfoConfig, PrescriptionPrintInfo } from '@nexamed/shared';

/**
 * Khớp `DEFAULT_PRESCRIPTION_INFO_CONFIG` của `@nexamed/shared` (web chỉ import được KIỂU từ shared, #032; `prescription-print-fields.spec.ts` kiểm hai bản không lệch).
 * Máy chủ luôn điền khối này cho bản mẫu Đơn thuốc; hằng này chỉ dùng khi bản mẫu chưa nạp xong lúc in.
 */
export const ALL_ON_PRESCRIPTION_INFO: PrescriptionInfoConfig = {
  showPatientCode: true,
  showWeight: true,
  showCourse: true,
  showReceiverBox: true,
  showPurchaseAdvice: true,
  purchaseWithinDays: 5,
};

/** Trẻ DƯỚI 72 tháng tuổi phải ghi tháng tuổi, cân nặng và người đưa trẻ đến khám (Thông tư 26/2025/TT-BYT, Điều 6). */
export const CHILD_AGE_LIMIT_MONTHS = 72;

/** Một ô thông tin: có giá trị, hoặc dòng chấm để viết tay, hoặc ẩn hẳn. */
export type PrintField = { mode: 'value'; value: string } | { mode: 'dots' } | { mode: 'hidden' };

export interface PrescriptionPrintFields {
  patientCode: PrintField;
  nationalId: PrintField;
  phone: PrintField;
  weight: PrintField;
  address: PrintField;
  /** "34 tháng" — chỉ trẻ dưới 72 tháng. */
  ageText: string | null;
  /** `null` = không in dòng người đưa trẻ; `name` rỗng → in dòng chấm. */
  escort: { name: string | null; relationship: string | null } | null;
  /** "Đợt từ ngày … đến hết ngày …" — chỉ đơn N. */
  course: boolean;
  /** Số lượng viết bằng chữ — chỉ đơn N. */
  quantityInWords: boolean;
  /** Dòng số giấy tờ của người nhận thuốc — đơn N và H. */
  receiver: boolean;
  /** Số ngày trong câu khuyến cáo mua thuốc; `null` = không in. Đơn N mua theo từng đợt nên không in câu này. */
  purchaseWithinDays: number | null;
}

const valueOr = (value: string | null | undefined, missing: 'dots' | 'hidden'): PrintField => (value && value.trim() !== '' ? { mode: 'value', value: value.trim() } : { mode: missing });

/** "54 kg", "56,5 kg" — gram → kg, dấu phẩy thập phân kiểu Việt. */
export function formatWeightKg(weightGram: number): string {
  const kg = Math.round(weightGram / 10) / 100;
  return `${String(kg).replace('.', ',')} kg`;
}

/**
 * Quyết định MỤC NÀO in trên đơn thuốc theo mẫu Phụ lục I–III Thông tư 26/2025/TT-BYT (docs/DECISIONS.md #242, #356). Thuần — nhận cấu hình bản mẫu, loại đơn (`null` = đơn không tách
 * loại) và thông tin bệnh nhân (`null` = chưa nạp/không lấy được) rồi trả từng ô ở dạng "có giá trị / dòng chấm / ẩn". Mục bắt buộc không phụ thuộc cấu hình.
 */
export function resolvePrescriptionPrintFields(args: {
  config: PrescriptionInfoConfig;
  kind: 'C' | 'N' | 'H' | 'Y' | null;
  printInfo: PrescriptionPrintInfo | null;
  /** Địa chỉ đã ghép thành dòng chữ (cần danh mục tỉnh/phường nên ghép ở nơi gọi). */
  addressLine: string;
}): PrescriptionPrintFields {
  const { config, kind, printInfo, addressLine } = args;
  const child = printInfo !== null && printInfo.ageMonths < CHILD_AGE_LIMIT_MONTHS;
  const weight = printInfo?.weightGram ? formatWeightKg(printInfo.weightGram) : null;
  return {
    patientCode: config.showPatientCode ? valueOr(printInfo?.patientCode, 'hidden') : { mode: 'hidden' },
    nationalId: valueOr(printInfo?.nationalId, 'hidden'),
    phone: valueOr(printInfo?.phone, 'dots'),
    weight: child ? valueOr(weight, 'dots') : config.showWeight ? valueOr(weight, 'hidden') : { mode: 'hidden' },
    address: valueOr(addressLine, 'dots'),
    ageText: child ? `${printInfo.ageMonths} tháng` : null,
    escort: child ? { name: printInfo.guardian?.fullName ?? null, relationship: printInfo.guardian?.relationship ?? null } : null,
    course: config.showCourse && kind === 'N',
    quantityInWords: kind === 'N',
    receiver: config.showReceiverBox && (kind === 'N' || kind === 'H'),
    purchaseWithinDays: config.showPurchaseAdvice && kind !== 'N' ? config.purchaseWithinDays : null,
  };
}
