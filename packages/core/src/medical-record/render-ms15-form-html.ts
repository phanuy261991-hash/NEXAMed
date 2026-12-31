import { procedureSummaryLine, proceduresTreatmentLine } from '@nexamed/shared';
import { ageAt, escapeHtml, formatDate, vnDateParts } from './medical-record-html-utils';
import { officialEthnicityCode, officialProvinceCode } from './official-codes';
import type { EncounterMedicalRecordDocument, MedicalRecordParaclinicalResult, MedicalRecordPrintOptions, MedicalRecordVitalSigns } from './render-patient-medical-record-html';

/**
 * Hai trang "BỆNH ÁN NGOẠI TRÚ" ĐÚNG mẫu MS 15/BV-01 của Bộ Y tế (Thông tư 32/2023/TT-BYT, Phụ lục XXVIII), dữ liệu lượt khám điền vào từng dòng và từng ô của mẫu
 * (docs/DECISIONS.md #348). Chỗ hệ thống chưa lưu thì để trống cho người ký ghi tay — KHÔNG thêm mục, KHÔNG đổi số thứ tự của mẫu.
 *
 * Trang giấy: khối `.ms15` dùng `@page ms15` riêng nên lề của mẫu không phụ thuộc lề cấu hình ở Quản lý mẫu in (lề đó chỉ áp cho các trang kèm theo).
 */

/** Dấu hiệu để adapter PDF nhúng font Tinos (cùng kích thước chữ với Times New Roman, có tiếng Việt). */
export const MS15_FONT_FAMILY = 'Tinos';

/** Dưới tuổi này bản in và tab Hồ sơ bệnh án tự nối tiền sử sinh + mũi đã tiêm vào "Tiền sử bản thân". */
export const PEDIATRIC_RECORD_MAX_AGE_YEARS = 16;

/** Bệnh nhân có dưới 16 tuổi vào lúc khám không (theo ngày Việt Nam). */
export function isPediatricAt(dob: string, atIso: string): boolean {
  return ageAt(dob, atIso).years < PEDIATRIC_RECORD_MAX_AGE_YEARS;
}

export interface MedicalRecordBirthHistory {
  gestationalAgeWeeks: number | null;
  /** Tên mục danh mục "Cách sinh" (đã tra). */
  deliveryMethodLabel: string | null;
  birthWeightGram: number | null;
  birthLengthMm: number | null;
  birthHeadCircumferenceMm: number | null;
  apgar1: number | null;
  apgar5: number | null;
  note: string | null;
}

export interface MedicalRecordVaccineCount {
  vaccineName: string;
  doses: number;
}

/** Phần khai thêm ở Quản lý mẫu in cho hai trang theo mẫu Bộ Y tế. */
export interface MedicalRecordFormOptions {
  /** Tên Sở Y tế; rỗng = để dòng chấm. */
  healthDepartment: string;
  /** Vai trò người ký bên trái; rỗng = không in ô ký trái. */
  leftSignerRole: string;
  leftSignerName: string;
  /** Vai trò người ký bên phải (bác sĩ của lượt khám). */
  rightSignerRole: string;
}

export const DEFAULT_MEDICAL_RECORD_FORM_OPTIONS: MedicalRecordFormOptions = {
  healthDepartment: '',
  leftSignerRole: 'Giám đốc bệnh viện',
  leftSignerName: '',
  rightSignerRole: 'Bác sỹ khám bệnh',
};

/** Vùng nội dung của một tờ (px, 96 dpi) sau khi trừ lề `@page ms15`. */
const PAGE_CONTENT_HEIGHT_PX = 1040;
const LINE_MAX_PX = 23;
const LINE_MIN_PX = 20;

