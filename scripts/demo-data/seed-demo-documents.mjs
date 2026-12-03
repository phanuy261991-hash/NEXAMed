#!/usr/bin/env node
/**
 * Dựng dữ liệu cho tab "Hình ảnh & Tài liệu" của bệnh nhân mẫu Nguyễn Văn Hùng (để chụp màn hình): thư mục tự tạo, ảnh/PDF cận lâm sàng, ảnh lâm sàng, hợp đồng và giấy tờ,
 * rải trên nhiều NGÀY TẢI (xem "Theo ngày" có nhiều thư mục) và một lượt khám hôm nay đang khám (màn khám, tab Hình ảnh). Ảnh/PDF là hình minh hoạ vẽ bằng Chrome, không phải ảnh bệnh nhân thật.
 * Chỉ gọi API HTTP. Ngày tải do MÁY CHỦ ghi nên cần API PHỤ nạp `fake-clock.cjs` (chạy trong apps/api):
 *   FAKE_CLOCK_FILE=<tệp>.json NODE_ENV=production PORT=3002 node --require ../../scripts/demo-data/fake-clock.cjs dist/main.js
 *   DEMO_API=http://localhost:3002/api/v1 FAKE_CLOCK_FILE=<tệp>.json node scripts/demo-data/seed-demo-documents.mjs
 * Chạy sau seed-demo-history.mjs. Chạy lại không tạo trùng (bỏ qua tệp đã có tên đó). Biến: DEMO_TENANT_ID, DEMO_PASSWORD, CHROME_PATH.
 */
/* global Image, document -- chỉ dùng trong hàm chạy ở trình duyệt (page.evaluate) */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const API = process.env.DEMO_API ?? 'http://localhost:3002/api/v1';
const CLOCK_FILE = process.env.FAKE_CLOCK_FILE;
if (!CLOCK_FILE) throw new Error('Thiếu FAKE_CLOCK_FILE (tệp đồng hồ của API phụ, xem đầu tệp này).');
const TENANT = process.env.DEMO_TENANT_ID ?? '01a2307a-6186-741d-914c-bf8a293fd4e3';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PHONE = '0903115501';
const CLINIC = 'Phòng khám Đa khoa Hòa Hưng';
const log = (...a) => console.log(...a);

// ---------- API ----------
let tokens = {};
async function call(user, method, path, body, form) {
  if (!tokens[user]) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (!r.ok) throw new Error(`Đăng nhập ${user} thất bại (${r.status}).`);
    tokens[user] = (await r.json()).data.accessToken;
  }
  const headers = { Authorization: `Bearer ${tokens[user]}` };
  if (!form) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  const res = await fetch(`${API}${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
  return json?.data !== undefined ? json.data : json;
}
const get = (u, p) => call(u, 'GET', p);
async function getAll(u, path) {
  const out = []; let cursor = '';
  for (;;) {
    const page = await get(u, `${path}${path.includes('?') ? '&' : '?'}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    out.push(...page.items);
    if (!page.nextCursor) return out;
    cursor = page.nextCursor;
  }
}
/** Đặt đồng hồ giả của API phụ (giờ Việt Nam) rồi bỏ token cũ (token ký theo đồng hồ cũ). */
function setClock(isoLocal) {
  writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: new Date(`${isoLocal}+07:00`).getTime(), realMs: Date.now() }));
  tokens = {};
}
function clockNow() { writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: Date.now(), realMs: Date.now() })); tokens = {}; }
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (date, n) => vnDate(new Date(new Date(`${date}T12:00:00+07:00`).getTime() + n * 86_400_000));
const TODAY = vnDate();

// ---------- Vẽ ảnh/PDF minh hoạ bằng Chrome ----------
const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
const puppeteer = require('puppeteer-core');
const FONT = "'Segoe UI', Arial, sans-serif";

const CANVAS_PAGE = (w, h, drawFn) => `<html><body style="margin:0;background:#000"><canvas id="c" width="${w}" height="${h}"></canvas><script>(()=>{
let s=7;const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647;};
const c=document.getElementById('c'),x=c.getContext('2d');(${drawFn.toString()})(x,${w},${h},rnd);})();</script></body></html>`;

