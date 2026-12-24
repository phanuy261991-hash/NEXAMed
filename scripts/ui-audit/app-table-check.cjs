// CHỈ ĐỌC (chặn mọi lệnh ghi): đo các bảng còn lại của app theo ui-guidelines 9f/9i (#340). Phần: admin | import | adminErrors | paraclinical | orders | labPartner | patients | reception | growth | pricing | schedule | misc (UI_AUDIT_PART, chạy song song được).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [UI_AUDIT_TENANT= UI_AUDIT_USER= UI_AUDIT_PASS=] [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/app-table-check.cjs
// Phần paraclinical và orders cần công ty có dữ liệu cận lâm sàng: UI_AUDIT_DATE=<ngày có phiếu>, UI_AUDIT_ENCOUNTER=<lượt khám có chỉ định>. Phần labPartner và hộp lấy mẫu dùng phản hồi giả lập.
// Phần patients: UI_AUDIT_PATIENT=<hồ sơ có lượt khám và kết quả>; phần reception: UI_AUDIT_DATE=<ngày có lượt khám, lịch hẹn>. Thẻ BHYT, tệp, tiền sử gia đình, hẹn tái khám, tăng trưởng, ngày chưa đóng ca là phản hồi giả lập.
const { runTableAudit } = require('./lib-table-audit.cjs');

const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: body }) });
const pill = (page, name) => page.locator('main').getByRole('button', { name, exact: true }).first();

/** Mở `path` rồi bấm lần lượt từng mục; mỗi phần tử là tên mục, hoặc dãy tên phải bấm nối nhau. */
async function walk({ page, open, settle, check, empty }, path, items) {
  await open(path);
  for (const item of items) {
    const steps = [].concat(item);
    const name = steps.join(' › ');
    let missing = false;
    for (const step of steps) {
      if (!(await pill(page, step).count())) {
        missing = true;
        break;
      }
      await pill(page, step).click();
      await settle();
    }
    if (missing) empty.push(`${name} (không có mục này)`);
    else await check(name);
  }
}

/** Phản hồi ĐỌC giả lập của "Nhập Excel": đủ mọi bảng của hộp (cột, ghép tên, hợp lệ, lỗi, danh mục mới). */
const INSPECT = {
  selectable: false,
  sheets: [{ name: 'Bệnh nhân', rowCount: 12, usable: true }],
  sheet: 'Bệnh nhân',
  columns: [
    { header: 'Họ và tên đầy đủ của người bệnh', target: 'Họ và tên', required: true },
    { header: 'Ghi chú riêng của phòng khám', target: null, required: false },
  ],
  missing: [],
  required: ['Họ và tên'],
};
const PREVIEW = {
  validRows: Array.from({ length: 12 }, (_, i) => ({ rowNumber: i + 2, fullName: `Bệnh nhân thử số ${i + 1}`, dob: '2020-01-15', gender: 'female', phone: '0900000000', legacyCode: i % 2 ? null : `CU-${i}` })),
  duplicateRows: [],
  suspectGroups: [],
  errorRows: [{ sheet: 'Bệnh nhân', rowNumber: 20, name: 'x', column: 'Ngày sinh', value: '31/02/2020', reason: 'Ngày sinh không có thật. Sửa lại theo dạng ngày/tháng/năm.' }],
  newCatalogItems: [{ category: 'OCCUPATION', name: 'Nghề mới trong file' }],
  exampleRowCount: 0,
};
const MAPPING = {
  items: [{ key: 'OCCUPATION|x', category: 'OCCUPATION', categoryLabel: 'Nghề nghiệp', name: 'Nghề viết khác tên danh mục', rowCount: 3, choice: null, remembered: false }],
  options: { OCCUPATION: [{ code: 'A', name: 'Học sinh' }] },
  canCreate: true,
  pendingCount: 1,
};