export const MS15_CSS = `
  @page ms15 { size: A4; margin: 12mm 6.9mm 9mm 15.3mm; }
  .ms15 { --h: ${LINE_MAX_PX}px; page: ms15; width: 709px; padding-right: 14px; color: #000; font-family: ${MS15_FONT_FAMILY}, 'Times New Roman', serif; font-size: 15px; font-size-adjust: none; line-height: var(--h); }
  .ms15 + .ms15 { break-before: page; }
  .ms15 b { font-weight: 700; }
  .ms15 .f { position: relative; z-index: 0; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .ms15 .dots { position: absolute; z-index: -1; left: 0; right: 0; height: 0; border-top: 1.5px dotted #333; }
  .ms15 .f > b, .ms15 .f > i, .ms15 .l { background: #fff; padding-right: 4px; }
  .ms15 .l { flex: none; white-space: nowrap; }
  .ms15 .r { display: flex; align-items: flex-start; }
  .ms15 .r > .f { flex: 1; min-height: var(--h); }
  .ms15 .r > .f + .l { padding-left: 4px; }
  .ms15 .m { min-height: calc(var(--n, 1) * var(--h)); }
  .ms15 .half { display: flex; width: 380px; }
  .ms15 .half.gap { padding-right: 20px; }
  .ms15 .bx { display: inline-flex; flex: none; margin-left: 3px; }
  .ms15 .bx i { display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin-left: -1.4px; border: 1.4px solid #000; background: #fff; font-style: normal; font-size: 15px; line-height: 1; }
  .ms15 .h { break-after: avoid; font-weight: 700; font-size: 16px; }
  .ms15 .top { display: grid; grid-template-columns: 218px minmax(0, 1fr) 188px; column-gap: 12px; }
  .ms15 h1 { margin: 0; font-size: 24px; font-weight: 700; line-height: 30px; text-align: center; white-space: nowrap; }
  .ms15 .admin { display: flex; flex-direction: column; gap: 2px; }
  .ms15 .keep { margin-top: -4px; padding-top: 4px; break-inside: avoid; }
  .ms15 .v { position: relative; float: right; width: 158px; margin: -4px -14px 4px 10px; border: 1.4px solid #000; background: #fff; padding: 2px 5px; font-style: italic; }
  .ms15 .sign { display: grid; grid-template-columns: 1fr 1fr; text-align: center; break-inside: avoid; }
  .ms15 .sign .name { margin: 30px 30px 0 0; text-align: left; }
  .ms15 .sign .name + .name, .ms15 .sign .blank + .name { margin-right: 0; margin-left: 30px; }
  .ms15.tight .sign .name { margin-top: 20px; }
  .ms15 .box { margin-right: -14px; border: 1.6px solid #000; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .ms15 .box > .in { padding: 6px 14px 0 10px; }
  .ms15 .files { display: grid; grid-template-columns: 1.35fr .95fr 1.05fr; border-top: 1px solid #000; break-inside: avoid; }
  .ms15 .files .row { display: grid; grid-template-columns: 1fr 78px; border-bottom: 1px dotted #444; }
  .ms15 .files .row:last-child { border-bottom: 0; }
  .ms15 .files .row > :last-child { border-left: 1px solid #000; text-align: center; }
  .ms15 .files .col { display: flex; flex-direction: column; justify-content: space-between; padding: 0 6px; }
`;

/**
 * Vừa khít một tờ như mẫu giấy: nội dung dài thì bỏ dòng trống, rồi thu khoảng cách dòng 23 → 20px; nội dung ngắn thì thêm dòng chấm trống cho đầy tờ; cuối cùng vẽ dòng chấm. Dài hơn nữa
 * thì chảy sang tờ tiếp với số tờ ít nhất, KHÔNG cắt chữ. Màn "Quản lý mẫu in" dùng lại đúng hàm này cho bản xem trước.
 */