function xray(x, W, H, rnd) {
  x.fillStyle = '#030303'; x.fillRect(0, 0, W, H);
  x.filter = 'blur(18px)';
  x.fillStyle = '#4c4c4c'; x.beginPath(); x.moveTo(50, H * 0.13); x.quadraticCurveTo(W / 2, H * 0.01, W - 50, H * 0.13); x.lineTo(W - 105, H * 0.9); x.lineTo(105, H * 0.9); x.closePath(); x.fill();
  for (const sx of [-1, 1]) { x.fillStyle = '#121212'; x.beginPath(); x.ellipse(W / 2 + sx * 215, H * 0.45, 165, 300, sx * 0.05, 0, 7); x.fill(); }
  x.fillStyle = '#8c8c8c'; x.beginPath(); x.ellipse(W / 2 + 95, H * 0.6, 135, 170, 0.3, 0, 7); x.fill();
  x.fillStyle = '#9c9c9c'; x.fillRect(W / 2 - 38, H * 0.1, 76, H * 0.56); x.beginPath(); x.ellipse(W / 2 + 48, H * 0.3, 42, 32, 0, 0, 7); x.fill();
  x.fillStyle = '#6c6c6c'; x.beginPath(); x.ellipse(W / 2 - 205, H * 0.8, 200, 55, 0, 0, 7); x.ellipse(W / 2 + 205, H * 0.79, 200, 55, 0, 0, 7); x.fill();
  x.filter = 'blur(3px)'; x.lineWidth = 15; x.lineCap = 'round';
  for (let i = 0; i < 10; i++) for (const sx of [-1, 1]) { x.strokeStyle = 'rgba(215,215,215,0.2)'; const y0 = H * 0.15 + i * 56; x.beginPath(); x.moveTo(W / 2 + sx * 50, y0); x.bezierCurveTo(W / 2 + sx * 200, y0 - 22, W / 2 + sx * 330, y0 + 30, W / 2 + sx * (395 - i * 4), y0 + 195); x.stroke(); }
  x.lineWidth = 22; x.strokeStyle = 'rgba(235,235,235,.5)';
  for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(W / 2 + sx * 45, H * 0.15); x.quadraticCurveTo(W / 2 + sx * 230, H * 0.095, W / 2 + sx * 400, H * 0.16); x.stroke(); }
  x.filter = 'blur(1.6px)'; x.lineWidth = 3;
  for (let k = 0; k < 90; k++) { const sx = k % 2 ? 1 : -1; const a = -0.5 + rnd() * 1.6; const len = 70 + rnd() * 190; const x0 = W / 2 + sx * 70, y0 = H * 0.36 + rnd() * 120; x.strokeStyle = 'rgba(190,190,190,' + (0.1 + rnd() * 0.12) + ')'; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x0 + sx * len * 0.6, y0 + Math.sin(a) * len * 0.5, x0 + sx * len, y0 + Math.sin(a) * len); x.stroke(); }
  x.filter = 'none';
  const img = x.getImageData(0, 0, W, H); for (let i = 0; i < img.data.length; i += 4) { const n = (rnd() - 0.5) * 24; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } x.putImageData(img, 0, 0);
  x.fillStyle = '#e8e8e8'; x.font = 'bold 54px Arial'; x.fillText('R', 70, 130); x.font = '22px Arial'; x.fillText('NGUYEN VAN HUNG   14/03/1968', 40, H - 70); x.fillText('PA ERECT   KV 110  mAs 4', 40, H - 40);
}

