import { computeDelta } from './dashboard-math';
import { roundPercent } from './operations-report-math';
import { evaluateVaccinationRefund, type VaccinationRefundCandidate } from '../vaccine/vaccination-refund';

/**
 * Công thức THUẦN của trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344). `packages/core` không import `@nexamed/shared` nên kiểu khai lại cục bộ.
 */
export type VaccinationDoseKind = 'PACK' | 'SINGLE';

export const VACCINATION_AGE_GROUPS = ['UNDER_2M', 'M2_TO_12M', 'M12_TO_24M', 'Y2_TO_5Y', 'Y6_TO_17Y', 'FROM_18Y'] as const;
export type VaccinationAgeGroupCode = (typeof VACCINATION_AGE_GROUPS)[number];

/** Số mũi đã gom theo (vắc-xin, thứ tự mũi, hình thức, chi nhánh). */
export interface VaccinationDoseCount {
  vaccineId: string;
  vaccineName: string;
  doseNo: number;
  kind: VaccinationDoseKind;
  branchId: string;
  count: number;
}

interface Split {
  pack: number;
  single: number;
  total: number;
}
const emptySplit = (): Split => ({ pack: 0, single: 0, total: 0 });
function addSplit(target: Split, kind: VaccinationDoseKind, n: number): void {
  if (kind === 'PACK') target.pack += n;
  else target.single += n;
  target.total += n;
}

export interface VaccinationVaccineRow extends Split {
  vaccineId: string;
  vaccineName: string;
  dose1: number;
  dose2: number;
  dose3: number;
  dose4Plus: number;
}

/** Bảng "Theo vắc-xin và mũi": nhiều mũi nhất trước, bằng nhau thì theo tên. */
export function summarizeDosesByVaccine(rows: readonly VaccinationDoseCount[]): VaccinationVaccineRow[] {
  const acc = new Map<string, VaccinationVaccineRow>();
  for (const r of rows) {
    const v = acc.get(r.vaccineId) ?? { vaccineId: r.vaccineId, vaccineName: r.vaccineName, dose1: 0, dose2: 0, dose3: 0, dose4Plus: 0, ...emptySplit() };
    v[r.doseNo <= 1 ? 'dose1' : r.doseNo === 2 ? 'dose2' : r.doseNo === 3 ? 'dose3' : 'dose4Plus'] += r.count;
    addSplit(v, r.kind, r.count);
    acc.set(r.vaccineId, v);
  }
  return [...acc.values()].sort((a, b) => b.total - a.total || a.vaccineName.localeCompare(b.vaccineName, 'vi'));
}

/** Bảng "Theo chi nhánh": mọi chi nhánh trong phạm vi (kể cả chưa tiêm mũi nào), đúng thứ tự `branchIds`. */
export function summarizeDosesByBranch(rows: readonly VaccinationDoseCount[], branchIds: readonly string[]): (Split & { branchId: string })[] {
  const acc = new Map(branchIds.map((branchId) => [branchId, { branchId, ...emptySplit() }]));
  for (const r of rows) {
    const b = acc.get(r.branchId);
    if (b) addSplit(b, r.kind, r.count);
  }
  return [...acc.values()];
}

export function summarizeDoseTotals(rows: readonly VaccinationDoseCount[], patients: number, previousTotal: number) {
  const t = emptySplit();
  for (const r of rows) addSplit(t, r.kind, r.count);
  return {
    ...t,
    patients,
    previousTotal,
    changePercent: computeDelta(t.total, previousTotal).percent,
    packPercent: roundPercent(t.pack, t.total),
    singlePercent: roundPercent(t.single, t.total),
    dosesPerPatient: patients === 0 ? null : Math.round((t.total / patients) * 10) / 10,
  };
}

/** Đủ 6 nhóm tuổi theo thứ tự cố định; nhóm không có ai hiện 0. */
export function completeAgeGroups(rows: readonly { group: string; patients: number; doses: number }[]) {
  const total = rows.reduce((s, r) => s + r.doses, 0);
  return VACCINATION_AGE_GROUPS.map((group) => {
    const r = rows.find((x) => x.group === group);
    return { group, patients: r?.patients ?? 0, doses: r?.doses ?? 0, percent: roundPercent(r?.doses ?? 0, total) };
  });
}

export type NotGivenMoneyState = 'PENDING' | 'REFUNDED' | 'RETURNED_TO_PACK' | 'NOT_COLLECTED';

/**
 * Tiền của một mũi "Không tiêm": mũi trong gói quay về gói; mũi lẻ theo ĐÚNG luật hoàn của Thu ngân (`evaluateVaccinationRefund`, #341 lát 4d) để hai nơi không lệch nhau.
 * `line` = `null` khi mũi lẻ chưa có dòng hoá đơn. Hoá đơn đã hoàn trọn mà không có dòng hoàn chi tiết thì coi như hoàn đủ tiền của dòng.
 */
export function notGivenMoney(kind: VaccinationDoseKind, line: Pick<VaccinationRefundCandidate, 'invoiceStatus' | 'lineNet' | 'refundedAmount'> | null): { state: NotGivenMoneyState; amount: number | null } {
  if (kind === 'PACK') return { state: 'RETURNED_TO_PACK', amount: null };
  if (!line) return { state: 'NOT_COLLECTED', amount: null };
  const verdict = evaluateVaccinationRefund({ ...line, itemStatus: 'NOT_GIVEN' });
  if (verdict.refundable) return { state: 'PENDING', amount: verdict.amount };
  if (line.invoiceStatus === 'REFUNDED' && line.lineNet > 0) return { state: 'REFUNDED', amount: line.refundedAmount > 0 ? line.refundedAmount : line.lineNet };
  if (verdict.reason === 'ALREADY_REFUNDED') return { state: 'REFUNDED', amount: line.refundedAmount };
  return { state: 'NOT_COLLECTED', amount: null };
}