export const MS15_FIT_FUNCTION = `function fitMs15Pages(root) {
    root.querySelectorAll('.ms15').forEach(function (page) {
      var blocks = Array.prototype.slice.call(page.querySelectorAll('.m[data-lines]'));
      // Từ tờ thứ hai, khối không được cắt đôi làm hao vài dòng mỗi tờ nên tính sức chứa thấp hơn.
      var sheets = function () { return page.offsetHeight <= ${PAGE_CONTENT_HEIGHT_PX} ? 1 : Math.max(2, Math.ceil(page.offsetHeight / ${PAGE_CONTENT_HEIGHT_PX - 100})); };
      var fits = function () { return sheets() <= 1; };
      var setLine = function (value) { page.style.setProperty('--h', value + 'px'); };
      blocks.forEach(function (b) { b.style.setProperty('--n', 1); });
      var h = ${LINE_MAX_PX};
      var least = sheets();
      for (var value = h - 1; value >= ${LINE_MIN_PX}; value -= 1) {
        setLine(value);
        if (sheets() < least) { least = sheets(); h = value; }
      }
      if (least > 1) page.classList.add('tight');
      if (least > 1 && !fits()) page.classList.remove('tight');
      else if (least > 1) h = ${LINE_MIN_PX};
      setLine(h);
      var open = blocks.map(function (b) { return { el: b, base: Number(b.dataset.lines), n: Math.round(b.offsetHeight / h) }; });
      // Chặn trên phòng nơi không đo được chiều cao (trang đang ẩn).
      for (var added = 0; added < 200 && fits() && open.length > 0; added += 1) {
        open.sort(function (a, b) { return a.n / a.base - b.n / b.base; });
        var next = open[0];
        next.el.style.setProperty('--n', next.n + 1);
        if (fits()) next.n += 1;
        else { next.el.style.setProperty('--n', next.n); open.shift(); }
      }
      // Dòng chấm là nét vẽ thật (viền chấm) để in sắc nét; ảnh nền lặp bị nhoè khi in PDF.
      page.querySelectorAll('.f').forEach(function (f) {
        var count = Math.round(f.offsetHeight / h);
        for (var i = 1; i <= count; i += 1) {
          var dots = document.createElement('span');
          dots.className = 'dots';
          dots.style.top = i * h - 4 + 'px';
          f.appendChild(dots);
        }
      });
    });
}`;

/** Kịch bản nhúng trong PDF. Adapter PDF chờ `window.__nexamedPdfReady` trước khi in. */
export const MS15_FIT_SCRIPT = `${MS15_FIT_FUNCTION}
document.body.offsetHeight;
window.__nexamedPdfReady = document.fonts.ready.then(function () { fitMs15Pages(document); });`;

const esc = (value: string | null | undefined): string => escapeHtml((value ?? '').trim());
const boxes = (text: string, length = text.length): string =>
  `<span class="bx">${[...text.padEnd(length, ' ')].map((c) => `<i>${escapeHtml(c.trim())}</i>`).join('')}</span>`;
const tick = (on: boolean): string => boxes(on ? 'X' : ' ');
/** Chỗ điền có dòng chấm; `html` đã thoát ký tự. */
const fill = (html = '', style = ''): string => `<span class="f"${style ? ` style="${style}"` : ''}>${html || '&nbsp;'}</span>`;
const label = (html: string, style = ''): string => `<span class="l"${style ? ` style="${style}"` : ''}>${html}</span>`;
const row = (...cells: string[]): string => `<div class="r">${cells.join('')}</div>`;
const half = (gap: boolean, ...cells: string[]): string => `<span class="half r${gap ? ' gap' : ''}">${cells.join('')}</span>`;
/** Mục nhiều dòng: nhãn rồi nội dung trên các dòng chấm. `lines` = số dòng tối thiểu của mẫu giấy (bỏ trống = theo nội dung). */
const block = (labelHtml: string, text: string, lines?: number): string =>
  `<div class="f m"${lines ? ` data-lines="${lines}" style="--n:${lines}"` : ''}>${labelHtml} ${esc(text)}</div>`;
const signatureDate = (iso: string): string => {
  const p = vnDateParts(iso);
  return `Ngày ${p.day} tháng ${p.month} năm ${p.year}`;
};