function ultrasound(x, W, H, rnd) {
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const cx = W / 2, cy = 70, R = H - 150, A = 0.62;
  x.save(); x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, Math.PI / 2 - A, Math.PI / 2 + A); x.closePath(); x.clip();
  x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, W, H);
  x.filter = 'blur(10px)'; x.fillStyle = '#4a4a4a'; x.beginPath(); x.ellipse(cx - 60, cy + 360, 340, 210, 0.12, 0, 7); x.fill();
  x.fillStyle = '#050505'; x.beginPath(); x.ellipse(cx + 120, cy + 420, 70, 46, 0.4, 0, 7); x.fill();
  x.fillStyle = '#6a6a6a'; x.beginPath(); x.ellipse(cx + 250, cy + 560, 120, 55, -0.4, 0, 7); x.fill();
  x.fillStyle = '#090909'; x.beginPath(); x.ellipse(cx - 230, cy + 560, 55, 38, 0, 0, 7); x.fill();
  x.filter = 'none';
  const img = x.getImageData(0, 0, W, H); for (let i = 0; i < img.data.length; i += 4) { const n = (rnd() - 0.45) * 90; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } x.putImageData(img, 0, 0);
  x.restore();
  x.strokeStyle = '#7a7a7a'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, Math.PI / 2 - A, Math.PI / 2 + A); x.closePath(); x.stroke();
  x.fillStyle = '#d6d6d6'; x.font = '20px Arial';
  x.fillText('SIEU AM BUNG TONG QUAT', 24, 34); x.fillText('NGUYEN VAN HUNG  M/58', 24, 62); x.fillText('21/11/2026  09:42', W - 230, 34); x.fillText('C5-1   D 16cm   G 62', W - 260, 62);
  for (let d = 0; d <= 16; d += 2) { const y = cy + (d / 16) * R; x.fillRect(W - 30, y, 14, 2); x.fillText(String(d), W - 60, y + 6); }
}

function ecg(x, W, H, rnd) {
  x.fillStyle = '#fff6f6'; x.fillRect(0, 0, W, H);
  for (let i = 0; i <= W; i += 10) { x.strokeStyle = i % 50 === 0 ? '#eaa5a5' : '#f6cfcf'; x.lineWidth = i % 50 === 0 ? 1.4 : 0.8; x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); }
  for (let j = 0; j <= H; j += 10) { x.strokeStyle = j % 50 === 0 ? '#eaa5a5' : '#f6cfcf'; x.lineWidth = j % 50 === 0 ? 1.4 : 0.8; x.beginPath(); x.moveTo(0, j); x.lineTo(W, j); x.stroke(); }
  const g = (t, c, w, a) => a * Math.exp(-((t - c) ** 2) / (2 * w * w));
  const beat = (t) => g(t, -0.2, 0.025, 0.12) - g(t, -0.045, 0.011, 0.14) + g(t, 0, 0.013, 1) - g(t, 0.04, 0.012, 0.22) + g(t, 0.27, 0.05, 0.3);
  const RR = 0.8;
  x.fillStyle = '#222'; x.font = 'bold 22px Arial'; x.fillText('DIEN TAM DO 12 CHUYEN DAO   NGUYEN VAN HUNG  14/03/1968   25 mm/s  10 mm/mV', 30, 40);
  x.font = '20px Arial'; x.fillText('Nhip xoang   Tan so 75 l/ph   PR 160 ms   QRS 92 ms   QT/QTc 390/436 ms', 30, 70);
  const leads = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF'];
  leads.forEach((name, k) => {
    const y = 160 + k * 120; const col = k % 2; const x0 = 40 + col * 0; x.fillStyle = '#222'; x.font = 'bold 22px Arial'; x.fillText(name, x0, y - 40);
    x.strokeStyle = '#111'; x.lineWidth = 2.2; x.beginPath();
    const sign = name === 'aVR' ? -0.55 : name === 'III' ? 0.5 : 1;
    for (let px = 0; px <= W - 80; px++) { const t = px / 125; const tb = ((t % RR) + RR) % RR; const v = beat(tb > RR / 2 ? tb - RR : tb) * sign * 62 + (rnd() - 0.5) * 1.2; const py = y - v; if (px === 0) x.moveTo(x0 + px, py); else x.lineTo(x0 + px, py); }
    x.stroke();
  });
}

const PAPER = (inner, extra = '') => `<html><body style="margin:0;font-family:${FONT}">${inner}</body></html>${extra}`;

