import type { EpdsInput, PostpartumScreening, PostpartumScreeningResponse, SavePostpartumScreeningRequest } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { EPDS_LEVEL_LABELS, EPDS_QUESTIONS, MOOD_ANSWER_LABELS, POSTPARTUM_LIMITS, epdsLevel, epdsScore } from './postpartum-model';

/** Phần thuần của sàng lọc trầm cảm sau sinh, tách khỏi React để kiểm được. */

export type MoodAnswer = keyof typeof MOOD_ANSWER_LABELS;
export interface Mood {
  lowMood: MoodAnswer | null;
  lowInterest: MoodAnswer | null;
}
export const MOOD_QUESTIONS: Record<keyof Mood, string> = { lowMood: 'Thấy buồn, chán nản hoặc tuyệt vọng?', lowInterest: 'Ít hứng thú hoặc ít vui với mọi việc?' };
export const MOOD_INTRO = 'Trong hai tuần qua, chị có thường xuyên';
export const moodOf = (item: PostpartumScreening | null): Mood => ({ lowMood: item?.lowMood ?? null, lowInterest: item?.lowInterest ?? null });
/** Có câu trả lời "Có" thì làm tiếp thang EPDS. */
export const isMoodPositive = (m: Mood): boolean => m.lowMood === 'YES' || m.lowInterest === 'YES';

/** Lưu cả phần đã có: gửi thiếu thang EPDS là mất điểm đã ghi. */
export function screeningBody(item: PostpartumScreening | null, mood: Mood, epds?: { input: EpdsInput; notifiedDoctorId: string | null }): SavePostpartumScreeningRequest {
  const saved = item?.epds ? { answers: item.epds.answers, total: item.epds.total, item10: item.epds.item10, documentId: item.epds.documentId } : null;
  return {
    ...mood,
    epds: epds?.input ?? saved,
    notifiedDoctorId: epds ? epds.notifiedDoctorId : (item?.notifiedDoctor?.id ?? null),
    ...(item ? { version: item.version } : {}),
  };
}

export interface EpdsDraft {
  mode: 'answers' | 'total';
  /** Thứ tự lựa chọn của từng câu; `null` = chưa trả lời. */
  picks: (number | null)[];
  total: string;
  item10: string;
}
export function epdsDraft(epds: PostpartumScreening['epds'] | undefined): EpdsDraft {
  const byTotal = epds != null && epds.answers === null;
  return {
    mode: byTotal ? 'total' : 'answers',
    picks: EPDS_QUESTIONS.map((_, i) => (epds?.answers ? epdsScore(i, epds.answers[i]!) : null)),
    total: byTotal ? String(epds.total) : '',
    item10: byTotal ? String(epds.item10) : '',
  };
}

export interface EpdsResult {
  answers: number[] | null;
  total: number;
  item10: number;
}
export function epdsTotalErrors(d: Pick<EpdsDraft, 'total' | 'item10'>): { total?: string; item10?: string } {
  const [total, item10] = [parseWhole(d.total), parseWhole(d.item10)];
  const within = (n: number | null, max: number) => n !== null && n >= 0 && n <= max;
  if (!within(total, POSTPARTUM_LIMITS.epdsTotal)) return { total: `Từ 0 đến ${POSTPARTUM_LIMITS.epdsTotal}.`, ...(within(item10, 3) ? {} : { item10: 'Từ 0 đến 3.' }) };
  if (!within(item10, 3)) return { item10: 'Từ 0 đến 3.' };
  return total! < item10! || total! > 27 + item10! ? { total: 'Không khớp điểm câu 10.' } : {};
}
/** `null` khi chưa đủ để tính điểm. */
export function epdsResult(d: EpdsDraft): EpdsResult | null {
  if (d.mode === 'total') return Object.keys(epdsTotalErrors(d)).length > 0 ? null : { answers: null, total: parseWhole(d.total)!, item10: parseWhole(d.item10)! };
  if (d.picks.some((p) => p === null)) return null;
  const answers = d.picks.map((p, i) => epdsScore(i, p!));
  return { answers, total: answers.reduce((s, a) => s + a, 0), item10: answers[9]! };
}
/** Điểm câu 10 biết được ngay khi vừa chọn, không đợi trả lời đủ mười câu. */
export function knownItem10(d: EpdsDraft): number {
  if (d.mode === 'total') return epdsTotalErrors({ total: '30', item10: d.item10 }).item10 ? 0 : (parseWhole(d.item10) ?? 0);
  return d.picks[9] == null ? 0 : epdsScore(9, d.picks[9]);
}

export const EPDS_LEVEL_TONES = { LOW: 'success', WATCH: 'warning', HIGH: 'danger' } as const satisfies Record<string, StatusBadgeTone>;
export const epdsPoints = (total: number): string => `${total} trên ${POSTPARTUM_LIMITS.epdsTotal} điểm`;
const ADVICE = { LOW: '', WATCH: ': bác sĩ hỏi kỹ thêm khi khám', HIGH: ': nên khám chuyên khoa sớm' } as const;
export function epdsResultLine(total: number, t: PostpartumScreeningResponse['thresholds']): { tone: 'success' | 'warning' | 'danger'; text: string } {
  const level = epdsLevel(total, t);
  return { tone: EPDS_LEVEL_TONES[level], text: `${epdsPoints(total)}, ${EPDS_LEVEL_LABELS[level].toLocaleLowerCase('vi-VN')}${ADVICE[level]}.` };
}

const timeOf = (iso: string): string => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
/** Hai dòng tóm tắt ở ô "Tâm lý" của phiếu. */
export function screeningSummary(item: PostpartumScreening): { main: string; sub: string } {
  const by = `${item.byName} ghi ${timeOf(item.recordedAt)}`.trim();
  if (item.epds) return { main: `EPDS ${epdsPoints(item.epds.total)}`, sub: `${by}, câu 10 ${item.epds.item10 === 0 ? 'không có điểm' : `${item.epds.item10} điểm`}${item.notifiedDoctor ? `, đã báo ${item.notifiedDoctor.name}` : ''}` };
  return { main: isMoodPositive(item) ? 'Hai câu hỏi nhanh: có dấu hiệu, chưa làm thang EPDS' : 'Hai câu hỏi nhanh: không có dấu hiệu', sub: by };
}

/** Hai mốc điểm ở Cấu hình: 1 đến 30, mốc nguy cơ cao phải lớn hơn mốc cần lưu ý. */
export function epdsThresholdErrors(watch: string, high: string): { watch?: string; high?: string } {
  const score = (text: string) => (/^\d{1,2}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 30 ? Number(text) : null);
  const [w, h] = [score(watch), score(high)];
  const range = 'Từ 1 đến 30 điểm.';
  return { watch: w === null ? range : undefined, high: h === null ? range : w !== null && h <= w ? 'Phải lớn hơn mốc cần lưu ý.' : undefined };
}
