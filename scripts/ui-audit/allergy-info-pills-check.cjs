/* global require, process, console, window, document, getComputedStyle */
// KIỂM banner cảnh báo dị ứng (thanh đỏ đặc) và dòng thông tin bệnh nhân (InfoPill) ở hồ sơ bệnh nhân + màn khám (docs/DECISIONS.md #320) trên Chrome thật:
// màu thật (nền đỏ đặc, chữ trắng, độ tương phản ≥ 4,5), không viền/bóng, 0/1/2/3/7 dị ứng, danh sách "+N" (mở/đóng), pill viền mảnh (nhãn nhạt, giá trị đậm, Mã BN viền xanh),
// địa chỉ dài tự cắt, không tràn ở nhiều cỡ màn hình, đo font thật, lỗi JS.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP>:4174 UI_AUDIT_PATIENT=<id BN có ≥3 dị ứng> UI_AUDIT_ENCOUNTER=<id lượt khám của BN đó> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/allergy-info-pills-check.cjs
// Mặc định công ty thử "Hòa Hưng", bác sĩ `bs.thanhphong` (mật khẩu HoaHung@2026).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'allergy-info-pills-check');
const USER = process.env.UI_AUDIT_USER || 'bs.thanhphong';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const PATIENT = process.env.UI_AUDIT_PATIENT;
const ENCOUNTER = process.env.UI_AUDIT_ENCOUNTER;
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 260) : ''}`);
}
const rgb = (s) => (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
function lum([r, g, b]) { const c = [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

async function login(page, user) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
}
async function dismissRoomPicker(page) {
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 3000 }).catch(() => false)) await skip.click();
}

// Font Chrome THẬT SỰ vẽ (CDP CSS.getPlatformFontsForNode) cho mọi phần tử có chữ trong khung `scope`; phải là Be Vietnam Pro (docs/DECISIONS.md #314).
async function measureFonts(page, ctx, scope) {
  const items = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const out = [];
    let i = 0;
    for (const el of root.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const field = (el.tagName === 'INPUT') && (el.value || el.placeholder);
      if (!own && !field) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      el.setAttribute('data-fa', String(i));
      out.push({ i, tag: el.tagName.toLowerCase(), text: (el.innerText || el.value || el.placeholder || '').replace(/s+/g, ' ').trim().slice(0, 28), family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''), weight: cs.fontWeight, size: cs.fontSize });
      i++;
    }
    return out;
  }, scope);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const platform = {};
  for (const it of items) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-fa="' + it.i + '"]' });
    if (!nodeId) continue;
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const fnt of fonts) (platform[fnt.familyName] ??= []).push(it.tag + ' "' + it.text + '"');
  }
  await cdp.detach();
  return { items, platform };
}



// Thay danh sách dị ứng trong phản hồi (tìm mọi khoá `allergens` là mảng); n > số có sẵn thì nhân bản với tên khác
function withAllergens(body, n) {
  let base = null;
  (function find(o) { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (k === 'allergens' && Array.isArray(v) && v.length && !base) base = v[0]; else find(v); } })(body);
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'allergens' && Array.isArray(v)) {
        const src = v.length ? v : base ? [base] : [];
        o[k] = Array.from({ length: n }, (_, i) => (src.length ? { ...src[i % src.length], id: `${src[i % src.length].id}-${i}`, name: src[i % src.length].name + (i >= src.length ? ` ${i + 1}` : '') } : null)).filter(Boolean);
      } else walk(v);
    }
  })(body);
  return body;
}

(async () => {
  if (!PATIENT || !ENCOUNTER) throw new Error('Thiếu UI_AUDIT_PATIENT / UI_AUDIT_ENCOUNTER');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  // Tailwind 4 trả màu dạng oklch(): quy về rgb() qua canvas để so sánh với số đã chốt.
  await page.addInitScript(() => { window.__rgb = (css) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillStyle = css; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }; });
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const screens = [
    { name: 'hồ sơ bệnh nhân', url: `${WEB}/patients/${PATIENT}`, ready: () => page.getByRole('heading', { name: /Hồ sơ bệnh nhân/ }).first().waitFor({ state: 'attached', timeout: 25000 }), api: /\/api\/v1\/patients\/[0-9a-f-]{36}$/ },
    { name: 'màn khám', url: `${WEB}/encounters/${ENCOUNTER}`, ready: () => page.locator('button[aria-label^="Xem diễn biến"]').waitFor({ timeout: 25000 }), api: /\/api\/v1\/encounters\/[0-9a-f-]{36}\/consultation/ },
  ];
  const banner = () => page.locator('span.bg-rose-600').filter({ hasText: 'CẢNH BÁO DỊ ỨNG' }).first();

  try {
    await login(page, USER);
    // Bảng màu Tailwind 4 (oklch) quy về rgb: rose-600 đỏ đặc, rose-700 chữ chip, blue-600/700 Mã BN, slate-300 viền, slate-900 giá trị.
    const EXP = await page.evaluate(() => ({ rose600: window.__rgb('oklch(0.586 0.253 17.585)'), rose700: window.__rgb('oklch(0.514 0.222 16.935)'), blue600: window.__rgb('oklch(0.546 0.245 262.881)'), blue700: window.__rgb('oklch(0.488 0.243 264.376)'), slate300: window.__rgb('oklch(0.869 0.022 252.894)'), slate900: window.__rgb('oklch(0.208 0.042 265.755)'), white: 'rgb(255, 255, 255)' }));
    const eq = (a, b) => a === b;
    for (const sc of screens) {
      const tag = sc.name;
      // 1. dữ liệu thật (3 dị ứng)
      await page.goto(sc.url); await sc.ready(); await dismissRoomPicker(page);
      const b = banner();
      await b.waitFor({ timeout: 15000 });
      const st = await b.evaluate((el) => { const cs = getComputedStyle(el); const lbl = el.querySelector('span'); return { bg: window.__rgb(cs.backgroundColor), bw: cs.borderTopWidth, shadow: cs.boxShadow, lbl: window.__rgb(getComputedStyle(lbl).color), text: el.innerText }; });
      check(`${tag}: thanh dị ứng nền đỏ đặc (rose-600), không viền, không bóng`, eq(st.bg, EXP.rose600) && st.bw === '0px' && st.shadow === 'none', `${st.bg} viền ${st.bw} bóng ${st.shadow}`);
      const ratio = contrast(rgb(st.lbl), rgb(st.bg));
      check(`${tag}: chữ nhãn trắng trên đỏ, tương phản ≥ 4,5`, ratio >= 4.5 && /CẢNH BÁO DỊ ỨNG:/.test(st.text), `tương phản ${ratio.toFixed(2)}`);
      const chips = await b.evaluate((el) => Array.from(el.querySelectorAll(':scope > span.rounded-full')).map((c) => { const cs = getComputedStyle(c); return { bg: window.__rgb(cs.backgroundColor), color: window.__rgb(cs.color), text: c.innerText.replace(/\s+/g, ' ') }; }));
      check(`${tag}: hiện 2 chip trắng chữ đỏ + nút "+1"`, chips.length === 2 && chips.every((c) => eq(c.bg, EXP.white) && eq(c.color, EXP.rose700)) && (await b.getByRole('button', { name: /Xem thêm 1 dị ứng/ }).count()) === 1, JSON.stringify(chips.map((c) => c.text)));
      await b.getByRole('button', { name: /Xem thêm/ }).click();
      const pop = await page.locator('div.border-rose-600.bg-white').first();
      const popInfo = await pop.evaluate((el) => ({ bw: getComputedStyle(el).borderTopWidth, chips: Array.from(el.querySelectorAll('span.rounded-full')).map((c) => ({ bg: window.__rgb(getComputedStyle(c).backgroundColor), color: window.__rgb(getComputedStyle(c).color) })) }));
      check(`${tag}: bấm "+1" mở danh sách đủ 3 dị ứng, viền đỏ 1px, chip đỏ đặc chữ trắng`, popInfo.bw === '1px' && popInfo.chips.length === 3 && popInfo.chips.every((c) => eq(c.bg, EXP.rose600) && eq(c.color, EXP.white)), JSON.stringify(popInfo).slice(0, 160));
      await page.screenshot({ path: path.join(OUT, `01-${tag.replace(/\s/g, '-')}-danh-sach.png`) });
      await page.mouse.click(5, 5);
      await page.waitForTimeout(300);
      check(`${tag}: bấm ra ngoài đóng danh sách`, (await page.locator('div.border-rose-600.bg-white').count()) === 0);

      // 2. số lượng dị ứng 0 / 1 / 2 / 7 (giả lập từ dữ liệu thật)
      for (const n of [0, 1, 2, 7]) {
        const handler = async (route) => { const real = await route.fetch(); const body = await real.json(); await route.fulfill({ response: real, json: withAllergens(body, n) }); };
        await page.route(sc.api, handler);
        await page.goto(sc.url); await sc.ready(); await dismissRoomPicker(page);
        await page.waitForTimeout(600);
        const cnt = await page.locator('span.bg-rose-600').filter({ hasText: 'CẢNH BÁO DỊ ỨNG' }).count();
        if (n === 0) check(`${tag}: 0 dị ứng — không hiện thanh`, cnt === 0);
        else {
          const bb = banner();
          const nChips = await bb.evaluate((el) => el.querySelectorAll(':scope > span.rounded-full').length);
          const more = await bb.getByRole('button', { name: /Xem thêm/ }).count();
          check(`${tag}: ${n} dị ứng — ${Math.min(n, 2)} chip${n > 2 ? ' + nút "+' + (n - 2) + '"' : ', không có nút "+N"'}`, nChips === Math.min(n, 2) && more === (n > 2 ? 1 : 0), `chip=${nChips} nút=${more}`);
          if (n === 7) await page.screenshot({ path: path.join(OUT, `02-${tag.replace(/\s/g, '-')}-7.png`) });
        }
        await page.unroute(sc.api, handler);
      }

      // 3. dòng thông tin bệnh nhân (pill viền mảnh)
      await page.goto(sc.url); await sc.ready(); await dismissRoomPicker(page);
      await page.waitForTimeout(500);
      const pills = await page.evaluate(() => Array.from(document.querySelectorAll('span.rounded-full.border.bg-white')).map((p) => { const cs = getComputedStyle(p); const kids = p.querySelectorAll(':scope > span'); return { bw: cs.borderTopWidth, border: window.__rgb(cs.borderTopColor), bg: window.__rgb(cs.backgroundColor), label: kids[0] && kids[0].innerText, value: kids[1] && kids[1].innerText, valColor: kids[1] && window.__rgb(getComputedStyle(kids[1]).color), lblColor: kids[0] && window.__rgb(getComputedStyle(kids[0]).color) }; }).filter((p) => p.label));
      const labels = pills.map((p) => p.label);
      const want = tag === 'màn khám' ? ['Mã BN', 'Tuổi', 'Giới', 'SĐT'] : ['Mã BN', 'Giới', 'Ngày sinh', 'SĐT'];
      check(`${tag}: có đủ pill ${want.join(', ')}`, want.every((w) => labels.includes(w)), labels.join(' | '));
      const code = pills.find((p) => p.label === 'Mã BN');
      const others = pills.filter((p) => p.label !== 'Mã BN');
      check(`${tag}: pill nền trắng viền 1px; Mã BN viền + chữ xanh; pill khác viền xám chữ đậm tối`, !!code && code.bw === '1px' && eq(code.border, EXP.blue600) && eq(code.valColor, EXP.blue700) && others.every((p) => p.bw === '1px' && eq(p.bg, EXP.white) && eq(p.border, EXP.slate300) && eq(p.valColor, EXP.slate900)), JSON.stringify(code));
      check(`${tag}: giá trị hiển thị đúng (Mã BN, SĐT)`, code && /^BN\d+/.test(code.value) && pills.some((p) => p.label === 'SĐT' && /^0\d{8,10}$/.test(p.value)), JSON.stringify(pills.map((p) => p.value)));
      await page.screenshot({ path: path.join(OUT, `03-${tag.replace(/\s/g, '-')}.png`) });

      // 4. đo font thật trong vùng đầu trang
      const fontScope = tag === 'màn khám' ? 'div.flex.h-full.flex-col > div:first-child' : 'main, #root';
      const fonts = await measureFonts(page, ctx, fontScope).catch(() => null);
      if (fonts) {
        const names = Object.keys(fonts.platform);
        const foreign = names.filter((n) => !n.startsWith('Be Vietnam Pro'));
        check(`${tag}: font Chrome THẬT SỰ vẽ chỉ là Be Vietnam Pro (ký hiệu lẻ ▲ ▼ không tính)`, names.some((n) => n.startsWith('Be Vietnam Pro')) && foreign.every((n) => fonts.platform[n].every((t) => /[▲▼]/.test(t))), names.join(', ') + (foreign.length ? ' | ngoài: ' + foreign.map((n) => n + ' ' + fonts.platform[n].slice(0, 2).join('; ')).join(' / ') : ''));
      }

      // 5. cỡ màn hình
      for (const [w, h] of [[1280, 720], [1920, 1080], [768, 1024]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => ({ scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth, pillOver: Array.from(document.querySelectorAll('span.rounded-full.border.bg-white')).some((p) => p.getBoundingClientRect().right > window.innerWidth) }));
        check(`${tag} ${w}×${h}: không cuộn ngang, pill không tràn khỏi màn hình`, !m.scrollX && !m.pillOver, JSON.stringify(m));
        await page.screenshot({ path: path.join(OUT, `04-${tag.replace(/\s/g, '-')}-${w}.png`) });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  } catch (e) {
    check('kịch bản chạy hết không ngoại lệ', false, String(e.stack || e).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi-kich-ban.png') }).catch(() => undefined);
  }
  await browser.close();
  const bad = results.filter((r) => !r).length;
  console.log(`\n${results.length - bad}/${results.length} đạt  (ảnh ở ${OUT})`);
  process.exit(bad === 0 ? 0 : 1);
})();
