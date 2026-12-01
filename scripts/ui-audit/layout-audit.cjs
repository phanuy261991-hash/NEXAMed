/* global require, process, __dirname, console, fetch, document, window, getComputedStyle, innerWidth, innerHeight */
// Công cụ kiểm giao diện (docs/DECISIONS.md #240, .claude/docs/ui-guidelines.md mục 15–16). Cần: `npm i playwright-core` ở thư mục tạm + Chrome; web (5173) và API (3001) đang chạy.
// Cấu hình qua biến môi trường: UI_AUDIT_WEB, UI_AUDIT_API, UI_AUDIT_TENANT, UI_AUDIT_USER, UI_AUDIT_PASS, CHROME_PATH. Chỉ mở trang (GET), không ghi dữ liệu.
// Kiểm bố cục TOÀN APP trên nhiều cỡ màn hình (Chrome thật, vite 5173 + API 3001 + Postgres dev).
// Chạy tuần tự trong MỘT phiên đăng nhập (refresh token xoay vòng, không chạy song song). Không ghi dữ liệu: chỉ mở trang (GET).
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = (process.env.UI_AUDIT_WEB || 'http://localhost:5173');
const API = process.env.UI_AUDIT_API || 'http://localhost:3001/api/v1';
const TENANT = process.env.UI_AUDIT_TENANT || '01a0cc3c-8626-746b-9d2a-5ea0268ec19f';
const OUT = path.join(process.env.UI_AUDIT_OUT || process.cwd(), 'ui-audit-out');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  ['1280x720', 1280, 720], ['1366x657', 1366, 657], ['1440x900', 1440, 900], ['1536x730', 1536, 730], ['1920x969', 1920, 969],
  ['2560x1300', 2560, 1300], ['3440x1440', 3440, 1440], ['3840x2160', 3840, 2160], ['1024x768', 1024, 768], ['768x1024', 768, 1024],
];

const STATIC_ROUTES = [
  '/', '/patients', '/patients/new', '/appointments', '/reception', '/reception/new', '/reception/doctor-queue',
  '/billing', '/billing/cashier-shifts', '/cash-book/vouchers', '/cash-book/ledger', '/cash-book/report', '/cash-book/wallets',
  '/inventory/balances', '/inventory/receipts', '/inventory/receipts/new', '/inventory/issues', '/inventory/issues/manual/new', '/inventory/dispense',
  '/inventory/counts', '/inventory/counts/new', '/inventory/transfers', '/inventory/transfers/new', '/inventory/reports/stock-ledger', '/inventory/reports/transfer-shrinkage',
  '/paraclinical/queue', '/paraclinical/orders', '/paraclinical/results', '/paraclinical/lab', '/paraclinical/imaging',
  '/suppliers', '/suppliers/debts', '/suppliers/payments', '/work-schedule/mine', '/work-schedule/staff',
  '/admin/catalog', '/admin/catalog-organization', '/admin/catalog-clinical', '/admin/catalog-paraclinical', '/admin/catalog-pharmacy', '/admin/catalog-warehouse',
  '/admin/prescription-templates', '/admin/price-lists', '/admin/print-templates', '/admin/system-config', '/admin/activity-log',
];

async function apiGet(token, p) {
  try {
    const r = await fetch(API + p, { headers: { authorization: 'Bearer ' + token } });
    if (!r.ok) return null;
    return (await r.json()).data;
  } catch { return null; }
}