const bpNotebook = () => PAPER(`<div style="width:1100px;height:1400px;background:linear-gradient(135deg,#8a6a4a,#6d4f33);position:relative;overflow:hidden">
<div style="position:absolute;left:90px;top:70px;width:900px;height:1250px;background:#fffdf4;transform:rotate(-1.6deg);box-shadow:0 18px 40px rgba(0,0,0,.45);padding:60px 70px;box-sizing:border-box;font-family:'Segoe Print','Ink Free',cursive;color:#1f3a8f">
<div style="font-size:44px;border-bottom:3px solid #c0392b;padding-bottom:12px;color:#c0392b">Sổ theo dõi huyết áp</div>
<div style="font-size:26px;margin:10px 0 24px">Ông Hùng — tháng 11/2026</div>
<table style="width:100%;border-collapse:collapse;font-size:30px"><tr style="color:#555;font-size:24px"><td>Ngày</td><td>Sáng</td><td>Tối</td><td>Mạch</td></tr>
${[['20/11', '148/92', '142/88', 78], ['21/11', '152/94', '146/90', 80], ['22/11', '144/90', '140/86', 76], ['23/11', '140/88', '138/84', 74], ['24/11', '142/86', '136/84', 75], ['25/11', '138/84', '134/82', 72], ['26/11', '136/84', '132/80', 72], ['27/11', '134/82', '130/80', 70], ['28/11', '138/84', '134/82', 72], ['29/11', '132/80', '130/78', 70], ['30/11', '134/82', '128/78', 68]].map(([d, a, b, p]) => `<tr style="border-bottom:1px dashed #9aa6d8;height:74px"><td>${d}</td><td>${a}</td><td>${b}</td><td>${p}</td></tr>`).join('')}
</table><div style="font-size:26px;margin-top:30px;color:#c0392b">Có uống thuốc đều. Hôm 21/11 hơi đau đầu.</div></div></div>`);

const glucometer = () => PAPER(`<div style="width:1000px;height:1200px;background:radial-gradient(circle at 50% 40%,#e9e4da,#b9b2a4);position:relative">
<div style="position:absolute;left:300px;top:170px;width:400px;height:820px;border-radius:70px;background:linear-gradient(160deg,#f4f6f8,#aab3bd);box-shadow:0 30px 50px rgba(0,0,0,.35);transform:rotate(-6deg)">
<div style="margin:60px auto 0;width:300px;height:290px;border-radius:26px;background:#bfd1b8;box-shadow:inset 0 0 20px rgba(0,0,0,.4);text-align:center;font-family:'Consolas',monospace;color:#1d2b1d">
<div style="font-size:26px;padding-top:24px">01/12  07:12  Trước ăn</div><div style="font-size:150px;line-height:150px;margin-top:14px;font-weight:700">126</div><div style="font-size:30px">mg/dL</div></div>
<div style="margin:60px auto 0;width:150px;height:150px;border-radius:50%;background:#2f7dd1;box-shadow:inset 0 -8px 12px rgba(0,0,0,.3)"></div>
<div style="margin:30px auto 0;width:110px;height:34px;border-radius:17px;background:#d33"></div></div></div>`);

const oldRx = () => PAPER(`<div style="width:1000px;height:1300px;background:#cfc7b8;position:relative"><div style="position:absolute;left:100px;top:70px;width:800px;height:1160px;background:#fffefa;transform:rotate(1.2deg);box-shadow:0 14px 34px rgba(0,0,0,.4);padding:56px 64px;box-sizing:border-box;font-size:26px;color:#222">
<div style="text-align:center;font-weight:600;font-size:30px">BỆNH VIỆN ĐA KHOA TÂN HƯNG</div><div style="text-align:center;color:#555">Khoa Nội tiết — Ngoại trú</div><div style="text-align:center;font-size:36px;font-weight:700;margin:26px 0">ĐƠN THUỐC</div>
<div>Họ tên: <b>NGUYỄN VĂN HÙNG</b> &nbsp; Năm sinh: 1968 &nbsp; Nam</div><div style="margin:8px 0 22px">Chẩn đoán: Đái tháo đường type 2 (E11.9); Tăng huyết áp (I10)</div>
${['1. Metformin 850mg — 1 viên × 2 lần/ngày (sau ăn) — 30 ngày', '2. Gliclazid MR 60mg — 1 viên sáng — 30 ngày', '3. Amlodipin 5mg — 1 viên sáng — 30 ngày', '4. Atorvastatin 20mg — 1 viên tối — 30 ngày'].map((l) => `<div style="margin:14px 0">${l}</div>`).join('')}
<div style="margin-top:34px;color:#555">Dị ứng: Penicillin. Tái khám sau 30 ngày hoặc khi có bất thường.</div><div style="text-align:right;margin-top:70px">Bác sĩ điều trị<br><i>(đã ký)</i></div></div></div>`);

