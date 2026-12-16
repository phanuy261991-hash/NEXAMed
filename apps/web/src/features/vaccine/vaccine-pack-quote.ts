import type { VaccinePackCatalogVaccine, VaccinePackDetail, VaccinePackProduct, VaccinePackTemplate } from '@nexamed/shared';
import type { ProductNameLookup } from './useProductNameLookup';
import { findProduct, packRows, type SaleForm, type SalePrice } from './vaccine-pack-sale-form';
import type { QuoteData, QuoteRow } from './VaccinePackQuotePrintView';

/** Phần chung của hai cách dựng bản in L. */
interface QuoteBuyer {
  buyerName: string;
  patientCode: string | null;
  dob: string;
  gender: QuoteData['gender'];
  weightText: string | null;
}

function productParts(product: Pick<VaccinePackProduct, 'name' | 'manufacturerCode' | 'countryOfOrigin'> | null | undefined, names: ProductNameLookup) {
  return {
    productName: product?.name ?? '',
    manufacturer: product?.manufacturerCode ? names.manufacturerName(product.manufacturerCode) : '',
    country: product?.countryOfOrigin ? names.countryName(product.countryOfOrigin) : '',
  };
}

function discountLabel(pricingMode: VaccinePackDetail['pricingMode'], discountPercent: number, discountAmount: number): string | null {
  if (pricingMode === 'FIXED') return discountAmount === 0 ? null : 'Giá cố định của gói';
  return discountPercent > 0 ? `Chiết khấu ${discountPercent}%` : null;
}

/** Bản in từ form đang tư vấn (chưa lưu hoặc đang sửa) — số liệu là bản xem trước, giống hệt màn hình. */
export function quoteFromForm(args: {
  form: SaleForm;
  buyer: QuoteBuyer;
  template: VaccinePackTemplate;
  price: SalePrice;
  plannedDates: ReadonlyMap<string, string>;
  vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>;
  productNames: ProductNameLookup;
  packNo: string | null;
  sellerName: string;
}): QuoteData {
  const rows: QuoteRow[] = packRows(args.form).map((row) => {
    const vaccine = args.vaccineById.get(row.vaccineId);
    const product = findProduct(vaccine, row.drugId);
    return {
      vaccineName: vaccine?.name ?? '',
      ...productParts(product, args.productNames),
      doseLabel: `${row.doseNo}/${vaccine?.doses.length ?? row.doseNo}`,
      plannedDate: args.plannedDates.get(row.key) ?? null,
      unitPrice: product?.unitPrice ?? null,
    };
  });
  return {
    packNo: args.packNo,
    ...args.buyer,
    packName: args.template.name,
    isCustomized: args.price.isCustomized,
    sellerName: args.sellerName,
    rows,
    subtotal: args.price.subtotal,
    discountLabel: discountLabel(args.price.pricingMode, args.price.discountPercent, args.price.templateDiscountAmount),
    discountAmount: args.price.templateDiscountAmount,
    extraPercent: args.price.extraPercent,
    extraAmount: args.price.extraDiscountAmount,
    total: args.price.total,
    validityMonths: args.template.validityMonths,
    paid: null,
    hideAmounts: false,
  };
}

/**
 * Bản in lại một gói đã lưu (tab "Gói chờ thanh toán" / "Gói đã bán hôm nay", hồ sơ bệnh nhân) — số liệu đúng như máy chủ đã chốt. Gói đã thu thêm hoá đơn, ngày thu, hạn dùng;
 * `hideAmounts` khi người in không được gán chi nhánh của gói (máy chủ đã che tiền).
 */
export function quoteFromDetail(detail: VaccinePackDetail, productNames: ProductNameLookup, weightText: string | null, hideAmounts = false): QuoteData {
  return {
    packNo: detail.packNo,
    buyerName: detail.buyer.fullName,
    patientCode: detail.buyer.patientCode,
    dob: detail.buyer.dob,
    gender: detail.buyer.gender,
    weightText,
    packName: detail.name,
    isCustomized: detail.isCustomized,
    sellerName: detail.sellerName,
    rows: detail.items.map((i) => ({
      vaccineName: i.vaccineName,
      ...productParts(i.product, productNames),
      doseLabel: `${i.doseNo}/${i.doseCount}`,
      plannedDate: i.plannedDate,
      unitPrice: i.unitPrice,
    })),
    subtotal: detail.subtotalAmount,
    discountLabel: discountLabel(detail.pricingMode, detail.discountPercent, detail.subtotalAmount - detail.basePriceAmount),
    discountAmount: detail.subtotalAmount - detail.basePriceAmount,
    extraPercent: detail.extraDiscountPercent,
    extraAmount: detail.extraDiscountAmount,
    total: detail.totalAmount,
    validityMonths: detail.validityMonths,
    paid: detail.paidAt ? { invoiceNo: detail.invoiceNo, paidAt: detail.paidAt, expiresOn: detail.expiresOn } : null,
    hideAmounts,
  };
}