const decimal = (n: number, digits = 1): string => String(Number(n.toFixed(digits))).replace('.', ',');
const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** "Sinh đủ tháng (39 tuần), sinh thường, nặng 3,2 kg, dài 50 cm, vòng đầu 34 cm, Apgar 8/9" — rỗng khi chưa ghi gì. */
export function formatBirthHistoryText(birth: MedicalRecordBirthHistory | null | undefined): string {
  if (!birth) return '';
  const weeks = birth.gestationalAgeWeeks;
  const term = weeks === null ? '' : weeks < 37 ? 'non tháng' : weeks < 42 ? 'đủ tháng' : 'già tháng';
  const method = birth.deliveryMethodLabel?.trim() ?? '';
  const apgar = [birth.apgar1, birth.apgar5];
  const parts = [
    weeks === null ? '' : `${term} (${weeks} tuần)`,
    method ? method.charAt(0).toLocaleLowerCase('vi-VN') + method.slice(1) : '',
    birth.birthWeightGram === null ? '' : `nặng ${decimal(birth.birthWeightGram / 1000, 2)} kg`,
    birth.birthLengthMm === null ? '' : `dài ${decimal(birth.birthLengthMm / 10)} cm`,
    birth.birthHeadCircumferenceMm === null ? '' : `vòng đầu ${decimal(birth.birthHeadCircumferenceMm / 10)} cm`,
    apgar.every((v) => v === null) ? '' : `Apgar ${apgar.map((v) => v ?? '–').join('/')}`,
    birth.note?.trim() ?? '',
  ].filter(Boolean);
  if (parts.length === 0) return '';
  return weeks === null ? `Tiền sử sinh: ${parts.join(', ')}` : `Sinh ${parts.join(', ')}`;
}

function personalHistoryText(doc: EncounterMedicalRecordDocument): string {
  const { patient } = doc;
  const child = isPediatricAt(patient.dob, doc.record.checkedInAt);
  const vaccines = child ? (patient.vaccineCounts ?? []) : [];
  return [
    patient.conditionNames.join(', '),
    patient.personalHistory?.trim() ?? '',
    child ? formatBirthHistoryText(patient.birthHistory) : '',
    patient.obgynHistoryText?.trim() ?? '',
    vaccines.length > 0 ? `Đã tiêm: ${vaccines.map((v) => `${v.vaccineName}: ${v.doses} mũi`).join('; ')}` : '',
    `Dị ứng: ${patient.allergenNames.length > 0 ? patient.allergenNames.join(', ') : 'chưa ghi nhận'}`,
  ]
    .filter(Boolean)
    .map(sentence)
    .join(' ');
}

/** Toàn thân: phần bác sĩ ghi, rồi các số đo mà mẫu không có ô riêng. */
function generalExamText(general: string, v: MedicalRecordVitalSigns | null): string {
  const bmi = v?.weightGram && v.heightMm ? v.weightGram / 1000 / (v.heightMm / 1000) ** 2 : null;
  const measures = [
    v?.heightMm ? `chiều cao ${decimal(v.heightMm / 10)} cm` : '',
    v?.headCircumferenceMm ? `vòng đầu ${decimal(v.headCircumferenceMm / 10)} cm` : '',
    bmi === null ? '' : `BMI ${decimal(bmi)}`,
    v?.spo2 ? `SpO2 ${v.spo2}%` : '',
  ]
    .filter(Boolean)
    .join('; ');
  return [general.trim(), measures ? `${measures.charAt(0).toLocaleUpperCase('vi-VN')}${measures.slice(1)}.` : ''].filter(Boolean).join('\n');
}

const MAX_LISTED_INDICATORS = 5;

/** Một kết quả cận lâm sàng đã duyệt trên dòng tóm tắt: kết luận của bác sĩ; chưa có kết luận thì nêu chỉ số ngoài khoảng tham chiếu (hoặc mọi chỉ số khi phiếu ngắn). */
function resultSummary(r: MedicalRecordParaclinicalResult): string {
  const text = r.conclusionText ?? r.descriptionText;
  if (text) return `${r.serviceName}: ${text}`;
  const filled = r.indicators.filter((i) => i.valueText);
  const shown = filled.length <= MAX_LISTED_INDICATORS ? filled : filled.filter((i) => i.abnormal);
  if (shown.length === 0) return `${r.serviceName}: xem phiếu kết quả`;
  return `${r.serviceName}: ${shown.map((i) => `${i.name} ${i.valueText}${i.unit ? ` ${i.unit}` : ''}${i.abnormal ? ' (ngoài khoảng tham chiếu)' : ''}`).join(', ')}`;
}

