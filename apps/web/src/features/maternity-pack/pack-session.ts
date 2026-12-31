import type { MaternityPackBuyer, MaternityPackDetail, MaternityPackEpisode, MaternityPackTemplate, MaternityService } from '@nexamed/shared';
import { emptySaleForm, formFromDetail, priceOfForm, saleSnapshot, selectedRows, toItemInput, toPackPatient, type SaleForm } from './maternity-pack-sale-form';
import { mergeServiceRows } from './maternity-pack-view';
import type { QuoteSheet } from './PackPrintViews';

/** Phiên tư vấn đang mở, giữ ở trang để đổi thẻ không mất. `pack` = gói đã lưu đang sửa (nháp hoặc chờ thu). */
export interface PackSession {
  form: SaleForm;
  pack: MaternityPackDetail | null;
  baseline: string;
  /** Đã sửa bảng dịch vụ bằng tay: đổi người mua không tính lại số lượt nữa. */
  touched: boolean;
}
export function emptySession(buyer?: MaternityPackBuyer): PackSession {
  const form = emptySaleForm(buyer ? toPackPatient(buyer) : null);
  return { form, pack: null, baseline: saleSnapshot(form), touched: false };
}
export function sessionFromDetail(pack: MaternityPackDetail, templates: readonly MaternityPackTemplate[], services: readonly MaternityService[]): PackSession {
  const form = formFromDetail(pack, templates.find((t) => t.id === pack.templateId), services);
  return { form, pack, baseline: saleSnapshot(form), touched: true };
}
export const isSessionDirty = (s: PackSession): boolean => saleSnapshot(s.form) !== s.baseline;

export function quoteFromForm(form: SaleForm, template: MaternityPackTemplate, buyer: MaternityPackBuyer, episode: MaternityPackEpisode | null, packNo: string | null, staffName: string): QuoteSheet {
  const rows = mergeServiceRows(selectedRows(form.rows).map((r) => ({ kind: r.kind, ref: r.ref, name: r.name, listPrice: r.listPrice, ...toItemInput(r) })));
  return { packNo, packName: template.name, rows, staffName, buyer, episode, price: priceOfForm(form, template) };
}
/** Báo giá của gói đã lưu; chỉ in được ở chi nhánh bán nên các số tiền luôn có. */
export function quoteFromDetail(p: MaternityPackDetail): QuoteSheet {
  const price = { subtotal: p.subtotalAmount ?? 0, basePrice: p.basePriceAmount ?? 0, discountPercent: p.pricingMode === 'FIXED' ? 0 : p.discountPercent, fixed: p.pricingMode === 'FIXED' && !p.isCustomized, extraPercent: p.extraDiscountPercent, extraDiscountAmount: p.extraDiscountAmount ?? 0, total: p.totalAmount ?? 0 };
  return { packNo: p.packNo, packName: p.name, rows: mergeServiceRows(p.items), staffName: p.sellerName, buyer: p.buyer, episode: p.episode, price };
}
