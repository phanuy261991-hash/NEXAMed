import { z } from 'zod';

/**
 * "Quản lý mẫu in" (docs/DECISIONS.md #211, mockup chủ dự án duyệt 01/10/2026). Mỗi LOẠI CHỨNG TỪ có
 * nhiều BẢN MẪU theo khổ giấy (A4/A5/A5 ngang/K80), 1 bản là mặc định (dùng khi bấm In). Mỗi bản chỉ
 * cấu hình trong khuôn có sẵn (khổ giấy + lề, đầu trang, tiêu đề, cuối trang/chữ ký, số liên) — KHÔNG phải
 * trình soạn thảo tự do. Chưa lưu gì thì dùng mặc định dựng sẵn ở đây (`buildDefaultPrintTemplateConfig`),
 * nên phòng khám mới cài in được ngay, không phải thiết lập.
 *
 * Đặt ở `packages/shared` (không phải `core`): `apps/web` bị ESLint chặn import `@nexamed/core` (#073) mà
 * CẦN danh mục chứng từ, kích thước giấy và hàm dựng mặc định để vẽ khung in/xem trước.
 */
export const printDocumentTypeSchema = z.enum([
  'PRESCRIPTION',
  'MEDICAL_RECORD',
  'CLINICAL_ORDER',
  'LAB_RESULT',
  'IMAGING_RESULT',
  'INVOICE',
  'INVOICE_COMBINED',
  'WALLET_TOPUP_RECEIPT',
  'CASHIER_SHIFT_RECEIPT',
  'CASH_VOUCHER',
  'STOCK_RECEIPT',
  'STOCK_ISSUE',
  'STOCK_COUNT',
  'STOCK_TRANSFER',
  'STOCK_REQUEST',
  'PURCHASE_ORDER',
  'SPECIMEN_LABEL',
  // Nhãn dán bì thuốc in từ màn Phát thuốc (docs/DECISIONS.md #267) — khổ tem LABEL_70X40 / LABEL_60X40 / LABEL_50X30.
  'MEDICINE_LABEL',
  // Phiếu hướng dẫn dùng thuốc chữ lớn cho người nhà (docs/DECISIONS.md #351), in ở màn khám và quầy phát thuốc.
  'MEDICATION_GUIDE',
  // Ba mẫu giấy của hồ sơ phá thai (docs/DECISIONS.md #367); câu chữ sửa được ở khối `notice`.
  'ABORTION_CONSENT',
  'ABORTION_GUARDIAN_CONSENT',
  'ABORTION_HOME_GUIDE',
  // Giấy cam kết và phiếu thủ thuật (docs/DECISIONS.md #368).
  'PROCEDURE_CONSENT',
  'PROCEDURE_RECORD',
  // Bản in DÙNG CHUNG của mọi báo cáo (docs/DECISIONS.md #287) — tiêu đề từng báo cáo do nơi in truyền vào; khổ A4.
  'REPORT',
]);
export type PrintDocumentType = z.infer<typeof printDocumentTypeSchema>;

export const printPaperSizeSchema = z.enum(['A4', 'A5', 'A5_LANDSCAPE', 'K80', 'LABEL_35X22', 'LABEL_50X30', 'LABEL_70X40', 'LABEL_60X40']);
export type PrintPaperSize = z.infer<typeof printPaperSizeSchema>;

/** `heightMm = null` — giấy cuộn (K80), chiều dài theo nội dung. */
export const PRINT_PAPER_SPECS: Record<PrintPaperSize, { label: string; widthMm: number; heightMm: number | null; description: string }> = {
  A4: { label: 'A4 — đứng', widthMm: 210, heightMm: 297, description: '210 × 297 mm' },
  A5: { label: 'A5 — đứng', widthMm: 148, heightMm: 210, description: '148 × 210 mm' },
  A5_LANDSCAPE: { label: 'A5 — ngang', widthMm: 210, heightMm: 148, description: '210 × 148 mm' },
  K80: { label: 'K80 — máy in nhiệt', widthMm: 80, heightMm: null, description: '80 mm, giấy cuộn' },
  // Tem ống nghiệm (docs/DECISIONS.md #220) — chỉ chứng từ SPECIMEN_LABEL.
  LABEL_35X22: { label: '35 × 22 mm', widthMm: 35, heightMm: 22, description: 'Tem ống nghiệm nhỏ' },
  LABEL_50X30: { label: '50 × 30 mm', widthMm: 50, heightMm: 30, description: 'Tem lớn, đủ chỗ thêm thông tin' },
  // Nhãn dán bì thuốc (docs/DECISIONS.md #267) — chỉ chứng từ MEDICINE_LABEL (50 × 30 dùng chung với tem ống nghiệm).
  LABEL_70X40: { label: '70 × 40 mm', widthMm: 70, heightMm: 40, description: 'Tem nhãn thuốc, mặc định' },
  LABEL_60X40: { label: '60 × 40 mm', widthMm: 60, heightMm: 40, description: 'Tem nhãn thuốc, nhỏ hơn' },
};

export const PRINT_DOCUMENT_GROUPS = ['Khám bệnh', 'Thu ngân', 'Sổ quỹ', 'Kho', 'Báo cáo'] as const;
export type PrintDocumentGroup = (typeof PRINT_DOCUMENT_GROUPS)[number];

const PAPERS_A: PrintPaperSize[] = ['A4', 'A5', 'A5_LANDSCAPE'];
const PAPERS_MONEY: PrintPaperSize[] = ['A4', 'A5', 'A5_LANDSCAPE', 'K80'];
const PAPERS_LABEL: PrintPaperSize[] = ['LABEL_35X22', 'LABEL_50X30'];
const PAPERS_MEDICINE_LABEL: PrintPaperSize[] = ['LABEL_70X40', 'LABEL_60X40', 'LABEL_50X30'];

/** Khổ tem (không phải khổ giấy văn bản): không có đầu trang/tiêu đề/chữ ký. Tem ống nghiệm có bộ tuỳ chọn riêng `config.label`, nhãn thuốc có `config.medicineLabel`. */
export function isLabelPaper(paperSize: PrintPaperSize): boolean {
  return paperSize === 'LABEL_35X22' || paperSize === 'LABEL_50X30' || paperSize === 'LABEL_70X40' || paperSize === 'LABEL_60X40';
}

