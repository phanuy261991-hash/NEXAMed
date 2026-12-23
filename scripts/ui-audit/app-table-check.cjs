// CHỈ ĐỌC (chặn mọi lệnh ghi): đo các bảng còn lại của app theo ui-guidelines 9f/9i (#340). Phần: admin | import | adminErrors (UI_AUDIT_PART, chạy song song được).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [UI_AUDIT_TENANT= UI_AUDIT_USER= UI_AUDIT_PASS=] [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/app-table-check.cjs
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
  },
});
