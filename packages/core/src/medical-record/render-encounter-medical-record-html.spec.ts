import { describe, expect, it } from 'vitest';
import { countRecordSheets, formatBirthHistoryText } from './render-ms15-form-html';
import { renderMedicalRecordHtml, type EncounterMedicalRecordDocument, type MedicalRecordPrintOptions } from './render-patient-medical-record-html';

const base = (over: Partial<EncounterMedicalRecordDocument> = {}): EncounterMedicalRecordDocument => ({
  clinic: { name: 'Phòng khám Sao Mai', address: '12 Lê Lợi, Quận 1', phone: '0281234567', taxCode: '0312345678' },
  patient: {
    patientCode: 'BN2610000001',
    fullName: 'Nguyễn Thị Hương',
    dob: '1988-03-04',
    genderLabel: 'Nữ',
    phone: '0903112455',
    address: '125/4 Nguyễn Thị Minh Khai, Bến Thành, TP. Hồ Chí Minh',
    nationalId: '079188004521',
    occupation: 'Giáo viên',
    ethnicity: 'Kinh',
    nationality: 'Việt Nam',
    personalHistory: 'Không hút thuốc',
    allergenNames: ['Penicillin'],
    conditionNames: ['Đái tháo đường type 2'],
    familyHistoryLines: ['Mẹ: Tăng huyết áp'],
    relative: 'Trần Văn Khoa (chồng), 125/4 Nguyễn Thị Minh Khai',
    relativePhone: '0908774112',
    addressParts: { street: '125/4', neighborhood: 'Nguyễn Thị Minh Khai', ward: 'Phường Bến Thành', province: 'Thành phố Hồ Chí Minh', provinceCode: '29' },
    ethnicityCode: '1',
    foreignNationality: null,
  },
  record: {
    archiveNo: 'LT2026-000042',
    encounterNo: 'LK0042',
    checkedInAt: '2026-10-20T01:15:00.000Z',
    doctorName: 'BS. Trần Văn Bình',
    departmentName: 'Khoa Nội',
    branchName: null,
    signedAt: '2026-10-20T07:30:00.000Z',
  },
  insurance: null,
  vitalSigns: { measuredAt: '2026-10-20T01:20:00.000Z', pulse: 88, temperatureC: 38.2, bpSystolic: 118, bpDiastolic: 76, respiratoryRate: 18, spo2: 98, weightGram: 54000, heightMm: 1580 },
  diagnoses: [
    { icd10Code: 'J02.9', icd10Name: 'Viêm họng cấp', type: 'SECONDARY', note: null },
    { icd10Code: 'J06.9', icd10Name: 'Nhiễm khuẩn hô hấp trên', type: 'PRIMARY', note: null },
  ],
  notes: { reason: 'Ho khan, sốt nhẹ', illness: 'Khởi phát 3 ngày', preliminaryDiagnosis: 'Viêm đường hô hấp trên', generalExam: 'Tỉnh', regionalExam: 'Phổi không rales', summary: 'Tóm tắt ngắn', prognosis: 'Tiên lượng tốt', advice: 'Uống nhiều nước' },
  treatment: { directionLabels: ['Kê đơn thuốc', 'Hẹn tái khám'], content: 'Điều trị triệu chứng', advice: '', followUpDateLabel: 'Thứ Ba, 27/10/2026' },
  paraclinicalResults: [],
  prescriptionItems: [],
  generatedAt: '2026-10-30T03:00:00.000Z',
  reason: 'Giao hồ sơ cho bệnh nhân',
  ...over,
});

const renderEncounterMedicalRecordHtml = (doc: EncounterMedicalRecordDocument, options?: MedicalRecordPrintOptions): string => renderMedicalRecordHtml([doc], options);

const cls = (name: string, abnormal = false) => ({
  itemId: `i-${name}`,
  serviceName: name,
  serviceKind: 'LAB' as const,
  signedAt: '2026-10-20T03:05:00.000Z',
  indicators: [{ name: 'Bạch cầu (WBC)', valueText: '11,4', referenceText: '4,0 – 10,0', unit: 'G/L', abnormal }],
  descriptionText: null,
  conclusionText: 'Bạch cầu tăng nhẹ',
  imageCount: 0,
});
const rx = [{ drugName: 'Paracetamol 500 mg', doseSummary: 'Sáng 1 viên, Chiều 1 viên', durationDays: 5, quantity: 10, unitCode: 'VIEN', instruction: 'Uống sau ăn' }];
/** Số trang kèm theo (phiếu kết quả, đơn thuốc) sau hai trang mẫu. */
const attachedPages = (html: string): number => (html.match(/<section class="attached">/g) ?? []).length;
const formPages = (html: string): string[] => html.split('<section class="ms15">').slice(1);
/** Chữ thuần của bản in: bỏ thẻ, gộp khoảng trắng — để kiểm nội dung từng dòng của mẫu, không bám vào thẻ HTML. */
const textOf = (html: string): string =>
  html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const page = (html: string, index: 0 | 1): string => textOf(`<section>${formPages(html)[index]!}`);