// Kiểm FONT (chốt đổi sang Be Vietnam Pro 30/11/2026): chạy bằng FONT_AUDIT=1 (chỉ kiểm font, bỏ qua kiểm bố cục). Mỗi loại phần tử có chữ (thẻ + font + độ đậm) là một nhóm: font khai báo (computed) phải bắt đầu bằng
// "Be Vietnam Pro" (trừ chữ đơn cách `font-mono`), và font Chrome THẬT SỰ vẽ (CDP `CSS.getPlatformFontsForNode`) không được là font khác ngoài ký hiệu lẻ (▲ → ...) rơi về font hệ thống.
function fontScan() {
  const groups = new Map();
  let idx = 0;
  const desc = (el) => { const t = (el.innerText || el.value || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 24); return el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '') + (t ? ' "' + t + '"' : ''); };
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'IFRAME', 'CANVAS'].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const field = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && (el.value || el.placeholder);
    if (!own && !field && el.tagName !== 'SELECT') continue;
    const first = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    const key = el.tagName.toLowerCase() + '|' + first + '|' + cs.fontWeight;
    let g = groups.get(key);
    if (!g) { g = { key, first, weight: cs.fontWeight, count: 0, sample: desc(el), mark: String(idx++) }; el.setAttribute('data-fa', g.mark); groups.set(key, g); }
    g.count++;
  }
  return { groups: [...groups.values()], iframes: document.querySelectorAll('iframe').length, canvases: document.querySelectorAll('canvas').length };
}

// Kiểm CHỮ XUỐNG DÒNG do đổi font (WRAP_AUDIT=1): tìm chữ NGẮN (≤ 48 ký tự) bị ngắt thành ≥ 2 dòng với Be Vietnam Pro mà KHÔNG ngắt với font cũ (ép Segoe UI) ở 4 cỡ màn hình — đúng những chỗ phải giảm cỡ chữ/nới cột.
// `WRAP_ONLY=/,/patients` giới hạn trang (nhãn đầy đủ); đăng nhập tài khoản khác bằng UI_AUDIT_USER để xem Tổng quan theo vai trò.
function wrapScan() {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim();
    if (!t || t.length > 48) continue;
    const el = n.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'OPTION', 'TEXTAREA', 'TITLE'].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.whiteSpace.startsWith('pre') || cs.whiteSpace === 'nowrap') continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length || new Set(rects.map((r) => Math.round(r.top / 4))).size < 2) continue;
    out.push({ key: el.tagName.toLowerCase() + '|' + t, fs: cs.fontSize, fw: cs.fontWeight, lines: new Set(rects.map((r) => Math.round(r.top / 4))).size, w: Math.round(el.getBoundingClientRect().width), cls: (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean).slice(0, 4).join('.') });
  }
  return out;
}

