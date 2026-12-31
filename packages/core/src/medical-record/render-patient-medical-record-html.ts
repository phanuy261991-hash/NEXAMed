/**
 * Bộ hồ sơ bệnh án in ra PDF (docs/DECISIONS.md #269, #348, #354): mỗi lượt khám là hai trang đúng mẫu MS 15/BV-01 (`render-ms15-form-html.ts`), rồi từng phiếu kết quả cận lâm sàng đã duyệt,
 * rồi đơn thuốc. "In bộ hồ sơ" một lượt khám và "Xuất toàn bộ bệnh án" dùng CHUNG hàm này. Hàm thuần: `apps/api` đưa chuỗi HTML qua `PdfRendererPort`, nên HTML tự chứa toàn bộ CSS.
 */

import { escapeHtml, formatDate, formatDateTime, vnDateParts } from './medical-record-html-utils';
import type { ExamMark, SignedProcedure } from '@nexamed/shared';
import { renderGynecologicalExamSheet } from './gynecological-exam-sheet';
import { MS15_CSS, MS15_FIT_SCRIPT, type MedicalRecordBirthHistory, type MedicalRecordFormOptions, type MedicalRecordVaccineCount } from './render-ms15-form-html';
import { renderProcedureSheet } from './procedure-record-sheet';
import { renderRecordFormPages } from './record-form';

export type MedicalRecordDiagnosisType = 'PRIMARY' | 'SECONDARY';

/** Đơn pháp lý mang mã chuẩn Bộ Y tế (#242) — nhãn loại đơn lặp lại cố ý như các nhãn khác của file này (file không import gói nào). */
export interface MedicalRecordPrescriptionDocument {
  kind: 'C' | 'N' | 'H' | 'Y';
  nationalCode: string;
}
const PRESCRIPTION_KIND_TEXT: Record<MedicalRecordPrescriptionDocument['kind'], string> = { C: 'thông thường', N: 'gây nghiện', H: 'hướng thần', Y: 'y học cổ truyền' };

export interface MedicalRecordVitalSigns {
  measuredAt: string;
  pulse: number | null;
  temperatureC: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  respiratoryRate: number | null;
  spo2: number | null;
  weightGram: number | null;
  heightMm: number | null;
  /** Vòng đầu (mm) — chỉ bản in một lượt khám dùng (ghi vào "Toàn thân"). */
  headCircumferenceMm?: number | null;
}

export interface MedicalRecordDiagnosis {
  icd10Code: string;
  icd10Name: string;
  type: MedicalRecordDiagnosisType;
  note: string | null;
}

export interface MedicalRecordPrescriptionItem {
  drugName: string;
  /** Chuỗi "Sáng 1 viên, Chiều 1 viên..." đã format sẵn (docs/DECISIONS.md #196) — resolve ở
   * `EncounterService` bằng `formatPatientDose()` (`@nexamed/shared`), `packages/core` không import
   * `@nexamed/shared` để tránh phụ thuộc ngược không cần thiết. */
  doseSummary: string;
  /** `null` = không ghi số ngày (dòng "Khi cần" của đơn cũ) — in dấu gạch ngang. */
  durationDays: number | null;
  /** Dòng "Khi cần": số ngày là mức dùng tối đa. */
  asNeeded?: boolean;
  quantity: number;
  unitCode: string | null;
  instruction: string | null;
}

/** 1 chỉ số trong kết quả xét nghiệm đã duyệt — `abnormal` (vượt khoảng tham chiếu) in ĐẬM + GẠCH CHÂN, đúng quy ước phiếu kết quả (docs/DECISIONS.md #214). */
export interface MedicalRecordParaclinicalIndicator {
  name: string;
  valueText: string | null;
  referenceText: string;
  unit: string | null;
  abnormal: boolean;
}

/**
 * 1 kết quả cận lâm sàng ĐÃ DUYỆT (bản ký còn hiệu lực — bản đính chính thay bản cũ) của lượt khám, để in vào bệnh án PDF. Kết quả chưa duyệt/đang đính chính không có mặt
 * (chưa phải hồ sơ chính thức). Ảnh đính kèm không nhúng vào PDF — chỉ ghi số lượng, xem ảnh trong hệ thống.
 */
