import type { PostpartumBirth, PostpartumExamContent, PostpartumExamResponse, PostpartumVisit } from '@nexamed/shared';
import type { VitalsStripItem } from '../encounter/VitalsStrip';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import {
  BREAST_LABELS,
  CONTRACEPTION_COUNSELING_LABELS,
  EXCRETION_LABELS,
  INFANT_FEEDING_LABELS,
  INVOLUTION_LABELS,
  LOCHIA_LABELS,
  POSTPARTUM_ACTION_LABELS,
  POSTPARTUM_LIMITS,
  WOUND_LABELS,
  formatPostpartumAge,
  postpartumAlerts,
  postpartumInfantText,
  woundName,
  type PostpartumAlert,
} from './postpartum-model';

export type InfoRow = [label: string, value: string];
type Vitals = PostpartumExamResponse['vitals'];

export interface InfantDraft {
  infantId: string;
  name: string;
  weight: string;
  suckling: string;
  cord: string;
  jaundice: string;
}
export interface PostpartumDraft {
  involution: string;
  lochia: string;
  wound: string;
  breast: string;
  excretion: string;
  feeding: string;
  infants: InfantDraft[];
  conclusion: string;
  contraception: string;
  action: string;
  actionNote: string;
}

/** Chỉ bé còn sống; một bé thì "Bé". */
export const livingInfants = (birth: PostpartumBirth) => birth.infants.filter((b) => b.living).map((b) => ({ ...b, name: b.label ?? 'Bé' }));

export function postpartumDraft({ item, birth }: Pick<PostpartumExamResponse, 'item' | 'birth'>): PostpartumDraft {
  return {
    involution: item?.involution ?? '',
    lochia: item?.lochia ?? '',
    wound: item?.wound ?? '',
    breast: item?.breast ?? '',
    excretion: item?.excretion ?? '',
    feeding: item?.feeding ?? '',
    infants: birth
      ? livingInfants(birth).map((b) => {
          const saved = item?.infants.find((x) => x.infantId === b.id);
          return { infantId: b.id, name: b.name, weight: saved?.weightGram == null ? '' : saved.weightGram.toLocaleString('vi-VN'), suckling: saved?.suckling ?? '', cord: saved?.cord ?? '', jaundice: saved?.jaundice ?? '' };
        })
      : [],
    conclusion: item?.conclusion ?? '',
    contraception: item?.contraception ?? '',
    action: item?.action ?? '',
    actionNote: item?.actionNote ?? '',
  };
}

const { min, max } = POSTPARTUM_LIMITS.infantWeightGram;
export function infantWeightError(raw: string): string | undefined {
  const n = parseWhole(raw);
  return n !== null && !(n >= min && n <= max) ? `Từ ${min} đến ${max.toLocaleString('vi-VN')} g.` : undefined;
}

/** Chuỗi rỗng = chưa ghi. */
export function contentFromPostpartumDraft(d: PostpartumDraft): PostpartumExamContent {
  const pick = <T,>(v: string) => (v === '' ? null : v) as T | null;
  return {
    involution: pick(d.involution),
    lochia: pick(d.lochia),
    wound: pick(d.wound),
    breast: pick(d.breast),
    excretion: pick(d.excretion),
    feeding: pick(d.feeding),
    infants: d.infants.map((b) => {
      const weight = parseWhole(b.weight);
      return { infantId: b.infantId, weightGram: weight !== null && Number.isFinite(weight) ? weight : null, suckling: pick(b.suckling), cord: pick(b.cord), jaundice: pick(b.jaundice) };
    }),
    conclusion: d.conclusion.trim(),
    contraception: pick(d.contraception),
    action: pick(d.action),
    actionNote: d.actionNote.trim(),
  };
}

/** Dấu hiệu nguy hiểm tính ngay khi đang nhập, cùng quy tắc với máy chủ. */
export function draftAlerts(data: Pick<PostpartumExamResponse, 'birth' | 'vitals' | 'screening'>, content: PostpartumExamContent): PostpartumAlert[] {
  const { birth, vitals, screening } = data;
  return postpartumAlerts({
    temperatureC: vitals?.temperatureC ?? null,
    bpSystolic: vitals?.bpSystolic ?? null,
    bpDiastolic: vitals?.bpDiastolic ?? null,
    exam: content,
    infantNames: birth ? livingInfants(birth).map((b) => b.label ?? 'bé') : [],
    cesarean: birth?.cesarean ?? false,
    epdsItem10: screening.item?.epds?.item10 ?? null,
  });
}
export const alertLine = (alerts: readonly { text: string }[]): string => `Cần xử trí: ${alerts.map((a) => a.text).join('; ')}.`;

/** Bé có dấu hiệu đáng khám riêng, dù chưa tới mức nguy hiểm. */
export function infantSigns(b: Pick<InfantDraft, 'suckling' | 'cord' | 'jaundice'>): string {
  return [b.suckling === 'POOR' && 'bú kém', b.cord === 'INFECTED' && 'rốn đỏ, chảy dịch', b.jaundice === 'MILD' && 'vàng da nhẹ', b.jaundice === 'LIMBS' && 'vàng da lan tay chân'].filter(Boolean).join(', ');
}

/** Số ngày từ ngày sinh tới một ngày (`YYYY-MM-DD`). */
export const postpartumDays = (deliveredOn: string, on: string): number => Math.round((Date.parse(on) - Date.parse(deliveredOn)) / 86_400_000);

const decimal = (n: number): string => String(n).replace('.', ',');
export const postpartumVitalsText = (v: Vitals): string =>
  v ? [v.temperatureC !== null && `${decimal(v.temperatureC)} °C`, v.bpSystolic !== null && v.bpDiastolic !== null && `${v.bpSystolic}/${v.bpDiastolic} mmHg`, v.weightGram !== null && `${decimal(v.weightGram / 1000)} kg`].filter(Boolean).join(', ') : '';