// Hàm đo chạy TRONG trình duyệt.
function measure() {
  const W = window.innerWidth, H = window.innerHeight;
  const doc = document.documentElement;
  const issues = [];
  const desc = (el) => {
    const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean).slice(0, 3).join('.');
    const txt = (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (txt ? ' "' + txt + '"' : '');
  };
  const visible = (el, r, cs) => r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  const clips = (cs) => ['auto', 'scroll', 'hidden', 'clip'].includes(cs.overflowX);
  const contained = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (clips(cs)) { const pr = p.getBoundingClientRect(); if (pr.right <= W + 1) return true; }
    }
    return false;
  };

  if (doc.scrollWidth > doc.clientWidth + 1) issues.push({ t: 'cuộn-ngang-trang', d: 'scrollWidth ' + doc.scrollWidth + ' > ' + doc.clientWidth });
  // AppShell cố định h-dvh, mỗi trang tự cuộn trong khung của nó — tài liệu mà còn cuộn dọc nghĩa là có phần tử `position: absolute` (thường là `sr-only`) thiếu tổ tiên `relative` trong vùng cuộn, neo vào khung gốc của trang (#240 bổ sung 4).
  if (doc.scrollHeight > doc.clientHeight + 1) {
    const stray = [];
    for (const el of document.body.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.bottom > doc.clientHeight + 1 && stray.length < 3) stray.push((el.tagName + '.' + String(el.className).slice(0, 40)).toLowerCase());
    }
    issues.push({ t: 'cuộn-dọc-trang', d: 'scrollHeight ' + doc.scrollHeight + ' > ' + doc.clientHeight + (stray.length ? ' · ' + stray.join(' | ') : '') });
  }

  const seen = new Set();
  const all = document.body.querySelectorAll('*');
  let offscreen = 0, clippedText = 0;
  for (const el of all) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!visible(el, r, cs)) continue;
    // Vượt khỏi mép phải màn hình mà KHÔNG nằm trong vùng cuộn/cắt hợp lệ.
    if (r.right > W + 2 && cs.position !== 'fixed' && !contained(el)) {
      // chỉ báo phần tử "gốc" của nhánh tràn (cha không tràn tương tự) để khỏi lặp.
      const pr = el.parentElement && el.parentElement.getBoundingClientRect();
      if (!pr || pr.right <= W + 2) { if (offscreen < 4) issues.push({ t: 'tràn-phải', d: desc(el) + ' right=' + Math.round(r.right) + '/' + W }); offscreen++; }
    }
    // Chữ bị cắt cứng (overflow ẩn, không có dấu …) — nội dung mất.
    if (clips(cs) && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && el.scrollWidth > el.clientWidth + 3 && cs.textOverflow !== "ellipsis" && el.clientWidth > 12) {
      const hasText = (el.innerText || '').trim().length > 0;
      const key = el.tagName + el.className;
      if (hasText && !seen.has(key) && el.children.length < 6) { seen.add(key); if (clippedText < 4) issues.push({ t: 'chữ-bị-cắt', d: desc(el) + ' ' + el.scrollWidth + '>' + el.clientWidth }); clippedText++; }
    }
  }
  if (offscreen > 4) issues.push({ t: 'tràn-phải-khác', d: '+' + (offscreen - 4) + ' phần tử' });

  const main = document.querySelector('main');
  if (main) {
    const mr = main.getBoundingClientRect();
    if (W >= 1024 && mr.width < 560) issues.push({ t: 'nội-dung-bó-hẹp', d: 'main rộng ' + Math.round(mr.width) + 'px' });
  }
  // Cột bảng bị ép quá hẹp (lỗi thật 30/11/2026: cột Dịch vụ của Tra cứu kết quả/Phiếu chỉ định còn ~30–90px, chữ ngắt 4 dòng): tiêu đề cột < 72px mà chữ ≥ 5 ký tự, hoặc ô < 60px mà chữ > 12 ký tự.
  for (const el of document.querySelectorAll('th, td, [role=columnheader], [role=cell]')) {
    const r = el.getBoundingClientRect();
    const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (!r.width || !t || el.querySelector('.sr-only')) continue; // cột chỉ có nút (chữ ẩn sr-only) không tính
    if (el.closest('[data-print-preview], .print-preview')) continue;
    const head = el.matches('th, [role=columnheader]');
    if ((head && r.width < 56 && t.length >= 5 && t.replace(/\s/g, '').length > 6) || (!head && r.width < 60 && t.length > 12)) issues.push({ t: 'cột-quá-hẹp', d: desc(el) + ' ' + Math.round(r.width) + 'px' });
  }
  const text = (document.body.innerText || '').trim();
  if (text.length < 40) issues.push({ t: 'trang-trắng', d: 'chữ hiển thị ' + text.length + ' ký tự' });
  if (/Something went wrong|Unexpected Application Error/i.test(text)) issues.push({ t: 'lỗi-render', d: text.slice(0, 80) });
  return issues;
}

