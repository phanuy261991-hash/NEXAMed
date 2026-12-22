import type { VaccineEstimateDetail, VaccineEstimateStatus, VaccinePlanPeriod, VaccinePlanRow, VaccinePlanSliceDto } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';

/** Phần THUẦN của "Kế hoạch vắc-xin" (docs/DECISIONS.md #345): tab, bộ điều khiển kỳ, gom đơn đặt hàng. Web không import giá trị từ `@nexamed/shared`. */
export const VACCINE_PLAN_TABS = [
  { id: 'need', label: 'Nhu cầu và đặt hàng' },
  { id: 'estimates', label: 'Bảng dự toán' },
] as const;
export type VaccinePlanTabId = (typeof VACCINE_PLAN_TABS)[number]['id'];
export const VACCINE_PLAN_PATH = '/vaccination/plan';
export const ESTIMATES_TAB_PATH = `${VACCINE_PLAN_PATH}?tab=estimates`;

export const PERIOD_OPTIONS: ReadonlyArray<{ id: VaccinePlanPeriod; label: string }> = [
  { id: '1M', label: '1 tháng' },
  { id: '3M', label: '3 tháng' },
  { id: '6M', label: '6 tháng' },
  { id: 'CUSTOM', label: 'Tuỳ chọn' },
];
export type SingleMode = 'AVERAGE' | 'NONE';
export const SINGLE_OPTIONS: ReadonlyArray<{ id: SingleMode; label: string }> = [
  { id: 'AVERAGE', label: 'Theo 90 ngày qua' },
  { id: 'NONE', label: 'Không tính' },
];

export type NeedStatus = 'ALL' | 'NEED' | 'ENOUGH';
export const NEED_STATUS_OPTIONS: Array<{ value: NeedStatus; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'NEED', label: 'Cần đặt' },
  { value: 'ENOUGH', label: 'Đủ' },
];

/** Khớp `VACCINE_PLAN_MAX_DAYS` ở `@nexamed/core`. */
export const MAX_PERIOD_DAYS = 366;

export interface PlanParams {
  period: VaccinePlanPeriod;
  to?: string;
  single: SingleMode;
  reserve: number;
}
export interface PlanControls {
  period: VaccinePlanPeriod;
  to: string;
  single: SingleMode;
  /** Chữ đang gõ trong ô "Dự phòng". */
  reserve: string;
}
export const DEFAULT_CONTROLS: PlanControls = { period: '3M', to: '', single: 'AVERAGE', reserve: '10' };

const dayNumber = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/** Đổi bộ điều khiển thành tham số gửi máy chủ, hoặc câu báo lỗi khi chưa nhập đúng. */
export function toPlanParams(c: PlanControls, today: string): { params: PlanParams; error: null } | { params: null; error: string } {
  const reserve = Number(c.reserve);
  if (c.reserve.trim() === '' || !Number.isInteger(reserve) || reserve < 0 || reserve > 100) return { params: null, error: 'Nhập dự phòng từ 0 đến 100%.' };
  if (c.period !== 'CUSTOM') return { params: { period: c.period, single: c.single, reserve }, error: null };
  if (!c.to) return { params: null, error: 'Chọn ngày kết thúc của kỳ.' };
  if (c.to < today) return { params: null, error: 'Ngày kết thúc phải từ hôm nay trở đi.' };
  if (dayNumber(c.to) - dayNumber(today) + 1 > MAX_PERIOD_DAYS) return { params: null, error: `Chỉ tính được tối đa ${MAX_PERIOD_DAYS} ngày một lần.` };
  return { params: { period: 'CUSTOM', to: c.to, single: c.single, reserve }, error: null };
}

export const shortDate = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const sliceLabel = (s: VaccinePlanSliceDto): string => `${shortDate(s.from)} – ${shortDate(s.to)}`;
export const rangeLabel = (from: string, to: string): string => `${formatDobDisplay(from)} – ${formatDobDisplay(to)}`;
/** Tên chi nhánh kèm chữ "Chi nhánh", không lặp khi tên đã có sẵn. */
export const branchLabel = (name: string): string => (/^chi nhánh/i.test(name) ? name : `Chi nhánh ${name}`);
export const runOutLabel = (date: string | null, today: string): string => (date === null ? '–' : date <= today ? 'Hôm nay' : formatDobDisplay(date));