/**
 * K80 chỉ mở cho 4 chứng từ TIỀN (chốt 01/10/2026): đơn thuốc cần ô ký bác
 * sĩ, phiếu kho nhiều cột — ép xuống 72mm không đọc được.
 */
/**
 * Khối "Khuyến cáo / lưu ý" in ngay sau thân chứng từ — chỉ chứng từ khai `notice` mới có (hiện: Kết quả xét nghiệm). Bật/tắt và sửa nội dung ở "Quản lý mẫu in";
 * chưa sửa thì dùng nội dung mặc định này. Mỗi dòng của `text` là một dòng in (người dùng tự gõ "- " nếu muốn gạch đầu dòng).
 */
export interface PrintNoticeDefaults {
  title: string;
  defaultText: string;
}

const LAB_RESULT_NOTICE: PrintNoticeDefaults = {
  title: 'Khuyến cáo khách hàng',
  defaultText: [
    '- Kết quả phụ thuộc vào mẫu xét nghiệm được thu thập và chất lượng của mẫu.',
    '- Xét nghiệm là công cụ giúp chẩn đoán, cần tương quan với lâm sàng bởi bác sĩ chỉ định.',
    '- Mẫu lặp lại được chấp nhận theo yêu cầu của bác sĩ chỉ định trong vòng 24 giờ sau khi trả kết quả.',
    '- Kết quả có thể khác nhau giữa các phòng xét nghiệm khác nhau.',
  ].join('\n'),
};

/** Câu chữ soạn sẵn theo Quyết định 1359/QĐ-BYT; mỗi dòng một điều, bản in tự đánh số. Cần bác sĩ, pháp lý của phòng khám đọc trước khi dùng. */
const ABORTION_CONSENT_NOTICE: PrintNoticeDefaults = {
  title: 'Tôi xin cam kết',
  defaultText: [
    'Tôi tự nguyện phá thai, không bị ai ép buộc.',
    'Tôi không phá thai vì lựa chọn giới tính của thai.',
    'Tôi đã được tư vấn về việc tiếp tục mang thai, các phương pháp phá thai, hiệu quả, rủi ro và tai biến có thể xảy ra.',
    'Tôi hiểu nếu dùng thuốc không thành công thì phải làm thủ thuật.',
    'Tôi sẽ khám lại đúng hẹn và quay lại ngay khi có dấu hiệu bất thường đã được dặn.',
  ].join('\n'),
};
const ABORTION_GUARDIAN_CONSENT_NOTICE: PrintNoticeDefaults = {
  title: 'Tôi xin cam kết',
  defaultText: [
    'Tôi và người bệnh đã được tư vấn về phương pháp, rủi ro và tai biến có thể xảy ra.',
    'Tôi đồng ý để người bệnh phá thai theo nguyện vọng của người bệnh, không ép buộc và không vì lựa chọn giới tính của thai.',
    'Tôi đi cùng người bệnh từ lúc tư vấn, thăm khám đến khi kết thúc quá trình phá thai.',
    'Tôi sẽ đưa người bệnh khám lại đúng hẹn và quay lại ngay khi có dấu hiệu bất thường.',
  ].join('\n'),
};
const ABORTION_HOME_GUIDE_NOTICE: PrintNoticeDefaults = {
  title: 'Quay lại phòng khám ngay khi',
  defaultText: [
    'Sốt trên 38°C kéo dài hơn 24 giờ.',
    'Đau bụng dữ dội, uống thuốc giảm đau không đỡ.',
    'Ra máu thấm đẫm 2 băng vệ sinh dày mỗi giờ, trong 2 giờ liền.',
    'Dịch âm đạo có mùi hôi.',
  ].join('\n'),
};

const PROCEDURE_CONSENT_NOTICE: PrintNoticeDefaults = {
  title: 'Tôi xin cam kết',
  defaultText: [
    'Tôi đã được giải thích về thủ thuật, lợi ích, nguy cơ và các lựa chọn khác.',
    'Tôi đã khai đúng tình trạng sức khoẻ, thuốc đang dùng và khả năng đang mang thai.',
    'Tôi tự nguyện đồng ý làm thủ thuật và có thể đổi ý trước khi bắt đầu.',
    'Tôi sẽ khám lại đúng hẹn và quay lại ngay khi có dấu hiệu bất thường.',
  ].join('\n'),
};

export const PRINT_DOCUMENT_TYPE_REGISTRY: Record<
  PrintDocumentType,
  { label: string; group: PrintDocumentGroup; allowedPapers: PrintPaperSize[]; defaultPaper: PrintPaperSize; defaultTitle: string; notice?: PrintNoticeDefaults }