describe('renderEncounterMedicalRecordHtml — tệp PDF kết quả của đối tác (#291)', () => {
  const render = (extra: { imageCount?: number; pdfCount?: number; pdfAttachedCount?: number }) =>
    renderEncounterMedicalRecordHtml(base({ paraclinicalResults: [{ ...cls('Công thức máu'), ...extra }] }), defaultOptions());

  it('PDF đã ghép vào cuối bộ hồ sơ: ghi chú chỉ đường tới các trang cuối', () => {
    const html = render({ pdfCount: 2, pdfAttachedCount: 2 });
    expect(html).toContain('Kèm 2 tệp PDF kết quả của đối tác — xem ở các trang cuối bộ hồ sơ.');
    expect(html).not.toContain('xem trong hệ thống');
  });

  it('PDF chưa ghép được (hỏng/có mật khẩu) hoặc chưa ghép: báo xem trong hệ thống, không hứa trang cuối', () => {
    expect(render({ pdfCount: 1, pdfAttachedCount: 0 })).toContain('Có 1 tệp PDF kết quả của đối tác — xem trong hệ thống.');
    expect(render({ pdfCount: 2, pdfAttachedCount: 1 })).toContain('Có 2 tệp PDF kết quả của đối tác — xem trong hệ thống.');
    expect(render({ pdfCount: 1 })).toContain('Có 1 tệp PDF kết quả của đối tác — xem trong hệ thống.');
  });

  it('không có PDF thì không có ghi chú PDF; ảnh đính kèm đếm riêng, không lẫn PDF', () => {
    const none = render({ imageCount: 0 });
    expect(none).not.toContain('tệp PDF');
    const both = render({ imageCount: 2, pdfCount: 1, pdfAttachedCount: 1 });
    expect(both).toContain('Có 2 hình ảnh đính kèm — xem trong hệ thống.');
    expect(both).toContain('Kèm 1 tệp PDF kết quả của đối tác');
  });
});