export function vitalsItems(v: Vitals, alerts: readonly PostpartumAlert[]): VitalsStripItem[] {
  const red = (field: PostpartumAlert['field']) => alerts.some((a) => a.field === field);
  return [
    { label: 'Nhiệt độ', value: v?.temperatureC == null ? '' : `${decimal(v.temperatureC)} °C`, alert: red('temperature') },
    { label: 'Huyết áp', value: v?.bpSystolic == null || v.bpDiastolic == null ? '' : `${v.bpSystolic}/${v.bpDiastolic}`, alert: red('bloodPressure') },
    { label: 'Cân nặng', value: v?.weightGram == null ? '' : `${decimal(v.weightGram / 1000)} kg` },
  ];
}
/** Việc điều dưỡng đã chuẩn bị, hiện ở dòng "Chưa ghi". */
export function preparedText({ vitals, screening }: Pick<PostpartumExamResponse, 'vitals' | 'screening'>): string {
  const done = [vitals && 'sinh hiệu', screening.state !== 'NONE' && 'sàng lọc'].filter(Boolean).join(' và ');
  return done ? `Đã ghi ${done}` : 'Chưa ghi sinh hiệu và sàng lọc';
}

/** Nối bằng dấu phẩy, viết hoa chữ đầu. */
export const joined = (...parts: (string | null | false | undefined)[]): string => {
  const text = parts.filter(Boolean).join(', ');
  return text.charAt(0).toLocaleUpperCase('vi-VN') + text.slice(1);
};
const lower = (s: string) => s.toLocaleLowerCase('vi-VN');

/** Các dòng đã ghi của phần mẹ; dùng ở màn khám và tờ in. */
export function motherRows(c: PostpartumExamContent, vitals: Vitals, cesarean: boolean): InfoRow[] {
  const rows: InfoRow[] = [
    ['Sinh hiệu', postpartumVitalsText(vitals)],
    ['Tử cung, sản dịch', joined(c.involution && (c.involution === 'NOT_PALPABLE' ? INVOLUTION_LABELS.NOT_PALPABLE : `co hồi ${lower(INVOLUTION_LABELS[c.involution])}`), c.lochia && (c.lochia === 'ENDED' ? 'đã hết sản dịch' : `sản dịch ${lower(LOCHIA_LABELS[c.lochia])}`))],
    [woundName(cesarean), c.wound ? WOUND_LABELS[c.wound] : ''],
    ['Vú và sữa', joined(c.breast && BREAST_LABELS[c.breast], c.feeding && lower(INFANT_FEEDING_LABELS[c.feeding]))],
    ['Tiểu tiện, đại tiện', c.excretion ? EXCRETION_LABELS[c.excretion] : ''],
  ];
  return rows.filter(([, v]) => v !== '');
}
export function infantRows(c: PostpartumExamContent, birth: PostpartumBirth): InfoRow[] {
  const names = new Map(livingInfants(birth).map((b) => [b.id, b.name]));
  return c.infants.map((b): InfoRow => [names.get(b.infantId) ?? 'Bé', postpartumInfantText(b)]).filter(([, v]) => v !== '');
}
export const actionText = (c: Pick<PostpartumExamContent, 'action' | 'actionNote'>): string => (c.action ? [POSTPARTUM_ACTION_LABELS[c.action], c.actionNote].filter(Boolean).join(': ') : '');
export const contraceptionText = (c: Pick<PostpartumExamContent, 'contraception'>, current: string | null): string => {
  const name = current && `đang dùng ${lower(current)}`;
  return joined(c.contraception && (c.contraception === 'DONE' ? CONTRACEPTION_COUNSELING_LABELS.DONE : 'chưa tư vấn'), name);
};

/** Phần khám và phần kết của phiếu, chỉ các dòng đã ghi; không có sàng lọc trầm cảm. */
export const examRows = (c: PostpartumExamContent, vitals: Vitals, birth: PostpartumBirth): InfoRow[] => [['Sau sinh', formatPostpartumAge(birth.days)], ...motherRows(c, vitals, birth.cesarean), ...infantRows(c, birth)];
export const closingRows = (c: PostpartumExamContent, contraception: string): InfoRow[] =>
  ([['Hướng xử trí', actionText(c)], ['Tránh thai', contraception], ['Kết luận', c.conclusion]] as InfoRow[]).filter(([, v]) => v !== '');

/** "18/11/2026, mổ lấy thai, 39 tuần 2 ngày". */
export const birthText = (b: PostpartumBirth): string => [formatDay(b.deliveredOn), b.deliveryMethodName && lower(b.deliveryMethodName), b.gestationalDays !== null && formatGestationalAge(b.gestationalDays)].filter(Boolean).join(', ');
export const postpartumAgeText = (days: number): string => `sau sinh ${formatPostpartumAge(days)}`;

/** Tên lần khám trong hồ sơ bệnh nhân: "Khám sau sinh 6 tuần". */
export const postpartumVisitTitle = (v: Pick<PostpartumVisit, 'milestoneName' | 'days'>): string => `Khám sau sinh ${v.milestoneName ? v.milestoneName.replace(/^Khám\s+/i, '') : formatPostpartumAge(v.days)}`;

/** "Khám 6 tuần" → "Lần khám 6 tuần"; không rơi vào mốc nào thì theo số ngày sau sinh. */
export const visitName = (v: Pick<PostpartumVisit, 'milestoneName' | 'days'>): string => (v.milestoneName ? `Lần ${v.milestoneName.charAt(0).toLocaleLowerCase('vi-VN')}${v.milestoneName.slice(1)}` : `Lần khám ${postpartumAgeText(v.days)}`);
