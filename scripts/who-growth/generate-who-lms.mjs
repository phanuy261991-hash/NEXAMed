/**
 * Sinh dữ liệu LMS tăng trưởng WHO (gói Nhi N2, `docs/DECISIONS.md` #332) từ bảng xlsx gốc của WHO.
 * KHÔNG tự gõ số: tải tệp gốc, đọc cột L, M, S, kiểm khoá liên tục và so các cột SD đã công bố với SD
 * tính lại từ LMS, rồi ghi `packages/core/src/growth/who-lms/*.generated.ts`.
 *
 * Chạy:  node scripts/who-growth/generate-who-lms.mjs --cache <thư mục tải về, nên là thư mục tạm>
 * Đường dẫn nguồn + mốc đối chiếu: `docs/product/who-growth-data-sources.md`.
 * Cần `exceljs` (có ở apps/api, đã `pnpm install`).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireFromApi = createRequire(path.join(root, 'apps', 'api', 'package.json'));
const ExcelJS = requireFromApi('exceljs');

const argv = process.argv.slice(2);
const cacheArg = argv.indexOf('--cache');
if (cacheArg < 0 || !argv[cacheArg + 1]) {
  console.error('Thiếu --cache <thư mục tải về>');
  process.exit(1);
}
const cacheDir = path.resolve(argv[cacheArg + 1]);
mkdirSync(cacheDir, { recursive: true });

const B06 = 'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators';
const B07 = 'https://cdn.who.int/media/docs/default-source/child-growth/growth-reference-5-19-years';

/** id, khoá bảng, bước khoá, url theo giới tính. */
const DATASETS = [
  // 0–5 tuổi (chuẩn 2006)
  { band: '0-5', id: 'wfa', key: 'Day', step: 1, url: (s) => `${B06}/weight-for-age/expanded-tables/wfa-${s}-zscore-expanded-tables.xlsx` },
  { band: '0-5', id: 'lhfa', key: 'Day', step: 1, url: (s) => `${B06}/length-height-for-age/expandable-tables/lhfa-${s}-zscore-expanded-tables.xlsx` },
  { band: '0-5', id: 'hcfa', key: 'Day', step: 1, url: (s) => `${B06}/head-circumference-for-age/expanded-tables/hcfa-${s}-zscore-expanded-tables.xlsx` },
  { band: '0-5', id: 'bfa', key: 'Day', step: 1, url: (s) => `${B06}/body-mass-index-for-age/expanded-tables/bfa-${s}-zscore-expanded-tables.xlsx` },
  { band: '0-5', id: 'wfh', key: 'Height', step: 0.1, url: (s) => `${B06}/weight-for-length-height/expanded-tables/wfh-${s}-zscore-expanded-tables.xlsx` },
  {
    band: '0-5', id: 'wfl', key: 'Length', step: 0.1,
    url: (s) => `${B06}/weight-for-length-height/expanded-tables/wfl-${s}-zscore-expanded-table.xlsx?sfvrsn=${s === 'boys' ? 'd307434f_8' : 'db7b5d6b_8'}`,
  },
  // 5–19 tuổi (chuẩn tham chiếu 2007)
  { band: '5-19', id: 'bmi', key: 'Month', step: 1, url: (s) => `${B07}/bmi-for-age-(5-19-years)/bmi-${s}-z-who-2007-exp.xlsx` },
  { band: '5-19', id: 'hfa', key: 'Month', step: 1, url: (s) => `${B07}/height-for-age-(5-19-years)/hfa-${s}-z-who-2007-exp.xlsx` },
  {
    // Tên tệp ghi `hfa-` nhưng nội dung đúng là cân nặng/tuổi (sheet `wfa_*`); kiểm lại bằng mốc ở dưới.
    band: '5-19', id: 'wfa510', key: 'Month', step: 1,
    url: (s) =>
      s === 'boys'
        ? `${B07}/weight-for-age-(5-10-years)/hfa-boys-z-who-2007-exp_0ff9c43c-8cc0-4c23-9fc6-81290675e08b.xlsx?sfvrsn=b3ca0d6f_4`
        : `${B07}/weight-for-age-(5-10-years)/hfa-girls-z-who-2007-exp_7ea58763-36a2-436d-bef0-7fcfbadd2820.xlsx?sfvrsn=6ede55a4_4`,
  },
];
const SEXES = ['boys', 'girls'];

