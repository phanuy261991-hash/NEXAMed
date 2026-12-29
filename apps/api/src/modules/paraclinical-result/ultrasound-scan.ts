import type { ParaclinicalResultValue, Prisma } from '@prisma/client';
import { fetalSexFields, getVietnamDateString, isFetalResult } from '@nexamed/core';
import {
  cleanMeasurements,
  freeTextsOf,
  gestationalDaysOn,
  hasMeasurements,
  hasTokens,
  isObstetricKind,
  ULTRASOUND_KINDS,
  type DatingMethod,
  type UltrasoundContext,
  type UltrasoundKind,
  type UltrasoundMeasurements,
  type UltrasoundPrevious,
} from '@nexamed/shared';
import type { EnrichedItem } from './paraclinical-item.helpers';

/** Hàm thuần của siêu âm sản phụ khoa phía máy chủ (gói Sản phụ khoa S4, docs/DECISIONS.md #363). */
export const OBSTETRIC_KINDS: UltrasoundKind[] = ULTRASOUND_KINDS.filter(isObstetricKind);
/** Số lần theo dõi nang noãn gửi kèm màn nhập. */
export const MAX_FOLLICLE_SCANS = 20;
const MAX_GESTATIONAL_DAYS = 330;

const toDate = (value: Date): string => value.toISOString().slice(0, 10);

export const pregnancyOf = (item: EnrichedItem) => {
  const episode = item.row.order.encounter.careEpisode;
  return episode?.kind === 'PREGNANCY' ? episode : null;
};

/** Số đo đọc từ DB; đã kiểm bằng `ultrasoundMeasurementsSchema` lúc ghi. */
export const storedMeasurements = (raw: Prisma.JsonValue | null | undefined): UltrasoundMeasurements | null => (raw ? (raw as unknown as UltrasoundMeasurements) : null);

/** Tuổi thai ở một ngày; ngoài khoảng hợp lý (nhập nhầm ngày dự sinh) thì `null`. */
export function gestationalDaysAt(dueDate: string | null, on: string): number | null {
  if (dueDate === null) return null;
  const days = gestationalDaysOn(dueDate, on);
  return days >= 0 && days <= MAX_GESTATIONAL_DAYS ? days : null;
}

/** Bản số đo để lưu: bỏ ô thừa, tính lại cân nặng ước tính, chụp ngày dự sinh và tuổi thai từ hồ sơ thai kỳ (không tin số máy khách gửi). */
export function snapshotMeasurements(input: UltrasoundMeasurements, item: EnrichedItem, resultedAt: Date): UltrasoundMeasurements {
  const due = pregnancyOf(item)?.dueDate;
  const dueDate = due ? toDate(due) : null;
  return cleanMeasurements({ ...input, dueDate, gestationalDays: gestationalDaysAt(dueDate, getVietnamDateString(resultedAt)) });
}

export function isFetalItem(item: EnrichedItem, measureKind: string | null | undefined, templateKinds: readonly UltrasoundKind[]): boolean {
  return isFetalResult({ measureKind: (measureKind ?? null) as UltrasoundKind | null, templateKinds, inPregnancy: pregnancyOf(item) !== null, serviceName: item.row.technicalService?.name ?? item.row.name });
}

export interface ResultTexts {
  descriptionText?: string | null;
  conclusionText?: string | null;
  measurements?: UltrasoundMeasurements | null;
  values?: readonly Pick<ParaclinicalResultValue, 'indicatorName' | 'valueText' | 'note'>[];
}
/** Tên các mục có chữ chỉ giới tính thai trong một kết quả. */
export const fetalSexFieldsOf = (r: ResultTexts): string[] =>
  fetalSexFields([
    { label: 'Mô tả', text: r.descriptionText },
    { label: 'Kết luận', text: r.conclusionText },
    ...freeTextsOf(r.measurements ?? null).map((text) => ({ label: 'Ghi chú', text })),
    ...(r.values ?? []).flatMap((v) => [v.valueText, v.note].map((text) => ({ label: v.indicatorName, text }))),
  ]);

/** Lỗi riêng của kết quả có ô số lúc gửi duyệt hoặc duyệt. */
export function measurementProblems(serviceName: string, m: UltrasoundMeasurements, texts: ResultTexts): string[] {
  const problems: string[] = [];
  if (!hasMeasurements(m)) problems.push(`"${serviceName}": chưa nhập số đo nào.`);
  if (m.kind === 'FOLLICLE' && m.cycleStartOn === null) problems.push(`"${serviceName}": chưa nhập ngày đầu kinh.`);
  if (hasTokens(texts.descriptionText)) problems.push(`"${serviceName}": mô tả còn ô chưa điền.`);
  if (hasTokens(texts.conclusionText)) problems.push(`"${serviceName}": kết luận còn ô chưa điền.`);
  return problems;
}

export interface ScanRow {
  clinicalOrderItemId: string;
  resultedAt: Date | null;
  signedAt: Date | null;
  measurements: Prisma.JsonValue;
}
export const scanDate = (r: Pick<ScanRow, 'resultedAt' | 'signedAt'>): string => getVietnamDateString(r.resultedAt ?? r.signedAt!);
const toPrevious = (r: ScanRow): UltrasoundPrevious => ({ itemId: r.clinicalOrderItemId, on: scanDate(r), measurements: storedMeasurements(r.measurements)! });

/** `scans`, `follicles`: đã duyệt, mới nhất trước, không gồm chính kết quả đang mở. */
export function toUltrasoundContext(item: EnrichedItem, scans: readonly ScanRow[], follicles: readonly ScanRow[]): UltrasoundContext {
  const episode = pregnancyOf(item);
  return {
    pregnancy: episode && {
      careEpisodeId: episode.id,
      dueDate: episode.dueDate && toDate(episode.dueDate),
      datingMethod: episode.datingMethod as DatingMethod,
      fetusCount: episode.fetusCount,
      fetusNames: episode.fetusNames,
      isClosed: episode.closedOn !== null,
    },
    previous: scans[0] ? toPrevious(scans[0]) : null,
    follicleScans: follicles.map(toPrevious),
  };
}
