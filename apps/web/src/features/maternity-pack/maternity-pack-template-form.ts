import type { CreateMaternityPackTemplateRequest, MaternityPackTemplate, MaternityService } from '@nexamed/shared';
import { makeDraftId } from '../../shared/make-draft-id';
import { emptyRow, parseCount, rowIssue, serviceValue, toItemInput, type PackRow } from './maternity-pack-sale-form';

/** Mô hình thuần của hộp "Sửa gói mẫu" (docs/DECISIONS.md #369). Dòng kèm phần mềm có thể chưa chọn dịch vụ: giữ tên gợi ý ở `name`, `ref` rỗng. */
export interface TemplateForm {
  name: string;
  pricingMode: MaternityPackTemplate['pricingMode'];
  discountPercent: string;
  fixedPrice: number | undefined;
  maxExtraDiscountPercent: string;
  isActive: boolean;
  rows: PackRow[];
}

const weekText = (week: number | null) => (week === null ? '' : String(week));

export function templateForm(t: MaternityPackTemplate | null): TemplateForm {
  return {
    name: t?.name ?? '',
    pricingMode: t?.pricingMode ?? 'SUM_MINUS_DISCOUNT',
    discountPercent: String(t?.discountPercent ?? 0),
    fixedPrice: t?.fixedPrice ?? undefined,
    maxExtraDiscountPercent: String(t?.maxExtraDiscountPercent ?? 0),
    isActive: t?.isActive ?? false,
    rows: t ? t.items.map((i) => ({ key: makeDraftId(), kind: i.kind, ref: i.ref ?? '', name: i.service?.name ?? i.label, listPrice: i.service?.listPrice ?? null, fromWeek: weekText(i.fromWeek), toWeek: weekText(i.toWeek), postpartum: i.postpartum, quantity: String(i.quantity), selected: true, templateQuantity: null })) : [emptyRow()],
  };
}

export interface TemplateIssues {
  name?: string;
  discount?: string;
  fixedPrice?: string;
  extra?: string;
  items?: string;
  rows: Record<string, string>;
}
const percentIssue = (text: string) => {
  const n = parseCount(text);
  return n === null || n > 100 ? 'Nhập từ 0 đến 100%.' : undefined;
};

/** Chưa bật bán thì được để trống dịch vụ và giá; dòng chưa có cả tên gợi ý thì phải chọn dịch vụ. */
export function validateTemplate(form: TemplateForm, services: readonly MaternityService[]): TemplateIssues {
  const issues: TemplateIssues = { rows: {} };
  if (form.name.trim() === '') issues.name = 'Nhập tên gói.';
  if (form.pricingMode === 'FIXED') {
    if (form.fixedPrice === undefined || (form.isActive && form.fixedPrice === 0)) issues.fixedPrice = 'Nhập giá gói.';
  } else issues.discount = percentIssue(form.discountPercent);
  issues.extra = percentIssue(form.maxExtraDiscountPercent);
  if (form.rows.length === 0) issues.items = 'Gói cần ít nhất một dịch vụ.';
  for (const row of form.rows) {
    const stopped = form.isActive && row.ref !== '' && services.find((s) => serviceValue(s) === serviceValue(row))?.isActive === false;
    const issue = stopped ? 'Dịch vụ đã ngừng dùng hoặc thuộc gói chưa bật, chọn dịch vụ khác.' : rowIssue(row, form.rows.filter((r) => r !== row), { needRef: form.isActive || row.name === '', needPrice: form.isActive });
    if (issue) issues.rows[row.key] = issue;
  }
  return issues;
}
export const hasTemplateIssues = (i: TemplateIssues): boolean => !!(i.name ?? i.discount ?? i.fixedPrice ?? i.extra ?? i.items) || Object.keys(i.rows).length > 0;

/** Chỉ gọi khi `validateTemplate` không còn lỗi. */
export function toTemplateRequest(form: TemplateForm): CreateMaternityPackTemplateRequest {
  const fixed = form.pricingMode === 'FIXED';
  return {
    name: form.name.trim(),
    pricingMode: form.pricingMode,
    discountPercent: fixed ? 0 : (parseCount(form.discountPercent) ?? 0),
    fixedPrice: fixed ? (form.fixedPrice ?? 0) : null,
    maxExtraDiscountPercent: parseCount(form.maxExtraDiscountPercent) ?? 0,
    isActive: form.isActive,
    items: form.rows.map((r) => ({ kind: r.kind, ref: r.ref || null, label: r.name, ...toItemInput(r) })),
  };
}