describe('renderEncounterMedicalRecordHtml — hai trang đúng mẫu MS 15/BV-01 (#348)', () => {
  const render = (over: Partial<EncounterMedicalRecordDocument> = {}, options?: MedicalRecordPrintOptions) => renderEncounterMedicalRecordHtml(base(over), options);
  const patient = (over: Partial<EncounterMedicalRecordDocument['patient']>) => ({ patient: { ...base().patient, ...over } });

  it('trang 1 đủ mọi mục của mẫu, đúng thứ tự; trang 2 là "Tổng kết bệnh án" 6 mục + bảng hồ sơ, phim, ảnh', () => {
    const html = render();
    expect(formPages(html)).toHaveLength(2);
    const inOrder = (text: string, labels: string[]) => {
      let from = 0;
      for (const l of labels) {
        const at = text.indexOf(l, from);
        expect(at, l).toBeGreaterThanOrEqual(from);
        from = at + l.length;
      }
    };
    inOrder(page(html, 0), [
      'Sở Y tế:', 'Bệnh viện:', 'BỆNH ÁN NGOẠI TRÚ', 'KHOA:', 'MS: 15/BV-01', 'Số ngoại trú:', 'Số lưu trữ:', 'I. HÀNH CHÍNH:', 'Tuổi', '1. Họ và tên', '2. Sinh ngày:', '3. Giới:', '4. Nghề nghiệp:', '5. Dân tộc:',
      '6. Ngoại kiều:', '7. Địa chỉ: Số nhà', 'Thôn, phố', 'Xã, phường', 'Huyện (Q, Tx)', 'Tỉnh, thành phố', '8. Nơi làm việc:', '9. Đối tượng:', '10. BHYT giá trị đến ngày', 'Số thẻ BHYT', '11. Họ tên, địa chỉ người nhà khi cần báo tin:',
      'Điện thoại số', '12. Đến khám bệnh lúc:', '13. Chẩn đoán của nơi giới thiệu:', '1. Y tế', '2. Tự đến', 'II. LÝ DO VÀO VIỆN:', 'III. HỎI BỆNH:', '1. Quá trình bệnh lý:', '2. Tiền sử bệnh:', '+ Bản thân:', '+ Gia đình:',
      'Mạch', 'Nhiệt độ', 'Huyết áp', 'Nhịp thở', 'Cân nặng', 'IV. KHÁM BỆNH:', '1. Toàn thân:', '2. Các bộ phận:', '3. Tóm tắt kết quả cận lâm sàng:', '4. Chẩn đoán ban đầu:', '5. Đã xử lý', '6. Chẩn đoán khi ra viện:', '7. Điều trị ngoại trú từ ngày',
      'Giám đốc bệnh viện', 'Bác sỹ khám bệnh', 'Họ và tên', 'Họ và tên',
    ]);
    inOrder(page(html, 1), [
      'TỔNG KẾT BỆNH ÁN:', '1. Quá trình bệnh lý và diễn biến lâm sàng:', '2. Tóm tắt kết quả xét nghiệm cận lâm sàng có giá trị chẩn đoán:', '3. Chẩn đoán ra viện:', '- Bệnh chính:', '- Bệnh kèm theo', '4. Phương pháp điều trị:',
      '5. Tình trạng người bệnh ra viện:', '6. Hướng điều trị và các chế độ tiếp theo:', 'Hồ sơ, phim, ảnh', 'X - quang', 'CT Scanner', 'Siêu âm', 'Xét nghiệm', 'Toàn bộ hồ sơ', 'Người giao hồ sơ:', 'Người nhận hồ sơ:', 'Bác sỹ điều trị',
    ]);
  });

  it('phần hành chính điền đúng ô: họ tên in hoa, ngày sinh từng ô, địa chỉ tách theo dòng của mẫu, mã tỉnh/dân tộc CHÍNH THỨC', () => {
    const text = page(render(), 0);
    expect(text).toContain('1. Họ và tên (In hoa): NGUYỄN THỊ HƯƠNG 2. Sinh ngày: 0 4 0 3 1 9 8 8 3 8');
    expect(text).toContain('7. Địa chỉ: Số nhà 125/4 Thôn, phố Nguyễn Thị Minh Khai Xã, phường Phường Bến Thành');
    expect(text).toContain('Tỉnh, thành phố Thành phố Hồ Chí Minh 7 9');
    expect(text).toContain('5. Dân tộc: Kinh 0 1 6. Ngoại kiều: 7.');
    expect(text).toMatch(/Bệnh viện: Phòng khám Sao Mai BỆNH ÁN/);
    expect(text).toContain('Số ngoại trú: LK0042 Số lưu trữ: LT2026-000042');
    expect(text).toContain('11. Họ tên, địa chỉ người nhà khi cần báo tin: Trần Văn Khoa (chồng), 125/4 Nguyễn Thị Minh Khai Điện thoại số 0908774112');
    expect(text).toContain('12. Đến khám bệnh lúc: 08 giờ 15 phút ngày 20 tháng 10 năm 2026');
  });

  it('đánh X đúng ô giới; giới khác thì để trống cả hai', () => {
    const line = (genderLabel: string) => /3\. Giới:(.*?)4\. Nghề/.exec(page(render(patient({ genderLabel })), 0))![1]!.trim();
    expect(line('Nam')).toBe('1. Nam X 2. Nữ');
    expect(line('Nữ')).toBe('1. Nam 2. Nữ X');
    expect(line('Khác')).toBe('1. Nam 2. Nữ');
  });

  it('chỗ chưa có dữ liệu để trống, không in "null", gạch ngang hay "Chưa ghi"', () => {
    const html = render({
      ...patient({ relative: null, relativePhone: null, addressParts: null, ethnicity: null, ethnicityCode: null, occupation: null, familyHistoryLines: [] }),
      record: { ...base().record, archiveNo: null, doctorName: null, departmentName: null },
      vitalSigns: null,
      diagnoses: [],
      treatment: undefined,
      notes: { reason: '', illness: '', preliminaryDiagnosis: '', generalExam: '', regionalExam: '', summary: '', prognosis: '', advice: '' },
    });
    const text = page(html, 0) + page(html, 1);
    expect(text).not.toMatch(/null|undefined|NaN|—|Chưa ghi/);
    expect(text).toContain('II. LÝ DO VÀO VIỆN: III. HỎI BỆNH:');
  });

  it('nhiều chi nhánh: tên chi nhánh theo sau tên phòng khám', () => {
    expect(page(render({ record: { ...base().record, branchName: 'Chi nhánh Quận 1' } }), 0)).toContain('Bệnh viện: Phòng khám Sao Mai – Chi nhánh Quận 1');
  });

  it('"9. Đối tượng" suy ra từ thẻ BHYT: công tắc tắt → không đánh dấu; tự chi trả → Thu phí; có thẻ (kể cả không giải mã được) → BHYT', () => {
    const ins = (over: object) => ({ selfPay: false, cardNo: null, cardNoUnreadable: false, kind: null, validFrom: null, validTo: null, benefitRate: null, facilityName: null, ...over });
    const obj = (insurance: EncounterMedicalRecordDocument['insurance']) => /9\. Đối tượng:(.*?)10\./.exec(page(render({ insurance }), 0))![1]!.trim();
    expect(obj(null)).toBe('1.BHYT 2.Thu phí 3.Miễn 4.Khác');
    expect(obj(ins({ selfPay: true }))).toBe('1.BHYT 2.Thu phí X 3.Miễn 4.Khác');
    expect(obj(ins({ cardNo: '079188004521', kind: 'NEW_12' }))).toBe('1.BHYT X 2.Thu phí 3.Miễn 4.Khác');
    expect(obj(ins({ cardNoUnreadable: true }))).toBe('1.BHYT X 2.Thu phí 3.Miễn 4.Khác');
  });

  it('"10. BHYT": thẻ 15 ký tự chia 5 ô, thẻ 12 số một ô; chỉ in khi ô tích của mẫu in bật', () => {
    const card = (cardNo: string) => ({ selfPay: false, cardNo, cardNoUnreadable: false, kind: 'OLD_15' as const, validFrom: null, validTo: '2026-12-31T00:00:00.000Z', benefitRate: 80, facilityName: null });
    const on: MedicalRecordPrintOptions = { ...defaultOptions(), insurance: { show: true, whenSelfPay: 'hide' } };
    expect(page(render({ insurance: card('GD4790123456789') }, on), 0)).toContain('10. BHYT giá trị đến ngày 31 tháng 12 năm 2026 Số thẻ BHYT GD 4 79 01 23456789');
    expect(page(render({ insurance: card('079188004521') }, on), 0)).toContain('Số thẻ BHYT 079188004521');
    const off = render({ insurance: card('079188004521') });
    expect(off).not.toContain('079188004521');
    expect(page(off, 0)).toContain('10. BHYT giá trị đến ngày tháng năm Số thẻ BHYT');
  });

  it('tuổi theo sinh nhật (giờ Việt Nam); trẻ dưới 3 tuổi ghi thêm số tháng, sơ sinh ghi số ngày', () => {
    const at = '2026-10-19T18:00:00.000Z'; // 01:00 ngày 20/10 ở Việt Nam
    const line = (dob: string) => page(render({ ...patient({ dob }), record: { ...base().record, checkedInAt: at } }), 0);
    const years = (dob: string) => /2\. Sinh ngày: (?:\d ){8}(\d \d(?: \d)?) 3\./.exec(line(dob))![1];
    expect(years('1988-10-21')).toBe('3 7');
    expect(years('1988-10-20')).toBe('3 8');
    expect(years('1920-01-01')).toBe('1 0 6');
    expect(line('1988-10-20')).toContain('I. HÀNH CHÍNH: Tuổi 1.');
    expect(line('2025-08-20')).toContain('Tuổi (14 tháng)');
    expect(years('2025-08-20')).toBe('0 1');
    expect(line('2026-10-10')).toContain('Tuổi (10 ngày)');
    expect(line('2023-10-20')).toContain('I. HÀNH CHÍNH: Tuổi 1.');
  });

  it('sinh hiệu vào khung bên phải; chiều cao, vòng đầu, BMI, SpO2 (mẫu không có ô) ghi vào "Toàn thân"', () => {
    const text = page(render({ vitalSigns: { ...base().vitalSigns!, headCircumferenceMm: 455 } }), 0);
    expect(text).toContain('Mạch 88 lần/ph Nhiệt độ 38,2 0 C Huyết áp 118/76 mmHg Nhịp thở 18 lần/ph Cân nặng 54 kg');
    expect(text).toContain('1. Toàn thân: Tỉnh Chiều cao 158 cm; vòng đầu 45,5 cm; BMI 21,6; SpO2 98%.');
  });

  it('chẩn đoán: bệnh chính ở mục IV.6 kèm mã trong ô (bỏ dấu chấm); Tổng kết có thêm bệnh kèm theo', () => {
    const html = render();
    expect(page(html, 0)).toContain('4. Chẩn đoán ban đầu: Viêm đường hô hấp trên 5.');
    expect(page(html, 0)).toContain('6. Chẩn đoán khi ra viện: Nhiễm khuẩn hô hấp trên Mã J 0 6 9');
    expect(page(html, 1)).toContain('- Bệnh chính: Nhiễm khuẩn hô hấp trên J 0 6 9 - Bệnh kèm theo (nếu có): Viêm họng cấp J 0 2 9');
    const three = page(render({ diagnoses: [...base().diagnoses, { icd10Code: 'I10', icd10Name: 'Tăng huyết áp', type: 'SECONDARY', note: null }] }), 1);
    expect(three).toContain('Viêm họng cấp; Tăng huyết áp (I10) J 0 2 9');
  });

  it('"7. Điều trị ngoại trú": từ = ngày khám, đến = ngày hẹn tái khám nếu có, không thì bằng ngày khám', () => {
    expect(page(render(), 0)).toContain('từ ngày 20/10/2026 đến ngày 20/10/2026');
    expect(page(render({ treatment: { ...base().treatment!, followUpDate: '2026-10-27' } }), 0)).toContain('từ ngày 20/10/2026 đến ngày 27/10/2026');
  });

  it('"5. Đã xử lý" gồm nội dung điều trị và thuốc đã kê kèm số lượng', () => {
    expect(page(render({ prescriptionItems: rx }), 0)).toContain('5. Đã xử lý (thuốc, chăm sóc) : Điều trị triệu chứng. Paracetamol 500 mg, 10 VIEN. 6.');
  });

  it('Tổng kết: diễn biến lấy Tóm tắt, rơi về quá trình bệnh lý khi chưa có; hướng điều trị gồm lời dặn + hẹn tái khám', () => {
    const text = page(render(), 1);
    expect(text).toContain('diễn biến lâm sàng: Tóm tắt ngắn');
    expect(text).toContain('5. Tình trạng người bệnh ra viện: Tiên lượng tốt');
    expect(text).toContain('6. Hướng điều trị và các chế độ tiếp theo: Uống nhiều nước Hẹn tái khám: Thứ Ba, 27/10/2026.');
    expect(page(render({ notes: { ...base().notes, summary: '' } }), 1)).toContain('diễn biến lâm sàng: Khởi phát 3 ngày');
  });

  it('kết quả chưa có kết luận: nêu chỉ số kèm đơn vị, đánh dấu ngoài khoảng tham chiếu; phiếu dài chỉ nêu chỉ số bất thường', () => {
    const noText = { ...cls('Công thức máu', true), conclusionText: null };
    expect(page(render({ paraclinicalResults: [noText] }), 0)).toContain('Công thức máu: Bạch cầu (WBC) 11,4 G/L (ngoài khoảng tham chiếu).');
    const many = { ...noText, indicators: [...Array(6)].map((_, i) => ({ name: `Chỉ số ${i}`, valueText: '1', referenceText: '', unit: null, abnormal: i === 3 })) };
    const text = page(render({ paraclinicalResults: [many] }), 0);
    expect(text).toContain('Công thức máu: Chỉ số 3 1 (ngoài khoảng tham chiếu).');
    expect(text).not.toContain('Chỉ số 4');
  });

  it('số tờ phim, phiếu đếm theo loại từ tên dịch vụ', () => {
    const img = (serviceName: string, serviceKind: 'IMAGING' | 'FUNCTIONAL' = 'IMAGING') => ({ serviceName, serviceKind });
    expect(countRecordSheets([img('X-quang ngực thẳng'), img('XQ cột sống'), img('Chụp cắt lớp vi tính sọ não'), img('CT ngực'), img('Siêu âm Doppler tim'), img('Điện tâm đồ', 'FUNCTIONAL'), { serviceName: 'Glucose', serviceKind: 'LAB' }])).toEqual({ xray: 2, ct: 2, ultrasound: 1, lab: 1, other: 1 });
    expect(page(render({ paraclinicalResults: [cls('Công thức máu'), cls('Sinh hoá')] }), 1)).toContain('- Xét nghiệm 2');
  });

  it('chữ ký: mặc định theo mẫu; đổi được vai trò, ghi tên người ký trái; bỏ trống vai trò trái thì không in ô đó', () => {
    const sign = (form: MedicalRecordPrintOptions['form']) => /7\. Điều trị.*?(Ngày|\S+ [^0-9]*?Ngày) (.*)$/.exec(page(render({}, { ...defaultOptions(), form }), 0))![0];
    expect(sign({})).toMatch(/Giám đốc bệnh viện Ngày 20 tháng 10 năm 2026 Bác sỹ khám bệnh Họ và tên Họ và tên BS\. Trần Văn Bình/);
    expect(sign({ leftSignerRole: 'Bác sĩ trưởng phòng khám', leftSignerName: 'BS. Lê An', rightSignerRole: 'Bác sĩ điều trị' })).toMatch(/Bác sĩ trưởng phòng khám Ngày 20 tháng 10 năm 2026 Bác sĩ điều trị Họ và tên BS\. Lê An Họ và tên BS\. Trần Văn Bình/);
    const none = sign({ leftSignerRole: '', leftSignerName: 'BS. Lê An' });
    expect(none).not.toContain('Giám đốc');
    expect(none).not.toContain('Lê An');
    expect(none.match(/Họ và tên/g)).toHaveLength(1);
  });

  it('Sở Y tế: chưa khai thì để dòng chấm, khai rồi thì in', () => {
    expect(page(render(), 0)).toContain('Sở Y tế: Bệnh viện:');
    expect(page(render({}, { ...defaultOptions(), form: { healthDepartment: 'TP. Hồ Chí Minh' } }), 0)).toContain('Sở Y tế: TP. Hồ Chí Minh Bệnh viện:');
  });

  it('chống chèn HTML ở mọi trường văn bản', () => {
    const evil = '<img src=x onerror=1>';
    const html = render(
      { notes: { ...base().notes, reason: '<script>alert(1)</script>', summary: evil }, ...patient({ fullName: 'A <b>B</b>', relative: evil, occupation: evil, birthHistory: null }), record: { ...base().record, departmentName: evil } },
      { ...defaultOptions(), form: { healthDepartment: evil, leftSignerRole: evil, leftSignerName: evil, rightSignerRole: evil } },
    );
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('A <b>B</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('KHÔNG có tiền/chi phí trong bộ hồ sơ', () => {
    expect(textOf(render({ paraclinicalResults: [cls('Công thức máu')], prescriptionItems: rx }))).not.toMatch(/đồng|₫|Thành tiền|Đã thu|Chưa thu/);
  });

  it('logo, đầu trang, ghi chú cuối, lý do xuất chỉ ở trang kèm theo; hai trang mẫu giữ nguyên chữ của mẫu', () => {
    const options: MedicalRecordPrintOptions = { ...defaultOptions(), footerNote: 'Giữ phiếu này khi tái khám' };
    const only = textOf(render({}, options));
    for (const s of ['Hồ sơ khám bệnh', 'Giữ phiếu này', 'Lý do xuất', '0281234567']) expect(only).not.toContain(s);
    const withRx = render({ prescriptionItems: rx }, options);
    const [form, attached] = [withRx.slice(0, withRx.indexOf('<section class="attached">')), withRx.slice(withRx.indexOf('<section class="attached">'))];
    expect(textOf(form)).not.toContain('0281234567');
    for (const s of ['Giữ phiếu này khi tái khám', 'Lý do xuất: Giao hồ sơ cho bệnh nhân', '0281234567']) expect(attached).toContain(s);
  });
});

describe('renderEncounterMedicalRecordHtml — tiền sử của bệnh nhi (#348)', () => {
  const child = (over: object = {}) =>
    base({
      patient: {
        ...base().patient,
        dob: '2025-08-20',
        conditionNames: [],
        personalHistory: null,
        allergenNames: [],
        birthHistory: { gestationalAgeWeeks: 39, deliveryMethodLabel: 'Sinh thường', birthWeightGram: 3200, birthLengthMm: 500, birthHeadCircumferenceMm: 340, apgar1: 8, apgar5: 9, note: null },
        vaccineCounts: [{ vaccineName: 'Lao', doses: 1 }, { vaccineName: '6 trong 1', doses: 3 }],
        ...over,
      },
    });
  const self = (doc: EncounterMedicalRecordDocument) => /\+ Bản thân:(.*?)\+ Gia đình/.exec(page(renderEncounterMedicalRecordHtml(doc), 0))![1]!.trim();

  it('nối tiền sử sinh và số mũi đã tiêm vào "Bản thân", sau phần bác sĩ ghi', () => {
    expect(self(child())).toBe('Sinh đủ tháng (39 tuần), sinh thường, nặng 3,2 kg, dài 50 cm, vòng đầu 34 cm, Apgar 8/9. Đã tiêm: Lao: 1 mũi; 6 trong 1: 3 mũi. Dị ứng: chưa ghi nhận.');
    expect(self(child({ personalHistory: 'Viêm phổi lúc 6 tháng', allergenNames: ['Penicillin'] }))).toMatch(/^Viêm phổi lúc 6 tháng\. Sinh đủ tháng.*Dị ứng: Penicillin\.$/);
  });

  it('từ 16 tuổi thì không in, dù còn dữ liệu', () => {
    expect(self(child({ dob: '2010-10-20' }))).toBe('Dị ứng: chưa ghi nhận.');
    expect(self(child({ dob: '2010-10-21' }))).toContain('Đã tiêm');
  });

  it('chỉ ghi phần có dữ liệu', () => {
    const empty = { gestationalAgeWeeks: null, deliveryMethodLabel: null, birthWeightGram: null, birthLengthMm: null, birthHeadCircumferenceMm: null, apgar1: null, apgar5: null, note: null };
    expect(formatBirthHistoryText(empty)).toBe('');
    expect(formatBirthHistoryText(null)).toBe('');
    expect(formatBirthHistoryText({ ...empty, birthWeightGram: 2450, apgar5: 9 })).toBe('Tiền sử sinh: nặng 2,45 kg, Apgar –/9');
    expect(formatBirthHistoryText({ ...empty, gestationalAgeWeeks: 34, note: 'nằm lồng ấp 5 ngày' })).toBe('Sinh non tháng (34 tuần), nằm lồng ấp 5 ngày');
  });
});

describe('renderEncounterMedicalRecordHtml — bộ hồ sơ: tờ khám + phiếu kết quả + đơn thuốc', () => {
  it('không có kết quả và không có đơn → chỉ hai trang mẫu, không có trang kèm', () => {
    const html = renderEncounterMedicalRecordHtml(base());
    expect(attachedPages(html)).toBe(0);
    expect(formPages(html)).toHaveLength(2);
  });

  it('mỗi kết quả đã duyệt có MỘT trang phiếu riêng, đơn thuốc một trang: tổng trang kèm = N + 1', () => {
    const html = renderEncounterMedicalRecordHtml(base({ paraclinicalResults: [cls('Công thức máu'), cls('Sinh hoá máu')], prescriptionItems: rx }));
    expect(attachedPages(html)).toBe(3);
    expect(html).toContain('Phiếu kết quả xét nghiệm');
    expect(html).toContain('Đơn thuốc</div>');
  });

  it('mục IV.3 và mục 2 của Tổng kết tóm tắt kết luận của từng kết quả', () => {
    const html = renderEncounterMedicalRecordHtml(base({ paraclinicalResults: [cls('Công thức máu')] }));
    expect(page(html, 0)).toContain('Công thức máu: Bạch cầu tăng nhẹ.');
    expect(page(html, 1)).toContain('Công thức máu: Bạch cầu tăng nhẹ.');
  });

  it('chỉ số vượt mức in đậm + gạch chân ở phiếu kết quả', () => {
    const html = renderEncounterMedicalRecordHtml(base({ paraclinicalResults: [cls('Công thức máu', true)] }));
    expect(html).toContain('<td class="abnormal">11,4</td>');
  });

  it('đơn thuốc: kèm mã đơn quốc gia, chẩn đoán, lời dặn và hẹn tái khám', () => {
    const html = renderEncounterMedicalRecordHtml(base({ prescriptionItems: rx, prescriptionDocuments: [{ kind: 'C', nationalCode: '79001-0000428-C' }] }));
    expect(html).toContain('79001-0000428-C');
    expect(html).toContain('Paracetamol 500 mg');
    expect(html).toContain('J06.9 Nhiễm khuẩn hô hấp trên');
    expect(html).toMatch(/Đơn thuốc<\/div>[\s\S]*Lời dặn:<\/strong> Uống nhiều nước[\s\S]*Hẹn tái khám:<\/strong> Thứ Ba, 27\/10\/2026/);
  });

  it('không kê đơn thì KHÔNG có trang đơn thuốc', () => {
    expect(renderEncounterMedicalRecordHtml(base())).not.toContain('Đơn thuốc</div>');
  });

  it('mọi phiếu kết quả/đơn thuốc mang lại tên bệnh nhân và Số lưu trữ để khỏi lẫn tờ', () => {
    const html = renderEncounterMedicalRecordHtml(base({ paraclinicalResults: [cls('Công thức máu')], prescriptionItems: rx }));
    expect((html.match(/Nguyễn Thị Hương · Mã BN BN2610000001 · Số lưu trữ LT2026-000042/g) ?? []).length).toBe(2);
  });
});

describe('renderEncounterMedicalRecordHtml — bộ hồ sơ theo bản mẫu in Bệnh án (#272)', () => {
  const header = { showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true };
  const options = (bundle: { includeParaclinical: boolean; includePrescriptions: boolean }): MedicalRecordPrintOptions => ({ header, footerNote: null, bundle });
  const full = () => base({ paraclinicalResults: [cls('Công thức máu'), cls('Sinh hoá máu')], prescriptionItems: rx });

  it('không có tuỳ chọn bundle (hoặc bật hết) → kèm hết: 2 phiếu + đơn = 3 trang kèm', () => {
    for (const html of [renderEncounterMedicalRecordHtml(full()), renderEncounterMedicalRecordHtml(full(), options({ includeParaclinical: true, includePrescriptions: true }))]) {
      expect(attachedPages(html)).toBe(3);
      expect(html).toContain('Phiếu kết quả xét nghiệm');
      expect(html).toContain('Đơn thuốc</div>');
    }
  });

  it('tắt "Phiếu kết quả cận lâm sàng": không còn trang phiếu, tờ khám vẫn TÓM TẮT kết quả; đơn thuốc còn', () => {
    const html = renderEncounterMedicalRecordHtml(full(), options({ includeParaclinical: false, includePrescriptions: true }));
    expect(attachedPages(html)).toBe(1);
    expect(html).not.toContain('Phiếu kết quả xét nghiệm');
    expect(html).toContain('Công thức máu');
    expect(html).toContain('Bạch cầu tăng nhẹ');
    expect(html).toContain('Đơn thuốc</div>');
  });

  it('tắt "Đơn thuốc": không còn trang đơn, nhưng thuốc vẫn nằm ở mục "Đã xử lý" của tờ khám; phiếu kết quả còn', () => {
    const html = renderEncounterMedicalRecordHtml(full(), options({ includeParaclinical: true, includePrescriptions: false }));
    expect(attachedPages(html)).toBe(2);
    expect(html).not.toContain('Đơn thuốc</div>');
    expect(html).toContain('Paracetamol 500 mg, 10 VIEN');
    expect(html).toContain('Phiếu kết quả xét nghiệm');
  });

  it('tắt cả hai: chỉ còn hai trang mẫu; hai trang này KHÔNG tắt được', () => {
    const html = renderEncounterMedicalRecordHtml(full(), options({ includeParaclinical: false, includePrescriptions: false }));
    expect(attachedPages(html)).toBe(0);
    expect(html).toContain('TỔNG KẾT BỆNH ÁN');
    expect(html).toContain('MS: 15/BV-01');
    expect(html).not.toContain('Phiếu kết quả xét nghiệm');
    expect(html).not.toContain('Đơn thuốc</div>');
  });
});

describe('renderEncounterMedicalRecordHtml — dịch vụ khách không làm (#280, #348)', () => {
  const declined = [
    { orderItemId: 'd1', serviceName: 'Siêu âm ổ bụng tổng quát', reasonLabel: 'Khách thấy giá cao', note: null, declinedAt: '2026-10-20T07:28:00.000Z', declinedByName: 'Phạm Thuỳ Dung' },
    { orderItemId: 'd2', serviceName: 'Điện tâm đồ <b>12</b> chuyển đạo', reasonLabel: 'Hẹn làm hôm khác', note: 'Khách bận <script>', declinedAt: '2026-10-20T07:29:00.000Z', declinedByName: null },
  ];

  it('ghi nối vào mục IV.3 kèm lý do, sau tóm tắt kết quả; không thêm mục mới và không lặp ở Tổng kết', () => {
    const html = renderEncounterMedicalRecordHtml(base({ declinedOrderItems: declined, paraclinicalResults: [cls('Công thức máu')] }));
    expect(page(html, 0)).toContain('3. Tóm tắt kết quả cận lâm sàng: Công thức máu: Bạch cầu tăng nhẹ. Không thực hiện: Siêu âm ổ bụng tổng quát (Khách thấy giá cao); Điện tâm đồ');
    expect(page(html, 1)).not.toContain('Không thực hiện');
  });

  it('không có dòng nào → không in gì thêm', () => {
    expect(renderEncounterMedicalRecordHtml(base())).not.toContain('Không thực hiện:');
    expect(renderEncounterMedicalRecordHtml(base({ declinedOrderItems: [] }))).not.toContain('Không thực hiện:');
  });

  it('ô tích Quản lý mẫu in: includeDeclined=false → ẩn; THIẾU trường (cấu hình đã lưu từ trước) → vẫn in', () => {
    const off = renderEncounterMedicalRecordHtml(base({ declinedOrderItems: declined }), { ...defaultOptions(), bundle: { includeParaclinical: true, includePrescriptions: true, includeDeclined: false } });
    expect(off).not.toContain('Không thực hiện:');
    const legacy = renderEncounterMedicalRecordHtml(base({ declinedOrderItems: declined }), { ...defaultOptions(), bundle: { includeParaclinical: true, includePrescriptions: true } });
    expect(legacy).toContain('Không thực hiện:');
  });

  it('chống chèn HTML ở tên dịch vụ và ghi thêm; ghi thêm nối sau lý do', () => {
    const html = renderEncounterMedicalRecordHtml(base({ declinedOrderItems: declined }));
    expect(html).not.toContain('Khách bận <script>');
    expect(html).not.toContain('<b>12</b>');
    expect(html).toContain('Hẹn làm hôm khác — Khách bận &lt;script&gt;');
  });

  it('tắt phiếu kết quả cận lâm sàng KHÔNG làm mất khối này (hai ô tích độc lập)', () => {
    const html = renderEncounterMedicalRecordHtml(base({ declinedOrderItems: declined, paraclinicalResults: [cls('Công thức máu')] }), {
      ...defaultOptions(),
      bundle: { includeParaclinical: false, includePrescriptions: true },
    });
    expect(html).toContain('Không thực hiện:');
  });
});

describe('renderEncounterMedicalRecordHtml — logo ở các trang kèm theo', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const withLogo = (logoDataUri: string | null | undefined) => base({ clinic: { name: 'Phòng khám Sao Mai', address: null, phone: null, logoDataUri }, prescriptionItems: rx });

  it('có logo + công tắc bật hoặc vắng → in ảnh ở đầu trang', () => {
    expect(renderEncounterMedicalRecordHtml(withLogo(png), defaultOptions())).toContain(`<img class="clinic-logo" src="${png}"`);
    const options: MedicalRecordPrintOptions = { ...defaultOptions(), header: { ...defaultOptions().header, showLogo: true } };
    expect(renderEncounterMedicalRecordHtml(withLogo(png), options)).toContain('<img class="clinic-logo"');
  });

  it('công tắc tắt → không in ảnh', () => {
    const options: MedicalRecordPrintOptions = { ...defaultOptions(), header: { ...defaultOptions().header, showLogo: false } };
    expect(renderEncounterMedicalRecordHtml(withLogo(png), options)).not.toContain('<img class="clinic-logo"');
  });

  it('không có logo → không in ảnh; địa chỉ lạ (không phải data:image png/jpeg) bị bỏ, không chèn vào PDF', () => {
    expect(renderEncounterMedicalRecordHtml(withLogo(null), defaultOptions())).not.toContain('<img class="clinic-logo"');
    for (const bad of ['https://evil.example/x.png', 'data:text/html;base64,PGI+', 'data:image/png;base64,AA" onerror="x']) {
      expect(renderEncounterMedicalRecordHtml(withLogo(bad), defaultOptions())).not.toContain('<img class="clinic-logo"');
    }
  });
});

