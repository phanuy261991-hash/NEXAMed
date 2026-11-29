import type { Prisma } from '@prisma/client';
import { normalizeImportName } from '@nexamed/core';
import type { ImportMappingChoice, ImportMappingItem, ImportMappingView } from '@nexamed/shared';
import type { RequestMeta } from '../request-meta';
import { collapseSpaces } from './excel-import';

/**
 * Đối chiếu TÊN trong file Excel với danh mục dùng chung (`reference_catalog`) cho các chức năng "Nhập Excel". Thứ tự: (1) tên khớp một mục → dùng mã đó; (2) người dùng đã chọn ở bước
 * "Ghép tên" (#306 GĐ3): mục có sẵn (`MAP`) hoặc tạo mới (`CREATE`, cần quyền quản lý danh mục, mã tạm `NEW_CATALOG_CODE_PREFIX…` thay bằng mã thật lúc commit); (3) lần nhập trước đã
 * ghép tên này → dùng lại; (4) còn lại là CHƯA GHÉP: dòng báo lỗi và tên đi vào danh sách của bước "Ghép tên". Dùng chung cho Thuốc & Vật tư (#210) và Dịch vụ kỹ thuật (#276) — hai nơi
 * KHÔNG được viết riêng luật này.
 */
export const NEW_CATALOG_CODE_PREFIX = '\u0001NEW|';

export interface CatalogRow {
  category: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface NewCatalogItem<C extends string> {
  category: C;
  name: string;
}

/** `skipped`: người dùng chọn "Bỏ các dòng này" cho tên này (chỉ chức năng bật `canSkip`) — dòng bị loại, không phải lỗi. */
export type CatalogResolution = { ok: true; code: string; newKey: string | null } | { ok: false; reason: string; skipped?: true };

export function catalogKey(category: string, name: string): string {
  return `${category}|${normalizeImportName(name)}`;
}

export interface CatalogResolverOptions {
  /** Khoá tên → mã mục đã ghép ở các lần nhập trước (`import_alias`). */
  aliases?: ReadonlyMap<string, string>;
  /** Lựa chọn của người dùng trong lần nhập này (khoá → lựa chọn), thắng cả lựa chọn đã nhớ. */
  choices?: ReadonlyMap<string, ImportMappingChoice>;
}

interface MappingState<C extends string> {
  key: string;
  category: C;
  name: string;
  rowCount: number;
  choice: ImportMappingChoice | null;
  remembered: boolean;
}

export class CatalogNameResolver<C extends string> {
  private readonly index = new Map<string, { code: string; isActive: boolean }>();
  /** Mục đang dùng theo danh mục — vừa để kiểm mã được chọn còn hợp lệ, vừa là danh sách "Ghép với". */
  private readonly activeByCategory = new Map<string, { code: string; name: string }[]>();
  private readonly mappingStates = new Map<string, MappingState<C>>();
  private readonly aliases: ReadonlyMap<string, string>;
  private readonly choices: ReadonlyMap<string, ImportMappingChoice>;
  /** Mục sẽ tạo mới (theo khoá `catalogKey`) — gồm cả mục chỉ mặt hàng LỖI dùng; `neededNewItems` lọc lại theo mặt hàng hợp lệ. */
  readonly newItems = new Map<string, NewCatalogItem<C>>();

  constructor(
    rows: readonly CatalogRow[],
    private readonly canCreate: boolean,
    private readonly labels: Record<C, string>,
    options: CatalogResolverOptions = {},
  ) {
    this.aliases = options.aliases ?? new Map();
    this.choices = options.choices ?? new Map();
    for (const r of rows) {
      const key = catalogKey(r.category, r.name);
      const existing = this.index.get(key);
      // Ưu tiên mục đang hoạt động khi trùng tên với mục đã ẩn.
      if (!existing || (!existing.isActive && r.isActive)) this.index.set(key, { code: r.code, isActive: r.isActive });
      if (r.isActive) {
        const list = this.activeByCategory.get(r.category) ?? [];
        list.push({ code: r.code, name: r.name });
        this.activeByCategory.set(r.category, list);
      }
    }
  }

  private isActiveCode(category: string, code: string): boolean {
    return (this.activeByCategory.get(category) ?? []).some((o) => o.code === code);
  }

