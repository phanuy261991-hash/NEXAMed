import type { ImportMappingChoice, ImportMappingItem, ImportMappingView } from '@nexamed/shared';
import { catalogKey } from './catalog-name-resolver';
import { collapseSpaces } from './excel-import';

/** Một mục có thể được ghép: `code` là định danh trả về (mã mặt hàng, id nhân viên...); `aliases` là tên khác cũng khớp ĐÚNG (ví dụ mã ca); `label` là chữ hiện ở ô "Ghép với". */
export interface NamedItem {
  code: string;
  name: string;
  label?: string;
  aliases?: readonly string[];
}

export type NamedItemResolution = { status: 'ok'; code: string } | { status: 'skip' } | { status: 'pending'; reason: string };

interface State<C extends string> {
  key: string;
  category: C;
  name: string;
  rowCount: number;
  choice: ImportMappingChoice | null;
  remembered: boolean;
}

export interface NamedItemResolverOptions {
  /** Khoá tên → mã đã ghép ở các lần nhập trước (`import_alias`). */
  aliases?: ReadonlyMap<string, string>;
  /** Lựa chọn của người dùng trong lần nhập này (khoá → lựa chọn), thắng cả lựa chọn đã nhớ. */
  choices?: ReadonlyMap<string, ImportMappingChoice>;
  /** Câu gợi ý cách khác, nối sau lý do "chưa ghép" ở dòng lỗi (ví dụ "hoặc ghi Mã mặt hàng"). */
  hint?: string;
}

/**
 * Ghép TÊN trong file Excel với mục đang dùng của từng loại (mặt hàng của Bảng giá #306 GĐ5, ký hiệu ca và nhân viên của Lịch làm việc GĐ6). Thứ tự: (1) tên khớp ĐÚNG MỘT mục (kể cả tên khác `aliases`) → dùng
 * luôn, không hỏi; (2) người dùng đã chọn ở bước "Ghép tên" (mục có sẵn, hoặc bỏ các dòng đó); (3) lần nhập trước đã ghép tên này → dùng lại; (4) còn lại là CHƯA GHÉP: dòng báo lỗi và tên vào danh sách bước
 * "Ghép tên". Tên trùng ở nhiều mục không tự chọn (phải người dùng chọn). Lớp thuần, không đụng CSDL.
 */
export class NamedItemResolver<C extends string> {
  private readonly codesByName = new Map<string, Set<string>>();
  private readonly activeByCategory = new Map<C, NamedItem[]>();
  private readonly states = new Map<string, State<C>>();
  private readonly aliases: ReadonlyMap<string, string>;
  private readonly choices: ReadonlyMap<string, ImportMappingChoice>;
  private readonly hint: string;

  constructor(
    items: ReadonlyMap<C, readonly NamedItem[]>,
    private readonly labels: Record<C, string>,
    options: NamedItemResolverOptions = {},
  ) {
    this.aliases = options.aliases ?? new Map();
    this.choices = options.choices ?? new Map();
    this.hint = options.hint ?? '';
    for (const [category, list] of items) {
      this.activeByCategory.set(category, [...list]);
      for (const item of list) {
        for (const name of [item.name, ...(item.aliases ?? [])]) {
          const key = catalogKey(category, name);
          this.codesByName.set(key, (this.codesByName.get(key) ?? new Set()).add(item.code));
        }
      }
    }
  }

  private isActive(category: C, code: string): boolean {
    return (this.activeByCategory.get(category) ?? []).some((i) => i.code === code);
  }

  resolve(category: C, rawName: string): NamedItemResolution {
    const name = collapseSpaces(rawName);
    const key = catalogKey(category, name);
    const exact = this.codesByName.get(key);
    if (exact?.size === 1) return { status: 'ok', code: [...exact][0]! };

    const state = this.states.get(key) ?? { key, category, name, rowCount: 0, choice: null, remembered: false };
    this.states.set(key, state);
    state.rowCount += 1;

    const chosen = this.choices.get(key);
    if (chosen?.action === 'SKIP') {
      state.choice = chosen;
      return { status: 'skip' };
    }
    if (chosen?.action === 'MAP' && this.isActive(category, chosen.code)) {
      state.choice = chosen;
      return { status: 'ok', code: chosen.code };
    }
    const remembered = chosen === undefined ? this.aliases.get(key) : undefined;
    if (remembered !== undefined && this.isActive(category, remembered)) {
      state.choice = { action: 'MAP', code: remembered };
      state.remembered = true;
      return { status: 'ok', code: remembered };
    }
    const label = this.labels[category];
    const reason = exact && exact.size > 1 ? `Có ${exact.size} mục "${label}" cùng tên "${name}"` : `${label} "${name}" chưa có trong danh mục`;
    return { status: 'pending', reason: `${reason} — chọn mục tương ứng ở bước "Ghép tên"${this.hint}.` };
  }

  /** Tên cần ghép (kể cả đã nhớ/đã chọn) theo thứ tự loại rồi theo tên, kèm mục để chọn. */
  mappingItems(categoryOrder: readonly C[]): { items: ImportMappingItem[]; options: ImportMappingView['options'] } {
    const items = [...this.states.values()]
      .sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || a.name.localeCompare(b.name, 'vi'))
      .map((s) => ({ key: s.key, category: s.category, categoryLabel: this.labels[s.category], name: s.name, rowCount: s.rowCount, choice: s.choice, remembered: s.remembered }));
    const options: ImportMappingView['options'] = {};
    for (const category of new Set(items.map((i) => i.category as C))) {
      options[category] = [...(this.activeByCategory.get(category) ?? [])]
        .map((i) => ({ code: i.code, name: i.label ?? `${i.name} (${i.code})` }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    return { items, options };
  }

  /** Lựa chọn "mục có sẵn" người dùng chủ động chọn lần này và cần NHỚ (chưa có trong sổ hoặc khác lần trước). "Bỏ dòng" không được nhớ. */
  aliasesToRemember(): { key: string; label: string; code: string }[] {
    const result: { key: string; label: string; code: string }[] = [];
    for (const s of this.states.values()) {
      if (s.remembered || s.choice?.action !== 'MAP') continue;
      if (this.aliases.get(s.key) === s.choice.code) continue;
      result.push({ key: s.key, label: s.name, code: s.choice.code });
    }
    return result;
  }
}