const paraclinicalText = (results: MedicalRecordParaclinicalResult[]): string => results.map((r) => sentence(resultSummary(r).trim())).join('\n');

function declinedText(doc: EncounterMedicalRecordDocument): string {
  const items = doc.declinedOrderItems ?? [];
  if (items.length === 0) return '';
  return `Không thực hiện: ${items.map((i) => `${i.serviceName} (${i.reasonLabel}${i.note ? ` — ${i.note}` : ''})`).join('; ')}.`;
}

function treatedText(doc: EncounterMedicalRecordDocument): string {
  const drugs = doc.prescriptionItems.map((i) => `${i.drugName}, ${i.quantity}${i.unitCode ? ` ${i.unitCode}` : ''}`).join('; ');
  const care = [doc.treatment?.content.trim() ?? '', drugs].filter(Boolean).map(sentence).join(' ');
  // Mỗi phiếu thủ thuật đã ký một dòng, nguyên phiếu ở trang kèm (#374).
  return [...(doc.procedures ?? []).map(procedureSummaryLine), care].filter(Boolean).join('\n');
}

const icdBoxes = (code: string | undefined): string => boxes((code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(), 4);
const withNote = (d: { icd10Name: string; note: string | null }): string => `${d.icd10Name}${d.note?.trim() ? ` (${d.note.trim()})` : ''}`;

/** Số thẻ BHYT: thẻ 15 ký tự chia đúng 5 ô của mẫu (2/1/2/2/8); thẻ mới 12 số không chia được theo ô cũ nên in liền một ô. */
function insuranceBoxes(cardNo: string | null): string {
  const compact = (cardNo ?? '').replace(/\s/g, '').toUpperCase();
  const widths = [42, 34, 40, 40, 92];
  if (compact && compact.length !== 15) return `<span class="bx"><i style="width:${widths.reduce((a, b) => a + b, 0)}px;letter-spacing:1px">${escapeHtml(compact)}</i></span>`;
  const cuts = [0, 2, 3, 5, 7, 15];
  return `<span class="bx">${widths.map((w, i) => `<i style="width:${w}px;letter-spacing:.5px">${escapeHtml(compact.slice(cuts[i], cuts[i + 1]))}</i>`).join('')}</span>`;
}

function renderRecordPage(doc: EncounterMedicalRecordDocument, options: MedicalRecordPrintOptions, form: MedicalRecordFormOptions): string {
  const { patient, record, notes, vitalSigns: v } = doc;
  const born = vnDateParts(`${patient.dob.slice(0, 10)}T00:00:00.000Z`);
  const age = ageAt(patient.dob, record.checkedInAt);
  const youngAge = age.months >= 36 ? '' : ` (${age.months >= 1 ? `${age.months} tháng` : `${age.days} ngày`})`;
  const at = vnDateParts(record.checkedInAt);
  const card = doc.insurance && !doc.insurance.selfPay ? doc.insurance : null;
  const hasCard = card !== null && (card.cardNo !== null || card.cardNoUnreadable);
  const shownCard = options.insurance?.show && card?.cardNo ? card : null;
  const cardTo = shownCard?.validTo ? vnDateParts(shownCard.validTo) : null;
  const primary = doc.diagnoses.find((d) => d.type === 'PRIMARY') ?? doc.diagnoses[0];
  const from = formatDate(record.checkedInAt);
  const to = doc.treatment?.followUpDate ? formatDate(doc.treatment.followUpDate) : from;
  const withDeclined = options.bundle?.includeDeclined !== false;
  const vital = (name: string, value: string, unit: string): string => row(label(name), fill(value, 'text-align:center;font-style:normal;white-space:nowrap'), label(unit, 'padding:0 0 0 3px'));
  const a = patient.addressParts;

  return `<section class="ms15">
<div class="top">
<div>${row(label('Sở Y tế:'), fill(esc(form.healthDepartment)))}${row(label('Bệnh viện:'), fill(esc([doc.clinic.name, record.branchName].filter(Boolean).join(' – '))))}</div>
<div><h1>BỆNH ÁN NGOẠI TRÚ</h1>${row(label('KHOA:'), fill(esc(record.departmentName)))}</div>
<div><div>MS: 15/BV-01</div>${row(label('Số ngoại trú:'), fill(esc(record.encounterNo)))}${row(label('Số lưu trữ:'), fill(esc(record.archiveNo)))}</div>
</div>
<div class="r" style="justify-content:space-between;margin-top:8px"><span class="h">I. HÀNH CHÍNH:</span><span>Tuổi${youngAge}</span></div>
<div class="admin">
${row(label('1. Họ và tên <i>(In hoa):</i>'), fill(`<b>${esc(patient.fullName.toLocaleUpperCase('vi-VN'))}</b>`), label('2. Sinh ngày:'), boxes(born.day), boxes(born.month), boxes(born.year), '<span style="width:8px"></span>', boxes(String(age.years).padStart(2, '0')))}
${row(half(false, label('3. Giới:', 'width:92px'), label('1. Nam'), tick(patient.genderLabel === 'Nam'), label('2. Nữ', 'padding-left:34px'), tick(patient.genderLabel === 'Nữ')), label('4. Nghề nghiệp:'), fill(esc(patient.occupation)), boxes('', 2))}
${row(half(true, label('5. Dân tộc:'), fill(esc(patient.ethnicity)), boxes(officialEthnicityCode(patient.ethnicityCode) ?? '', 2)), label('6. Ngoại kiều:'), fill(esc(patient.foreignNationality)), boxes('', 2))}
${row(label('7. Địa chỉ: Số nhà'), fill(esc(a?.street), 'flex:0 1 auto;min-width:74px;max-width:190px'), label('Thôn, phố'), fill(esc(a?.neighborhood)), label('Xã, phường'), fill(esc(a?.ward)))}
${row(half(true, label('Huyện (Q, Tx)'), fill(), boxes('', 2)), label('Tỉnh, thành phố'), fill(esc(a?.province)), boxes(officialProvinceCode(a?.provinceCode) ?? '', 2))}
${row(label('8. Nơi làm việc:'), fill(), label('9. Đối tượng:'), label('<i>1.BHYT</i>'), tick(hasCard), label('<i>2.Thu phí</i>', 'padding-left:5px'), tick(Boolean(doc.insurance) && !hasCard), label('<i>3.Miễn</i>', 'padding-left:5px'), tick(false), label('<i>4.Khác</i>', 'padding-left:5px'), tick(false))}
${row(label('10. BHYT giá trị đến ngày'), fill(cardTo?.day, 'flex:0 0 34px'), label('tháng'), fill(cardTo?.month, 'flex:0 0 34px'), label('năm'), fill(cardTo?.year, 'flex:0 0 58px'), label('Số thẻ BHYT'), '<span style="flex:1"></span>', insuranceBoxes(shownCard?.cardNo ?? null))}
<div class="f"><span class="l">11. Họ tên, địa chỉ người nhà khi cần báo tin:</span> ${esc(patient.relative)}</div>
${row(fill(), label('Điện thoại số', 'padding-left:6px'), fill(esc(patient.relativePhone)))}
${row(label('12. Đến khám bệnh lúc:'), fill(at.hour, 'flex:0 0 38px'), label('giờ'), fill(at.minute, 'flex:0 0 38px'), label('phút'), label('ngày'), fill(at.day, 'flex:0 0 38px'), label('tháng'), fill(at.month, 'flex:0 0 38px'), label('năm'), fill(at.year, 'flex:0 0 56px'))}
${row(label('13. Chẩn đoán của nơi giới thiệu:'), fill(), label('1. Y tế', 'padding-left:6px'), tick(false), label('2. Tự đến', 'padding-left:8px'), tick(false))}
</div>
${block('<b class="h">II. LÝ DO VÀO VIỆN:</b>', notes.reason)}
<div class="h">III. HỎI BỆNH:</div>
${block('<b>1. Quá trình bệnh lý:</b>', notes.illness, 3)}
<div><b>2. Tiền sử bệnh:</b></div>
${block('<span class="l">+ Bản thân:</span>', personalHistoryText(doc))}
${block('<span class="l">+ Gia đình:</span>', patient.familyHistoryLines.map(sentence).join(' '))}
<div class="keep"><div class="v">${vital('Mạch', v?.pulse != null ? String(v.pulse) : '', 'lần/ph')}${vital('Nhiệt độ', v?.temperatureC != null ? decimal(v.temperatureC) : '', '<sup style="line-height:0;font-size:9px">0</sup>C')}${vital('Huyết áp', v?.bpSystolic != null && v.bpDiastolic != null ? `${v.bpSystolic}/${v.bpDiastolic}` : '/', 'mmHg')}${vital('Nhịp thở', v?.respiratoryRate != null ? String(v.respiratoryRate) : '', 'lần/ph')}${vital('Cân nặng', v?.weightGram != null ? decimal(v.weightGram / 1000, 2) : '', 'kg')}</div>
<div class="h">IV. KHÁM BỆNH:</div>
<div style="overflow:hidden"><div class="f m" style="--n:4"><b>1. Toàn thân:</b> ${esc(generalExamText(notes.generalExam, v))}</div></div>
<div style="clear:both"></div></div>
${block('<b>2. Các bộ phận:</b>', [notes.regionalExam, doc.gynecologicalExam?.text ?? ''].filter((t) => t.trim()).join('\n'), 4)}
${block('<b>3. Tóm tắt kết quả cận lâm sàng:</b>', [paraclinicalText(doc.paraclinicalResults), withDeclined ? declinedText(doc) : ''].filter(Boolean).join('\n'), 2)}
${block('<b>4. Chẩn đoán ban đầu:</b>', notes.preliminaryDiagnosis)}
${block('<b>5. Đã xử lý <span style="font-weight:400;font-style:italic">(thuốc, chăm sóc)</span>:</b>', treatedText(doc), 3)}
${row(`<div class="f"><b>6. Chẩn đoán khi ra viện:</b> ${primary ? esc(withNote(primary)) : ''}</div>`, label('Mã', 'padding-left:6px'), icdBoxes(primary?.icd10Code))}
${row(label('<b>7. Điều trị ngoại trú từ ngày</b>'), fill(from, 'flex:0 0 92px;text-align:center'), label('đến ngày', 'padding-left:6px'), fill(to, 'flex:0 0 92px;text-align:center'))}
<div class="sign">
<div>&nbsp;<div class="h">${esc(form.leftSignerRole)}</div></div><div><i>${signatureDate(record.checkedInAt)}</i><div class="h">${esc(form.rightSignerRole)}</div></div>
${form.leftSignerRole.trim() ? `<div class="name">${row(label('Họ và tên'), fill(esc(form.leftSignerName)))}</div>` : '<div class="blank"></div>'}<div class="name">${row(label('Họ và tên'), fill(esc(record.doctorName)))}</div>
</div>
</section>`;
}

const plain = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

/** Số tờ phiếu kết quả đã duyệt theo loại của bảng "Hồ sơ, phim, ảnh" (loại chẩn đoán hình ảnh nhận theo tên dịch vụ). */
export function countRecordSheets(results: Pick<MedicalRecordParaclinicalResult, 'serviceName' | 'serviceKind'>[]): { xray: number; ct: number; ultrasound: number; lab: number; other: number } {
  const count = { xray: 0, ct: 0, ultrasound: 0, lab: 0, other: 0 };
  for (const r of results) {
    const name = plain(r.serviceName);
    if (r.serviceKind === 'LAB') count.lab += 1;
    else if (/sieu am/.test(name)) count.ultrasound += 1;
    else if (/\bct\b|cat lop|scanner/.test(name)) count.ct += 1;
    else if (/x\s*-?\s*quang|\bxq\b/.test(name)) count.xray += 1;
    else count.other += 1;
  }
  return count;
}

function renderSummaryPage(doc: EncounterMedicalRecordDocument): string {
  const { notes, treatment } = doc;
  const primary = doc.diagnoses.find((d) => d.type === 'PRIMARY') ?? doc.diagnoses[0];
  const others = doc.diagnoses.filter((d) => d !== primary);
  // Mẫu chỉ có một hàng ô mã cho bệnh kèm theo: mã đầu vào ô, từ bệnh thứ hai ghi mã ngay sau tên.
  const othersText = others.map((d, i) => `${withNote(d)}${i > 0 && d.icd10Code ? ` (${d.icd10Code})` : ''}`).join('; ');
  const count = countRecordSheets(doc.paraclinicalResults);
  const directions = [treatment?.directionLabels.join('; ') ?? '', treatment?.content.trim() ?? ''].filter(Boolean).map(sentence).join(' ');
  const treatmentText = [directions, proceduresTreatmentLine(doc.procedures ?? [])].filter(Boolean).join('\n');
  const next = [notes.advice.trim(), treatment?.followUpDateLabel ? `Hẹn tái khám: ${treatment.followUpDateLabel}.` : ''].filter(Boolean).join('\n');
  const fileRow = (name: string, sheets: number): string => `<div class="row"><span style="padding-left:8px">- ${name}</span><span>${sheets > 0 ? sheets : ''}</span></div>`;
  const handover = (title: string, border: boolean): string => `<div class="col" style="flex:1${border ? ';border-bottom:1px solid #000' : ''}"><b style="text-align:center">${title}</b><span>Họ tên…………………</span></div>`;

  return `<section class="ms15">
<div class="h" style="font-size:18px">TỔNG KẾT BỆNH ÁN:</div>
<div class="box"><div class="in">
${block('<b>1. Quá trình bệnh lý và diễn biến lâm sàng:</b>', notes.summary.trim() || notes.illness, 9)}
${block('<b>2. Tóm tắt kết quả xét nghiệm cận lâm sàng có giá trị chẩn đoán:</b>', paraclinicalText(doc.paraclinicalResults), 6)}
<div><b>3. Chẩn đoán ra viện:</b></div>
<div class="r"><div style="flex:1;min-width:0">${block('<span class="l">- Bệnh chính:</span>', primary ? withNote(primary) : '')}</div><span style="margin-left:6px">${icdBoxes(primary?.icd10Code)}</span></div>
<div class="r"><div style="flex:1;min-width:0">${block('<span class="l">- Bệnh kèm theo <i>(nếu có):</i></span>', othersText)}</div><span style="margin-left:6px">${icdBoxes(others[0]?.icd10Code)}</span></div>
${block('<b>4. Phương pháp điều trị:</b>', treatmentText, 5)}
${block('<b>5. Tình trạng người bệnh ra viện:</b>', notes.prognosis, 5)}
${block('<b>6. Hướng điều trị và các chế độ tiếp theo:</b>', next, 5)}
</div>
<div class="files">
<div style="border-right:1px solid #000"><div style="text-align:center;border-bottom:1px solid #000"><b>Hồ sơ, phim, ảnh</b></div><div class="row" style="text-align:center;font-weight:700;border-bottom:1px solid #000"><span>Loại</span><span>Số tờ</span></div>${fileRow('X - quang', count.xray)}${fileRow('CT Scanner', count.ct)}${fileRow('Siêu âm', count.ultrasound)}${fileRow('Xét nghiệm', count.lab)}${fileRow('Khác……………', count.other)}${fileRow('Toàn bộ hồ sơ', 0)}</div>
<div style="display:flex;flex-direction:column;border-right:1px solid #000">${handover('Người giao hồ sơ:', true)}${handover('Người nhận hồ sơ:', false)}</div>
<div class="col"><div style="text-align:center">${signatureDate(doc.record.signedAt ?? doc.record.checkedInAt)}<br><b>Bác sỹ điều trị</b></div>${row(label('Họ tên'), fill(esc(doc.record.doctorName)))}</div>
</div></div>
</section>`;
}

/** Hai trang của mẫu MS 15/BV-01 (chưa gồm CSS và kịch bản vừa trang: `MS15_CSS`, `MS15_FIT_SCRIPT`). */
export function renderMs15FormPages(doc: EncounterMedicalRecordDocument, options: MedicalRecordPrintOptions): string {
  const form = { ...DEFAULT_MEDICAL_RECORD_FORM_OPTIONS, ...options.form };
  return `${renderRecordPage(doc, options, form)}\n${renderSummaryPage(doc)}`;
}
