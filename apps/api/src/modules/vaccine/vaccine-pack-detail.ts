import { addDaysToDateString, getVietnamDateString } from '@nexamed/core';
import {
  type PatientGender,
  type PatientVaccinePack,
  type VaccinePackBuyerInfo,
  type VaccinePackDetail,
  type VaccinePackPricingMode,
  type VaccinePackStatus,
} from '@nexamed/shared';
import type { VaccinePackChangeRow, VaccinePackSaleRow } from './vaccine-pack.repository';

/** Cột DATE ↔ `YYYY-MM-DD` (Prisma đọc/ghi DATE dưới dạng nửa đêm UTC). */
export const toDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
export const fromDateOnly = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

type PatientRow = NonNullable<VaccinePackSaleRow['patient']>;

/** Người mua: hồ sơ (nếu đã có) hoặc 5 ô khách mới còn ở nháp. */
export function buyerOf(
  row: { patient: PatientRow | null } & Pick<VaccinePackSaleRow, 'buyerFullName' | 'buyerDob' | 'buyerGender' | 'buyerGuardianName' | 'buyerPhone'>,
): Omit<VaccinePackBuyerInfo, 'latestWeightGram'> {
  if (row.patient) {
    return {
      patientId: row.patient.id,
      patientCode: row.patient.patientCode,
      fullName: row.patient.fullName,
      dob: toDateOnly(row.patient.dob),
      gender: row.patient.gender as PatientGender,
      phone: row.patient.phone,
      guardianName: row.patient.relativeFullName,
    };
  }
  return {
    patientId: null,
    patientCode: null,
    fullName: row.buyerFullName ?? '',
    dob: row.buyerDob ? toDateOnly(row.buyerDob) : '',
    gender: (row.buyerGender ?? 'other') as PatientGender,
    phone: row.buyerPhone,
    guardianName: row.buyerGuardianName,
  };
}

/** Ngày tự huỷ = ngày (giờ Việt Nam) của mốc + số ngày giữ đang cấu hình; job tự huỷ chạy từ 0 giờ ngày đó (#341 mục 6). */
export function holdUntil(base: Date, holdDays: number): string {
  return addDaysToDateString(getVietnamDateString(base), holdDays)!;
}

/** Ngày tự huỷ của gói (nháp: tính từ lần lưu cuối; chờ thu: từ lúc chốt). */
export function autoCancelOnOf(row: { status: string; updatedAt: Date; confirmedAt: Date | null }, holdDays: number): string | null {
  const base = row.status === 'DRAFT' ? row.updatedAt : row.status === 'PENDING_PAYMENT' ? row.confirmedAt : null;
  return base ? holdUntil(base, holdDays) : null;
}

export function invoiceOf(row: { invoiceLines: { invoice: { id: string; invoiceNo: string; status: string } }[] }): { invoiceId: string | null; invoiceNo: string | null } {
  const invoice = row.invoiceLines[0]?.invoice;
  return { invoiceId: invoice?.id ?? null, invoiceNo: invoice?.invoiceNo ?? null };
}

/** Số mũi trong lịch của từng vắc-xin (để hiện "2/3") từ luật mũi. */
export function doseCountsOf(rules: readonly { vaccineId: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const rule of rules) counts.set(rule.vaccineId, (counts.get(rule.vaccineId) ?? 0) + 1);
  return counts;
}

/**
 * Gói ở tab "Gói tiêm đã mua" (mục 5b + 5c): chi tiết + lần đổi sản phẩm chờ thu thêm / đã áp của từng mũi + tiền thu thêm.
 * Người xem không được gán chi nhánh bán thì che tiền (số tiền = 0, đơn giá/hoá đơn = null, cờ `amountHidden`).
 */
