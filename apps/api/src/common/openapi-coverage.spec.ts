import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Mọi đường dẫn trong controller phải được khai ở `scripts/generate-openapi.ts`. Thiếu thì client có kiểu của web không gọi được, mà API vẫn chạy và test vẫn xanh
 * (đã sót hai đường dẫn cam kết thuốc gây nghiện, 26/12/2026). Sửa: thêm `registry.registerPath`, rồi chạy `openapi:generate` (api) và `api:codegen` (web).
 */
const SRC = join(__dirname, '..');
const OPENAPI = join(SRC, '..', 'openapi', 'openapi.json');

/** Có từ trước khi có test này: nhập/xuất tệp (web gọi bằng `uploadFile`/tải tệp, không qua client có kiểu) và health. KHÔNG thêm dòng mới; khai được dòng nào thì xoá dòng đó. */
const NOT_DECLARED = new Set([
  'GET /cash-book/cash-flow-report/export',
  'GET /cash-book/ledger/export',
  'GET /cash-book/vouchers/export',
  'GET /drug-interactions/export',
  'GET /drug-interactions/import-template',
  'GET /drugs/export',
  'GET /drugs/import-template',
  'GET /files/{}',
  'GET /files/{}/{}',
  'GET /health',
  'GET /inventory/reports/stock-ledger/export',
  'GET /inventory/requests/export',
  'GET /inventory/transfers/shrinkage-report/export',
  'GET /lab-partners/price-import/export',
  'GET /lab-partners/price-import/template',
  'GET /patients/import-template',
  'GET /price-lists/import-template',
  'GET /price-lists/{}/export',
  'GET /reception/list/export',
  'GET /reference-catalog/active-ingredient/import-template',
  'GET /technical-services/export',
  'GET /technical-services/import-template',
  'GET /work-shift-assignments/export',
  'GET /work-shift-assignments/import-template',
  'POST /drug-interactions/import/commit',
  'POST /drug-interactions/import/inspect',
  'POST /drug-interactions/import/preview',
  'POST /drugs/import/inspect',
  'POST /encounters/patient-medical-record/export',
  'POST /encounters/{}/medical-record/export',
  'POST /lab-partners/price-import/commit',
  'POST /lab-partners/price-import/inspect',
  'POST /lab-partners/price-import/preview',
  'POST /patients/import/commit',
  'POST /patients/import/inspect',
  'POST /patients/import/preview',
  'POST /price-lists/import/commit',
  'POST /price-lists/import/inspect',
  'POST /price-lists/import/preview',
  'POST /reference-catalog/active-ingredient/import/commit',
  'POST /reference-catalog/active-ingredient/import/inspect',
  'POST /reference-catalog/active-ingredient/import/preview',
  'POST /technical-services/import/commit',
  'POST /technical-services/import/inspect',
  'POST /technical-services/import/preview',
  'POST /users/{}/signature',
  'POST /work-shift-assignments/import/inspect',
]);

const anyParam = (path: string) => path.replace(/:[A-Za-z]+|\{[^}]+\}/g, '{}');

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.includes('.spec.') && readFileSync(full, 'utf8').includes('@Controller(') ? [full] : [];
  });
}

/** Đường dẫn của một decorator: rỗng, một chuỗi, hoặc mảng chuỗi. Dạng khác thì báo lỗi để không lọt âm thầm. */
function pathsOf(argument: string, where: string): string[] {
  if (argument.trim() === '') return [''];
  if (!/^\s*(\[[^\]]*\]|'[^']*')\s*$/.test(argument)) throw new Error(`Không đọc được đường dẫn ở ${where}: ${argument}`);
  return [...argument.matchAll(/'([^']*)'/g)].map((m) => m[1]!);
}

function codeRoutes(): Set<string> {
  const routes = new Set<string>();
  for (const file of controllerFiles(SRC)) {
    const source = readFileSync(file, 'utf8');
    const controllers = [...source.matchAll(/^@Controller\(([^)]*)\)/gm)];
    for (const route of source.matchAll(/^\s+@(Get|Post|Put|Patch|Delete)\(([^)]*)\)/gm)) {
      const controller = controllers.filter((c) => c.index < route.index).at(-1);
      for (const base of pathsOf(controller?.[1] ?? '', file)) {
        for (const path of pathsOf(route[2]!, file)) routes.add(`${route[1]!.toUpperCase()} /${anyParam([base, path].filter(Boolean).join('/'))}`);
      }
    }
  }
  return routes;
}

describe('OpenAPI khai đủ đường dẫn', () => {
  const inCode = codeRoutes();
  const document = JSON.parse(readFileSync(OPENAPI, 'utf8')) as { paths: Record<string, Record<string, unknown>> };
  const declared = new Set(Object.entries(document.paths).flatMap(([path, methods]) => Object.keys(methods).map((m) => `${m.toUpperCase()} ${anyParam(path.replace(/^\/api\/v1/, ''))}`)));

  it('quét được đường dẫn (không phải test rỗng)', () => expect(inCode.size).toBeGreaterThan(600));

  it('mọi đường dẫn trong controller đều được khai', () => {
    expect([...inCode].filter((r) => !declared.has(r) && !NOT_DECLARED.has(r)).sort()).toEqual([]);
  });

  it('không khai đường dẫn không có thật', () => {
    expect([...declared].filter((r) => !inCode.has(r)).sort()).toEqual([]);
  });

  it('danh sách ngoại lệ không còn dòng thừa', () => {
    expect([...NOT_DECLARED].filter((r) => declared.has(r) || !inCode.has(r))).toEqual([]);
  });
});
