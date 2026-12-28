import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `@AuditView` chỉ là nhãn: thiếu `@UseInterceptors(AuditViewInterceptor)` thì lượt xem KHÔNG được ghi nhật ký mà không có lỗi nào báo (28/12/2026 phát hiện ba
 * đường dẫn bị vậy: tiền sử sinh, thuốc đang dùng, thông tin tiêm chủng). Mỗi nhãn phải có interceptor trong cùng khối decorator, hoặc cả lớp dùng chung.
 */
function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? controllerFiles(join(dir, e.name)) : e.name.endsWith('.controller.ts') ? [join(dir, e.name)] : []));
}

const INTERCEPTOR = '@UseInterceptors(AuditViewInterceptor)';

export function missingAuditViewInterceptor(source: string): number[] {
  const lines = source.split(/\r?\n/);
  const classLine = lines.findIndex((l) => l.startsWith('export class'));
  if (lines.slice(0, classLine).some((l) => l.includes(INTERCEPTOR))) return [];
  const isDecorator = (l: string | undefined) => l !== undefined && l.trimStart().startsWith('@');
  return lines.flatMap((line, i) => {
    if (!line.trimStart().startsWith('@AuditView(')) return [];
    let from = i;
    let to = i;
    while (isDecorator(lines[from - 1])) from--;
    while (isDecorator(lines[to + 1])) to++;
    return lines.slice(from, to + 1).some((l) => l.includes(INTERCEPTOR)) ? [] : [i + 1];
  });
}

describe('mọi đường dẫn gắn @AuditView đều thật sự ghi nhật ký xem', () => {
  it('đủ interceptor ở mọi controller', () => {
    const root = resolve(__dirname, '../modules');
    const files = controllerFiles(root);
    expect(files.length).toBeGreaterThan(20);
    const missing = files.flatMap((f) => missingAuditViewInterceptor(readFileSync(f, 'utf8')).map((line) => `${f.slice(root.length + 1)}:${line}`));
    expect(missing).toEqual([]);
  });

  it('bộ kiểm phát hiện được chỗ thiếu', () => {
    expect(missingAuditViewInterceptor("export class A {\n  @Get()\n  @AuditView('patient')\n  get() {}\n}")).toEqual([3]);
    expect(missingAuditViewInterceptor(`export class A {\n  @Get()\n  @AuditView('patient')\n  ${INTERCEPTOR}\n  get() {}\n}`)).toEqual([]);
  });
});