export interface MedicalRecordParaclinicalResult {
  /** Id dòng chỉ định cận lâm sàng — để tab "Hồ sơ bệnh án" (#269) mở đúng phiếu kết quả; bản in PDF không dùng. */
  itemId?: string;
  serviceName: string;
  serviceKind: 'LAB' | 'IMAGING' | 'FUNCTIONAL';
  signedAt: string;
  indicators: MedicalRecordParaclinicalIndicator[];
  descriptionText: string | null;
  conclusionText: string | null;
  /** Số ẢNH đính kèm (không tính tệp PDF). */
  imageCount: number;
  /** Số tệp PDF kết quả do đối tác xét nghiệm gửi về (#291) — không phải ảnh nên tách khỏi `imageCount`. Bỏ trống = 0. */
  pdfCount?: number;
  /** Số tệp PDF đã được ghép vào các trang cuối bộ hồ sơ (chỉ "In bộ hồ sơ" một lượt khám; đọc/ghép lỗi thì thấp hơn `pdfCount`). Bỏ trống = 0. */
  pdfAttachedCount?: number;
  /** Có phần hạn chế đã bị che (#362); người gọi dựa vào đây để hỏi quyền rồi đọc lại bản đủ. */
  hasHidden?: boolean;
}

/**
 * Dịch vụ bác sĩ ĐÃ CHỈ ĐỊNH nhưng khách không làm (thu ngân bỏ ở quầy, docs/DECISIONS.md #280): dòng chỉ định ở trạng thái CANCELLED kèm lý do. Bệnh án chỉ in kết quả ĐÃ DUYỆT
 * nên thiếu mục này người đọc hồ sơ sau này không phân biệt được khách từ chối, bị bỏ sót hay bác sĩ quên. `reasonLabel` là TÊN lý do (đã tra từ danh mục).
 */
export interface MedicalRecordDeclinedItem {
  orderItemId: string;
  serviceName: string;
  reasonLabel: string;
  note: string | null;
  declinedAt: string;
  declinedByName: string | null;
}

/**
 * Điều trị & Hẹn tái khám của lượt khám (docs/DECISIONS.md #222) — in thành mục "Điều trị" sau ghi chú khám; chỉ in dòng nào có nội dung, không có dòng nào thì bỏ cả mục.
 * `followUpDateLabel` đã định dạng sẵn ("Thứ Năm, 15/10/2026").
 */
export interface MedicalRecordTreatment {
  directionLabels: string[];
  content: string;
  advice: string;
  followUpDateLabel: string | null;
  /** Ngày hẹn tái khám dạng `YYYY-MM-DD` — làm ngày "đến" của mục "Điều trị ngoại trú từ ngày … đến ngày …" (MS 15/BV-01). */
  followUpDate?: string | null;
}

/** Thẻ BHYT của một lượt khám để in (đã giải mã số thẻ). `selfPay=true` thì các trường thẻ đều `null`. */
export interface MedicalRecordInsurance {
  selfPay: boolean;
  cardNo: string | null;
  /** Khoá mã hoá lệch dữ liệu (#262): có thẻ nhưng không giải mã được → không in dòng BHYT (không được in nhầm "Tự chi trả"). */
  cardNoUnreadable: boolean;
  /** Kiểu thẻ tính ra từ số thẻ (`NEW_12` = thẻ mới 12 số, `OLD_15` = thẻ cũ 15 ký tự). */
  kind: 'NEW_12' | 'OLD_15' | 'UNKNOWN' | null;
  validFrom: string | null;
  validTo: string | null;
  benefitRate: number | null;
  facilityName: string | null;
}

export interface MedicalRecordPatientInfo {
  patientCode: string;
  fullName: string;
  dob: string;
  genderLabel: string;
  phone: string;
  address: string | null;
  nationalId: string | null;
  occupation: string | null;
  ethnicity: string | null;
  nationality: string | null;
  personalHistory: string | null;
  allergenNames: string[];
  conditionNames: string[];
  familyHistoryLines: string[];
}

/**
 * Tuỳ chọn trình bày lấy từ bản mẫu in `MEDICAL_RECORD` ("Quản lý mẫu in", docs/DECISIONS.md #211) — khai báo cục bộ
 * (không import `@nexamed/shared`, đúng nguyên tắc ở đầu file). Bỏ trống = bố cục mặc định như trước khi có Quản lý mẫu in.
 */