const A4 = (title, body) => PAPER(`<div style="padding:46px 56px;font-size:15px;line-height:1.55;color:#111;width:794px;box-sizing:border-box">${body.replace('{{title}}', title)}</div>`);
const letterhead = (name, sub) => `<div style="display:flex;justify-content:space-between;border-bottom:2px solid #0b5cab;padding-bottom:10px"><div><div style="font-weight:700;font-size:18px;color:#0b5cab">${name}</div><div style="color:#555">${sub}</div></div><div style="text-align:right;color:#555">Số: ${Math.floor(rndSeed() * 9000 + 1000)}/2026</div></div>`;
let seedN = 11; const rndSeed = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };

const labPdf = () => A4('', `${letterhead('BỆNH VIỆN ĐA KHOA TÂN HƯNG', 'Khoa Xét nghiệm — 120 Lê Quang Định, TP. Hồ Chí Minh')}
<h2 style="text-align:center;margin:22px 0 6px">PHIẾU KẾT QUẢ XÉT NGHIỆM</h2><div style="text-align:center;color:#555;margin-bottom:16px">Ngày lấy mẫu: 21/11/2026 — Mẫu: Máu toàn phần, huyết thanh</div>
<div>Họ tên: <b>NGUYỄN VĂN HÙNG</b> &nbsp;|&nbsp; Năm sinh: 1968 &nbsp;|&nbsp; Giới: Nam</div><div style="margin-bottom:14px">Chẩn đoán: Đái tháo đường type 2</div>
<table style="width:100%;border-collapse:collapse"><tr style="background:#eef3f9">${['Xét nghiệm', 'Kết quả', 'Khoảng tham chiếu', 'Đơn vị'].map((h) => `<th style="border:1px solid #bbb;padding:7px;text-align:left">${h}</th>`).join('')}</tr>
${[['HbA1c', '7.4 ↑', '4.0 – 6.0', '%'], ['Glucose lúc đói', '8.1 ↑', '3.9 – 6.4', 'mmol/L'], ['Cholesterol toàn phần', '5.6 ↑', '< 5.2', 'mmol/L'], ['Triglycerid', '2.3 ↑', '< 1.7', 'mmol/L'], ['HDL-C', '1.0', '≥ 1.0', 'mmol/L'], ['LDL-C', '3.5 ↑', '< 3.4', 'mmol/L'], ['Creatinin', '88', '62 – 106', 'µmol/L'], ['AST (GOT)', '28', '< 40', 'U/L'], ['ALT (GPT)', '32', '< 41', 'U/L']].map((r) => `<tr>${r.map((c, i) => `<td style="border:1px solid #ccc;padding:6px 8px;${i === 1 ? 'font-weight:700' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>
<div style="margin-top:46px;text-align:right">Trưởng khoa Xét nghiệm<br><br><i>(đã ký)</i></div>`);

const dischargePdf = () => A4('', `${letterhead('BỆNH VIỆN ĐA KHOA TÂN HƯNG', 'Khoa Nội tiết — Tim mạch')}
<h2 style="text-align:center;margin:22px 0">GIẤY RA VIỆN</h2>
<div>Họ tên: <b>NGUYỄN VĂN HÙNG</b> — 58 tuổi — Nam</div><div>Vào viện: 02/09/2026 &nbsp; Ra viện: 07/09/2026</div>
<p><b>Chẩn đoán:</b> Đái tháo đường type 2 mất bù (E11.9); Tăng huyết áp độ 2 (I10).</p><p><b>Tóm tắt điều trị:</b> Kiểm soát đường huyết bằng insulin nền, điều chỉnh thuốc hạ áp; đường huyết ổn định, huyết áp 135/85 mmHg khi ra viện.</p>
<p><b>Hướng điều trị tiếp:</b> Uống thuốc theo đơn, theo dõi đường huyết tại nhà, tái khám nội tiết sau 2 tuần.</p><div style="margin-top:50px;text-align:right">Giám đốc bệnh viện<br><br><i>(đã ký)</i></div>`);

const contractPdf = () => A4('', `${letterhead(CLINIC.toUpperCase(), '27 Nguyễn Trãi, TP. Hồ Chí Minh — ĐT 028 3900 1122')}
<h2 style="text-align:center;margin:22px 0 4px">HỢP ĐỒNG KHÁM SỨC KHOẺ ĐỊNH KỲ</h2><div style="text-align:center;color:#555;margin-bottom:18px">Gói "Tầm soát tim mạch – chuyển hoá" năm 2026</div>
<p><b>Bên A:</b> ${CLINIC}.<br><b>Bên B:</b> Ông Nguyễn Văn Hùng, sinh 14/03/1968, điện thoại 0903 115 501.</p>
<p><b>Điều 1.</b> Bên A thực hiện cho Bên B gói khám gồm: khám nội tổng quát, điện tim, siêu âm bụng, xét nghiệm đường huyết, HbA1c, mỡ máu, chức năng gan thận.</p>
<p><b>Điều 2.</b> Giá trị gói: 2.850.000 đồng (đã gồm thuế). Bên B thanh toán một lần khi ký hợp đồng.</p><p><b>Điều 3.</b> Hiệu lực 12 tháng kể từ ngày ký; mỗi dịch vụ sử dụng một lần, hẹn lịch trước ít nhất 1 ngày.</p>
<p><b>Điều 4.</b> Kết quả được lưu trong hồ sơ bệnh án điện tử và chỉ cung cấp cho người bệnh hoặc người được uỷ quyền.</p>
<div style="display:flex;justify-content:space-around;margin-top:60px"><div style="text-align:center">ĐẠI DIỆN BÊN A<br><br><i>(đã ký)</i></div><div style="text-align:center">BÊN B<br><br><i>(đã ký)</i></div></div>`);

const consentPdf = () => A4('', `${letterhead(CLINIC.toUpperCase(), 'Phiếu đồng ý — lưu hồ sơ bệnh án')}
<h2 style="text-align:center;margin:22px 0">PHIẾU ĐỒNG Ý THỰC HIỆN THỦ THUẬT</h2>
<p>Tôi tên: <b>Nguyễn Văn Hùng</b>, sinh năm 1968.</p><p>Tôi đã được bác sĩ giải thích về thủ thuật <b>đo điện tim và siêu âm tim qua thành ngực</b>: mục đích, các bước tiến hành, lợi ích và nguy cơ có thể gặp. Tôi đã có cơ hội đặt câu hỏi và được trả lời.</p>
<p>Tôi đồng ý thực hiện thủ thuật nêu trên tại ${CLINIC} vào ngày 01/12/2026.</p><div style="display:flex;justify-content:space-around;margin-top:60px"><div style="text-align:center">NGƯỜI BỆNH<br><br><i>(đã ký)</i></div><div style="text-align:center">BÁC SĨ THỰC HIỆN<br><br><i>(đã ký)</i></div></div>`);

const insurancePdf = () => A4('', `${letterhead(CLINIC.toUpperCase(), 'Giấy cam kết thanh toán')}
<h2 style="text-align:center;margin:22px 0">GIẤY CAM KẾT THANH TOÁN</h2><p>Tôi tên Nguyễn Văn Hùng cam kết thanh toán đầy đủ chi phí khám chữa bệnh theo bảng giá niêm yết của phòng khám đối với các dịch vụ không thuộc phạm vi bảo hiểm y tế.</p><div style="text-align:right;margin-top:60px">Người cam kết<br><br><i>(đã ký)</i></div>`);

// ---------- Tệp cần dựng ----------
// ago = số ngày trước hôm nay (0 = hôm nay, chạy giờ thật); kind: draw/html/pdf.
const FILES = [
  { name: 'Điện tâm đồ 12 chuyển đạo.jpg', cat: 'PARACLINICAL', ago: 40, hh: '09:20', by: 'dd.kimngan', enc: '24/10', kind: 'draw', draw: ecg, w: 1500, h: 900, note: 'Điện tim trước khi bắt đầu thuốc hạ áp mới.' },
  { name: 'X-quang ngực thẳng.jpg', cat: 'PARACLINICAL', ago: 40, hh: '10:05', by: 'dd.kimngan', enc: '24/10', kind: 'draw', draw: xray, w: 900, h: 1100 },
  { name: 'Hợp đồng khám sức khoẻ định kỳ 2026.pdf', cat: 'CONTRACT', ago: 40, hh: '08:40', by: 'letan.thuha', kind: 'pdf', html: contractPdf },
  { name: 'Siêu âm bụng tổng quát.jpg', cat: 'PARACLINICAL', ago: 12, hh: '09:45', by: 'dd.kimngan', enc: '21/11', kind: 'draw', draw: ultrasound, w: 900, h: 760, note: 'Gan nhiễm mỡ nhẹ, túi mật không sỏi.' },
  { name: 'Kết quả xét nghiệm HbA1c.pdf', cat: 'PARACLINICAL', ago: 12, hh: '14:10', by: 'dd.kimngan', enc: '21/11', kind: 'pdf', html: labPdf, note: 'Xét nghiệm bên ngoài, bệnh nhân mang tới.' },
  { name: 'Sổ theo dõi huyết áp tại nhà.jpg', cat: 'CLINICAL_PHOTO', ago: 2, hh: '10:30', by: 'dd.kimngan', enc: '01/12', kind: 'html', html: bpNotebook, w: 1100, h: 1400, note: 'Bệnh nhân tự ghi huyết áp sáng/tối trong tháng 11.' },
  { name: 'Phiếu đồng ý thực hiện thủ thuật.pdf', cat: 'CONTRACT', ago: 2, hh: '10:50', by: 'letan.thuha', enc: '01/12', kind: 'pdf', html: consentPdf },
  { name: 'Giấy cam kết thanh toán.pdf', cat: 'CONTRACT', ago: 2, hh: '10:55', by: 'letan.thuha', kind: 'pdf', html: insurancePdf },
  { name: 'Giấy ra viện BV Tân Hưng.pdf', cat: 'OTHER', ago: 2, hh: '11:20', by: 'dd.kimngan', folder: 'Hồ sơ bệnh viện khác', kind: 'pdf', html: dischargePdf },
  { name: 'Đơn thuốc cũ (chụp).jpg', cat: 'OTHER', ago: 2, hh: '11:25', by: 'dd.kimngan', folder: 'Hồ sơ bệnh viện khác', kind: 'html', html: oldRx, w: 1000, h: 1300 },
  { name: 'Ảnh máy đo đường huyết.jpg', cat: 'CLINICAL_PHOTO', ago: 0, by: 'dd.kimngan', enc: 'today', kind: 'html', html: glucometer, w: 1000, h: 1200, note: 'Đường huyết lúc đói tại nhà sáng 01/12.' },
];

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => log('  (lỗi vẽ trong Chrome)', String(e.message).slice(0, 200)));
  const render = async (f) => {
    if (f.kind === 'pdf') { await page.setContent(f.html(), { waitUntil: 'load' }); return { data: Buffer.from(await page.pdf({ format: 'A4', printBackground: true })), type: 'application/pdf' }; }
    await page.setViewport({ width: f.w, height: f.h });
    await page.setContent(f.kind === 'draw' ? CANVAS_PAGE(f.w, f.h, f.draw) : f.html(), { waitUntil: 'load' });
    return { data: Buffer.from(await page.screenshot({ type: 'jpeg', quality: 86 })), type: 'image/jpeg' };
  };
  const thumbnail = async (jpeg) => {
    const b64 = await page.evaluate(async (src) => {
      const img = new Image(); img.src = src; await img.decode();
      const k = Math.min(1, 320 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.75).split(',')[1];
    }, `data:image/jpeg;base64,${jpeg.toString('base64')}`);
    return Buffer.from(b64, 'base64');
  };

  // RENDER_ONLY_DIR=<thư mục>: chỉ vẽ mọi tệp ra thư mục để xem trước, không gọi API.
  if (process.env.RENDER_ONLY_DIR) {
    for (const f of FILES) { const { data } = await render(f); writeFileSync(`${process.env.RENDER_ONLY_DIR}/${f.name}`, data); log('Đã vẽ', f.name, Math.round(data.length / 1024), 'KB'); }
    await browser.close(); return;
  }

  // Bệnh nhân + lượt khám hôm nay đang khám (để màn khám có tab Hình ảnh).
  clockNow();
  const patient = (await get('giamdoc', `/patients?q=${PHONE}`)).items?.[0];
  if (!patient) throw new Error('Chưa có bệnh nhân Nguyễn Văn Hùng — chạy seed-demo-history.mjs trước.');
  const doctor = (await get('giamdoc', '/appointments/doctors')).items.find((d) => d.displayName === 'BS. Gia Bảo');
  let todayEnc = (await getAll('giamdoc', `/reception/list?date=${TODAY}`)).find((e) => e.patientId === patient.id);
  if (!todayEnc && doctor) {
    const reg = await call('giamdoc', 'POST', '/reception/direct', { isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'TAI_KHAM', patientId: patient.id, checkedInAt: new Date(Date.now() - 20 * 60_000).toISOString(), chiefComplaint: 'Tái khám tăng huyết áp, mang theo xét nghiệm và sổ theo dõi huyết áp', doctorId: doctor.id, services: [{ examTypeCode: 'KHAM_TIM_MACH', examTypeName: 'Khám Tim mạch', priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: 200000, quantity: 1 }] });
    todayEnc = { encounterId: reg.encounterId ?? reg.id ?? reg.encounter?.id };
    const inv = await get('letan.thuha', `/billing/invoices/${todayEnc.encounterId}`);
    await call('letan.thuha', 'POST', `/billing/invoices/${todayEnc.encounterId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
    try { const c = await get('bs.giabao', `/encounters/${todayEnc.encounterId}/consultation`); await call('bs.giabao', 'POST', `/encounters/${todayEnc.encounterId}/start`, { version: (c.encounter ?? c).version }); log('Đã bắt đầu khám Nguyễn Văn Hùng cho bs.giabao.'); }
    catch (e) { log('  (chưa bắt đầu khám được — bệnh nhân đang chờ khám)', e.message.slice(0, 160)); }
  }
  const encounterId = todayEnc?.encounterId ?? todayEnc?.id;

  const opts = (await get('giamdoc', `/patients/${patient.id}/documents/encounter-options`)).items;
  const encByDay = (dd) => opts.find((o) => o.label.startsWith(`${dd}/2026`))?.id;
  const have = new Set((await get('giamdoc', `/patients/${patient.id}/documents?limit=100`)).items.map((d) => d.displayName));
  const folders = new Map();
  for (const f of (await get('giamdoc', `/patients/${patient.id}/documents?limit=1`)).folders ?? []) folders.set(f.name, f.id);

  // Đi từ ngày cũ đến mới để ngày tải đúng thứ tự.
  for (const f of [...FILES].sort((a, b) => b.ago - a.ago)) {
    if (have.has(f.name)) { log('Bỏ qua (đã có):', f.name); continue; }
    if (f.ago > 0) setClock(`${addDays(TODAY, -f.ago)}T${f.hh}:00`); else clockNow();
    const { data, type } = await render(f);
    const thumb = type === 'image/jpeg' ? await thumbnail(data) : null;
    let folderId;
    if (f.folder) {
      if (!folders.has(f.folder)) folders.set(f.folder, (await call('giamdoc', 'POST', `/patients/${patient.id}/documents/folders`, { name: f.folder })).id);
      folderId = folders.get(f.folder);
    }
    const form = new FormData();
    form.set('file', new Blob([data], { type }), f.name);
    if (thumb) form.set('thumbnail', new Blob([thumb], { type: 'image/jpeg' }), 'thumb.jpg');
    form.set('category', f.cat);
    const enc = f.enc === 'today' ? encounterId : f.enc ? encByDay(f.enc) : undefined;
    if (enc) form.set('encounterId', enc);
    if (folderId) form.set('folderId', folderId);
    if (f.note) form.set('note', f.note);
    const doc = await call(f.by, 'POST', `/patients/${patient.id}/documents`, undefined, form).catch(() => call('giamdoc', 'POST', `/patients/${patient.id}/documents`, undefined, form));
    log(`Đã tải: ${f.name} → ${f.ago ? addDays(TODAY, -f.ago) : TODAY} (${doc.displayName ?? ''}, ${Math.round(data.length / 1024)} KB)`);
  }
  clockNow();
  await browser.close();
  log(`\nXong. Bệnh nhân: ${patient.fullName} (${patient.patientCode}). Lượt khám hôm nay: ${encounterId ?? '(chưa có)'}.`);
}
main().catch((e) => { console.error('LỖI:', e.message); process.exit(1); });
