import type { ContraceptiveSupply, ProcedureColposcopy, ProcedureForm, ProcedureInput, ProcedureView } from '@nexamed/shared';
import { addDays, fromDateTimeDraft, toDateTimeDraft, type DateTimeDraft } from '../abortion-record/abortion-view';
import { contraceptiveExpiresOn } from './contraception-model';
import { IUD_REVIEW_DAYS, TREATMENT_HPV_MONTHS, emptyProcedureInput } from './procedure-model';
import { addMonths } from './screening-model';

/** Bản đang nhập của phiếu thủ thuật: ô chưa chọn là chuỗi rỗng, số giữ nguyên chữ đang gõ. */
export interface ProcedureDraft {
  signed: boolean;
  signedAt: DateTimeDraft;
  startedAt: DateTimeDraft;
  endedAt: DateTimeDraft;
  doctorId: string;
  overrideReason: string;
  indication: string;
  anesthesia: string;
  description: string;
  complication: string;
  complicationNote: string;
  /** `null` = chưa ai sửa, lấy ngày tự tính. */
  followUpOn: string | null;
  specimenSent: boolean;
  specimenCount: string;
  action: string;
  typeCode: string;
  supply: ContraceptiveSupply;
  expiresOn: string | null;
  removeReason: string;
  uterusPosition: string;
  cavityCm: string;
  stringCm: string;
  site: string;
  palpable: boolean;
  colposcopy: Omit<ProcedureColposcopy, 'biopsyCount'> & { biopsyCount: string };
  method: string;
  hpvOn: string | null;
}

const cmText = (mm: number | null): string => (mm === null ? '' : String(mm / 10).replace('.', ','));
/** "2,5" → 25 mm; rỗng → null; sai → NaN. */
export function parseCm(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (t === '') return null;
  return /^\d{1,2}(\.\d)?$/.test(t) ? Math.round(Number(t) * 10) : NaN;
}
const parseCount = (raw: string): number | null => (raw.trim() === '' ? null : /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN);

export function toProcedureDraft(view: Pick<ProcedureView, 'form' | 'record' | 'doctors'>, today: string, userId: string): ProcedureDraft {
  const saved = view.record?.data;
  const v = saved ?? emptyProcedureInput(view.form);
  const blankTime = { date: today, time: '' };
  const { device, colposcopy, treatment } = v;
  return {
    signed: v.consent.signed,
    signedAt: toDateTimeDraft(v.consent.signedAt),
    startedAt: v.startedAt ? toDateTimeDraft(v.startedAt) : blankTime,
    endedAt: v.endedAt ? toDateTimeDraft(v.endedAt) : blankTime,
    doctorId: v.doctorId ?? (saved === undefined && view.doctors.some((d) => d.id === userId) ? userId : ''),
    overrideReason: v.overrideReason,
    indication: v.indication,
    anesthesia: v.anesthesia,
    description: v.description,
    complication: v.complication ?? '',
    complicationNote: v.complicationNote,
    followUpOn: saved ? (v.followUpOn ?? '') : null,
    specimenSent: v.specimen.sent,
    specimenCount: v.specimen.count === null ? '' : String(v.specimen.count),
    action: device?.action ?? '',
    typeCode: device?.typeCode ?? '',
    supply: device?.supply ?? { drugId: null, drugName: '', lotNumber: '', lotExpiresOn: null },
    expiresOn: device?.expiresOn ?? null,
    removeReason: device?.removeReason ?? '',
    uterusPosition: device?.uterusPosition ?? '',
    cavityCm: cmText(device?.cavityMm ?? null),
    stringCm: cmText(device?.stringMm ?? null),
    site: device?.site ?? '',
    palpable: device?.palpable ?? false,
    colposcopy: { adequacy: null, junction: null, zone: null, impression: null, marks: [], biopsy: false, biopsySites: '', curettage: false, ...colposcopy, biopsyCount: colposcopy?.biopsyCount ? String(colposcopy.biopsyCount) : '' },
    method: treatment?.method ?? '',
    hpvOn: saved ? (treatment?.hpvOn ?? '') : null,
  };
}