export interface MedicalRecordPrintOptions {
  /** `showLogo` vắng = hiện (nếu có ảnh logo trong `clinic.logoDataUri`). */
  header: { showLogo?: boolean; showClinicName: boolean; showAddress: boolean; showPhone: boolean; showTaxCode: boolean; showDivider: boolean };
  /** Dòng ghi chú cuối bệnh án — `null`/rỗng = không in. */
  footerNote: string | null;
  /** Số thẻ BHYT (ô tích của bản mẫu `MEDICAL_RECORD`, S2-04) — vắng = không in. */
  insurance?: { show: boolean; whenSelfPay: 'hide' | 'selfPay' };
  /** Tên Sở Y tế và vai trò người ký trên hai trang mẫu MS 15/BV-01 (#348) — vắng = giá trị mặc định của mẫu. */
  form?: Partial<MedicalRecordFormOptions>;
  /** Phần kèm theo của từng lượt khám (#272): tờ khám và Tổng kết luôn in. Vắng = kèm hết. */
  bundle?: { includeParaclinical: boolean; includePrescriptions: boolean; includeDeclined?: boolean };
}

const DEFAULT_PRINT_OPTIONS: MedicalRecordPrintOptions = {
  header: { showLogo: true, showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true },
  footerNote: null,
};

/** Logo ở đầu bệnh án — chỉ khi bản mẫu bật "Hiện logo" và có ảnh; chỉ nhận `data:image/png|jpeg;base64` (không chèn địa chỉ ngoài vào PDF). */
function renderClinicLogo(clinic: { logoDataUri?: string | null }, header: { showLogo?: boolean }): string {
  const uri = clinic.logoDataUri;
  if (header.showLogo === false || !uri || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(uri)) return '';
  return `<img class="clinic-logo" src="${uri}" alt="" />`;
}

const PARACLINICAL_KIND_LABEL: Record<MedicalRecordParaclinicalResult['serviceKind'], string> = {
  LAB: 'Xét nghiệm',
  IMAGING: 'Chẩn đoán hình ảnh',
  FUNCTIONAL: 'Thăm dò chức năng',
};

/** Dòng ghi chú tệp PDF kết quả của đối tác: đã ghép vào cuối bộ hồ sơ thì chỉ đường tới đó, chưa thì báo xem trong hệ thống. */
export function partnerPdfNote(r: Pick<MedicalRecordParaclinicalResult, 'pdfCount' | 'pdfAttachedCount'>): string {
  const total = r.pdfCount ?? 0;
  if (total <= 0) return '';
  const attached = r.pdfAttachedCount ?? 0;
  if (attached >= total) return `<p class="meta">Kèm ${total} tệp PDF kết quả của đối tác — xem ở các trang cuối bộ hồ sơ.</p>`;
  return `<p class="meta">Có ${total} tệp PDF kết quả của đối tác — xem trong hệ thống.</p>`;
}

function renderParaclinicalResult(r: MedicalRecordParaclinicalResult): string {
  const indicators =
    r.indicators.length > 0
      ? `<table class="data-table"><thead><tr><th>Chỉ số</th><th>Kết quả</th><th>Khoảng tham chiếu</th><th>Đơn vị</th></tr></thead><tbody>${r.indicators
          .map(
            (i) =>
              `<tr><td>${escapeHtml(i.name)}</td><td${i.abnormal ? ' class="abnormal"' : ''}>${i.valueText ? escapeHtml(i.valueText) : '—'}</td><td>${i.referenceText ? escapeHtml(i.referenceText) : '—'}</td><td>${i.unit ? escapeHtml(i.unit) : '—'}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : '';
  const narrative = [
    r.descriptionText ? `<p class="note-section"><strong>${r.indicators.length > 0 ? 'Mô tả' : 'Mô tả hình ảnh'}:</strong> ${escapeHtml(r.descriptionText)}</p>` : '',
    r.conclusionText ? `<p class="note-section"><strong>${r.indicators.length > 0 ? 'Nhận xét' : 'Kết luận'}:</strong> ${escapeHtml(r.conclusionText)}</p>` : '',
    r.imageCount > 0 ? `<p class="meta">Có ${r.imageCount} hình ảnh đính kèm — xem trong hệ thống.</p>` : '',
    partnerPdfNote(r),
  ].join('');
  return `<div class="paraclinical-result"><p class="meta"><strong>${escapeHtml(r.serviceName)}</strong> (${PARACLINICAL_KIND_LABEL[r.serviceKind]}) · Duyệt lúc ${formatDateTime(r.signedAt)}</p>${indicators}${narrative}</div>`;
}