async function download(url, file) {
  if (existsSync(file)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Tải lỗi ${res.status}: ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

/** SD(z) tính lại từ LMS: M·(1 + L·S·z)^(1/L) (L = 0: M·exp(S·z)). */
function sdFromLms(l, m, s, z) {
  return l === 0 ? m * Math.exp(s * z) : m * Math.pow(1 + l * s * z, 1 / l);
}

async function readTable(file, ds) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const header = ws.getRow(1).values;
  const col = (name) => header.indexOf(name);
  const need = [ds.key, 'L', 'M', 'S', 'SD2neg', 'SD2', 'SD3neg', 'SD3'];
  for (const n of need) if (col(n) < 0) throw new Error(`${file}: thiếu cột ${n} (có: ${header.join(',')})`);
  const lms = [];
  let start = null;
  let prev = null;
  let maxDev = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const v = ws.getRow(r).values;
    const key = Number(v[col(ds.key)]);
    if (!Number.isFinite(key)) continue;
    if (start === null) start = key;
    if (prev !== null && Math.abs(key - prev - ds.step) > 1e-6) throw new Error(`${file}: khoá không liên tục ở dòng ${r} (${prev} → ${key})`);
    prev = key;
    const l = Number(v[col('L')]);
    const m = Number(v[col('M')]);
    const s = Number(v[col('S')]);
    if (![l, m, s].every(Number.isFinite) || m <= 0 || s <= 0) throw new Error(`${file}: LMS không hợp lệ ở dòng ${r}`);
    for (const [name, z] of [['SD2neg', -2], ['SD2', 2], ['SD3neg', -3], ['SD3', 3]]) {
      const pub = Number(v[col(name)]);
      const dev = Math.abs(sdFromLms(l, m, s, z) - pub) / Math.max(Math.abs(pub), 1);
      if (dev > maxDev) maxDev = dev;
    }
    lms.push(l, m, s);
  }
  if (maxDev > 5e-3) throw new Error(`${file}: SD công bố lệch SD tính từ LMS quá ${maxDev}`);
  return { start, step: ds.step, count: lms.length / 3, lms, maxDev };
}

const out = { '0-5': [], '5-19': [] };
const report = [];
for (const ds of DATASETS) {
  for (const sex of SEXES) {
    const file = path.join(cacheDir, `${ds.band}-${ds.id}-${sex}.xlsx`);
    await download(ds.url(sex), file);
    const t = await readTable(file, ds);
    out[ds.band].push({ ds, sex, t });
    report.push(`${ds.band} ${ds.id} ${sex}: ${t.count} dòng, khoá ${t.start}…${round(t.start + (t.count - 1) * t.step, 1)}, lệch SD tối đa ${t.maxDev.toExponential(2)}`);
  }
}

// Phải đủ 18 tệp (9 bảng × nam/nữ), mỗi tệp có dữ liệu.
if (report.length !== 18 || [...out['0-5'], ...out['5-19']].some((e) => e.t.count < 2)) {
  throw new Error(`Chưa đủ 18 tệp dữ liệu (đã đọc ${report.length})`);
}

// Mốc đối chiếu (docs/product/who-growth-data-sources.md) — dừng nếu bảng tải về không đúng.
function find(band, id, sex) {
  return out[band].find((e) => e.ds.id === id && e.sex === sex).t;
}
function at(t, key) {
  const i = Math.round((key - t.start) / t.step);
  return { l: t.lms[i * 3], m: t.lms[i * 3 + 1], s: t.lms[i * 3 + 2] };
}
const wfaB0 = at(find('0-5', 'wfa', 'boys'), 0);
const wfaB1856 = at(find('0-5', 'wfa', 'boys'), 1856);
const hcB0 = at(find('0-5', 'hcfa', 'boys'), 0);
const w510 = at(find('5-19', 'wfa510', 'boys'), 61);
const checks = [
  ['wfa nam ngày 0: M', wfaB0.m, 3.3464, 1e-4],
  ['wfa nam ngày 0: SD−2', sdFromLms(wfaB0.l, wfaB0.m, wfaB0.s, -2), 2.459, 2e-3],
  ['wfa nam ngày 1856: SD−2', sdFromLms(wfaB1856.l, wfaB1856.m, wfaB1856.s, -2), 14.175, 3e-3],
  ['hcfa nam ngày 0: M', hcB0.m, 34.4618, 1e-4],
  ['wfa 5–10 nam tháng 61: M', w510.m, 18.5057, 1e-4],
];
for (const [name, got, want, tol] of checks) {
  if (Math.abs(got - want) > tol) throw new Error(`Mốc đối chiếu sai: ${name} = ${got}, cần ${want}`);
}

const outDir = path.join(root, 'packages', 'core', 'src', 'growth', 'who-lms');
mkdirSync(outDir, { recursive: true });

const NAMES = { wfa: 'WFA', lhfa: 'LHFA', hcfa: 'HCFA', bfa: 'BFA', wfh: 'WFH', wfl: 'WFL', bmi: 'BMI', hfa: 'HFA', wfa510: 'WFA_5_10' };
for (const band of ['0-5', '5-19']) {
  const lines = [
    '// TỆP SINH TỰ ĐỘNG bởi scripts/who-growth/generate-who-lms.mjs — KHÔNG sửa tay.',
    `// Nguồn: bảng LMS WHO ${band === '0-5' ? 'Child Growth Standards 2006 (0–5 tuổi)' : 'Growth Reference 2007 (5–19 tuổi)'}. Chi tiết: docs/product/who-growth-data-sources.md`,
    "import type { LmsTable } from '../lms-table';",
    '',
  ];
  for (const { ds, sex, t } of out[band]) {
    const name = `${NAMES[ds.id]}_${sex === 'boys' ? 'BOYS' : 'GIRLS'}`;
    lines.push(`export const ${name}: LmsTable = { start: ${t.start}, step: ${t.step}, lms: [${t.lms.join(',')}] };`);
  }
  lines.push('');
  writeFileSync(path.join(outDir, `who-${band === '0-5' ? '0-5' : '5-19'}.generated.ts`), lines.join('\n'));
}
console.log(report.join('\n'));
console.log('Mốc đối chiếu: đạt. Đã ghi', outDir);