/** Các ngày tự tính từ ngày làm: hạn thay, khám lại sau đặt vòng, làm lại HPV sau điều trị. Người dùng sửa thì lấy ngày đã sửa. */
export function plannedDates(form: ProcedureForm, d: ProcedureDraft, types: ProcedureView['types']): { expiresOn: string; followUpOn: string; hpvOn: string } {
  const on = d.startedAt.date;
  const type = types.find((t) => t.code === d.typeCode);
  const placed = d.action === 'NEW' || d.action === 'REPLACE';
  return {
    expiresOn: d.expiresOn ?? (type && on ? contraceptiveExpiresOn(type, on) : ''),
    followUpOn: d.followUpOn ?? (form === 'IUD' && placed && on ? addDays(on, IUD_REVIEW_DAYS) : ''),
    hpvOn: d.hpvOn ?? (form === 'CERVICAL_TREATMENT' && on ? addMonths(on, TREATMENT_HPV_MONTHS) : ''),
  };
}

export type NumberField = 'cavityCm' | 'stringCm' | 'specimenCount' | 'biopsyCount';
/** Ô số gõ sai: báo cả khi lưu nháp vì máy chủ không nhận. */
export function numberErrors(d: ProcedureDraft): Partial<Record<NumberField, string>> {
  const out: Partial<Record<NumberField, string>> = {};
  const cavity = parseCm(d.cavityCm);
  const string = parseCm(d.stringCm);
  const outside = (n: number | null, min: number, max: number) => n !== null && (Number.isNaN(n) || n < min || n > max);
  if (outside(cavity, 20, 200)) out.cavityCm = 'Nhập từ 2 đến 20 cm.';
  if (outside(string, 0, 100)) out.stringCm = 'Tối đa 10 cm.';
  if (d.specimenSent && outside(parseCount(d.specimenCount), 1, 20)) out.specimenCount = 'Nhập từ 1 đến 20.';
  if (d.colposcopy.biopsy && outside(parseCount(d.colposcopy.biopsyCount), 1, 20)) out.biopsyCount = 'Nhập từ 1 đến 20.';
  return out;
}

export function toProcedureInput(form: ProcedureForm, d: ProcedureDraft, documentIds: string[], types: ProcedureView['types']): ProcedureInput {
  const dates = plannedDates(form, d, types);
  const base = emptyProcedureInput(form);
  const removing = d.action === 'REMOVE';
  const c = d.colposcopy;
  return {
    consent: { signed: d.signed, signedAt: d.signed ? fromDateTimeDraft(d.signedAt) : null, documentIds },
    startedAt: fromDateTimeDraft(d.startedAt),
    endedAt: fromDateTimeDraft(d.endedAt),
    doctorId: d.doctorId || null,
    overrideReason: d.overrideReason.trim(),
    indication: d.indication.trim(),
    anesthesia: d.anesthesia,
    description: d.description.trim(),
    complication: (d.complication || null) as ProcedureInput['complication'],
    complicationNote: d.complication === 'OTHER' ? d.complicationNote.trim() : '',
    followUpOn: dates.followUpOn || null,
    specimen: { sent: d.specimenSent, count: d.specimenSent ? parseCount(d.specimenCount) : null },
    device: base.device && {
      action: (d.action || null) as NonNullable<ProcedureInput['device']>['action'],
      typeCode: removing ? '' : d.typeCode,
      supply: removing ? base.device.supply : { ...d.supply, drugName: d.supply.drugName.trim(), lotNumber: d.supply.lotNumber.trim() },
      expiresOn: removing ? null : dates.expiresOn || null,
      removeReason: removing ? d.removeReason.trim() : '',
      uterusPosition: form === 'IUD' && !removing ? d.uterusPosition : '',
      cavityMm: form === 'IUD' && !removing ? parseCm(d.cavityCm) : null,
      stringMm: form === 'IUD' && !removing ? parseCm(d.stringCm) : null,
      site: form === 'IMPLANT' && !removing ? d.site : '',
      palpable: form === 'IMPLANT' && !removing && d.palpable,
    },
    colposcopy: base.colposcopy && { ...c, biopsyCount: c.biopsy ? parseCount(c.biopsyCount) : null, biopsySites: c.biopsy ? c.biopsySites.trim() : '' },
    treatment: base.treatment && { method: (d.method || null) as NonNullable<ProcedureInput['treatment']>['method'], hpvOn: dates.hpvOn || null },
  };
}

/** Câu báo viêm cấp ở đầu phiếu. */
export const inflammationText = (source: string): string => (source.startsWith('Chẩn đoán') ? `${source} là viêm cấp, nên điều trị viêm trước.` : `${source} ghi có viêm, nên điều trị viêm trước.`);
export const pregnancyText = (gestation: string, form: ProcedureForm, blocked: boolean): string =>
  `Người bệnh đang có hồ sơ thai kỳ mở${gestation ? `, ${gestation}` : ''}.${blocked ? (form === 'IUD' ? ' Không đặt vòng được.' : ' Không cấy que được.') : ''}`;