function renderPrescription(items: MedicalRecordPrescriptionItem[], documents: MedicalRecordPrescriptionDocument[] = []): string {
  if (items.length === 0) return '<p class="muted">Không kê đơn thuốc.</p>';
  const codes =
    documents.length > 0
      ? `<p class="meta">Mã đơn: ${documents.map((d) => `<strong>${escapeHtml(d.nationalCode)}</strong> (${PRESCRIPTION_KIND_TEXT[d.kind]})`).join(' · ')}</p>`
      : '';
  return `${codes}<table class="data-table"><thead><tr><th>Thuốc</th><th>Liều dùng</th><th>Số ngày</th><th>SL</th></tr></thead>${items
    .map(
      (i) =>
        `<tbody class="rx-item"><tr><td><strong>${escapeHtml(i.drugName)}</strong></td><td>${escapeHtml(i.doseSummary)}</td><td>${i.durationDays === null ? '—' : i.asNeeded ? `tối đa ${i.durationDays}` : i.durationDays}</td><td>${i.quantity}${i.unitCode ? ` ${escapeHtml(i.unitCode)}` : ''}</td></tr>${i.instruction?.trim() ? `<tr><td colspan="4">Hướng dẫn: ${escapeHtml(i.instruction.trim())}</td></tr>` : ''}</tbody>`,
    )
    .join('')}</table>`;
}

export interface EncounterMedicalRecordDocument {
  /** `logoDataUri`: logo mẫu in nhúng sẵn dạng `data:image/...;base64,...` (bản PDF dựng bằng Chromium không gọi được địa chỉ ảnh có chữ ký của API). */
  clinic: { name: string; address: string | null; phone: string | null; taxCode?: string | null; logoDataUri?: string | null };
  patient: MedicalRecordPatientInfo & {
    /** Họ tên, quan hệ, địa chỉ người nhà đã ghép sẵn ("Trần Văn Khoa (chồng), 125/4 …"); `null` = chưa có. */
    relative: string | null;
    relativePhone: string | null;
    /** Địa chỉ theo từng ô của mẫu (tên đã tra); `provinceCode` là mã danh mục của hệ thống, bản in tự đổi sang mã chính thức. */
    addressParts: { street: string | null; neighborhood: string | null; ward: string | null; province: string | null; provinceCode: string | null } | null;
    /** Mã dân tộc của danh mục hệ thống — bản in tự đổi sang mã chính thức. */
    ethnicityCode: string | null;
    /** Quốc tịch khi KHÁC Việt Nam; người Việt Nam = `null` (ô "Ngoại kiều" để trống). */
    foreignNationality: string | null;
    /** Tiền sử sinh + số mũi đã tiêm tới ngày khám — chỉ in khi bệnh nhân dưới 16 tuổi lúc khám. */
    birthHistory?: MedicalRecordBirthHistory | null;
    vaccineCounts?: MedicalRecordVaccineCount[];
    /** Tiền sử sản phụ khoa đã ghép thành câu, đã bỏ phần người in không được xem (#360) — chỉ có ở lượt loại Sản phụ khoa. */
    obgynHistoryText?: string;
  };
  record: {
    /** "Số lưu trữ" (#269, mẫu MS 15/BV-01); `null` với lượt khám hoàn tất trước khi có tính năng. */
    archiveNo: string | null;
    /** Mã mẫu bệnh án chốt lúc hoàn tất khám (#359); `null`/vắng = 15/BV-01. */
    formCode?: string | null;
    /** Mã phiếu khám — in ở ô "Số ngoại trú" của mẫu. */
    encounterNo: string;
    checkedInAt: string;
    doctorName: string | null;
    departmentName: string | null;
    /** Chỉ có khi công ty có từ 2 chi nhánh; `null` = không in dòng Chi nhánh. */
    branchName: string | null;
    signedAt: string | null;
  };
  insurance?: MedicalRecordInsurance | null;
  vitalSigns: MedicalRecordVitalSigns | null;
  diagnoses: MedicalRecordDiagnosis[];
  notes: { reason: string; illness: string; preliminaryDiagnosis: string; generalExam: string; regionalExam: string; summary: string; prognosis: string; advice: string };
  /** Phiếu khám phụ khoa (#360): câu nối vào IV.2 và vị trí đánh dấu in ở trang hình kèm theo. */
  gynecologicalExam?: { text: string; marks: ExamMark[] } | null;
  /** Hướng điều trị + nội dung điều trị + hẹn tái khám (lời dặn nằm ở `notes.advice`, in ở mục X). */
  treatment?: MedicalRecordTreatment;
  paraclinicalResults: MedicalRecordParaclinicalResult[];
  /** Dịch vụ đã chỉ định nhưng khách không làm (#280) — bỏ trống/rỗng = không in mục này. */
  declinedOrderItems?: MedicalRecordDeclinedItem[];
  /** Phiếu thủ thuật đã ký của lượt khám (#374). */
  procedures?: SignedProcedure[];
  prescriptionItems: MedicalRecordPrescriptionItem[];
  prescriptionDocuments?: MedicalRecordPrescriptionDocument[];
  generatedAt: string;
  reason: string;
}