export const needBadge = (order: number): { label: string; tone: StatusBadgeTone } => (order > 0 ? { label: 'Cần đặt', tone: 'danger' } : { label: 'Đủ', tone: 'success' });
export const ESTIMATE_STATUS: Record<VaccineEstimateStatus, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  ORDERED: { label: 'Đã đặt hàng', tone: 'success' },
};

export function sumBy<T>(items: readonly T[], pick: (item: T) => number): number {
  return items.reduce((s, i) => s + pick(i), 0);
}

// ---- Tạo đơn đặt hàng ----

export interface OrderSourceLine {
  drugId: string;
  drugName: string;
  vaccineName: string;
  need: number;
  unitCost: number | null;
  supplierId: string | null;
}
export interface OrderDraftLine extends Omit<OrderSourceLine, 'unitCost' | 'supplierId'> {
  quantity: string;
  unitCost: number | undefined;
}
export interface OrderDraft {
  key: string;
  supplierId: string;
  warehouseId: string;
  expectedDate: string;
  lines: OrderDraftLine[];
}

export const orderLinesFromPlan = (rows: readonly VaccinePlanRow[]): OrderSourceLine[] => rows.map((r) => ({ drugId: r.drugId, drugName: r.drugName, vaccineName: r.vaccineName, need: r.order, unitCost: r.unitCost, supplierId: r.supplierId }));
export const orderLinesFromEstimate = (e: VaccineEstimateDetail): OrderSourceLine[] =>
  e.lines.filter((l) => l.orderQuantity > 0).map((l) => ({ drugId: l.drugId, drugName: l.drugName, vaccineName: l.vaccineName, need: l.orderQuantity, unitCost: l.unitCost, supplierId: l.supplierId }));

/** Mỗi nhà cung cấp gần nhất một đơn; vắc-xin chưa từng mua gom vào đơn cuối để người dùng chọn nhà cung cấp. */
export function groupOrders(lines: readonly OrderSourceLine[], activeSupplierIds: ReadonlySet<string>, warehouseId: string): OrderDraft[] {
  const groups = new Map<string, OrderDraftLine[]>();
  for (const { unitCost, supplierId, ...line } of lines) {
    const key = supplierId && activeSupplierIds.has(supplierId) ? supplierId : '';
    groups.set(key, [...(groups.get(key) ?? []), { ...line, quantity: line.need > 0 ? String(line.need) : '', unitCost: unitCost ?? undefined }]);
  }
  return [...groups.entries()].sort(([a], [b]) => Number(a === '') - Number(b === '')).map(([supplierId, l]) => ({ key: supplierId || 'none', supplierId, warehouseId, expectedDate: '', lines: l }));
}

export const isWholeNumber = (v: string, min: number): boolean => /^\d{1,7}$/.test(v.trim()) && Number(v) >= min && Number(v) <= 1_000_000;
export const lineAmount = (l: OrderDraftLine): number => (isWholeNumber(l.quantity, 1) ? Number(l.quantity) * (l.unitCost ?? 0) : 0);
export const orderAmount = (o: OrderDraft): number => sumBy(o.lines, lineAmount);
export const orderDoses = (o: OrderDraft): number => sumBy(o.lines, (l) => (isWholeNumber(l.quantity, 1) ? Number(l.quantity) : 0));

export function validateOrders(orders: readonly OrderDraft[], today: string): string | null {
  for (const [i, o] of orders.entries()) {
    const label = `Đơn ${i + 1}`;
    if (!o.supplierId) return `${label}: chọn nhà cung cấp.`;
    if (!o.warehouseId) return `${label}: chọn kho nhận.`;
    if (o.expectedDate && o.expectedDate < today) return `${label}: ngày giao dự kiến phải từ hôm nay trở đi.`;
    const bad = o.lines.find((l) => !isWholeNumber(l.quantity, 1));
    if (bad) return `${label}: nhập số đặt của ${bad.vaccineName}.`;
  }
  return null;
}
