import type { ImportMappingChoice, ImportMappingItem, ImportMappingView, PriceListItemKind } from '@nexamed/shared';
import { catalogKey } from '../../common/excel-import/catalog-name-resolver';
import { collapseSpaces } from '../../common/excel-import/excel-import';

export interface PriceItemName {
  code: string;
  name: string;
}

export type PriceItemResolution = { status: 'ok'; code: string } | { status: 'skip' } | { status: 'pending'; reason: string };

interface State {
  key: string;
  kind: PriceListItemKind;
  name: string;
  rowCount: number;
  choice: ImportMappingChoice | null;
  remembered: boolean;
}

/**
 * Ghép TÊN mặt hàng trong file nhập Bảng giá (#306 GĐ5) với mặt hàng đang dùng, theo từng loại (Dịch vụ khám, Thuốc...). Thứ tự: (1) tên khớp ĐÚNG MỘT mặt hàng → dùng luôn,
 * không hỏi; (2) người dùng đã chọn ở bước "Ghép tên" (mặt hàng có sẵn, hoặc bỏ các dòng đó); (3) lần nhập trước đã ghép tên này → dùng lại; (4) còn lại là CHƯA GHÉP: dòng báo lỗi và tên
 * vào danh sách bước "Ghép tên". Tên trùng ở nhiều mặt hàng không tự chọn (phải người dùng chọn). Lớp thuần, không đụng CSDL.
 */
export class PriceItemNameResolver {
  private readonly codesByName = new Map<string, string[]>();
  private readonly activeByKind = new Map<PriceListItemKind, PriceItemName[]>();
  private readonly states = new Map<string, State>();

  constructor(
    items: ReadonlyMap<PriceListItemKind, readonly PriceItemName[]>,
    private readonly labels: Record<PriceListItemKind, string>,
    private readonly aliases: ReadonlyMap<string, string> = new Map(),
    private readonly choices: ReadonlyMap<string, ImportMappingChoice> = new Map(),
  ) {
    for (const [kind, list] of items) {
      this.activeByKind.set(kind, [...list]);
      for (const item of list) {
        const key = catalogKey(kind, item.name);
        this.codesByName.set(key, [...(this.codesByName.get(key) ?? []), item.code]);
      }
    }
  }

  private isActive(kind: PriceListItemKind, code: string): boolean {
    return (this.activeByKind.get(kind) ?? []).some((i) => i.code === code);
  }

  resolve(kind: PriceListItemKind, rawName: string): PriceItemResolution {
    const name = collapseSpaces(rawName);
    const key = catalogKey(kind, name);
    const exact = this.codesByName.get(key);
    if (exact?.length === 1) return { status: 'ok', code: exact[0]! };

    const state = this.states.get(key) ?? { key, kind, name, rowCount: 0, choice: null, remembered: false };
    this.states.set(key, state);
    state.rowCount += 1;

    const chosen = this.choices.get(key);
    if (chosen?.action === 'SKIP') {
      state.choice = chosen;
      return { status: 'skip' };
    }
    if (chosen?.action === 'MAP' && this.isActive(kind, chosen.code)) {
      state.choice = chosen;
      return { status: 'ok', code: chosen.code };
    }
    const remembered = chosen === undefined ? this.aliases.get(key) : undefined;
    if (remembered !== undefined && this.isActive(kind, remembered)) {
      state.choice = { action: 'MAP', code: remembered };
      state.remembered = true;
      return { status: 'ok', code: remembered };
    }
    const reason = exact && exact.length > 1 ? `Có ${exact.length} ${this.labels[kind].toLowerCase()} cùng tên "${name}"` : `${this.labels[kind]} "${name}" chưa có trong danh mục`;
    return { status: 'pending', reason: `${reason} — chọn mặt hàng tương ứng ở bước "Ghép tên", hoặc ghi Mã mặt hàng.` };
  }

  /** Tên cần ghép (kể cả đã nhớ/đã chọn) theo thứ tự loại rồi theo tên, kèm mặt hàng để chọn. */
  mappingItems(kindOrder: readonly PriceListItemKind[]): { items: ImportMappingItem[]; options: ImportMappingView['options'] } {
    const items = [...this.states.values()]
      .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || a.name.localeCompare(b.name, 'vi'))
      .map((s) => ({ key: s.key, category: s.kind, categoryLabel: this.labels[s.kind], name: s.name, rowCount: s.rowCount, choice: s.choice, remembered: s.remembered }));
    const options: ImportMappingView['options'] = {};
    for (const kind of new Set(items.map((i) => i.category as PriceListItemKind))) {
      options[kind] = [...(this.activeByKind.get(kind) ?? [])]
        .map((i) => ({ code: i.code, name: `${i.name} (${i.code})` }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    return { items, options };
  }

  /** Lựa chọn "mặt hàng có sẵn" người dùng chủ động chọn lần này và cần NHỚ (chưa có trong sổ hoặc khác lần trước). "Bỏ dòng" không được nhớ. */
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