/** Một lượt khám: hai trang mẫu, rồi các trang kèm theo. */
function renderVisit(doc: EncounterMedicalRecordDocument, options: MedicalRecordPrintOptions): string {
  const { header } = options;
  const bundle = options.bundle ?? { includeParaclinical: true, includePrescriptions: true };
  const clinicMeta = [
    header.showAddress ? doc.clinic.address : null,
    header.showPhone ? doc.clinic.phone : null,
    header.showTaxCode && doc.clinic.taxCode ? `MST: ${doc.clinic.taxCode}` : null,
  ].filter((v): v is string => Boolean(v));
  const clinicHeader = `<div class="clinic-header"${header.showDivider ? '' : ' style="border-bottom: none;"'}>
    ${renderClinicLogo(doc.clinic, header)}
    ${header.showClinicName ? `<div class="clinic-name">${escapeHtml(doc.clinic.name)}</div>` : ''}
    <div class="clinic-meta">${clinicMeta.map(escapeHtml).join(' · ')}</div>
  </div>`;
  const patientLine = `${escapeHtml(doc.patient.fullName)} · Mã BN ${escapeHtml(doc.patient.patientCode)} · Số lưu trữ ${escapeHtml(doc.record.archiveNo ?? '—')}`;
  const followUp = doc.treatment?.followUpDateLabel ?? null;
  // Trang 1–2: đúng mẫu MS 15/BV-01. Rồi phiếu kết quả cận lâm sàng + đơn thuốc: logo, đầu trang, ghi chú cuối của Quản lý mẫu in chỉ áp cho các trang kèm này (#348).
  const clsSheets = (bundle.includeParaclinical ? doc.paraclinicalResults : [])
    .map(
      (r) => `<section class="attached">
    ${clinicHeader}
    <div class="doc-title">Phiếu kết quả ${escapeHtml(PARACLINICAL_KIND_LABEL[r.serviceKind].toLowerCase())}</div>
    <p class="meta">${patientLine}</p>
    ${renderParaclinicalResult(r)}
  </section>`,
    )
    .join('');

  const prescriptionSheet =
    bundle.includePrescriptions && doc.prescriptionItems.length > 0
      ? `<section class="attached">
    ${clinicHeader}
    <div class="doc-title">Đơn thuốc</div>
    <p class="meta">${patientLine}</p>
    <p class="meta">Chẩn đoán: ${doc.diagnoses.length > 0 ? doc.diagnoses.map((d) => `${escapeHtml(d.icd10Code)} ${escapeHtml(d.icd10Name)}`).join('; ') : '—'}</p>
    ${renderPrescription(doc.prescriptionItems, doc.prescriptionDocuments)}
    ${doc.notes.advice.trim() ? `<p class="note-section"><strong>Lời dặn:</strong> ${escapeHtml(doc.notes.advice.trim())}</p>` : ''}
    ${followUp ? `<p class="note-section"><strong>Hẹn tái khám:</strong> ${escapeHtml(followUp)}</p>` : ''}
  </section>`
      : '';

  const examDiagrams = renderGynecologicalExamSheet(doc.gynecologicalExam?.marks ?? []);
  const examDay = vnDateParts(doc.record.checkedInAt);
  const examSheet = examDiagrams
    ? `<section class="attached">
    ${clinicHeader}
    <div class="doc-title">Hình vẽ khám phụ khoa</div>
    <p class="meta" style="text-align:center">${patientLine}</p>
    <p class="meta" style="text-align:center">Sinh ngày ${doc.patient.dob.split('-').reverse().join('/')} · Khám ngày ${formatDate(doc.record.checkedInAt)}</p>
    ${examDiagrams}
    <div style="width:260px;margin:28px 0 0 auto;text-align:center;break-inside:avoid"><i>Ngày ${examDay.day} tháng ${examDay.month} năm ${examDay.year}</i><br><b>Bác sĩ khám bệnh</b><div style="height:64px"></div>${escapeHtml(doc.record.doctorName ?? '')}</div>
  </section>`
    : '';

  const diagnosisText = doc.diagnoses.map((d) => (d.icd10Code ? `${d.icd10Name} (${d.icd10Code})` : d.icd10Name)).join('; ');
  const procedureSheets = (doc.procedures ?? [])
    .map(
      (p) => `<section class="attached">
    ${clinicHeader}
    <div class="doc-title">Phiếu thủ thuật</div>
    <p class="meta">${patientLine}</p>
    ${renderProcedureSheet(p, diagnosisText)}
  </section>`,
    )
    .join('');

  const attached = `${examSheet}${procedureSheets}${clsSheets}${prescriptionSheet}`;
  const attachedFooter = `${options.footerNote?.trim() ? `<p class="footer-note">${escapeHtml(options.footerNote.trim())}</p>` : ''}<div class="footer">Xuất lúc ${formatDateTime(doc.generatedAt)} · Lý do xuất: ${escapeHtml(doc.reason)}</div>`;

  return `<div class="visit">
  ${renderRecordFormPages(doc.record.formCode, doc, options)}
  ${attached ? `${attached}${attachedFooter}` : ''}
</div>`;
}

