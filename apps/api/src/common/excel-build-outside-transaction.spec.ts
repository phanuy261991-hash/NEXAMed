import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * CHẶN dựng file Excel từ BÊN TRONG transaction, và chặn đọc cả danh mục để xuất với hạn 5 giây mặc định (lỗi thật 24/12/2026: 9 lượt xuất danh mục 2.148 thuốc cùng lúc → cả 9 báo 500).
 * Dựng workbook là việc nặng CPU, không phải SQL: chạy trong `runInTenantScope()` thì giữ kết nối và vượt hạn 5 giây của Prisma khi máy bận.
 *
 * CÁCH SỬA khi test này đỏ: trong transaction chỉ đọc dữ liệu (và ghi nhật ký) rồi trả về `() => buildXxx(...)`, gọi hàm đó SAU khi transaction đóng; truyền `{ timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS }` — xem `DrugImportService.buildExport()`.
 */
const SRC = join(__dirname, '..');
const EXCEL_BUILD = /^(writeBuffer|workbookToBuffer|build\w*(Excel|Workbook|ImportTemplate))$/;

function listTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) return listTsFiles(p);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [p] : [];
  });
}

const calleeName = (node: ts.CallExpression): string => (ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ts.isIdentifier(node.expression) ? node.expression.text : '');

/** Thân transaction trả về hàm dựng Excel (`return () => buildXxx(...)`) — tức là transaction đọc dữ liệu cho file Excel. */
function returnsExcelBuilder(work: ts.Node | undefined): boolean {
  let found = false;
  const callsBuild = (n: ts.Node): boolean => (ts.isCallExpression(n) && EXCEL_BUILD.test(calleeName(n))) || (ts.forEachChild(n, callsBuild) ?? false);
  const visit = (n: ts.Node): void => {
    if (ts.isReturnStatement(n) && n.expression && ts.isArrowFunction(n.expression) && callsBuild(n.expression)) found = true;
    ts.forEachChild(n, visit);
  };
  if (work) visit(work);
  return found;
}

/** Dòng có lời gọi dựng Excel chạy ngay trong transaction. Hàm được `return` ra ngoài (`return () => ...`) chạy sau khi transaction đóng nên bỏ qua. */
function violations(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (node: ts.Node, inTx: boolean): void => {
    if (inTx && ts.isReturnStatement(node) && node.expression && ts.isArrowFunction(node.expression)) return;
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      if (inTx && EXCEL_BUILD.test(name)) out.push(`${relative(SRC, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${name}`);
      if (name === 'runInTenantScope') {
        if (returnsExcelBuilder(node.arguments[1]) && !node.arguments[2]?.getText().includes('timeoutMs')) {
          out.push(`${relative(SRC, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} thiếu timeoutMs`);
        }
        node.arguments.forEach((a) => visit(a, true));
        return;
      }
    }
    ts.forEachChild(node, (c) => visit(c, inTx));
  };
  visit(sf, false);
  return out;
}

describe('không dựng Excel bên trong transaction', () => {
  it('bộ dò bắt được dạng sai và bỏ qua dạng đúng', () => {
    const wrap = (body: string, options = '') => `class A { f() { return this.uow.runInTenantScope(t, async (tx) => { ${body} }${options}); } }`;
    expect(violations('a.ts', wrap('const b = await buildDrugExportWorkbook(x); return b;'))).toHaveLength(1);
    expect(violations('a.ts', wrap('return Buffer.from(await workbook.xlsx.writeBuffer());'))).toHaveLength(1);
    expect(violations('a.ts', wrap('return () => buildDrugExportWorkbook(x);'))).toEqual([expect.stringContaining('thiếu timeoutMs')]);
    expect(violations('a.ts', wrap('return () => buildDrugExportWorkbook(x);', ', { timeoutMs: 120_000 }'))).toEqual([]);
  });

  it('toàn bộ mã nguồn API', () => {
    const found = listTsFiles(SRC).flatMap((f) => {
      const source = readFileSync(f, 'utf8');
      return source.includes('runInTenantScope') ? violations(f, source) : [];
    });
    expect(found).toEqual([]);
  });
});