const DATE = process.env.UI_AUDIT_DATE || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LONG = { patient: 'Nguyễn Hoàng Bảo Trân Anh Thư', service: 'Định lượng 25-Hydroxyvitamin D toàn phần trong huyết thanh', partner: 'Trung tâm Xét nghiệm Y khoa Chất lượng cao Bình Minh' };
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const TUBES = [
  ['PENDING', 'PURPLE', 'Nắp tím', 'Máu toàn phần (EDTA)', ['Tổng phân tích tế bào máu ngoại vi', 'HbA1c'], 0],
  ['COLLECTED', 'BLUE', 'Nắp xanh dương', 'Huyết tương citrat', ['Thời gian prothrombin (PT/INR)'], 2],
  ['CANCELLED', 'RED', 'Nắp đỏ', 'Huyết thanh', ['Glucose'], 1],
].map(([status, capColor, capLabel, specimenName, names, printCount], i) => ({
  id: uid(900 + i), sid: `26122300${i + 10}`, status, specimenName, capColor, capLabel, groupAbbreviation: 'HH', printCount, lastPrintedAt: null,
  collectedAt: status === 'COLLECTED' ? `${DATE}T02:00:00Z` : null, collectedByName: null, collectedVia: status === 'COLLECTED' ? 'SCAN' : null,
  cancelReason: status === 'CANCELLED' ? 'Mẫu vỡ hồng cầu' : null, cancelledAt: status === 'CANCELLED' ? `${DATE}T02:10:00Z` : null, replacesSid: i === 1 ? '2612230009' : null, replacedBySid: null,
  items: names.map((name, k) => ({ itemId: uid(950 + i * 10 + k), name, canSplit: names.length > 1 })), canRecollect: status !== 'CANCELLED', canUncollect: status === 'COLLECTED',
}));
const LAB_COUNTS = { pending: 4, sent: 4, done: 4, awaitingApproval: 2 };
const labRow = (i) => ({ itemId: uid(i), dispatchId: uid(500), dispatchNo: 'GM-261223-0001', supplierId: uid(600), supplierName: LONG.partner, orderNo: `CD261223-000${i}`, patientId: uid(700 + i), patientName: LONG.patient, patientCode: `BN00012${i}`, serviceCode: 'XN01', serviceName: LONG.service, tubeSid: `26122300${20 + i}`, unitCost: 1250000 });
const LAB_PENDING = range(4, (i) => ({ ...labRow(i), specimenName: 'Huyết tương citrat', collectedAt: `${DATE}T0${i}:00:00Z`, collectedByName: 'Kỹ thuật viên Thu Hà', options: i === 3 ? [] : [{ supplierId: uid(600), supplierCode: 'DT01', supplierName: LONG.partner, isDefault: true, amount: 1250000 }] }));
const LAB_SENT = range(4, (i) => ({ ...labRow(i), sentAt: `${DATE}T01:00:00Z`, sentByName: 'Kỹ thuật viên Thu Hà', dueAt: `${DATE}T09:00:00Z`, overdue: i === 1 }));
const LAB_DONE = range(4, (i) => ({ ...labRow(i), sentAt: `${DATE}T01:00:00Z`, receivedAt: `${DATE}T09:30:00Z`, receivedByName: 'Kỹ thuật viên Thu Hà', dueAt: `${DATE}T09:00:00Z`, late: i === 1, approval: i < 2 ? 'PENDING' : 'APPROVED', approvedAt: null, approvedByName: null, conclusionText: null, fileName: 'kq.pdf', fileUrl: 'about:blank', indicators: { total: 3, filled: i } }));
const LAB_INDICATORS = [
  ['NUMBER', 'Vitamin D toàn phần', 'nmol/L', '75 – 250', '30'],
  ['CHOICE', 'Kháng thể kháng nhân (ANA)', null, 'Âm tính', 'Âm tính'],
].map(([valueType, name, unit, referenceText, valueText], i) => ({ indicatorId: uid(800 + i), code: `CS${i}`, name, abbreviation: null, valueType, choiceOptions: ['Âm tính', 'Dương tính'], unit, reference: null, referenceText, valueText, valueNumeric: null, flag: null, note: null }));
const STATEMENT_ROWS = ['DONE', 'DONE', 'WAITING', 'REJECTED'].map((state, i) => ({ ...labRow(i), sentAt: `${DATE}T01:00:00Z`, receivedAt: state === 'DONE' ? `${DATE}T09:30:00Z` : null, turnaroundMinutes: state === 'DONE' ? 510 : null, state, late: i === 1, amount: state === 'REJECTED' ? 0 : 1250000, branchName: 'Chi nhánh Quận 7', rejectReason: state === 'REJECTED' ? 'Mẫu không đủ' : null }));
const servicePackage = (i) => ({
  id: uid(i + 1), code: 'GDV000' + i, name: i % 2 ? 'Gói khám sức khoẻ tổng quát nâng cao cho người trên 40 tuổi có siêu âm' : 'Gói khám thai', pricingMode: i % 2 ? 'FIXED' : 'SUM_MINUS_DISCOUNT',
  fixedPrice: i % 2 ? 12500000 : null, discountType: i % 2 ? null : 'PERCENT', discountValue: i % 2 ? null : 10, effectiveFrom: '2026-12-01', effectiveTo: i % 2 ? '2027-12-31' : null, isActive: true, sortOrder: i, version: 1,
  status: ['ACTIVE', 'UPCOMING', 'EXPIRED', 'STOPPED'][i % 4], itemCount: 12, retailTotal: 13800000, unpricedItemCount: i % 3 ? 0 : 2, price: i === 3 ? null : 12500000, saving: 1300000,
});
const packageItem = (i) => ({ id: uid(i), itemKind: i ? 'TECHNICAL_SERVICE' : 'EXAM_TYPE', code: 'DVKT00' + i, name: LONG.service, groupName: 'Xét nghiệm miễn dịch', technicalServiceId: i ? uid(i) : null, examTypeCode: i ? null : 'KHAM', quantity: 1 + i, unitPrice: i === 2 ? null : 1250000 });
const priceList = (i) => ({ id: uid(i + 1), code: 'BG2026-000' + i, name: i % 2 ? 'Ưu đãi khách hàng thân thiết dịp cuối năm và Tết Nguyên đán' : 'Khuyến mại tháng 12', description: i % 2 ? 'Áp dụng cho mọi chi nhánh' : null, effectiveFrom: '2026-12-01', effectiveTo: '2027-02-28', priority: 100 + i, isActive: true, version: 1, status: ['ACTIVE', 'UPCOMING', 'EXPIRED', 'STOPPED'][i % 4], itemCount: 1200 + i });
const priceLine = (i) => {
  const itemKind = ['EXAM_TYPE', 'TECHNICAL_SERVICE', 'PACKAGE', 'DRUG', 'MEDICAL_SUPPLY'][i % 5];
  const isNew = i % 2 === 1;
  const scope = { priceTypeCode: itemKind === 'EXAM_TYPE' ? 'THUONG' : null, unitCode: i % 5 > 2 ? 'VIEN' : null, amount: 12500000 };
  return { id: uid(i + 50), itemKind, examTypeCode: itemKind === 'EXAM_TYPE' ? 'KHAM' + i : null, technicalServiceId: i % 5 === 1 ? uid(i) : null, servicePackageId: i % 5 === 2 ? uid(i) : null, drugId: i % 5 > 2 ? uid(i) : null, code: 'MH00012' + i, name: LONG.service, priceTypeCode: isNew ? scope.priceTypeCode : null, unitCode: isNew ? scope.unitCode : null, mode: isNew ? 'NEW_PRICE' : 'PERCENT_OFF', value: isNew ? 11250000 : 10, baseAmount: 12500000, finalAmount: 11250000, scopes: [scope], itemMissing: i === 4 };
};
const leave = (i) => ({
  id: uid(i), userId: uid(100 + i), userFullName: LONG.patient, departmentName: i % 2 ? 'Khoa Tai Mũi Họng' : null, leaveDate: '2026-12-28', workShiftId: i % 2 ? uid(5) : null, workShiftName: i % 2 ? 'Ca chiều tối' : null, startMinute: 780, endMinute: 1260, isWholeDay: !(i % 2),
  status: ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'][i % 5], reason: 'Đưa con đi khám định kỳ ở bệnh viện tuyến trên, hẹn từ tháng trước', filedOnBehalf: i === 1, decidedByName: null, decidedAt: null, decisionReason: i % 5 === 2 ? 'Ngày này đã có hai người nghỉ, không đủ nhân sự' : null, createdAt: '2026-12-20T03:00:00.000Z', affectedAppointmentCount: i % 3 * 4, canWithdraw: false, version: 1,
});
const shift = (i) => ({ assignmentId: uid(i), workDate: '2026-12-28', workShiftId: uid(5), workShiftName: 'Ca chiều tối', startTime: '13:00', endTime: '21:00' });
const swap = (i) => ({ id: uid(i), requesterId: uid(1), requesterName: LONG.patient, requesterAssignment: shift(1), counterpartId: uid(2), counterpartName: 'Lê Thị Hồng Nhung', counterpartAssignment: shift(2), note: null, status: ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED'][i % 5], respondedAt: '2026-12-21T03:00:00.000Z', declineReason: i % 5 === 2 ? 'Hôm đó tôi đã có việc gia đình không đổi được' : null, createdAt: '2026-12-20T03:00:00.000Z', isNewForManager: i < 2, canRespond: false, canCancel: false, version: 1 });
const submission = (i) => ({ id: uid(i), userId: uid(100 + i), userFullName: LONG.patient, departmentName: 'Khoa Tai Mũi Họng', month: '2027-01', status: ['SUBMITTED', 'APPROVED', 'DRAFT'][i % 3], shiftCount: 24, totalMinutes: 11520, submittedAt: '2026-12-20T03:00:00.000Z', decidedByName: null, decidedAt: null, returnReason: i % 3 === 2 ? 'Thiếu người trực tối thứ Bảy, đăng ký lại giúp' : null, version: 1 });
const TOKEN = (i) => (i ? { status: 'NONE', issuedAt: null, expiresAt: null, remainingMs: 0 } : { status: 'VALID', issuedAt: '2026-12-24T01:00:00.000Z', expiresAt: '2026-12-25T01:00:00.000Z', remainingMs: 50000000 });
const interopRow = (i) => ({ id: uid(i), encounterId: uid(i), nationalCode: '79001abcde123-c', kind: 'BASIC', doctorName: LONG.patient, signedAt: '2026-12-24T03:00:00.000Z', status: ['PENDING', 'SENT', 'FAILED', 'PENDING'][i % 4], attempts: i % 4 === 3 ? 0 : 2, maxRetries: 5, lastAttemptAt: null, nextAttemptAt: '2026-12-24T04:00:00.000Z', sentAt: '2026-12-24T03:05:00.000Z', lastHttpStatus: null, errors: i % 4 === 3 ? ['Chưa có mã liên thông của bác sĩ kê đơn, nhập ở Cấu hình hệ thống'] : [], missingCount: [0, 2, null][i % 3], missing: [] });
const visit = (i) => ({ encounterId: uid(i), encounterNo: 'LK2612-000' + i, patientId: uid(i), patientCode: 'BN000412', patientName: LONG.patient, ageYears: 45, ageLabel: '45', gender: i % 2 ? 'male' : 'female', visitDate: '2026-12-20', branchId: uid(1), branchName: 'Chi nhánh Quận Bình Thạnh', diagnosisCode: i === 2 ? null : 'E11.9', diagnosisName: 'Bệnh đái tháo đường không phụ thuộc insuline, chưa có biến chứng', doctorId: uid(1), doctorName: 'BS. Nguyễn Hoàng Thanh Phong', services: ['Khám nội tổng quát', LONG.service], amount: 12500000 });
const vaccination = (i) => ({ recordId: uid(i), administeredAt: '2026-12-22T01:42:00.000Z', patientId: uid(i), patientCode: 'BN000412', patientName: LONG.patient, patientDob: '2026-06-14', vaccineName: 'Bạch hầu, ho gà, uốn ván, bại liệt, Hib, viêm gan B', doseNo: 1, productName: 'Infanrix Hexa', batchNo: 'PC26-0400', expiryDate: '2027-08-31', kind: i % 2 ? 'PACK' : 'SINGLE', nurseName: 'Trần Thu Hà', branchName: 'Chi nhánh Quận Bình Thạnh', reaction: null });
const company = (i) => ({ id: uid(i), name: LONG.partner, code: 'binhminh' + i, loginUrl: `https://binhminh${i}.example.vn`, status: i % 4 ? 'active' : 'suspended', contactName: LONG.patient, contactPhone: '0900000000', contactEmail: null, createdAt: '2026-11-01T03:00:00.000Z', activeUserCount: 24, branchCount: 3, lastLoginAt: i ? '2026-12-24T03:00:00.000Z' : null });
const platformAudit = (i) => ({ id: uid(i), occurredAt: '2026-12-24T03:00:00.000Z', operatorName: 'Người vận hành', action: 'x', actionLabel: 'Đặt lại mật khẩu quản trị', targetTenantId: uid(i), targetTenantName: LONG.partner, note: i % 2 ? 'Khách gọi điện báo quên mật khẩu, đã xác minh qua số liên hệ' : null });
const PATIENT = process.env.UI_AUDIT_PATIENT;
const CARDS = ['VALID', 'EXPIRED', 'UNKNOWN_EXPIRY'].map((validity, i) => ({ id: uid(300 + i), patientId: uid(1), cardNo: i === 1 ? 'DN4797912345678' : '079180012345', cardNoUnreadable: false, kind: i === 1 ? 'OLD_15' : 'NEW_12', validFrom: i === 2 ? null : '2026-01-01', validTo: i === 2 ? null : '2026-12-31', validity, facilityCode: '79012', facilityName: 'Bệnh viện Đa khoa khu vực Thủ Đức cơ sở Hiệp Bình Chánh', benefitRate: 80, photoFrontUrl: null, photoBackUrl: null, createdAt: DATE + 'T01:00:00Z', version: 1 }));
const FAMILY = [['Cha', 'Tăng huyết áp vô căn (nguyên phát)', 52], ['Bà ngoại', 'Bệnh đái tháo đường không phụ thuộc insuline có biến chứng thận', null]].map(([relationLabel, icd10Name, ageOfOnsetYears], i) => ({ id: uid(310 + i), relation: 'FATHER', relationLabel, icd10Code: 'I10', icd10Name, ageOfOnsetYears }));
const DOCS = range(4, (i) => ({
  id: uid(320 + i), patientId: uid(1), category: 'PARACLINICAL', source: i % 2 ? 'LAB_PARTNER_RESULT' : 'UPLOAD', readOnly: i % 2 === 1, sourceLabel: i % 2 ? LONG.service : null, sourceRef: i % 2 ? { orderItemId: uid(1), encounterId: uid(2), group: 'lab' } : null,
  fileName: 'kq.pdf', displayName: i === 0 ? 'Ket_qua_sieu_am_o_bung_tong_quat_2026_12_15_ban_day_du_da_ky_xac_nhan.pdf' : 'Siêu âm ổ bụng.pdf', contentType: 'application/pdf', kind: 'pdf', sizeBytes: 1048576 * (i + 1), note: null, folderId: null, folderName: null, encounterId: null, encounterLabel: null,
  uploadedAt: DATE + 'T01:00:00Z', uploadDate: DATE, uploadedByName: 'Kỹ thuật viên Thu Hà', branchId: uid(i === 3 ? 41 : 40), branchName: i === 3 ? 'Chi nhánh Quận 7' : 'Chi nhánh chính', url: 'about:blank', thumbnailUrl: null, version: 1,
}));
const ALL = { read: true, upload: true, delete: true };
const DOC_LIST = { items: DOCS, nextCursor: null, summary: { total: 4, totalBytes: 10485760, firstUploadDate: DATE, lastUploadDate: DATE, byCategory: [{ category: 'PARACLINICAL', count: 4, totalBytes: 10485760, lastUploadDate: DATE }] }, folders: [], access: { clinical: ALL, contract: ALL }, multiBranch: true, currentBranchId: uid(40) };
const GROWTH = ['WEIGHT_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'HEAD_CIRCUMFERENCE_FOR_AGE', 'BMI_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT'];
const growthItem = (i) => ({
  vitalSignId: uid(340 + i), encounterId: uid(350 + i), encounterNo: 'LK' + i, branchId: uid(40), branchName: 'Chi nhánh chính', measuredAt: `2026-0${8 - i}-10T02:00:00Z`, measuredOn: `2026-0${8 - i}-10`, weightGram: 9000 - i * 400, heightMm: 730 - i * 15, headCircumferenceMm: 445 - i * 5,
  ...{ age: { chronologicalDays: 330 - i * 30, effectiveDays: 330 - i * 30, corrected: false, correctionDays: 0 }, bmi: 16.9, results: Object.fromEntries(GROWTH.map((indicator, k) => [indicator, { indicator, value: 9, z: k === 1 ? -2.4 : 0.3, percentile: 50, label: 'Bình thường', tone: k === 1 ? 'warning' : 'normal', implausible: false, band: '0-5', lying: true }])) },
});
const FOLLOW_UPS = ['OVERDUE', 'DUE_TODAY', 'ARRIVED'].map((status, i) => ({ encounterId: uid(360 + i), encounterNo: 'LK' + i, patientId: uid(370 + i), patientCode: 'BN00012' + i, patientName: LONG.patient, phone: '0900000000', followUpDate: DATE, sourceDate: '2026-12-01', doctorId: uid(2), doctorName: 'Bác sĩ Nguyễn Hoàng Minh Quân', diagnosisName: 'Bệnh đái tháo đường không phụ thuộc insuline có biến chứng thận', status, reminderCount: i, lastReminder: i ? { remindedAt: DATE + 'T02:00:00Z', result: 'NO_ANSWER', remindedByName: 'Lễ tân' } : null }));

runTableAudit({
  parts: {
    admin: async (t) => {
      const { page, open, settle, check, report, empty } = t;
      await open('/admin/activity-log');
      await check('Nhật ký hoạt động');
      const detail = page.getByRole('button', { name: 'Xem chi tiết' }).first();
      if (await detail.count()) {
        await detail.click();
        report('Nhật ký: mở chi tiết trước/sau', (await page.getByText('Trước khi sửa').count()) ? [] : ['không thấy phần chi tiết']);
        await check('Nhật ký hoạt động › Chi tiết');
      } else empty.push('chi tiết nhật ký');
      await walk(t, '/admin/catalog', ['Phường/Xã', 'Tỉnh/Thành']);
      await open('/admin/catalog-clinical');
      await page.locator('main input[type="text"], main input[type="search"]').first().fill('viêm');
      await page.waitForTimeout(600);
      await check('ICD-10 › tìm "viêm"');
      await walk(t, '/admin/catalog-clinical', ['Dị nguyên', 'Mẫu lời dặn']);
      await walk(t, '/admin/catalog-organization', ['Quản lý tài khoản', 'Khoa/Phòng', 'Vai trò & Phân quyền']);
      await pill(page, 'Quản lý tài khoản').click();
      await settle();
      await page.locator('main tbody tr').first().getByRole('button', { name: 'Sửa', exact: true }).click();
      await page.getByText('Lịch sử đăng nhập', { exact: true }).first().click();
      await check('Tài khoản › Lịch sử đăng nhập');
      await page.route(/\/api\/v1\/system\/update\/status/, async (r) => {
        const res = await r.fetch();
        const body = await res.json();
        const history = ['update_available', 'up_to_date', 'error'].map((result, i) => ({ at: `${DATE}T0${i + 1}:15:00.000Z`, byName: i ? LONG.patient : null, result, latestVersion: i === 2 ? null : '0.10.3' }));
        await r.fulfill({ response: res, json: { ...body, data: { ...body.data, state: 'up_to_date', configured: true, releaseServerUrl: 'https://capnhat.example.vn', lastCheckedAt: history[0].at, history } } });
      });
      await walk(t, '/admin/system-config', ['Tầng phòng', 'Ca làm việc', 'Chi nhánh', 'Cấu hình mẫu mã phát sinh', 'Loại đơn thuốc', 'Cập nhật phần mềm']);
    },
    import: async ({ page, open, settle, check }) => {
      let mapped = false;
      await page.route(/\/patients\/import\/inspect/, (r) => r.fulfill(json(INSPECT)));
      await page.route(/\/patients\/import\/preview/, (r) => r.fulfill(json({ ...PREVIEW, mapping: mapped ? { ...MAPPING, items: [], pendingCount: 0 } : MAPPING })));
      await open('/patients');
      await page.getByRole('button', { name: 'Nhập Excel' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Chọn file Excel').setInputFiles({ name: 'thu.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('PK') });
      await dialog.getByText('Cột đã nhận diện').waitFor();
      await check('Nhập Excel › Cột đã nhận diện');
      const next = () => dialog.locator('button').last().click();
      await next();
      await dialog.getByText('Ghép với').waitFor();
      await check('Nhập Excel › Ghép tên');
      mapped = true;
      await dialog.getByPlaceholder('Gõ để tìm').or(dialog.locator('table input')).first().click();
      await page.getByRole('option', { name: 'Học sinh' }).click();
      await next();
      for (const tab of [/^Lỗi/, /^Hợp lệ/, /^Danh mục mới/]) {
        await dialog.getByRole('tab', { name: tab }).or(dialog.getByRole('button', { name: tab })).first().click();
        await settle();
        await check(`Nhập Excel › ${tab.source.slice(1)}`);
      }
    },
    adminErrors: async ({ page, open, checkServerError }) => {
      const tab = (path, ...names) => async () => {
        await open(path);
        for (const n of names) await pill(page, n).click();
      };
      await checkServerError(/\/api\/v1\/(audit-log|allergens|allergen-groups|departments|user-accounts|users|rooms|work-shifts|branches|geo|advice-templates)/, [
        ['Nhật ký hoạt động', () => open('/admin/activity-log')],
        ['Dị nguyên', tab('/admin/catalog-clinical', 'Dị nguyên')],
        ['Mẫu lời dặn', tab('/admin/catalog-clinical', 'Mẫu lời dặn')],
        ['Tỉnh/Thành', tab('/admin/catalog', 'Tỉnh/Thành')],
        ['Quản lý tài khoản', tab('/admin/catalog-organization', 'Quản lý tài khoản')],
        ['Khoa/Phòng', tab('/admin/catalog-organization', 'Khoa/Phòng')],
        ['Ca làm việc', tab('/admin/system-config', 'Ca làm việc')],
      ]);
    },
    paraclinical: async ({ page, open, settle, check, empty }) => {
      await page.route(/\/api\/v1\/paraclinical\/.*queue/, (r) => r.continue({ url: r.request().url().replace(/date=[\d-]+/, `date=${DATE}`) }));
      await page.route(/specimen-collection\/open/, (r) =>
        r.fulfill(json({ state: { orderId: uid(1), orderNo: 'CD261223-0001', encounterId: uid(2), encounterNo: 'LK01', patientName: LONG.patient, patientCode: 'BN000123', patientBirthYear: 1980, patientAgeYears: 46, patientGender: 'female', patientPhone: null, doctorName: null, orderedAt: `${DATE}T01:00:00Z`, paid: true, scanRequired: false, tubes: TUBES } })),
      );
      for (const [path, group] of [['/paraclinical/lab', 'Xét nghiệm'], ['/paraclinical/imaging', 'CĐHA']]) {
        await open(path);
        const tabs = page.locator('main button[aria-pressed]');
        for (let i = 0; i < Math.min(5, await tabs.count()); i += 1) {
          await tabs.nth(i).click();
          await settle();
          const label = (await tabs.nth(i).innerText()).replace(/\s+/g, ' ').trim();
          if (await page.locator('main tbody tr').count()) await check(`Hàng đợi ${group} › ${label}`);
          else empty.push(`${group} › ${label}`);
          const collect = page.locator('main tbody').getByRole('button', { name: /^Lấy mẫu/ }).first();
          if (await collect.count()) {
            await collect.click();
            await page.getByRole('dialog').getByText('Mã ống (SID)').waitFor({ timeout: 8000 });
            await check('Hộp lấy mẫu');
            await page.getByRole('button', { name: /^Huỷ ống .* lấy lại mẫu$/ }).first().click();
            await check('Hộp lấy mẫu › Huỷ ống');
            await page.keyboard.press('Escape');
            await open(path);
          }
        }
        for (let i = 1; i < 5; i += 1) {
          await open(path);
          await tabs.nth(i).click();
          await settle();
          const go = page.locator('main tbody tr').first().getByRole('button', { name: /Nhập|Duyệt|Xem kết quả|Tiếp tục/ }).first();
          if (!(await go.count())) continue;
          await go.click();
          await page.waitForURL(/\/items\//, { timeout: 8000 }).catch(() => {});
          if (/\/items\//.test(page.url())) await check(`${group}: trang kết quả (tab ${i + 1})`);
        }
      }
    },
    orders: async (t) => {
      const { page, open, settle, check } = t;
      const widen = (r) => r.continue({ url: r.request().url().replace(/dateFrom=[\d-]+/, 'dateFrom=' + DATE.slice(0, 8) + '01') });
      await page.route(/\/api\/v1\/.*dateFrom=/, widen);
      for (const [path, name] of [['/paraclinical/orders', 'Phiếu chỉ định'], ['/paraclinical/results', 'Tra cứu kết quả']]) {
        await open(path);
        await check(`${name} › nhóm 1`);
        const view = page.locator('main tbody tr').first().getByRole('button', { name: /^Xem/ });
        if (path.endsWith('orders') && (await view.count())) {
          await view.click();
          await check(`${name} › Xem phiếu`);
          await page.keyboard.press('Escape');
          await open(path);
        }
        await page.locator('main').getByRole('tab').or(page.locator('main button[aria-pressed]')).filter({ hasText: 'CĐHA' }).first().click();
        await settle();
        await check(`${name} › CĐHA`);
      }
      await walk(t, '/admin/catalog-paraclinical', ['Dịch vụ kỹ thuật', 'Chỉ số xét nghiệm', 'Mẫu kết quả']);
      await pill(page, 'Chỉ số xét nghiệm').click();
      await settle();
      await page.locator('section[aria-label="Danh sách chỉ số xét nghiệm"] button[aria-pressed]').first().click();
      await check('Chỉ số xét nghiệm › khoảng tham chiếu');
      await pill(page, 'Dịch vụ kỹ thuật').click();
      await settle();
      await page.locator('main tbody tr').first().getByRole('button', { name: 'Sửa', exact: true }).click();
      await check('Dịch vụ kỹ thuật › Sửa');
      if (process.env.UI_AUDIT_ENCOUNTER) {
        await open('/encounters/' + process.env.UI_AUDIT_ENCOUNTER);
        for (const tab of [/^Chỉ định cận lâm sàng/, /^Kết quả cận lâm sàng/]) {
          await page.getByRole('tab', { name: tab }).or(page.locator('main').getByRole('button', { name: tab })).first().click();
          await check(`Màn khám › ${tab.source.slice(1)}`);
        }
      }
    },
    labPartner: async ({ page, open, settle, check }) => {
      const list = (items) => (r) => r.fulfill(json({ items, counts: LAB_COUNTS, costVisible: true }));
      await page.route(/clinic-settings\/lab-partner/, (r) => r.fulfill(json({ enabled: true })));
      await page.route(/lab-partner-dispatch\/pending/, list(LAB_PENDING));
      await page.route(/lab-partner-dispatch\/sent/, list(LAB_SENT));
      await page.route(/lab-partner-dispatch\/done/, list(LAB_DONE));
      await page.route(/lab-partner-dispatch\/items\/.*\/indicators/, (r) => r.fulfill(json({ itemId: uid(0), serviceName: LONG.service, editable: true, indicators: LAB_INDICATORS, enteredByName: null, enteredAt: null })));
      await page.route(/lab-partner-statement\/[^/]+\?/, (r) => r.fulfill(json({ items: STATEMENT_ROWS, summary: { doneCount: 2, doneAmount: 2500000, waitingCount: 1, waitingAmount: 1250000, rejectedCount: 1, lateCount: 1 } })));
      const go = async (tab) => {
        await open('/paraclinical/partner');
        await page.locator('main').getByRole('button', { name: tab }).first().click();
        await settle();
      };
      await go(/^Chờ gửi/);
      await check('Đối tác › Chờ gửi');
      await page.getByLabel('Chọn tất cả mẫu chờ gửi').click();
      await page.getByRole('button', { name: /^Gửi mẫu đi/ }).click();
      await check('Đối tác › Hộp gửi mẫu');
      await go(/^Đã gửi/);
      await check('Đối tác › Đã gửi');
      await page.getByLabel('Chọn tất cả mẫu đã gửi').click();
      await page.getByRole('button', { name: /^Nhận kết quả \(/ }).click();
      await check('Đối tác › Hộp nhận kết quả');
      await go(/^Đã có kết quả/);
      await page.locator('main').getByRole('button', { name: /^Tất cả/ }).first().click();
      await check('Đối tác › Đã có kết quả');
      await page.getByRole('button', { name: 'Xem và duyệt' }).first().click();
      await check('Đối tác › Hộp kết quả');
    },
    patients: async ({ page, open, settle, check, empty }) => {
      await page.route(/clinic-settings\/insurance-enabled/, (r) => r.fulfill(json({ enabled: true })));
      await page.route(/\/insurance-cards$/, (r) => r.fulfill(json({ enabled: true, items: CARDS })));
      await page.route(/\/patients\/[^/]+\/documents(\?|$)/, (r) => r.fulfill(json(DOC_LIST)));
      await page.route(new RegExp('/api/v1/patients/' + PATIENT + '$'), async (r) => {
        const res = await r.fetch();
        const body = await res.json();
        await r.fulfill({ response: res, json: { ...body, data: { ...body.data, familyHistoryRows: FAMILY } } });
      });
      await open('/patients');
      await check('Danh sách bệnh nhân');
      if (!PATIENT) return void empty.push('hồ sơ bệnh nhân (thiếu UI_AUDIT_PATIENT)');
      await open('/patients/' + PATIENT);
      await check('Hồ sơ › Thông tin (thẻ BHYT, sinh hiệu, tiền sử)');
      const press = async (name) => {
        await page.locator('main').getByRole('button', { name, exact: true }).or(page.locator('main').getByRole('radio', { name })).first().click();
        await settle();
      };
      await press('Biểu đồ');
      await check('Hồ sơ › Diễn biến sinh hiệu');
      await press('Hồ sơ bệnh án');
      await check('Hồ sơ › Bệnh án theo mẫu');
      await press('Theo trường dữ liệu');
      await check('Hồ sơ › Bệnh án theo trường');
      await press('Lịch sử khám');
      await check('Hồ sơ › Lịch sử khám');
      await page.locator('main tbody').getByRole('button', { name: /^Xem lượt khám/ }).first().click();
      await check('Hồ sơ › Lịch sử khám › Chi tiết');
      await open('/patients/' + PATIENT);
      await press('Kết quả cận lâm sàng');
      await check('Hồ sơ › Kết quả xét nghiệm');
      await press('Diễn biến chỉ số');
      await check('Hồ sơ › Diễn biến chỉ số');
      const imaging = page.locator('main').getByRole('radio', { name: /CĐHA|Chẩn đoán hình ảnh/ }).or(page.locator('main').getByRole('button', { name: /^(CĐHA|Chẩn đoán hình ảnh)/ })).first();
      if (await imaging.count()) {
        await imaging.click();
        await check('Hồ sơ › Kết quả CĐHA');
      } else empty.push('kết quả CĐHA');
      await press('Hình ảnh & Tài liệu');
      await press('Theo loại');
      await page.locator('main').getByText('Kết quả cận lâm sàng', { exact: true }).last().click();
      await check('Hồ sơ › Bảng tệp');
    },
    reception: async ({ page, open, settle, check }) => {
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
      await page.route(/\/api\/v1\/(reception|encounters)[^?]*\?.*date=/, (r) => r.continue({ url: r.request().url().replace('date=' + today, 'date=' + DATE) }));
      await page.route(/\/api\/v1\/follow-ups\?/, (r) => r.fulfill(json({ items: FOLLOW_UPS, nextCursor: null, counts: { today: 3, overdue: 1, upcoming: 0 } })));
      await page.route(/doctor-availability\/me\/closing-state/, async (r) => {
        const res = await r.fetch();
        const body = await res.json();
        await r.fulfill({ response: res, json: { ...body, data: { ...body.data, pendingDays: ['2026-12-10', '2026-12-11'].map((date, i) => ({ date, calledCount: 9, completedCount: 8 - i, unprocessedCount: i, shifts: [] })) } } });
      });
      await open('/reception');
      await check('Bệnh nhân trong ngày');
      await open('/appointments?date=' + DATE);
      await page.locator('main').getByRole('button', { name: 'Danh sách', exact: true }).click();
      await check('Lịch hẹn › Danh sách');
      await open('/follow-ups?tab=all');
      await check('Hẹn tái khám');
      await open('/reception/new');
      await check('Tiếp nhận › chưa có dịch vụ');
      await page.locator('#intake-exam-type').click();
      await page.getByRole('option').first().click();
      await settle();
      await page.locator('#intake-service-add').click();
      await check('Tiếp nhận › Dịch vụ chỉ định');
      await page.keyboard.press('F3');
      await page.getByRole('dialog').waitFor();
      await check('Tìm kiếm khách hàng');
      await open('/reception/doctor-queue');
      await page.getByRole('button', { name: /^Đóng ca 2 ngày/ }).first().click();
      await check('Đóng ca nhiều ngày');
    },
    growth: async ({ page, open, settle, check }) => {
      await page.route(/\/growth\/by-patient\/[^/]+(\?|$)/, (r) => r.fulfill(json({ sex: 'female', dob: '2025-09-10', ageYears: 1, gestationalAgeWeeks: null, correctionApplicable: false, useCorrectedAge: true, items: range(4, growthItem) })));
      await page.route(/\/api\/v1\/branches(\?|$)/, async (r) => {
        const res = await r.fetch();
        const body = await res.json();
        await r.fulfill({ response: res, json: { ...body, data: { ...body.data, items: body.data.items.map((b) => ({ ...b, enabledSpecialties: ['general', 'pediatric'] })) } } });
      });
      await page.route(/\/api\/v1\/patients\/[0-9a-f-]{36}$/, async (r) => {
        const res = await r.fetch();
        const body = await res.json();
        await r.fulfill({ response: res, json: { ...body, data: { ...body.data, dob: '2025-09-10' } } });
      });
      await open('/patients');
      await page.locator('main [role="row"] [role="cell"].cursor-pointer').first().dblclick();
      await page.waitForURL(/\/patients\/[0-9a-f-]{36}/);
      await settle();
      await page.locator('main').getByRole('button', { name: 'Tăng trưởng', exact: true }).click();
      await check('Hồ sơ › Tăng trưởng');
    },
    pricing: async ({ page, open, settle, check, report }) => {
      await page.route(/\/api\/v1\/service-packages\?/, (r) => r.fulfill(json({ items: range(6, servicePackage) })));
      await page.route(/\/api\/v1\/service-packages\/[0-9a-f-]{36}$/, (r) => r.fulfill(json({ ...servicePackage(1), items: range(5, packageItem) })));
      await page.route(/\/api\/v1\/price-lists(\?|$)/, (r) =>
        r.fulfill(json({ general: { code: 'BG0000', name: 'Bảng giá chung', priority: 0, itemCount: 2164 }, items: range(6, priceList), counts: { all: 6, ACTIVE: 2, UPCOMING: 2, EXPIRED: 1, STOPPED: 1 } })),
      );
      await page.route(/\/api\/v1\/price-lists\/[0-9a-f-]{36}$/, (r) => r.fulfill(json({ ...priceList(0), lines: range(10, priceLine) })));
      await open('/admin/price-lists');
      await check('Bảng giá');
      await open('/admin/price-lists/' + uid(1));
      await check('Bảng giá › Chi tiết');
      // Thao tác trên bảng nhập liệu (không lưu): đổi phần trăm tính lại giá, đổi cách tính, chọn tất cả, áp dụng hàng loạt, xoá dòng.
      const lines = page.getByRole('table', { name: 'Mặt hàng trong bảng giá' }).locator('tbody tr');
      const first = lines.first();
      const problems = [];
      const expect = async (label, ok) => (await ok) || problems.push(label);
      await first.getByRole('textbox', { name: /^Phần trăm giảm/ }).fill('20');
      await expect('giảm 20% ra 10.000.000', first.innerText().then((s) => s.includes('10.000.000')));
      await first.getByRole('button', { name: 'Giá mới' }).click();
      await expect('đổi sang Giá mới', first.getByRole('textbox', { name: /^Phần trăm giảm/ }).count().then((n) => n === 0));
      await page.getByRole('checkbox', { name: 'Chọn tất cả dòng đang hiện' }).check();
      await expect('chọn đủ 10 dòng', lines.locator('input[type="checkbox"]:checked').count().then((n) => n === 10));
      await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
      await expect('áp dụng hàng loạt', page.getByRole('textbox', { name: /^Phần trăm giảm/ }).count().then((n) => n === 10));
      await lines.first().getByRole('button', { name: /^Xoá/ }).click();
      await expect('xoá còn 9 dòng', lines.count().then((n) => n === 9));
      report('Bảng giá › Chi tiết: thao tác trên bảng', problems);
      await open('/admin/catalog-paraclinical');
      await pill(page, 'Gói dịch vụ').click();
      await check('Gói dịch vụ');
      for (const [button, name] of [['Xem', 'Gói dịch vụ › Xem'], ['Sửa', 'Gói dịch vụ › Sửa']]) {
        await page.getByRole('row').nth(1).getByRole('button', { name: button }).click();
        await check(name);
        if (button === 'Sửa') {
          const items = page.getByRole('table', { name: 'Dịch vụ trong gói' }).locator('tbody tr');
          await items.nth(1).getByRole('textbox').fill('7');
          const quantity = await items.nth(1).getByRole('textbox').inputValue();
          await items.first().getByRole('button', { name: /^Xoá/ }).click();
          const left = await items.count();
          report('Gói dịch vụ › Sửa: đổi số lượng, xoá dòng', quantity === '7' && left === 4 ? [] : [`số lượng ${quantity}, còn ${left} dòng`]);
        }
        await page.getByRole('dialog').getByRole('button', { name: /^(Đóng|Huỷ|Hủy)$/ }).first().click();
        await settle();
      }
    },
    schedule: async ({ page, open, settle, check }) => {
      await page.route(/\/api\/v1\/leave-requests(\?|$)/, (r) => r.fulfill(json({ items: range(8, leave) })));
      await page.route(/\/api\/v1\/leave-requests\/[^/]+\/affected-appointments/, (r) =>
        r.fulfill(json({ items: range(5, (i) => ({ id: uid(i), bookingCode: 'LH' + i, fullName: LONG.patient, phone: '0900000000', scheduledAt: `2026-12-28T0${i}:00:00.000Z`, durationMinutes: 30 })) })),
      );
      await page.route(/\/api\/v1\/shift-swaps\/mark-seen/, (r) => r.fulfill(json({ count: 0 })));
      await page.route(/\/api\/v1\/shift-swaps(\?|$)/, (r) => r.fulfill(json({ items: range(8, swap) })));
      await page.route(/\/api\/v1\/work-shift-assignments\/submissions(\?|$)/, (r) => r.fulfill(json({ items: range(8, submission) })));
      await open('/work-schedule/staff');
      const tab = (name) => page.locator('main').getByRole('tab', { name: new RegExp('^' + name) }).or(page.locator('main').getByRole('button', { name: new RegExp('^' + name) })).first();
      await tab('Đăng ký ca').click();
      await check('Đăng ký ca');
      await tab('Đơn xin nghỉ').click();
      await check('Đơn xin nghỉ › Chờ duyệt');
      if (await pill(page, 'Tất cả').count()) {
        await pill(page, 'Tất cả').click();
        await check('Đơn xin nghỉ › Tất cả');
      }
      await page.getByRole('button', { name: 'Duyệt', exact: true }).first().click();
      await page.getByRole('dialog').waitFor();
      await check('Duyệt đơn nghỉ');
      await page.keyboard.press('Escape');
      await open('/work-schedule/staff');
      await tab('Đổi ca').click();
      await check('Đổi ca');
      await settle();
    },
    misc: async ({ page, open, check }) => {
      const base = '/api/v1/prescription-interop/';
      await page.route(new RegExp(base + 'status'), (r) => r.fulfill(json({ enabled: true })));
      await page.route(new RegExp(base + 'settings'), (r) => r.fulfill(json({ enabled: true, sendEnabled: true, gatewayUrl: 'https://example.vn', timeoutSeconds: 30, maxRetries: 5, appKeyConfigured: true })));
      await page.route(new RegExp(base + 'facilities$'), (r) => r.fulfill(json({ items: range(2, (i) => ({ branchId: uid(i), branchName: 'Phòng khám Đa khoa Chi nhánh Quận Bình Thạnh ' + i, isDefault: !i, code: i ? null : '79001234', hasPassword: !i, token: TOKEN(i) })) })));
      await page.route(new RegExp(base + 'doctors$'), (r) => r.fulfill(json({ items: range(5, (i) => ({ userId: uid(i), fullName: 'BS. ' + LONG.patient, licenseNo: '001234/HCM-CCHN', code: i % 3 ? 'BS00123456' : null, hasPassword: Boolean(i % 3), onGateway: i === 1, token: TOKEN(i % 2) })) })));
      await page.route(new RegExp(base + 'submissions'), (r) => r.fulfill(json({ items: range(8, interopRow), total: 40, sendEnabled: true })));
      await open('/admin/system-config');
      await pill(page, 'Liên thông đơn thuốc').click();
      await page.getByRole('table').first().waitFor({ timeout: 15000 });
      await check('Liên thông › Cấu hình');
      await open('/prescription-interop/submissions');
      await check('Liên thông › Đơn đã gửi');

      await page.route(/\/api\/v1\/reports\/operations\/visit-book/, (r) => r.fulfill(json({ items: range(30, visit), nextCursor: null, total: 30, generatedAt: '2026-12-24T03:00:00.000Z', branchCount: 2 })));
      await page.route(/\/api\/v1\/reports\/vaccination\/register/, (r) => r.fulfill(json({ items: range(30, vaccination), nextCursor: null, total: 30, generatedAt: '2026-12-24T03:00:00.000Z', branchCount: 2 })));
      await open('/reports/operations?tab=visit-book');
      await check('Sổ khám bệnh');
      await open('/reports/vaccination?tab=register');
      await check('Sổ tiêm chủng');

      await open('/admin/catalog-clinical');
      await pill(page, 'Gói tiêm').click();
      await check('Gói tiêm mẫu');

      // Khu quản trị nền tảng: giả phiên người vận hành, mọi API trả dữ liệu giả.
      await page.addInitScript(() => sessionStorage.setItem('nexamed.platform.session', JSON.stringify({ token: 'x', operator: { id: '1', username: 'vanhanh', fullName: 'Người vận hành' } })));
      await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '' }) }));
      await page.route(/\/public\/tenant-context/, (r) => r.fulfill(json({ kind: 'platform' })));
      await page.route(/\/platform\/tenants(\?|$)/, (r) => r.fulfill(json({ items: range(8, company), stats: { total: 8, active: 6, suspended: 2, createdLast30Days: 1 } })));
      await page.route(/\/platform\/audit-logs/, (r) => r.fulfill(json({ items: range(12, platformAudit), nextCursor: null })));
      await open('/');
      await check('Nền tảng › Công ty');
      await open('/audit');
      await check('Nền tảng › Nhật ký');
    },
  },
});
