import type { ParaclinicalResultForm, ParaclinicalResultSection, SaveParaclinicalResultRequest, UltrasoundContext } from '@nexamed/shared';
import { findFetalSexWords, freeTextsOf, isObstetricKind, type UltrasoundMeasurements } from '../ultrasound/ultrasound-model';
import { EMPTY_SCREENING, toScreeningResult, type ScreeningDraft } from '../gyn-care/gyn-care-view';
import { measurementsOf, reportTexts, scanDraft, scanErrors, type ReportDraft } from '../ultrasound/ultrasound-form';

/** Bản đang nhập của một dịch vụ ở màn Nhập kết quả. */
export interface SectionDraft extends ReportDraft {
  values: Record<string, { valueText: string; note: string }>;
  /** Người duyệt đã xác nhận ảnh và tệp không ghi giới tính thai. */
  confirmed: boolean;
  /** Phân loại tầm soát cổ tử cung (#368); chỉ dùng khi dịch vụ có khai. */
  screening: ScreeningDraft;
}

export function initDraft(s: ParaclinicalResultSection): SectionDraft {
  return {
    values: Object.fromEntries(s.indicators.map((i) => [i.indicatorId, { valueText: i.valueText ?? '', note: i.note ?? '' }])),
    templateId: '',
    scan: s.measurements ? scanDraft(s.measurements) : null,
    description: s.descriptionText ?? '',
    descriptionSource: null,
    conclusion: s.conclusionText ?? '',
    conclusionSource: null,
    confirmed: s.noFetalSexConfirmed,
    screening: s.screening ? { outcome: s.screening.outcome, hpvTypes: s.screening.hpvTypes } : EMPTY_SCREENING,
  };
}
export const initDrafts = (form: ParaclinicalResultForm): Record<string, SectionDraft> => Object.fromEntries(form.sections.map((s) => [s.itemId, initDraft(s)]));

/** Chưa có gì được nhập: được tự dùng mẫu mặc định. */
export const isBlankSection = (s: ParaclinicalResultSection): boolean => s.measurements === null && !s.descriptionText && !s.conclusionText;

const dueDateOf = (ultrasound: UltrasoundContext | null): string | null => ultrasound?.pregnancy?.dueDate ?? null;
export const draftMeasurements = (s: ParaclinicalResultSection, d: SectionDraft, on: string): UltrasoundMeasurements | null => (d.scan ? measurementsOf(d.scan, { dueDate: dueDateOf(s.ultrasound), on }) : null);

export const isFetalDraft = (s: ParaclinicalResultSection, d: SectionDraft): boolean => (d.scan ? isObstetricKind(d.scan.kind) : s.isFetal);
export const hasFiles = (s: ParaclinicalResultSection): boolean => s.images.length + (s.dicomFiles?.length ?? 0) > 0;
export const hasScanErrors = (d: SectionDraft): boolean => d.scan !== null && Object.keys(scanErrors(d.scan)).length > 0;

export const missingScreening = (s: ParaclinicalResultSection, d: SectionDraft): boolean => s.screeningKind !== null && d.screening.outcome === '';

export function toSaveSection(s: ParaclinicalResultSection, d: SectionDraft, on: string) {
  const measurements = draftMeasurements(s, d, on);
  const texts = reportTexts(d, measurements);
  return {
    itemId: s.itemId,
    values: s.indicators.map((i) => ({ indicatorId: i.indicatorId, valueText: d.values[i.indicatorId]!.valueText.trim() || null, note: d.values[i.indicatorId]!.note.trim() || null })),
    descriptionText: texts.description.trim() || null,
    conclusionText: texts.conclusion.trim() || null,
    measurements,
    noFetalSexConfirmed: d.confirmed,
    ...(s.screeningKind ? { screening: toScreeningResult(s.screeningKind, d.screening) } : {}),
  } satisfies SaveParaclinicalResultRequest['sections'][number];
}

/** Các mục có chữ chỉ giới tính thai; kết quả không nói về thai thì rỗng. */
export function fetalSexFields(s: ParaclinicalResultSection, d: SectionDraft, on: string): string[] {
  if (!isFetalDraft(s, d)) return [];
  const saved = toSaveSection(s, d, on);
  const texts: [string, string | null][] = [
    ['Mô tả', saved.descriptionText],
    ['Kết luận', saved.conclusionText],
    ...freeTextsOf(saved.measurements).map((t): [string, string] => ['Ghi chú', t]),
    ...s.indicators.flatMap((i): [string, string][] => [d.values[i.indicatorId]!.valueText, d.values[i.indicatorId]!.note].map((t) => [i.name, t])),
  ];
  return [...new Set(texts.filter(([, t]) => findFetalSexWords(t).length > 0).map(([label]) => label))];
}
