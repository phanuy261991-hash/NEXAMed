import type { ImportMappingChoice, ImportMappingItem, ImportMappings } from '@nexamed/shared';

/** Phần thuần của bước "Ghép tên" trong hộp Nhập Excel (docs/DECISIONS.md #306 GĐ3). Có test, không phụ thuộc React. */

export const CREATE_VALUE = 'create';
export const SKIP_VALUE = 'skip';
const MAP_PREFIX = 'map:';

/** Lựa chọn ↔ giá trị của ô chọn: rỗng = chưa chọn, `create` = tạo mới, `skip` = bỏ các dòng dùng tên này, `map:<mã>` = ghép với mục có sẵn. */
export function encodeChoice(choice: ImportMappingChoice | undefined | null): string {
  if (!choice) return '';
  if (choice.action === 'CREATE') return CREATE_VALUE;
  if (choice.action === 'SKIP') return SKIP_VALUE;
  return `${MAP_PREFIX}${choice.code}`;
}

export function decodeChoice(value: string): ImportMappingChoice | null {
  if (value === CREATE_VALUE) return { action: 'CREATE' };
  if (value === SKIP_VALUE) return { action: 'SKIP' };
  return value.startsWith(MAP_PREFIX) && value.length > MAP_PREFIX.length ? { action: 'MAP', code: value.slice(MAP_PREFIX.length) } : null;
}

/** Lựa chọn ban đầu: lấy từ máy chủ (đã nhớ hoặc đã gửi lên), tên chưa chọn thì không có khoá. */
export function initialChoices(items: readonly ImportMappingItem[]): ImportMappings {
  const result: ImportMappings = {};
  for (const item of items) if (item.choice) result[item.key] = item.choice;
  return result;
}

export function countPending(items: readonly ImportMappingItem[], choices: ImportMappings): number {
  return items.filter((i) => !choices[i.key]).length;
}

export type MappingChipTone = 'ok' | 'new' | 'bad';

/** Nhãn trạng thái từng dòng: "Đã nhớ" (giữ nguyên lựa chọn lần trước), "Chọn tay", "Tạo mới" hoặc "Cần chọn". */
export function mappingChip(item: ImportMappingItem, choice: ImportMappingChoice | undefined): { label: string; tone: MappingChipTone } {
  if (!choice) return { label: 'Cần chọn', tone: 'bad' };
  if (item.remembered && encodeChoice(choice) === encodeChoice(item.choice)) return { label: 'Đã nhớ', tone: 'ok' };
  if (choice.action === 'SKIP') return { label: 'Bỏ dòng', tone: 'new' };
  return choice.action === 'CREATE' ? { label: 'Tạo mới', tone: 'new' } : { label: 'Chọn tay', tone: 'new' };
}

/** Gom các tên theo danh mục, giữ thứ tự máy chủ đã xếp. */
export function groupByCategory(items: readonly ImportMappingItem[]): { category: string; label: string; items: ImportMappingItem[] }[] {
  const groups: { category: string; label: string; items: ImportMappingItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.category === item.category) last.items.push(item);
    else groups.push({ category: item.category, label: item.categoryLabel, items: [item] });
  }
  return groups;
}