export function toPatientVaccinePack(
  row: VaccinePackSaleRow,
  ctx: Parameters<typeof toVaccinePackDetail>[1],
  changes: readonly VaccinePackChangeRow[],
  amountHidden: boolean,
): PatientVaccinePack {
  const detail = toVaccinePackDetail(row, ctx);
  const own = changes.filter((c) => c.packId === row.id);
  const money = (v: bigint) => (amountHidden ? null : Number(v));
  const sumPositive = (statuses: readonly string[]) =>
    amountHidden ? 0 : own.filter((c) => statuses.includes(c.status) && c.diffAmount > 0n).reduce((sum, c) => sum + Number(c.diffAmount), 0);
  const items = detail.items.map((item) => {
    const pending = own.find((c) => c.itemId === item.id && c.status === 'PENDING_PAYMENT');
    const applied = own.filter((c) => c.itemId === item.id && c.appliedAt !== null && (c.status === 'APPLIED' || c.status === 'REFUNDED')).at(-1);
    const invoice = pending?.invoiceLines[0]?.invoice;
    return {
      ...(amountHidden ? { ...item, unitPrice: null, product: item.product ? { ...item.product, unitPrice: null } : null } : item),
      pendingChange: pending
        ? {
            toProduct: {
              drugId: pending.toDrug.id,
              name: pending.toDrug.name,
              manufacturerCode: pending.toDrug.manufacturerCode,
              countryOfOrigin: pending.toDrug.countryOfOrigin,
              isActive: pending.toDrug.isActive,
              unitPrice: money(pending.toUnitPrice),
            },
            diffAmount: money(pending.diffAmount),
            invoiceId: amountHidden ? null : (invoice?.id ?? null),
            invoiceNo: amountHidden ? null : (invoice?.invoiceNo ?? null),
            autoCancelOn: holdUntil(pending.createdAt, ctx.holdDays),
          }
        : null,
      lastChange: applied ? { fromProductName: applied.fromDrug.name, changedAt: applied.appliedAt!.toISOString() } : null,
      appointmentScheduled: row.items.find((i) => i.id === item.id)?.appointment?.status === 'SCHEDULED',
    };
  });
  const base = { ...detail, items, branchId: row.branchId, amountHidden, topUpPendingAmount: sumPositive(['PENDING_PAYMENT']), topUpPaidAmount: sumPositive(['APPLIED', 'REFUNDED']) };
  if (!amountHidden) return base;
  return { ...base, subtotalAmount: 0, basePriceAmount: 0, extraDiscountAmount: 0, totalAmount: 0, invoiceId: null, invoiceNo: null };
}

/** Gói đã bán → chi tiết trả về giao diện (màn Bán gói tiêm và tab "Gói tiêm đã mua"). */
export function toVaccinePackDetail(
  row: VaccinePackSaleRow,
  ctx: { doseCounts: ReadonlyMap<string, number>; sellerName: string; latestWeightGram: number | null; holdDays: number },
): VaccinePackDetail {
  return {
    id: row.id,
    packNo: row.packNo,
    status: row.status as VaccinePackStatus,
    branchName: row.branch.name,
    buyer: { ...buyerOf(row), latestWeightGram: ctx.latestWeightGram },
    templateId: row.templateId,
    name: row.name,
    isCustomized: row.isCustomized,
    pricingMode: row.pricingMode as VaccinePackPricingMode,
    discountPercent: row.discountPercent,
    maxExtraDiscountPercent: row.maxExtraDiscountPercent,
    extraDiscountPercent: row.extraDiscountPercent,
    subtotalAmount: Number(row.subtotalAmount),
    basePriceAmount: Number(row.basePriceAmount),
    extraDiscountAmount: Number(row.extraDiscountAmount),
    totalAmount: Number(row.totalAmount),
    validityMonths: row.validityMonths,
    sellerName: ctx.sellerName,
    savedAt: row.updatedAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
    expiresOn: row.expiresOn ? toDateOnly(row.expiresOn) : null,
    autoCancelOn: autoCancelOnOf(row, ctx.holdDays),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    ...invoiceOf(row),
    items: row.items.map((item) => ({
      id: item.id,
      vaccineId: item.vaccineId,
      vaccineName: item.vaccine.name,
      doseNo: item.doseNo,
      doseCount: ctx.doseCounts.get(item.vaccineId) ?? 0,
      drugId: item.drugId,
      product: item.drug
        ? { drugId: item.drug.id, name: item.drug.name, manufacturerCode: item.drug.manufacturerCode, countryOfOrigin: item.drug.countryOfOrigin, isActive: item.drug.isActive, unitPrice: item.unitPrice === null ? null : Number(item.unitPrice) }
        : null,
      unitPrice: item.unitPrice === null ? null : Number(item.unitPrice),
      fromTemplate: item.fromTemplate,
      differsFromTemplate: !item.fromTemplate || (item.templateDrugId !== null && item.drugId !== item.templateDrugId),
      plannedDate: item.plannedDate ? toDateOnly(item.plannedDate) : null,
      plannedDateIsManual: item.plannedDateIsManual,
    })),
    version: row.version,
  };
}