> = {
  PRESCRIPTION: { label: 'Đơn thuốc', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Đơn thuốc' },
  MEDICAL_RECORD: { label: 'Bệnh án', group: 'Khám bệnh', allowedPapers: ['A4'], defaultPaper: 'A4', defaultTitle: 'Bệnh án ngoại trú' },
  CLINICAL_ORDER: { label: 'Phiếu chỉ định cận lâm sàng', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu chỉ định cận lâm sàng' },
  LAB_RESULT: { label: 'Kết quả xét nghiệm', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Kết quả xét nghiệm', notice: LAB_RESULT_NOTICE },
  IMAGING_RESULT: { label: 'Kết quả CĐHA & Thăm dò chức năng', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Kết quả chẩn đoán hình ảnh' },
  INVOICE: { label: 'Phiếu thu', group: 'Thu ngân', allowedPapers: PAPERS_MONEY, defaultPaper: 'A5', defaultTitle: 'Phiếu thu' },
  INVOICE_COMBINED: { label: 'Phiếu thu tổng hợp', group: 'Thu ngân', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu thu tổng hợp' },
  WALLET_TOPUP_RECEIPT: { label: 'Phiếu nạp ví', group: 'Thu ngân', allowedPapers: PAPERS_MONEY, defaultPaper: 'A5', defaultTitle: 'Phiếu thu tạm ứng' },
  CASHIER_SHIFT_RECEIPT: { label: 'Phiếu chốt ca', group: 'Thu ngân', allowedPapers: PAPERS_MONEY, defaultPaper: 'A4', defaultTitle: 'Phiếu bàn giao ca' },
  CASH_VOUCHER: { label: 'Phiếu thu / chi tiền mặt', group: 'Sổ quỹ', allowedPapers: PAPERS_MONEY, defaultPaper: 'A5', defaultTitle: '' },
  STOCK_RECEIPT: { label: 'Phiếu nhập kho', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu nhập kho' },
  STOCK_ISSUE: { label: 'Phiếu xuất kho', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu xuất kho' },
  STOCK_COUNT: { label: 'Phiếu kiểm kê', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu kiểm kê' },
  STOCK_TRANSFER: { label: 'Phiếu điều chuyển kho', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu điều chuyển kho' },
  STOCK_REQUEST: { label: 'Phiếu yêu cầu cấp hàng', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu yêu cầu cấp hàng' },
  PURCHASE_ORDER: { label: 'Đơn đặt hàng NCC', group: 'Kho', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Đơn đặt hàng nhà cung cấp' },
  SPECIMEN_LABEL: { label: 'Tem mẫu xét nghiệm', group: 'Khám bệnh', allowedPapers: PAPERS_LABEL, defaultPaper: 'LABEL_35X22', defaultTitle: '' },
  MEDICATION_GUIDE: { label: 'Phiếu hướng dẫn dùng thuốc', group: 'Khám bệnh', allowedPapers: ['A5', 'A4'], defaultPaper: 'A5', defaultTitle: 'Hướng dẫn dùng thuốc' },
  ABORTION_CONSENT: { label: 'Giấy cam kết tự nguyện', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Giấy cam kết tự nguyện phá thai', notice: ABORTION_CONSENT_NOTICE },
  ABORTION_GUARDIAN_CONSENT: { label: 'Đơn cam kết của người giám hộ', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Đơn cam kết của cha, mẹ hoặc người giám hộ', notice: ABORTION_GUARDIAN_CONSENT_NOTICE },
  ABORTION_HOME_GUIDE: { label: 'Hướng dẫn tự theo dõi tại nhà', group: 'Khám bệnh', allowedPapers: ['A4', 'A5'], defaultPaper: 'A4', defaultTitle: 'Hướng dẫn tự theo dõi tại nhà', notice: ABORTION_HOME_GUIDE_NOTICE },
  PROCEDURE_CONSENT: { label: 'Giấy cam kết làm thủ thuật', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Giấy cam kết đồng ý làm thủ thuật', notice: PROCEDURE_CONSENT_NOTICE },
  PROCEDURE_RECORD: { label: 'Phiếu thủ thuật', group: 'Khám bệnh', allowedPapers: PAPERS_A, defaultPaper: 'A4', defaultTitle: 'Phiếu thủ thuật' },
  MEDICINE_LABEL: { label: 'Nhãn thuốc', group: 'Kho', allowedPapers: PAPERS_MEDICINE_LABEL, defaultPaper: 'LABEL_70X40', defaultTitle: '' },
  REPORT: { label: 'Báo cáo', group: 'Báo cáo', allowedPapers: ['A4'], defaultPaper: 'A4', defaultTitle: 'Báo cáo' },
};

/** Chứng từ TIỀN — "Thiết lập nhanh" preset "A5 cho phiếu thu" áp A5 cho nhóm này, phần còn lại giữ A4. */
export const PRINT_MONEY_DOCUMENT_TYPES: PrintDocumentType[] = ['INVOICE', 'WALLET_TOPUP_RECEIPT', 'CASHIER_SHIFT_RECEIPT', 'CASH_VOUCHER'];

const marginMm = z.number().int().min(0).max(40);

/**
 * Mục TUỲ CHỌN trên đơn thuốc in (docs/DECISIONS.md #242, #356). Nơi cư trú, số giấy tờ, thông tin trẻ dưới 72 tháng, đường dùng, số lượng hai chữ số, số lượng bằng chữ, số điện thoại
 * là mục bắt buộc của Thông tư 26/2025/TT-BYT nên luôn in, không có công tắc; công tắc cũ còn trong bản mẫu đã lưu bị bỏ khi đọc.
 */
export const prescriptionInfoConfigSchema = z.object({
  showPatientCode: z.boolean(),
  /** Cân nặng người từ 72 tháng tuổi trở lên; trẻ nhỏ hơn luôn in. */
  showWeight: z.boolean(),
  /** Đợt "từ ngày … đến hết ngày …" — chỉ đơn "N". */
  showCourse: z.boolean(),
  /** Dòng số giấy tờ của người nhận thuốc — đơn "N" và "H". */
  showReceiverBox: z.boolean(),
  /** "Nên mua thuốc trong 05 ngày kể từ ngày kê đơn." Bản mẫu lưu trước đó chưa có hai trường này = bật, 5 ngày. */
  showPurchaseAdvice: z.boolean().default(true),
  purchaseWithinDays: z.number().int().min(1).max(5).default(5),
});
export type PrescriptionInfoConfig = z.infer<typeof prescriptionInfoConfigSchema>;

export const DEFAULT_PRESCRIPTION_INFO_CONFIG: PrescriptionInfoConfig = {
  showPatientCode: true,
  showWeight: true,
  showCourse: true,
  showReceiverBox: true,
  showPurchaseAdvice: true,
  purchaseWithinDays: 5,
};

/**
 * Dòng "Số thẻ BHYT" trên chứng từ in (S2-04, docs/DECISIONS.md #243, mockup đã chốt 21/10/2026): MỖI loại chứng từ (đơn thuốc, phiếu thu, bệnh án PDF) có ô tích riêng, mặc định TẮT.
 * Dữ liệu lấy từ thẻ đã chụp vào lượt khám (số thẻ hiện rõ). `whenSelfPay`: lượt khám tự chi trả thì ẩn cả dòng (`hide`) hoặc in "Tự chi trả" (`selfPay`).
 * Chỉ có tác dụng khi công tắc "Áp dụng BHYT" của phòng khám đang BẬT.
 */
export const insurancePrintConfigSchema = z.object({ show: z.boolean(), whenSelfPay: z.enum(['hide', 'selfPay']) });
export type InsurancePrintConfig = z.infer<typeof insurancePrintConfigSchema>;
export const DEFAULT_INSURANCE_PRINT_CONFIG: InsurancePrintConfig = { show: false, whenSelfPay: 'hide' };
/** Chứng từ có dòng "Số thẻ BHYT" (S2-04). */
export const INSURANCE_PRINT_DOCUMENT_TYPES: PrintDocumentType[] = ['PRESCRIPTION', 'INVOICE', 'MEDICAL_RECORD'];

/**
 * Bộ hồ sơ khi "In bộ hồ sơ" MỘT lượt khám (bản mẫu `MEDICAL_RECORD`, mockup đã duyệt 31/10/2026, docs/DECISIONS.md #272): tờ bệnh án MS 15/BV-01 và "Tổng kết bệnh án" LUÔN in;
 * phòng khám chọn có kèm các phiếu kết quả cận lâm sàng / đơn thuốc không. Mặc định BẬT hết (giữ hành vi trước đó). Áp cho cả "Xuất toàn bộ bệnh án" (#354).
 */
// `includeDeclined` (#280) là trường MỚI nên để TUỲ CHỌN: cấu hình bản mẫu đã lưu của các phòng khám hiện có không có nó và vẫn phải đọc được (thiếu = bật), không cần migration.
export const recordBundleConfigSchema = z.object({ includeParaclinical: z.boolean(), includePrescriptions: z.boolean(), includeDeclined: z.boolean().optional() });
export type RecordBundleConfig = z.infer<typeof recordBundleConfigSchema>;
export const DEFAULT_RECORD_BUNDLE_CONFIG: RecordBundleConfig = { includeParaclinical: true, includePrescriptions: true, includeDeclined: true };
/** Chứng từ có khối "Bộ hồ sơ của mỗi lượt khám". */
export const RECORD_BUNDLE_DOCUMENT_TYPES: PrintDocumentType[] = ['MEDICAL_RECORD'];

/**
 * Phần phòng khám khai cho hai trang mẫu MS 15/BV-01 (docs/DECISIONS.md #348): tên Sở Y tế và vai trò người ký. Mẫu gốc ghi "Giám đốc bệnh viện"; phòng khám
 * không có giám đốc bệnh viện thì đổi vai trò, hoặc để trống để không in ô ký bên trái. Tên người ký bên phải luôn là bác sĩ của lượt khám.
 */
export const recordFormConfigSchema = z.object({
  healthDepartment: z.string().max(60),
  leftSignerRole: z.string().max(60),
  leftSignerName: z.string().max(80),
  rightSignerRole: z.string().max(60),
});
export type RecordFormConfig = z.infer<typeof recordFormConfigSchema>;
/** Khớp `DEFAULT_MEDICAL_RECORD_FORM_OPTIONS` của `@nexamed/core` (test ở API giữ hai bên bằng nhau). */
export const DEFAULT_RECORD_FORM_CONFIG: RecordFormConfig = { healthDepartment: '', leftSignerRole: 'Giám đốc bệnh viện', leftSignerName: '', rightSignerRole: 'Bác sỹ khám bệnh' };

/**
 * Trường TUỲ CHỌN trên nhãn dán bì thuốc (docs/DECISIONS.md #267, mockup đã chốt 28/10/2026). Họ tên – năm sinh, tên thuốc (hàm lượng) + số lượng, câu dặn LUÔN in nên không có công tắc.
 * Mặc định cả ba TẮT: nhãn giữ đúng 3 khối như nhãn phòng khám đang dùng.
 */
export const medicineLabelConfigSchema = z.object({ showClinic: z.boolean(), showDate: z.boolean(), showLot: z.boolean() });
export type MedicineLabelConfig = z.infer<typeof medicineLabelConfigSchema>;
export const DEFAULT_MEDICINE_LABEL_CONFIG: MedicineLabelConfig = { showClinic: false, showDate: false, showLot: false };

/**
 * Nội dung "Phiếu hướng dẫn dùng thuốc" (docs/DECISIONS.md #351). Tên, tuổi, thuốc, liều, số ngày và cách dùng luôn in nên không có công tắc.
 * `dangerSigns` do phòng khám tự soạn; để trống thì không in mục đó (phần mềm không đưa sẵn nội dung y khoa).
 */
export const medicationGuideConfigSchema = z.object({
  showWeight: z.boolean(),
  showAdvice: z.boolean(),
  showFollowUp: z.boolean(),
  showDoctor: z.boolean(),
  showDangerSigns: z.boolean(),
  dangerSigns: z.string().max(600),
});
export type MedicationGuideConfig = z.infer<typeof medicationGuideConfigSchema>;
export const DEFAULT_MEDICATION_GUIDE_CONFIG: MedicationGuideConfig = { showWeight: true, showAdvice: true, showFollowUp: true, showDoctor: true, showDangerSigns: true, dangerSigns: '' };

export const printTemplateConfigSchema = z.object({
  margins: z.object({ topMm: marginMm, rightMm: marginMm, bottomMm: marginMm, leftMm: marginMm }),
  header: z.object({
    showLogo: z.boolean(),
    showClinicName: z.boolean(),
    /** Đợt 2 chi nhánh (#233): in dòng tên chi nhánh dưới tên phòng khám — chỉ có tác dụng khi công ty có từ 2 chi nhánh. Mẫu cũ chưa có trường này = bật. */
    showBranchName: z.boolean().default(true),
    showAddress: z.boolean(),
    showPhone: z.boolean(),
    showTaxCode: z.boolean(),
    showDivider: z.boolean(),
  }),
  /** Tiêu đề chứng từ — để trống = dùng tiêu đề mặc định của loại chứng từ (phiếu thu/chi tự đổi theo hướng). */
  title: z.object({ text: z.string().max(60) }),
  footer: z.object({
    /** Dòng ghi chú tự do cuối chứng từ (ví dụ "Tái khám theo lịch hẹn"). */
    note: z.string().max(200),
    showSignature: z.boolean(),
    showSignatureHint: z.boolean(),
  }),
  /** Khối khuyến cáo/lưu ý sau thân chứng từ — chỉ chứng từ có `notice` ở registry. Vắng = dùng mặc định của registry (xem `withDefaultPrintNotice`). */
  notice: z.object({ show: z.boolean(), title: z.string().max(60), text: z.string().max(1000) }).optional(),
  /** Thông tin in THÊM trên tem ống nghiệm (chỉ chứng từ SPECIMEN_LABEL, #220). Mã vạch, SID, họ tên, năm sinh, giới tính luôn in nên không có công tắc. */
  label: z.object({ showPatientCode: z.boolean(), showGroup: z.boolean(), showCapColor: z.boolean(), showDate: z.boolean() }).optional(),
  /** Trường tuỳ chọn trên nhãn dán bì thuốc (chỉ chứng từ MEDICINE_LABEL, #267). Vắng = tắt hết (xem `withDefaultMedicineLabelOptions`). */
  medicineLabel: medicineLabelConfigSchema.optional(),
  /** Nội dung phiếu hướng dẫn dùng thuốc (chỉ chứng từ MEDICATION_GUIDE, #351). Vắng = mặc định (xem `withDefaultMedicationGuideOptions`). */
  medicationGuide: medicationGuideConfigSchema.optional(),
  /** Thông tin in THÊM trên đơn thuốc (chỉ chứng từ PRESCRIPTION, #242): thông tin bệnh nhân dùng chung mọi loại đơn + các mục riêng của đơn "N"/"H" (Thông tư 26/2025). Vắng = bật hết (xem `withDefaultPrescriptionInfo`). Họ tên, ngày sinh, giới tính, bác sĩ, chẩn đoán luôn in nên không có công tắc. */
  prescriptionInfo: prescriptionInfoConfigSchema.optional(),
  /** Dòng "Số thẻ BHYT" (S2-04, #243) — chỉ chứng từ ở `INSURANCE_PRINT_DOCUMENT_TYPES`. Vắng = tắt (xem `withDefaultInsuranceOptions`). */
  insurance: insurancePrintConfigSchema.optional(),
  /** Phần kèm theo của "In bộ hồ sơ" một lượt khám (#272) — chỉ chứng từ ở `RECORD_BUNDLE_DOCUMENT_TYPES`. Vắng = kèm hết (xem `withDefaultRecordBundleOptions`). */
  recordBundle: recordBundleConfigSchema.optional(),
  /** Tên Sở Y tế + vai trò người ký trên mẫu MS 15/BV-01 (#348) — chỉ bản mẫu Bệnh án. Vắng = mặc định của mẫu (xem `withDefaultRecordBundleOptions`). */
  recordForm: recordFormConfigSchema.optional(),
  /** Số liên in mỗi lần bấm In (1-3) + nhãn từng liên ("Liên 1 — Lưu"...). */
  copies: z.object({ count: z.number().int().min(1).max(3), labels: z.array(z.string().max(40)).max(3) }),
});
export type PrintTemplateConfig = z.infer<typeof printTemplateConfigSchema>;

/** Nội dung khuyến cáo mặc định của chứng từ (`undefined` nếu chứng từ không có khối này). */
export function defaultPrintNotice(documentType: PrintDocumentType): PrintTemplateConfig['notice'] {
  const notice = PRINT_DOCUMENT_TYPE_REGISTRY[documentType].notice;
  return notice ? { show: true, title: notice.title, text: notice.defaultText } : undefined;
}

/**
 * Điền khối khuyến cáo mặc định nếu cấu hình CHƯA có (bản mẫu lưu trước khi có tính năng, hoặc bản dựng sẵn) và bỏ khối đó ở chứng từ không hỗ trợ — để web chỉ việc
 * đọc `config.notice`, không cần biết bảng mặc định (web không import được giá trị từ `@nexamed/shared`, #032).
 */
export function withDefaultPrintNotice(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  const fallback = defaultPrintNotice(documentType);
  if (!fallback) {
    if (config.notice === undefined) return config;
    const { notice: _dropped, ...rest } = config;
    void _dropped;
    return rest;
  }
  return { ...config, notice: config.notice ?? fallback };
}

/**
 * Điền khối `prescriptionInfo` mặc định (bật hết) cho đơn thuốc nếu CHƯA có, và bỏ khối này ở chứng từ khác — để web chỉ đọc `config.prescriptionInfo`, không cần biết bảng mặc định.
 */
export function withDefaultPrescriptionInfo(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  if (documentType !== 'PRESCRIPTION') {
    if (config.prescriptionInfo === undefined) return config;
    const { prescriptionInfo: _dropped, ...rest } = config;
    void _dropped;
    return rest;
  }
  // Bản mẫu lưu trước Thông tư 26/2025 còn công tắc đã bỏ và thiếu trường mới: đọc qua schema để ra đúng dạng hiện tại.
  return { ...config, prescriptionInfo: prescriptionInfoConfigSchema.parse({ ...DEFAULT_PRESCRIPTION_INFO_CONFIG, ...config.prescriptionInfo }) };
}

/** Điền khối `insurance` mặc định (TẮT) cho chứng từ có dòng BHYT nếu CHƯA có, và bỏ khối này ở chứng từ khác — để web chỉ đọc `config.insurance`. */
export function withDefaultInsuranceOptions(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  if (!INSURANCE_PRINT_DOCUMENT_TYPES.includes(documentType)) {
    if (config.insurance === undefined) return config;
    const { insurance: _dropped, ...rest } = config;
    void _dropped;
    return rest;
  }
  return { ...config, insurance: config.insurance ?? { ...DEFAULT_INSURANCE_PRINT_CONFIG } };
}

/** Điền khối `recordBundle` (kèm hết) và `recordForm` (mặc định của mẫu) cho bản mẫu Bệnh án nếu CHƯA có, và bỏ hai khối này ở chứng từ khác — để web chỉ việc đọc. */
export function withDefaultRecordBundleOptions(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  if (!RECORD_BUNDLE_DOCUMENT_TYPES.includes(documentType)) {
    if (config.recordBundle === undefined && config.recordForm === undefined) return config;
    const { recordBundle: _bundle, recordForm: _form, ...rest } = config;
    void _bundle;
    void _form;
    return rest;
  }
  return { ...config, recordBundle: config.recordBundle ?? { ...DEFAULT_RECORD_BUNDLE_CONFIG }, recordForm: config.recordForm ?? { ...DEFAULT_RECORD_FORM_CONFIG } };
}

/**
 * Điền khối `medicineLabel` mặc định (tắt hết) cho nhãn thuốc nếu CHƯA có, và bỏ khối này ở chứng từ khác. Khổ 50×30 dùng chung với tem ống nghiệm nên nhãn thuốc cũng bỏ khối `label`
 * (tuỳ chọn của tem ống nghiệm) mà dựng-sẵn theo khổ giấy mang theo — để web chỉ đọc đúng khối của chứng từ mình.
 */
export function withDefaultMedicineLabelOptions(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  if (documentType !== 'MEDICINE_LABEL') {
    if (config.medicineLabel === undefined) return config;
    const { medicineLabel: _dropped, ...rest } = config;
    void _dropped;
    return rest;
  }
  const { label: _specimenOptions, ...rest } = config;
  void _specimenOptions;
  return { ...rest, medicineLabel: config.medicineLabel ?? { ...DEFAULT_MEDICINE_LABEL_CONFIG } };
}

/** Điền khối `medicationGuide` mặc định cho phiếu hướng dẫn dùng thuốc nếu CHƯA có, và bỏ khối này ở chứng từ khác. */
export function withDefaultMedicationGuideOptions(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  if (documentType !== 'MEDICATION_GUIDE') {
    if (config.medicationGuide === undefined) return config;
    const { medicationGuide: _dropped, ...rest } = config;
    void _dropped;
    return rest;
  }
  return { ...config, medicationGuide: config.medicationGuide ?? { ...DEFAULT_MEDICATION_GUIDE_CONFIG } };
}

/** Mọi phần mặc định phụ thuộc loại chứng từ (khuyến cáo, thông tin đơn thuốc, dòng BHYT, nhãn thuốc, bộ hồ sơ bệnh án) — một chỗ gọi cho API lẫn dựng bản mẫu sẵn. */
export function withDefaultPrintOptions(documentType: PrintDocumentType, config: PrintTemplateConfig): PrintTemplateConfig {
  const steps = [withDefaultPrintNotice, withDefaultPrescriptionInfo, withDefaultInsuranceOptions, withDefaultMedicineLabelOptions, withDefaultMedicationGuideOptions, withDefaultRecordBundleOptions];
  return steps.reduce((current, step) => step(documentType, current), config);
}

export const DEFAULT_PRINT_COPY_LABELS = ['Liên 1 — Lưu', 'Liên 2 — Khách hàng', 'Liên 3'];

/** Mặc định theo khổ giấy — K80 không logo/chữ ký, lề hẹp; A4/A5 đủ đầu trang + chữ ký. */
export function buildDefaultPrintTemplateConfig(paperSize: PrintPaperSize): PrintTemplateConfig {
  if (isLabelPaper(paperSize)) {
    const large = paperSize === 'LABEL_50X30';
    return {
      margins: { topMm: 1, rightMm: 1, bottomMm: 1, leftMm: 1 },
      header: { showLogo: false, showClinicName: false, showBranchName: false, showAddress: false, showPhone: false, showTaxCode: false, showDivider: false },
      title: { text: '' },
      footer: { note: '', showSignature: false, showSignatureHint: false },
      label: { showPatientCode: large, showGroup: true, showCapColor: large, showDate: true },
      copies: { count: 1, labels: [...DEFAULT_PRINT_COPY_LABELS] },
    };
  }
  const roll = paperSize === 'K80';
  const margin = roll ? 3 : paperSize === 'A4' ? 12 : 10;
  return {
    margins: { topMm: margin, rightMm: margin, bottomMm: margin, leftMm: margin },
    header: { showLogo: !roll, showClinicName: true, showBranchName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true },
    title: { text: '' },
    footer: { note: '', showSignature: !roll, showSignatureHint: true },
    copies: { count: 1, labels: [...DEFAULT_PRINT_COPY_LABELS] },
  };
}

const PAPER_ORDER: PrintPaperSize[] = ['A4', 'A5', 'A5_LANDSCAPE', 'K80', 'LABEL_35X22', 'LABEL_50X30', 'LABEL_70X40', 'LABEL_60X40'];

/** Sắp khổ giấy theo thứ tự cố định để mọi nơi (chip, danh sách) hiện giống nhau. */
export function sortPrintPapers(papers: PrintPaperSize[]): PrintPaperSize[] {
  return [...papers].sort((a, b) => PAPER_ORDER.indexOf(a) - PAPER_ORDER.indexOf(b));
}

/** Một bản mẫu. `id = null` + `isBuiltin = true`: bản mặc định dựng sẵn, chưa lưu DB (lưu lần đầu mới sinh dòng). */
export const printTemplateSchema = z.object({
  id: z.string().uuid().nullable(),
  documentType: printDocumentTypeSchema,
  name: z.string(),
  paperSize: printPaperSizeSchema,
  isDefault: z.boolean(),
  isBuiltin: z.boolean(),
  config: printTemplateConfigSchema,
  version: z.number().int().nullable(),
});
export type PrintTemplate = z.infer<typeof printTemplateSchema>;

/** Mô tả khổ giấy — dữ liệu đi qua API vì `apps/web` KHÔNG import được giá trị từ `@nexamed/shared` (lỗi Rollup khi build, #032). */
export const printPaperInfoSchema = z.object({
  paperSize: printPaperSizeSchema,
  label: z.string(),
  description: z.string(),
  widthMm: z.number().int(),
  heightMm: z.number().int().nullable(),
});
export type PrintPaperInfo = z.infer<typeof printPaperInfoSchema>;

export const printDocumentTypeInfoSchema = z.object({
  documentType: printDocumentTypeSchema,
  label: z.string(),
  group: z.string(),
  allowedPapers: z.array(printPaperSizeSchema),
  defaultPaper: printPaperSizeSchema,
  defaultTitle: z.string(),
  /** Khối khuyến cáo mặc định của chứng từ (`null` = chứng từ không có khối này) — cho nút "Khôi phục nội dung mặc định" ở màn Quản lý mẫu in. */
  notice: z.object({ title: z.string(), defaultText: z.string() }).nullable(),
});
export type PrintDocumentTypeInfo = z.infer<typeof printDocumentTypeInfoSchema>;

/** Danh mục tĩnh kèm danh sách bản mẫu: loại chứng từ, khổ giấy và cấu hình MẶC ĐỊNH từng khổ (cho "Khôi phục mặc định"/sao chép). */
export const printTemplateCatalogSchema = z.object({
  documentTypes: z.array(printDocumentTypeInfoSchema),
  papers: z.array(printPaperInfoSchema),
  // eslint-disable-next-line no-restricted-syntax -- máy chủ luôn trả ĐỦ mọi khổ giấy
  defaultConfigs: z.record(printPaperSizeSchema, printTemplateConfigSchema),
});
export type PrintTemplateCatalog = z.infer<typeof printTemplateCatalogSchema>;

export const listPrintTemplatesResponseSchema = z.object({ items: z.array(printTemplateSchema), catalog: printTemplateCatalogSchema });
export type ListPrintTemplatesResponse = z.infer<typeof listPrintTemplatesResponseSchema>;

/**
 * Một LỰA CHỌN khổ giấy khi in một chứng từ: bản mẫu đã lưu của khổ đó, hoặc (chưa có bản mẫu cho khổ) cấu hình dựng sẵn của
 * khổ kế thừa đầu trang/tiêu đề/ghi chú từ bản mặc định — để người dùng in thử khổ khác mà không phải tạo bản mẫu trước.
 */
export const printPaperOptionSchema = z.object({
  paperSize: printPaperSizeSchema,
  label: z.string(),
  widthMm: z.number().int(),
  heightMm: z.number().int().nullable(),
  isDefault: z.boolean(),
  config: printTemplateConfigSchema,
});
export type PrintPaperOption = z.infer<typeof printPaperOptionSchema>;

/**
 * Bản MẶC ĐỊNH đang áp dụng của từng chứng từ — nạp 1 lần lúc vào app để in tức thì (xem `usePrintTemplate`). Kèm kích
 * thước giấy để vẽ khung in, và `options` = mọi khổ giấy chứng từ này in được (cho nút chọn khổ lúc in; gồm cả bản mặc định).
 */
export const resolvedPrintTemplateSchema = z.object({
  documentType: printDocumentTypeSchema,
  paperSize: printPaperSizeSchema,
  widthMm: z.number().int(),
  heightMm: z.number().int().nullable(),
  config: printTemplateConfigSchema,
  options: z.array(printPaperOptionSchema),
});
export type ResolvedPrintTemplate = z.infer<typeof resolvedPrintTemplateSchema>;

export const listResolvedPrintTemplatesResponseSchema = z.object({ items: z.array(resolvedPrintTemplateSchema) });
export type ListResolvedPrintTemplatesResponse = z.infer<typeof listResolvedPrintTemplatesResponseSchema>;

export const createPrintTemplateRequestSchema = z.object({
  documentType: printDocumentTypeSchema,
  name: z.string().trim().min(1).max(100),
  paperSize: printPaperSizeSchema,
  /** Bỏ trống = mặc định dựng sẵn theo khổ giấy. Có `config` thì dùng (sao chép từ bản khác ở web). */
  config: printTemplateConfigSchema.optional(),
  isDefault: z.boolean().optional(),
});
export type CreatePrintTemplateRequest = z.infer<typeof createPrintTemplateRequestSchema>;

export const updatePrintTemplateRequestSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  config: printTemplateConfigSchema.optional(),
  /** Chỉ `true` có nghĩa (đặt làm mặc định, tự bỏ cờ ở bản cũ); muốn đổi mặc định thì đặt bản KHÁC làm mặc định. */
  isDefault: z.literal(true).optional(),
  version: z.number().int().positive(),
});
export type UpdatePrintTemplateRequest = z.infer<typeof updatePrintTemplateRequestSchema>;

export const deletePrintTemplateRequestSchema = z.object({ version: z.number().int().positive() });
export type DeletePrintTemplateRequest = z.infer<typeof deletePrintTemplateRequestSchema>;

/**
 * "Thiết lập nhanh" — khai MỘT lần, áp cho nhiều chứng từ. `paperPreset`: `ALL_A4` mọi chứng từ A4;
 * `MONEY_A5_REST_A4` phiếu thu/phiếu nạp/chốt ca/thu-chi dùng A5, phần còn lại A4; `KEEP` giữ khổ đang dùng
 * (bỏ qua bước chọn khổ). `header` ghi đè khối "Đầu trang" của bản mẫu mặc định mỗi chứng từ được chọn.
 */
export const printQuickSetupPresetSchema = z.enum(['ALL_A4', 'MONEY_A5_REST_A4', 'KEEP']);
export type PrintQuickSetupPreset = z.infer<typeof printQuickSetupPresetSchema>;

export const printQuickSetupRequestSchema = z.object({
  paperPreset: printQuickSetupPresetSchema,
  header: printTemplateConfigSchema.shape.header,
  documentTypes: z.array(printDocumentTypeSchema).min(1),
});
export type PrintQuickSetupRequest = z.infer<typeof printQuickSetupRequestSchema>;

export const printQuickSetupResponseSchema = z.object({ appliedCount: z.number().int() });
export type PrintQuickSetupResponse = z.infer<typeof printQuickSetupResponseSchema>;

/** Khổ giấy mà `preset` áp cho `documentType` — `null` = giữ nguyên khổ đang dùng (`KEEP`). */
export function paperForQuickSetupPreset(preset: PrintQuickSetupPreset, documentType: PrintDocumentType): PrintPaperSize | null {
  if (preset === 'KEEP') return null;
  if (preset === 'ALL_A4') return 'A4';
  return PRINT_MONEY_DOCUMENT_TYPES.includes(documentType) ? 'A5' : 'A4';
}

/** Tên bản mẫu tự đặt khi tạo qua "Thiết lập nhanh"/lần lưu đầu từ bản dựng sẵn. */
export function defaultPrintTemplateName(documentType: PrintDocumentType, paperSize: PrintPaperSize): string {
  const paperName = paperSize === 'A5_LANDSCAPE' ? 'A5 ngang' : isLabelPaper(paperSize) ? PRINT_PAPER_SPECS[paperSize].label : paperSize;
  return `${PRINT_DOCUMENT_TYPE_REGISTRY[documentType].label} ${paperName}`;
}

/** Bản dựng sẵn của 1 chứng từ (chưa lưu DB) — nguồn duy nhất cho API (`GET`) lẫn web (fallback khi chưa nạp). */
export function buildBuiltinPrintTemplate(documentType: PrintDocumentType): PrintTemplate {
  const paperSize = PRINT_DOCUMENT_TYPE_REGISTRY[documentType].defaultPaper;
  return {
    id: null,
    documentType,
    name: defaultPrintTemplateName(documentType, paperSize),
    paperSize,
    isDefault: true,
    isBuiltin: true,
    config: withDefaultPrintOptions(documentType, buildDefaultPrintTemplateConfig(paperSize)),
    version: null,
  };
}

/**
 * Cấu hình dùng khi in `documentType` ở khổ `paperSize` mà phòng khám CHƯA có bản mẫu cho khổ đó: lề và tuỳ chọn tem theo mặc định của khổ,
 * còn lại kế thừa từ bản mặc định (`base`, ở khổ `basePaperSize`): đầu trang, tiêu đề, ghi chú, ô chữ ký, khuyến cáo, công tắc thông tin đơn thuốc, số liên.
 * Giấy cuộn K80 luôn không logo, không chữ ký (ràng buộc của khổ giấy, không phải lựa chọn của phòng khám) nên khi `base` là K80 hai công tắc đó KHÔNG được mang sang khổ khác.
 * Thêm trường mới vào `printTemplateConfigSchema` thì phải kế thừa ở đây — `print-template.spec.ts` quét mọi chứng từ × mọi khổ để chặn quên.
 */
export function deriveConfigForPaper(paperSize: PrintPaperSize, base: PrintTemplateConfig, basePaperSize?: PrintPaperSize): PrintTemplateConfig {
  const defaults = buildDefaultPrintTemplateConfig(paperSize);
  const roll = paperSize === 'K80';
  const baseIsRoll = basePaperSize === 'K80';
  return {
    ...defaults,
    header: { ...base.header, showLogo: roll ? false : baseIsRoll ? defaults.header.showLogo : base.header.showLogo },
    title: base.title,
    footer: {
      note: base.footer.note,
      showSignature: roll ? false : baseIsRoll ? defaults.footer.showSignature : base.footer.showSignature,
      showSignatureHint: base.footer.showSignatureHint,
    },
    ...(base.notice ? { notice: base.notice } : {}),
    // Công tắc thông tin trên đơn thuốc (#242) cũng kế thừa — nếu không, in ra khổ giấy khác khổ mặc định sẽ quay về "bật hết" và các lựa chọn của phòng khám không áp được.
    ...(base.prescriptionInfo ? { prescriptionInfo: base.prescriptionInfo } : {}),
    // Dòng "Số thẻ BHYT" (S2-04, #243) cũng kế thừa — cùng lý do `prescriptionInfo`.
    ...(base.insurance ? { insurance: base.insurance } : {}),
    // Trường tuỳ chọn nhãn thuốc (#267) cũng kế thừa giữa các khổ tem — cùng lý do `prescriptionInfo`.
    ...(base.medicineLabel ? { medicineLabel: base.medicineLabel } : {}),
    // Nội dung phiếu hướng dẫn dùng thuốc (#351) cũng kế thừa — cùng lý do `prescriptionInfo`.
    ...(base.medicationGuide ? { medicationGuide: base.medicationGuide } : {}),
    // Bộ hồ sơ khi in một lượt khám (#272) cũng kế thừa — cùng lý do `prescriptionInfo`.
    ...(base.recordBundle ? { recordBundle: base.recordBundle } : {}),
    ...(base.recordForm ? { recordForm: base.recordForm } : {}),
    copies: base.copies,
  };
}

/**
 * Dựng bản "resolved" từ bản mặc định + các bản mẫu đã lưu: `options` có MỌI khổ giấy được phép của chứng từ (bản đã lưu
 * dùng đúng cấu hình đã lưu; khổ chưa có bản mẫu dùng `deriveConfigForPaper`). Dùng ở API; web nhận sẵn qua `GET resolved`.
 */
export function buildResolvedPrintTemplate(
  documentType: PrintDocumentType,
  paperSize: PrintPaperSize,
  config: PrintTemplateConfig,
  storedByPaper: Partial<Record<PrintPaperSize, PrintTemplateConfig>> = {},
): ResolvedPrintTemplate {
  const spec = PRINT_PAPER_SPECS[paperSize];
  const options: PrintPaperOption[] = sortPrintPapers(PRINT_DOCUMENT_TYPE_REGISTRY[documentType].allowedPapers).map((size) => ({
    paperSize: size,
    label: PRINT_PAPER_SPECS[size].label,
    widthMm: PRINT_PAPER_SPECS[size].widthMm,
    heightMm: PRINT_PAPER_SPECS[size].heightMm,
    isDefault: size === paperSize,
    config: withDefaultPrintOptions(documentType, size === paperSize ? config : (storedByPaper[size] ?? deriveConfigForPaper(size, config, paperSize))),
  }));
  return { documentType, paperSize, widthMm: spec.widthMm, heightMm: spec.heightMm, config: withDefaultPrintOptions(documentType, config), options };
}

/** Danh mục tĩnh (loại chứng từ + khổ giấy + cấu hình mặc định từng khổ) trả kèm `GET /print-templates`. */
export function buildPrintTemplateCatalog(): PrintTemplateCatalog {
  const papers = printPaperSizeSchema.options;
  return {
    documentTypes: printDocumentTypeSchema.options.map((documentType) => {
      const info = PRINT_DOCUMENT_TYPE_REGISTRY[documentType];
      return { documentType, label: info.label, group: info.group, allowedPapers: sortPrintPapers(info.allowedPapers), defaultPaper: info.defaultPaper, defaultTitle: info.defaultTitle, notice: info.notice ?? null };
    }),
    papers: papers.map((paperSize) => ({ paperSize, ...PRINT_PAPER_SPECS[paperSize] })),
    defaultConfigs: Object.fromEntries(papers.map((p) => [p, buildDefaultPrintTemplateConfig(p)])) as Record<PrintPaperSize, PrintTemplateConfig>,
  };
}