function defaultOptions(): MedicalRecordPrintOptions {
  return {
    header: { showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true },
    footerNote: null,
  };
}

describe('renderMedicalRecordHtml — nhiều lượt khám trong một tệp (#354)', () => {
  const visit = (no: string, over: Partial<EncounterMedicalRecordDocument> = {}) => base({ ...over, record: { ...base().record, encounterNo: no, archiveNo: null } });
  const visits = (html: string): string[] => html.split('<div class="visit">').slice(1);

  it('mỗi lượt đủ hai trang mẫu và phiếu kèm của CHÍNH lượt đó, đúng thứ tự truyền vào; một kịch bản dàn trang dùng chung', () => {
    const html = renderMedicalRecordHtml([visit('LK-A', { paraclinicalResults: [cls('Công thức máu')] }), visit('LK-B', { prescriptionItems: rx }), visit('LK-C')]);
    const parts = visits(html);
    expect(parts).toHaveLength(3);
    expect(parts.map((p) => formPages(p).length)).toEqual([2, 2, 2]);
    expect(parts.map(attachedPages)).toEqual([1, 1, 0]);
    expect(parts[0]).toContain('LK-A');
    expect(parts[1]).toContain('LK-B');
    expect(parts[1]).not.toContain('Công thức máu');
    expect(parts[2]).not.toContain('Paracetamol');
    expect(html.match(/<script>/g)).toHaveLength(1);
  });

  it('không còn bố cục tự đặt cũ', () => {
    const html = renderMedicalRecordHtml([visit('LK-A'), visit('LK-B')]);
    expect(html).not.toContain('Bệnh án bệnh nhân');
    expect(html).not.toContain('Lượt khám #');
  });

  it('ô tích của Quản lý mẫu in áp cho mọi lượt', () => {
    const doc = visit('LK-A', { paraclinicalResults: [cls('Công thức máu')], prescriptionItems: rx });
    const html = renderMedicalRecordHtml([doc, doc], { header: { showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true }, footerNote: null, bundle: { includeParaclinical: false, includePrescriptions: false } });
    expect(attachedPages(html)).toBe(0);
  });
});

describe('renderEncounterMedicalRecordHtml — bảng đơn thuốc 4 cột, hướng dẫn nằm dưới tên thuốc', () => {
  it('có hướng dẫn thì in một dòng ngang; không có thì không in dòng trống', () => {
    const html = renderEncounterMedicalRecordHtml(base({ prescriptionItems: [rx[0]!, { ...rx[0]!, drugName: 'Vitamin C', instruction: null }] }));
    expect(html).toContain('<th>Thuốc</th><th>Liều dùng</th><th>Số ngày</th><th>SL</th></tr>');
    expect(html.match(/Hướng dẫn: Uống sau ăn/g)).toHaveLength(1);
    expect(html.match(/Hướng dẫn:/g)).toHaveLength(1);
    expect(html).not.toContain('Cách dùng</th>');
  });
});
