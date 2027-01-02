/* global require, process, console, document, fetch, getComputedStyle */
// KIỂM FONT của "Loại" ở chi nhánh (#329/#330) bằng số đo thật trên Chrome: họ phông tính ra, TỆP phông Chrome thực sự dùng để vẽ (CDP
// `CSS.getPlatformFontsForNode` — phát hiện rơi về phông dự phòng), cỡ chữ, độ đậm, hoa/thường, màu — đối chiếu bảng vai trò ở `.claude/docs/ui-guidelines.md`
// mục 16 và font Be Vietnam Pro (#314). KHÔNG ghi dữ liệu (chỉ mở form/hộp rồi huỷ). Chạy trên công ty thử.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> node scripts/ui-audit/branch-specialty-font-check.cjs
const os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
let failed = 0;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', USER);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.goto(`${WEB}/admin/system-config`);
  await page.getByRole('button', { name: 'Chi nhánh' }).first().click();
  await page.locator('th', { hasText: 'Loại' }).waitFor({ timeout: 20000 });

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  await page.evaluate(() => document.fonts.ready);

  /** Phần tử lá có đúng `text` (lấy phần tử CUỐI trong DOM = lớp nằm trên cùng), hoặc theo selector. */
  const expr = (q) => (q.sel ? `document.querySelector(${JSON.stringify(q.sel)})` : `(() => { const els=[...document.querySelectorAll('${q.tag || '*'}')].filter(e=>e.childElementCount===0 && e.textContent.trim()===${JSON.stringify(q.text)}); return els[${q.nth ?? 'els.length-1'}]; })()`);
  async function measure(q) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: expr(q) });
    if (!result.objectId) return null;
    await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const style = await cdp.send('Runtime.callFunctionOn', {
      objectId: result.objectId,
      returnByValue: true,
      functionDeclaration: `function(){const s=getComputedStyle(this);return {family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,transform:s.textTransform,color:s.color,spacing:s.letterSpacing};}`,
    });
    return { ...style.result.value, fonts: fonts.map((f) => f.postScriptName || f.familyName) };
  }
  const rows = [];
  async function expect(label, q, want) {
    const m = await measure(q);
    if (!m) { failed++; console.log(`LỖI ${label}: không tìm thấy phần tử`); return; }
    const probs = [];
    if (!/^"?Be Vietnam Pro/.test(m.family)) probs.push(`họ phông "${m.family.slice(0, 40)}"`);
    if (!m.fonts.every((f) => /BeVietnamPro|Be Vietnam Pro/i.test(f))) probs.push(`vẽ bằng ${m.fonts.join(', ')}`);
    if (want.size && m.size !== want.size) probs.push(`cỡ ${m.size} ≠ ${want.size}`);
    if (want.weight && !want.weight.includes(Number(m.weight))) probs.push(`đậm ${m.weight} ∉ ${want.weight.join('/')}`);
    if (Number(m.weight) >= 700) probs.push(`đậm ${m.weight} ≥ 700`);
    if (want.transform && m.transform !== want.transform) probs.push(`transform ${m.transform}`);
    const ok = probs.length === 0;
    if (!ok) failed++;
    rows.push(label);
    console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label.padEnd(44)} ${m.size}/${m.weight} ${m.transform === 'uppercase' ? 'HOA ' : ''}${m.fonts.join('+')}${ok ? '' : '  → ' + probs.join('; ')}`);
  }

  // Bảng
  console.log('— Bảng chi nhánh —');
  await expect('đầu cột "Loại / Mã KCB"', { tag: 'th', text: 'Loại / Mã KCB' }, { size: '13px', weight: [500, 600], transform: 'none' });
  await expect('đầu cột "Nhân viên" (đối chứng)', { tag: 'th', text: 'Nhân viên' }, { size: '13px', weight: [500, 600], transform: 'none' });
  await expect('nhãn loại trong ô bảng "Khám tổng quát" (mới)', { tag: 'span', text: 'Khám tổng quát' }, { size: '12px', weight: [500, 600] });
  await expect('dòng phụ "Mặc định" (đối chứng)', { text: 'CN00001 · Mặc định' }, { size: '13px', weight: [400, 500] });

  // Form Sửa
  await page.locator('tbody tr').first().locator('button[aria-label="Sửa"], button[title="Sửa"]').first().click();
  await page.getByRole('group', { name: 'Loại phòng khám' }).waitFor({ timeout: 10000 });
  await page.evaluate(() => document.fonts.ready);
  console.log('— Form Sửa chi nhánh —');
  await expect('tiêu đề hộp "Sửa chi nhánh"', { text: 'Sửa chi nhánh' }, { size: '17px', weight: [500, 600] });
  await expect('nhãn khối "LOẠI PHÒNG KHÁM"', { tag: 'span', text: 'Loại phòng khám' }, { size: '11px', weight: [500, 600], transform: 'uppercase' });
  await expect('nhãn khối "THÔNG TIN CHI NHÁNH" (đối chứng)', { text: 'Thông tin chi nhánh' }, { size: '11px', weight: [500, 600], transform: 'uppercase' });
  await expect('tên thẻ "Khám tổng quát" (mới)', { tag: 'span', text: 'Khám tổng quát' }, { size: '15px', weight: [500, 600] });
  await expect('tên thẻ "Nhi khoa" (mới)', { tag: 'span', text: 'Nhi khoa' }, { size: '15px', weight: [500, 600] });
  await expect('ghi chú dưới các thẻ', { tag: 'p', text: 'Chọn ít nhất một loại. Phòng khám có khám nhi hoặc sản thì đánh dấu thêm. Đổi loại chỉ áp cho lượt khám mới.' }, { size: '13px', weight: [400] });
  await expect('ghi chú dưới ô Địa chỉ (đối chứng)', { tag: 'p', text: 'In ở đầu phiếu của các lượt khám tại chi nhánh này.' }, { size: '12px', weight: [400] });
  await expect('giá trị trong ô nhập "Tên chi nhánh"', { sel: '#branch-name' }, { size: '15px', weight: [400] });
  await expect('nút "Huỷ"', { tag: 'button', text: 'Huỷ' }, { size: '14px', weight: [500, 600] });

  // Hộp xác nhận
  await page.locator('label[for="specialty-pediatric"]').click();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Đổi loại phòng khám' });
  await dlg.waitFor({ timeout: 5000 });
  await page.evaluate(() => document.fonts.ready);
  console.log('— Hộp "Đổi loại" —');
  await expect('tiêu đề hộp xác nhận', { text: 'Đổi loại phòng khám' }, { size: '17px', weight: [500, 600] });
  await expect('nhãn dòng "Chi nhánh" (dt)', { tag: 'dt', text: 'Chi nhánh' }, { size: '14px', weight: [400] });
  await expect('giá trị dòng "Đổi sang" (dd)', { text: 'Khám tổng quát, Nhi khoa' }, { size: '14px', weight: [500, 600] });
  await expect('ghi chú hậu quả', { tag: 'p', text: 'Chỉ áp cho lượt khám mới.' }, { size: '12px', weight: [400] });
  await expect('nút "Xác nhận đổi"', { tag: 'button', text: 'Xác nhận đổi' }, { size: '14px', weight: [500, 600] });

  // Huỷ, không ghi gì
  await dlg.getByRole('button', { name: 'Huỷ' }).click();
  await page.getByRole('button', { name: 'Huỷ' }).first().click();
  await browser.close();
  console.log(failed === 0 ? `\nTẤT CẢ ĐẠT (${rows.length} phần tử)` : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
