/* global require, process, console, document, fetch, getComputedStyle */
// KIỂM FONT các màn gói Nhi N1 (#330) bằng số đo thật trên Chrome: với MỌI phần tử có chữ hoặc là ô nhập trong từng vùng (thẻ hồ sơ, hộp Tiền sử sinh, khối Tiếp nhận,
// hộp sinh hiệu, khung màn khám), hỏi Chrome (CDP `CSS.getPlatformFontsForNode`) TỆP phông thực sự dùng để vẽ — phát hiện rơi về phông dự phòng (Segoe UI, Arial...)
// — rồi báo các phần tử không phải Be Vietnam Pro, kèm độ đậm ≥ 700. Chạy trên công ty thử; chỉ mở form/hộp rồi huỷ, không ghi dữ liệu.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> node scripts/ui-audit/birth-history-font-check.cjs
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
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data.accessToken;
  const api = async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json().catch(() => ({}))).data };
  };
  const branch = (await api('GET', '/branches?includeInactive=true')).body.items[0];
  const setSpecialty = async (id) => {
    const cur = (await api('GET', '/branches?includeInactive=true')).body.items[0];
    if (cur.enabledSpecialties.join() !== id) await api('PATCH', `/branches/${branch.id}`, { enabledSpecialties: [id], version: cur.version });
  };
  await setSpecialty('pediatric');
  // Bệnh nhân thử đã có lượt khám + tiền sử sinh (do birth-history-check.cjs tạo).
  const patients = (await api('GET', '/patients?q=KIEMNHI&sort=created_desc&limit=50')).body.items.filter((p) => /Intake$/.test(p.fullName));
  const withBirth = [];
  for (const p of patients.slice(0, 10)) {
    const bh = (await api('GET', `/patients/${p.id}/birth-history`)).body;
    const sum = (await api('GET', `/encounters/patient-clinical-summary?patientId=${p.id}`)).body;
    if (bh?.item && sum?.recentVitalSigns?.[0]) { withBirth.push({ patient: p, encounterId: sum.recentVitalSigns[0].encounterId }); break; }
  }
  if (withBirth.length === 0) { console.log('Chạy birth-history-check.cjs trước để có dữ liệu mẫu.'); await setSpecialty('general'); process.exit(2); }
  const { patient, encounterId } = withBirth[0];

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', USER);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');

  /** Mọi phần tử lá có chữ + ô nhập trong vùng `scope` (selector) — trả về mô tả + họ phông tính ra + phông vẽ thật. */
  async function audit(label, scope) {
    await page.evaluate(() => document.fonts.ready);
    await cdp.send('DOM.getDocument', { depth: 0 });
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `(() => { const root = document.querySelector(${JSON.stringify(scope)}); if (!root) return null; return [...root.querySelectorAll('*')].filter(e => (e.childElementCount === 0 && e.textContent.trim() !== '') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)); })()`,
    });
    if (!result.objectId) { failed++; console.log(`LỖI ${label}: không thấy vùng ${scope}`); return; }
    const props = await cdp.send('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
    const items = props.result.filter((p) => /^\d+$/.test(p.name));
    let bad = 0;
    const seen = new Set();
    for (const item of items) {
      const { nodeId } = await cdp.send('DOM.requestNode', { objectId: item.value.objectId });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      const info = (await cdp.send('Runtime.callFunctionOn', {
        objectId: item.value.objectId,
        returnByValue: true,
        functionDeclaration: `function(){const s=getComputedStyle(this);return {tag:this.tagName.toLowerCase(),text:(this.value||this.textContent||'').trim().slice(0,24),family:s.fontFamily,weight:Number(s.fontWeight),size:s.fontSize};}`,
      })).result.value;
      const drawn = fonts.map((f) => f.postScriptName || f.familyName);
      const probs = [];
      if (!/^"?Be Vietnam Pro/.test(info.family)) probs.push(`họ phông "${info.family.slice(0, 30)}"`);
      if (drawn.length > 0 && !drawn.every((f) => /BeVietnamPro|Be Vietnam Pro/i.test(f))) probs.push(`vẽ bằng ${drawn.join(', ')}`);
      if (info.weight >= 700) probs.push(`đậm ${info.weight}`);
      if (probs.length) {
        const key = `${info.tag}|${info.text}|${probs.join()}`;
        if (!seen.has(key)) { seen.add(key); bad++; console.log(`   ✗ <${info.tag}> "${info.text}" ${info.size}/${info.weight}: ${probs.join('; ')}`); }
      }
    }
    if (bad) failed++;
    console.log(`${bad ? 'LỖI ' : 'ĐẠT '} ${label}: ${items.length} phần tử, ${bad} sai font`);
  }

  // Hồ sơ bệnh nhân: thẻ + hộp.
  await page.goto(`${WEB}/patients/${patient.id}`);
  await page.getByText('Tiền sử sinh').first().waitFor({ timeout: 20000 });
  await audit('hồ sơ: toàn trang', 'main');
  await page.getByTitle('Sửa').first().click();
  await page.locator('[role="dialog"]').filter({ hasText: 'Tiền sử sinh' }).waitFor();
  await audit('hộp Tiền sử sinh', '[aria-labelledby="birth-history-title"]');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Huỷ' }).click().catch(() => {});

  // Tiếp nhận.
  await page.goto(`${WEB}/reception/new`);
  await page.waitForSelector('#fullName', { timeout: 20000 });
  const dob = new Date();
  dob.setMonth(dob.getMonth() - 14);
  await page.locator('#dob').type(`${String(dob.getDate()).padStart(2, '0')}/${String(dob.getMonth() + 1).padStart(2, '0')}/${dob.getFullYear()}`);
  await page.waitForSelector('#intake-head');
  await audit('Tiếp nhận: toàn trang (có Vòng đầu + Tiền sử sinh)', 'main');

  // Màn khám.
  await page.goto(`${WEB}/encounters/${encounterId}`);
  await page.waitForSelector('text=Tiền sử bản thân', { timeout: 20000 });
  await audit('màn khám: toàn trang', 'main');
  await page.getByTitle('Cập nhật sinh hiệu').click();
  await page.waitForSelector('#vs-head');
  await audit('hộp sinh hiệu (có Vòng đầu)', '[aria-labelledby="vital-signs-title"]');

  await browser.close();
  await setSpecialty('general');
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\nCÓ ${failed} VÙNG SAI FONT`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI SCRIPT', e);
  process.exit(2);
});
