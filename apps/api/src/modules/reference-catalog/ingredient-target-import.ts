import type { Prisma } from '@prisma/client';
import { normalizeImportName, suggestClosestNames } from '@nexamed/core';
import { DRUG_INTERACTION_GROUP_SUFFIX, DRUG_INTERACTION_LABEL_MAX, DRUG_INTERACTION_SIDE_MAX_ITEMS } from '@nexamed/shared';
import { collapseSpaces } from '../../common/excel-import/excel-import';
import { ReferenceCatalogRepository } from './reference-catalog.repository';

/** Đọc ô "hoạt chất hoặc nhóm dị ứng chéo" trong file Excel, dùng chung cho Tương tác thuốc (#338) và Thuốc cho thai phụ (#364). */
export const IMPORT_CATALOG_SHEET = 'Danh mục hiện có';
export const GROUP_SUFFIX_PATTERN = new RegExp(`\\s*${DRUG_INTERACTION_GROUP_SUFFIX.replace(/[()]/g, '\\$&')}\\s*$`, 'i');

export interface IngredientCatalogIndex {
  /** Tên (hoặc tên khác) đã chuẩn hoá → tên chính của hoạt chất. */
  ingredientByName: Map<string, string>;
  /** Tên (hoặc tên khác) đã chuẩn hoá → nhóm dị ứng chéo. */
  groupByName: Map<string, { code: string; name: string }>;
  /** Chữ (tên hoặc tên khác) → cách hiện khi gợi ý ("Tên chính" hoặc "Tên nhóm (nhóm)"), để báo "Gần giống" khi gõ sai. */
  suggestions: { text: string; display: string; isGroup: boolean }[];
  /** Số lần còn được tính gợi ý trong một lần đọc file — file toàn tên sai không làm chậm cả request. */
  suggestionBudget: number;
}

export interface ParsedIngredientTarget {
  label: string;
  names: string[];
  groupCodes: string[];
  /** Các mục người dùng gõ (bỏ hậu tố "(nhóm)", không lặp) và tên chính tương ứng — để biết chữ gõ có khác tên chính không. */
  typedItems: string[];
  labels: string[];
}

/** Số mục lạ được tính "Gần giống" trong một lần đọc file. */
const SUGGESTION_BUDGET = 150;

export async function loadIngredientCatalog(tx: Prisma.TransactionClient, tenantId: string, referenceCatalogRepository: ReferenceCatalogRepository): Promise<IngredientCatalogIndex> {
  const index: IngredientCatalogIndex = { ingredientByName: new Map(), groupByName: new Map(), suggestions: [], suggestionBudget: SUGGESTION_BUDGET };
  for (const i of await referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', false)) {
    for (const n of [i.name, ...i.altNames]) {
      if (!index.ingredientByName.has(normalizeImportName(n))) index.ingredientByName.set(normalizeImportName(n), i.name);
      index.suggestions.push({ text: n, display: i.name, isGroup: false });
    }
  }
  for (const g of await referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false)) {
    for (const n of [g.name, ...g.altNames]) {
      if (!index.groupByName.has(normalizeImportName(n))) index.groupByName.set(normalizeImportName(n), { code: g.code, name: g.name });
      index.suggestions.push({ text: n, display: `${g.name} ${DRUG_INTERACTION_GROUP_SUFFIX}`, isGroup: true });
    }
  }
  return index;
}

/** Lý do báo lỗi của một bên, kèm "Gần giống: …" cho các mục lạ (chỉ tính khi thật sự báo lỗi, không tính cho dòng cuối cùng là "Đã có sẵn"). */
export function reasonWithHints(side: { reason: string; unknown?: string[] }, catalog: IngredientCatalogIndex): string {
  const hints = (side.unknown ?? []).flatMap((item) => {
    const near = suggestFor(item, catalog);
    return near.length > 0 ? [`"${item}" → ${near.map((n) => `"${n}"`).join(', ')}`] : [];
  });
  return hints.length > 0 ? `${side.reason} Gần giống: ${hints.join('; ')}.` : side.reason;
}

/** "Gần giống" cho một mục không tra được: tối đa 3 tên chính trong danh mục (nhóm hiện kèm "(nhóm)"). Chỉ gợi ý, không tự thay. */
function suggestFor(item: string, catalog: IngredientCatalogIndex): string[] {
  if (catalog.suggestionBudget <= 0) return [];
  catalog.suggestionBudget--;
  const isGroupMark = GROUP_SUFFIX_PATTERN.test(item);
  const pool = catalog.suggestions.filter((c) => !isGroupMark || c.isGroup);
  const displayByText = new Map(pool.map((c) => [c.text, c.display]));
  return [...new Set(suggestClosestNames(item.replace(GROUP_SUFFIX_PATTERN, ''), pool.map((c) => c.text), 6).map((t) => displayByText.get(t)!))].slice(0, 3);
}

/** Đọc một ô hoạt chất/nhóm: nhiều mục ngăn bằng `;`, hậu tố "(nhóm)" = nhóm dị ứng chéo. Trả lý do (không ném) để báo đúng cột. */
export function parseIngredientTarget(raw: string, catalog: IngredientCatalogIndex): { side: ParsedIngredientTarget } | { reason: string; unknown?: string[] } {
  const items = [...new Set(raw.split(/[;\n]/).map(collapseSpaces).filter((t) => t !== ''))];
  if (items.length === 0) return { reason: 'bắt buộc, không được để trống.' };
  if (items.length > DRUG_INTERACTION_SIDE_MAX_ITEMS) return { reason: `tối đa ${DRUG_INTERACTION_SIDE_MAX_ITEMS} mục mỗi bên (hiện ${items.length}).` };
  const names: string[] = [];
  const groupCodes: string[] = [];
  const labels: string[] = [];
  const unknown: string[] = [];
  for (const item of items) {
    const isGroupMark = GROUP_SUFFIX_PATTERN.test(item);
    const key = normalizeImportName(item.replace(GROUP_SUFFIX_PATTERN, ''));
    const ingredient = isGroupMark ? undefined : catalog.ingredientByName.get(key);
    const group = ingredient === undefined ? catalog.groupByName.get(key) : undefined;
    if (ingredient !== undefined) {
      if (!names.includes(ingredient)) names.push(ingredient);
      labels.push(ingredient);
    } else if (group !== undefined) {
      if (!groupCodes.includes(group.code)) groupCodes.push(group.code);
      labels.push(group.name);
    } else {
      unknown.push(item);
    }
  }
  if (unknown.length > 0) {
    return { reason: `không có hoạt chất hoặc nhóm "${unknown.join('", "')}" trong danh mục — gõ đúng tên ở sheet "${IMPORT_CATALOG_SHEET}" (nhóm viết kèm "${DRUG_INTERACTION_GROUP_SUFFIX}"); hoạt chất/nhóm không tự tạo từ file.`, unknown };
  }
  const label = [...new Set(labels)].join(', ');
  if (label.length > DRUG_INTERACTION_LABEL_MAX) return { reason: `quá dài — tối đa ${DRUG_INTERACTION_LABEL_MAX} ký tự tên các mục gộp lại (hiện ${label.length}); chia thành nhiều cặp.` };
  return { side: { label, names, groupCodes, typedItems: [...new Set(items.map((i) => i.replace(GROUP_SUFFIX_PATTERN, '')))], labels: [...new Set(labels)] } };
}
