// CHỈ ĐỌC (chặn mọi lệnh ghi): đo bảng nhóm Danh mục thuốc theo ui-guidelines 9f/9i (#340): Thuốc & Vật tư (danh sách, chi tiết 4 tab, form Sửa), Danh mục kho, nhà cung cấp, đơn thuốc mẫu,
// tương tác thuốc và mọi danh mục dùng `ReferenceCatalogPane`; API lỗi 500 thì có thông báo và nút thử lại. Phần: drugs | warehouse | shared | vaccine | errors (UI_AUDIT_PART, chạy song song được).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [UI_AUDIT_TENANT= UI_AUDIT_USER= UI_AUDIT_PASS=] [SHOT_DIR=<thư mục tạm>] [UI_AUDIT_VACCINE_PATIENT=<id bệnh nhân có gói tiêm>] node scripts/ui-audit/drug-catalog-table-check.cjs
const { runTableAudit } = require('./lib-table-audit.cjs');

const WAREHOUSE_PILLS = ['Kho', 'Hoạt chất', 'Nhóm dị ứng chéo', 'Nhóm thuốc', 'Phân nhóm VTYT', 'Đường dùng', 'Dạng bào chế', 'Điều kiện bảo quản', 'Hãng sản xuất', 'Nước sản xuất', 'Vị trí lưu kho', 'Thời điểm dùng thuốc'];
const SHARED_PILLS = [
  ['/admin/catalog', ['Dân tộc', 'Loại giá dịch vụ', 'Đơn vị tính', 'Loại thu chi', 'Hình thức điều trị']],
  ['/admin/catalog-clinical', ['Từ viết tắt chẩn đoán', 'Tương tác thuốc', 'Dịch vụ khám']],
  ['/admin/catalog-paraclinical', ['Nhóm dịch vụ', 'Mẫu bệnh phẩm', 'Đối tác xét nghiệm']],
  ['/admin/catalog-organization', ['Chức danh']],
];

const pill = (page, name) => page.locator('main').getByRole('button', { name, exact: true }).first();

runTableAudit({
  parts: {
    drugs: async ({ page, open, settle, check, report, empty }) => {
      await open('/admin/catalog-pharmacy');
      await check('Thuốc & Vật tư');
      for (const type of ['Thuốc', 'Vật tư y tế']) {
        await pill(page, type).click();
        await settle();
        const rows = page.locator('main tbody tr');
        if (!(await rows.count())) {
          empty.push(type);
          continue;
        }
        await rows.first().getByRole('button', { name: 'Xem', exact: true }).click();
        for (const tab of ['Tồn kho theo lô', 'Thẻ kho', 'Lịch sử giao dịch']) {
          await page.getByRole('tab', { name: tab }).or(page.getByRole('button', { name: tab, exact: true })).first().click();
          await check(`Chi tiết ${type} › ${tab}`);
        }
        const full = page.getByRole('button', { name: /^Xem tất cả/ }).first();
        if (await full.count()) {
          await full.click();
          await check(`Chi tiết ${type} › Xem tất cả giao dịch`);
        }
        await open('/admin/catalog-pharmacy');
      }
      await pill(page, 'Thuốc').click();
      await settle();
      const edit = page.locator('main tbody tr').first().getByRole('button', { name: 'Sửa', exact: true });
      if (!(await edit.count())) return void empty.push('form Sửa thuốc');
      await edit.click();
      await page.getByRole('button', { name: 'Thêm liều mẫu' }).click();
      const dose = page.getByLabel(/^Sáng của liều mẫu/).last();
      await dose.pressSequentially('1,5');
      report('Gõ liều mẫu không mất con trỏ', (await dose.inputValue()) === '1,5' ? [] : [await dose.inputValue()]);
      await check('Form Sửa thuốc (liều mẫu, quy tắc liều)');
    },
    warehouse: async ({ page, open, check }) => {
      await open('/admin/catalog-warehouse');
      for (const name of WAREHOUSE_PILLS) {
        await pill(page, name).click();
        await check(`Danh mục kho › ${name}`);
      }
    },
    shared: async ({ page, open, check, empty }) => {
      for (const [name, path] of [['Nhà cung cấp', '/suppliers'], ['Đơn thuốc mẫu', '/admin/prescription-templates']]) {
        await open(path);
        await check(name);
      }
      for (const [path, pills] of SHARED_PILLS) {
        await open(path);
        for (const name of pills) {
          if (!(await pill(page, name).count())) {
            empty.push(`${name} (không có mục này)`);
            continue;
          }
          await pill(page, name).click();
          await check(name);
          if (name === 'Dịch vụ khám') {
            const editExam = page.locator('main tbody tr').first().getByRole('button', { name: 'Sửa', exact: true });
            if (!(await editExam.count())) {
              empty.push('form Dịch vụ khám');
              continue;
            }
            await editExam.click();
            await check('Form Dịch vụ khám');
            await open(path);
          }
        }
      }
    },
    vaccine: async ({ page, open, settle, check, empty }) => {
      await open('/admin/catalog-clinical');
      await page.getByText('Vắc-xin & lịch tiêm', { exact: true }).first().click();
      await settle();
      const items = page.getByRole('list', { name: 'Danh sách vắc-xin' }).getByRole('button');
      const total = Math.min(await items.count(), 6);
      if (!total) empty.push('Vắc-xin & lịch tiêm');
      for (let i = 0; i < total; i += 1) {
        await items.nth(i).click();
        await check(`Vắc-xin & lịch tiêm › mục ${i + 1}`);
      }
      const patient = process.env.UI_AUDIT_VACCINE_PATIENT;
      if (!patient) return void empty.push('tab Tiêm chủng của bệnh nhân (chưa đặt UI_AUDIT_VACCINE_PATIENT)');
      await open(`/patients/${patient}?tab=vaccination`);
      await check('Hồ sơ bệnh nhân › Tiêm chủng');
    },
    errors: async ({ page, open, checkServerError }) => {
      const tab = (path, name) => async () => {
        await open(path);
        await pill(page, name).click();
      };
      await checkServerError(/\/api\/v1\/(drugs|suppliers|warehouses|prescription-templates|drug-interactions|reference-catalog)/, [
        ['Thuốc & Vật tư', () => open('/admin/catalog-pharmacy')],
        ['Nhà cung cấp', () => open('/suppliers')],
        ['Đơn thuốc mẫu', () => open('/admin/prescription-templates')],
        ['Kho', tab('/admin/catalog-warehouse', 'Kho')],
        ['Hoạt chất', tab('/admin/catalog-warehouse', 'Hoạt chất')],
        ['Tương tác thuốc', tab('/admin/catalog-clinical', 'Tương tác thuốc')],
      ]);
    },
  },
});