/** `docs`: các lượt khám của MỘT bệnh nhân theo thứ tự in (cũ → mới); mỗi lượt bắt đầu ở tờ mới. */
export function renderMedicalRecordHtml(docs: EncounterMedicalRecordDocument[], options: MedicalRecordPrintOptions = DEFAULT_PRINT_OPTIONS): string {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Hồ sơ bệnh án — ${escapeHtml(docs[0]?.patient.fullName ?? '')}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif; font-size: 11.5px; line-height: 1.3; color: #0f172a; margin: 0; }
  .clinic-header { text-align: center; margin-bottom: 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
  .clinic-header .clinic-name { font-size: 15px; font-weight: 700; }
  .clinic-header .clinic-meta { font-size: 11px; color: #475569; }
  .clinic-header .clinic-logo { display: block; margin: 0 auto 4px; max-height: 48px; max-width: 45%; object-fit: contain; }
  .doc-title { text-align: center; font-size: 16px; font-weight: 700; margin: 6px 0 8px; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; }
  table.data-table th, table.data-table td { border: 1px solid #cbd5e1; padding: 4px 6px; font-size: 11px; }
  table.data-table tbody.rx-item { break-inside: avoid; }
  table.data-table th { background: #eff6ff; text-align: left; }
  .note-section { margin: 2px 0; white-space: pre-line; }
  .paraclinical-result { margin: 4px 0 8px; page-break-inside: avoid; }
  td.abnormal { font-weight: 700; text-decoration: underline; }
  .meta { color: #475569; font-size: 11px; margin: 2px 0; }
  .visit + .visit { break-before: page; }
  .attached { break-before: page; padding: 8px 14px; }
  .footer-note { margin-top: 18px; font-style: italic; border-left: 2px solid #94a3b8; padding-left: 8px; }
  .footer { margin-top: 24px; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 6px; }
${MS15_CSS}
</style>
</head>
<body>
  ${docs.map((doc) => renderVisit(doc, options)).join('\n')}
  <script>${MS15_FIT_SCRIPT}</script>
</body>
</html>`;
}