(async () => {
  const browser = await chromium.launch({ executablePath: (process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 969 } });
  const page = await ctx.newPage();
  const fontReport = { pages: {}, declared: {}, platform: {}, other: [] };
  const wrapReport = {};
  const cdp = process.env.FONT_AUDIT ? await ctx.newCDPSession(page) : null;
  if (cdp) { await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); }
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 120)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errs.push('console: ' + m.text().slice(0, 120)); });

  await page.goto(WEB + '/login');
  await page.fill('#username', (process.env.UI_AUDIT_USER || 'dev.admin'));
  await page.fill('#password', (process.env.UI_AUDIT_PASS || 'Dev@12345'));
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  // Token API riêng để lấy ID thật cho các trang có tham số.
  const lg = await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: (process.env.UI_AUDIT_USER || 'dev.admin'), password: (process.env.UI_AUDIT_PASS || 'Dev@12345') }) })).json();
  const token = lg.data.accessToken;
  const routes = STATIC_ROUTES.map((r) => [r, r]);
  const patients = (await apiGet(token, '/patients?limit=100&sort=created_asc'))?.items ?? [];
  let encId = null, patId = null;
  for (const p of patients) {
    const h = await apiGet(token, '/encounters/by-patient/' + p.id + '/history?limit=3');
    if (h?.items?.length) { patId = p.id; encId = h.items[0].encounterId; break; }
  }
  if (patId) routes.push(['/patients/:id', '/patients/' + patId]);
  if (encId) { routes.push(['/encounters/:id', '/encounters/' + encId]); routes.push(['/billing/:encounterId', '/billing/' + encId]); }
  const pick = async (listPath, tpl, label) => { const d = await apiGet(token, listPath); const id = d?.items?.[0]?.id; if (id) routes.push([label, tpl.replace(':id', id)]); };
  await pick('/inventory/receipts?limit=1', '/inventory/receipts/:id', '/inventory/receipts/:id');
  await pick('/inventory/counts?limit=1', '/inventory/counts/:id', '/inventory/counts/:id');
  await pick('/inventory/transfers?limit=1', '/inventory/transfers/:id', '/inventory/transfers/:id');
  await pick('/suppliers?limit=1', '/suppliers/:id', '/suppliers/:id');
  await pick('/price-lists?limit=1', '/admin/price-lists/:id', '/admin/price-lists/:priceListId');

  // Trang cần dữ liệu riêng chưa có sẵn (vd phiếu nhập sinh từ điều chuyển): UI_AUDIT_EXTRA='/nhan|/duong-dan,/nhan2|/duong-dan2'.
  for (const spec of (process.env.UI_AUDIT_EXTRA || '').split(',').filter(Boolean)) {
    const [label, url] = spec.split('|');
    if (label && url) routes.push([label, url]);
  }

  console.log('Số trang kiểm:', routes.length, '| cỡ màn hình:', VIEWPORTS.length);
  const report = {};
  let n = 0;
  for (const [label, url] of (process.env.ONLY ? routes.filter(([l]) => process.env.ONLY.split(',').includes(l.slice(1))) : routes)) {
    n++;
    report[label] = {};
    errs.length = 0;
    await page.setViewportSize({ width: 1920, height: 969 });
    try { await page.goto(WEB + url, { waitUntil: 'networkidle', timeout: 25000 }); } catch { /* một số trang giữ kết nối; vẫn đo */ }
    await page.waitForTimeout(500);
    if (process.env.WRAP_AUDIT && !new URL(page.url()).pathname.startsWith('/login')) {
      if (process.env.WRAP_ONLY && !process.env.WRAP_ONLY.split(',').includes(label)) continue;
      const sizes = [[1280, 720], [1366, 657], [1536, 730], [1920, 969]];
      const scanAll = async () => { const r = {}; for (const [w, h] of sizes) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350); r[w] = await page.evaluate(wrapScan); } return r; };
      const bvp = await scanAll();
      const style = await page.addStyleTag({ content: '*{font-family:"Segoe UI",sans-serif !important}' });
      await page.waitForTimeout(400);
      const old = await scanAll();
      await style.evaluate((e) => e.remove());
      let added = 0;
      for (const [w] of sizes) for (const x of bvp[w]) if (!old[w].some((y) => y.key === x.key)) { added++; (wrapReport[x.key] ??= { ...x, where: [] }).where.push(label + '@' + w); }
      console.log(added ? '⚠' : '✓', String(n).padStart(2), label, '| chữ mới xuống dòng:', added);
      continue;
    }
    if (cdp && !new URL(page.url()).pathname.startsWith('/login')) {
      const scan = await page.evaluate(fontScan);
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
      let bad = 0;
      for (const g of scan.groups) {
        const mono = /mono|courier|consolas/i.test(g.first);
        const declared = fontReport.declared[g.first] ?? (fontReport.declared[g.first] = { nodes: 0, pages: new Set(), samples: [] });
        declared.nodes += g.count; declared.pages.add(label);
        if (declared.samples.length < 4 && g.first !== 'Be Vietnam Pro') declared.samples.push(label + ' ' + g.key + ' ' + g.sample);
        if (g.first !== 'Be Vietnam Pro' && !mono) bad++;
        try {
          const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-fa="' + g.mark + '"]' });
          if (!nodeId) continue;
          const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
          for (const f of fonts) {
            const p = fontReport.platform[f.familyName] ?? (fontReport.platform[f.familyName] = { glyphs: 0, samples: [] });
            p.glyphs += f.glyphCount;
            if (f.familyName !== 'Be Vietnam Pro' && p.samples.length < 4) p.samples.push(label + ' ' + g.key + ' ' + g.sample);
          }
        } catch { /* phần tử đã đổi sau khi quét */ }
      }
      fontReport.pages[label] = { groups: scan.groups.length, notBvp: bad, iframes: scan.iframes, canvases: scan.canvases };
      console.log((bad ? '⚠' : '✓'), String(n).padStart(2), label, '| nhóm', scan.groups.length, '| ngoài Be Vietnam Pro', bad, scan.iframes ? '| iframe ' + scan.iframes : '', scan.canvases ? '| canvas ' + scan.canvases : '');
      continue;
    }
    if (new URL(page.url()).pathname.startsWith('/login')) { report[label]['_'] = [{ t: 'bị-đá-về-đăng-nhập', d: page.url() }]; console.log('✖', label, 'bị đăng xuất'); continue; }
    let shotTaken = false;
    for (const [vn, w, h] of VIEWPORTS) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(350);
      const issues = await page.evaluate(measure);
      if (issues.length) {
        report[label][vn] = issues;
        if (!shotTaken && (w <= 1366 || w >= 2560)) { shotTaken = true; await page.screenshot({ path: path.join(OUT, label.replace(/[\/:]/g, '_') + '__' + vn + '.png') }); }
      }
    }
    if (errs.length) report[label]['_js'] = [...new Set(errs)].map((e) => ({ t: 'lỗi-js', d: e }));
    const bad = Object.keys(report[label]).length;
    console.log((bad ? '⚠' : '✓'), String(n).padStart(2), label, bad ? '(' + bad + ' cỡ có vấn đề)' : '');
  }
  if (process.env.WRAP_AUDIT) {
    const list = Object.values(wrapReport).sort((a, b) => parseFloat(b.fs) - parseFloat(a.fs));
    fs.writeFileSync(path.join(OUT, 'wrap-report.json'), JSON.stringify(list, null, 1));
    console.log('CHỮ MỚI XUỐNG DÒNG (font ' + list.length + ' chỗ duy nhất):');
    for (const x of list) console.log('  ' + x.fs + '/' + x.fw + ' ' + x.lines + ' dòng, rộng ' + x.w + 'px | ' + x.key.slice(0, 60) + ' | ' + x.cls.slice(0, 50) + ' | ' + [...new Set(x.where)].slice(0, 4).join(' '));
    await browser.close();
    console.log('XONG (kiểm xuống dòng)');
    return;
  }
  if (cdp) {
    for (const d of Object.values(fontReport.declared)) d.pages = d.pages.size;
    fs.writeFileSync(path.join(OUT, 'font-report.json'), JSON.stringify(fontReport, null, 1));
    console.log('Font khai báo (số phần tử / số trang):', JSON.stringify(Object.fromEntries(Object.entries(fontReport.declared).map(([k, v]) => [k, v.nodes + ' / ' + v.pages]))));
    console.log('Font Chrome THẬT SỰ vẽ (số glyph):', JSON.stringify(Object.fromEntries(Object.entries(fontReport.platform).map(([k, v]) => [k, v.glyphs]))));
    for (const [k, v] of Object.entries(fontReport.platform)) if (k !== 'Be Vietnam Pro') console.log('  ngoài Be Vietnam Pro →', k, v.glyphs, 'glyph; vd:', v.samples.join(' || '));
    for (const [k, v] of Object.entries(fontReport.declared)) if (k !== 'Be Vietnam Pro') console.log('  khai báo khác →', k, v.nodes, 'phần tử; vd:', v.samples.join(' || '));
    await browser.close();
    console.log('XONG (kiểm font)');
    return;
  }
  fs.writeFileSync(path.join(OUT, process.env.ONLY ? 'report-partial.json' : 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  console.log('XONG');
})().catch((e) => { console.error('LỖI', e); process.exit(1); });