  /** Tên → mã. Lỗi khi tên đang bị ẩn, hoặc chưa ghép với mục nào (người dùng chưa chọn ở bước "Ghép tên"). */
  resolve(category: C, rawName: string): CatalogResolution {
    const name = collapseSpaces(rawName);
    const label = this.labels[category];
    const key = catalogKey(category, name);
    const found = this.index.get(key);
    if (found) {
      if (!found.isActive) return { ok: false, reason: `${label} "${name}" đang bị ẩn trong danh mục — kích hoạt lại hoặc dùng tên khác.` };
      return { ok: true, code: found.code, newKey: null };
    }

    const state = this.mappingStates.get(key) ?? { key, category, name, rowCount: 0, choice: null, remembered: false };
    this.mappingStates.set(key, state);
    state.rowCount += 1;

    const chosen = this.choices.get(key);
    if (chosen?.action === 'SKIP') {
      state.choice = chosen;
      return { ok: false, reason: `${label} "${name}" được chọn bỏ qua ở bước "Ghép tên".`, skipped: true };
    }
    if (chosen?.action === 'CREATE') {
      if (!this.canCreate) {
        return { ok: false, reason: `${label} "${name}" chưa có trong danh mục và tài khoản của bạn không có quyền tạo mới danh mục dùng chung — ghép với một mục có sẵn ở bước "Ghép tên" hoặc nhờ quản trị viên nhập.` };
      }
      state.choice = chosen;
      if (!this.newItems.has(key)) this.newItems.set(key, { category, name });
      return { ok: true, code: `${NEW_CATALOG_CODE_PREFIX}${key}`, newKey: key };
    }
    if (chosen?.action === 'MAP' && this.isActiveCode(category, chosen.code)) {
      state.choice = chosen;
      return { ok: true, code: chosen.code, newKey: null };
    }
    const remembered = chosen === undefined ? this.aliases.get(key) : undefined;
    if (remembered !== undefined && this.isActiveCode(category, remembered)) {
      state.choice = { action: 'MAP', code: remembered };
      state.remembered = true;
      return { ok: true, code: remembered, newKey: null };
    }
    // Chưa chọn, hoặc mục đã chọn/đã nhớ không còn dùng được → coi như chưa ghép để người dùng chọn lại.
    return { ok: false, reason: `${label} "${name}" chưa ghép với mục nào trong danh mục — chọn mục tương ứng hoặc tạo mới ở bước "Ghép tên".` };
  }

  /** Dữ liệu cho bước "Ghép tên": các tên chưa khớp (kể cả đã nhớ/đã chọn), mục để chọn, số tên chưa chọn. Xếp theo thứ tự danh mục rồi theo tên. */
  mappingView(categoryOrder: readonly C[]): ImportMappingView {
    const items: ImportMappingItem[] = [...this.mappingStates.values()]
      .sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || a.name.localeCompare(b.name, 'vi'))
      .map((s) => ({ key: s.key, category: s.category, categoryLabel: this.labels[s.category], name: s.name, rowCount: s.rowCount, choice: s.choice, remembered: s.remembered }));
    const options: ImportMappingView['options'] = {};
    for (const category of new Set(items.map((i) => i.category))) {
      options[category] = [...(this.activeByCategory.get(category) ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    return { items, options, canCreate: this.canCreate, pendingCount: items.filter((i) => i.choice === null).length };
  }

  /** Các lựa chọn "mục có sẵn" mà người dùng chủ động chọn lần này và cần NHỚ (chưa có trong sổ hoặc khác lần trước). */
  aliasesToRemember(): { key: string; label: string; code: string }[] {
    const result: { key: string; label: string; code: string }[] = [];
    for (const s of this.mappingStates.values()) {
      if (s.remembered || s.choice?.action !== 'MAP') continue;
      if (this.aliases.get(s.key) === s.choice.code) continue;
      result.push({ key: s.key, label: s.name, code: s.choice.code });
    }
    return result;
  }
}

/** Các mục sẽ tạo mới mà ít nhất một mặt hàng HỢP LỆ cần (mặt hàng lỗi không để lại rác trong danh mục dùng chung), xếp theo thứ tự danh mục rồi theo tên. */
export function neededNewItems<C extends string>(newItems: ReadonlyMap<string, NewCatalogItem<C>>, neededKeys: ReadonlySet<string>, categoryOrder: readonly C[]): NewCatalogItem<C>[] {
  return [...neededKeys]
    .map((k) => newItems.get(k)!)
    .sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || a.name.localeCompare(b.name, 'vi'));
}

export interface CatalogCreator<C extends string> {
  createByNameInTx(tx: Prisma.TransactionClient, tenantId: string, actorId: string, category: C, name: string, meta: RequestMeta): Promise<string>;
}

/** Tạo các mục danh mục mới (trong CÙNG transaction của lần nhập) và trả bảng "khoá → mã thật" để thay mã tạm. */
export async function createNewCatalogItems<C extends string>(
  creator: CatalogCreator<C>,
  tx: Prisma.TransactionClient,
  tenantId: string,
  actorId: string,
  items: readonly NewCatalogItem<C>[],
  meta: RequestMeta,
): Promise<Map<string, string>> {
  const codes = new Map<string, string>();
  for (const item of items) {
    codes.set(catalogKey(item.category, item.name), await creator.createByNameInTx(tx, tenantId, actorId, item.category, item.name, meta));
  }
  return codes;
}

/** Mã tạm → mã thật (mã đã là mã thật thì giữ nguyên). */
export function replaceTemporaryCode(code: string, newCodes: ReadonlyMap<string, string>): string {
  return code.startsWith(NEW_CATALOG_CODE_PREFIX) ? (newCodes.get(code.slice(NEW_CATALOG_CODE_PREFIX.length)) ?? code) : code;
}
