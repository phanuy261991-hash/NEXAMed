import type { ContraceptiveGroup, EpdsLevel, PostpartumContactResult, PostpartumExamContent, PostpartumInfant } from '@nexamed/shared';

/** Bản khai lại của `packages/shared/src/postpartum.ts` (web chỉ import KIỂU); `obgyn-drift.spec.ts` giữ hai bản khớp. */

export const POSTPARTUM_MAX_DAYS = 84;
export const INVOLUTION_LABELS = { GOOD: 'Tốt', SLOW: 'Chậm', NOT_PALPABLE: 'Không sờ thấy trên vệ' } as const;
export const LOCHIA_LABELS = { NORMAL: 'Bình thường', HEAVY: 'Nhiều', FOUL: 'Hôi', ENDED: 'Đã hết' } as const;
export const WOUND_LABELS = { DRY: 'Khô, liền', RED: 'Đỏ, sưng', DISCHARGE: 'Chảy dịch' } as const;
export const BREAST_LABELS = { NORMAL: 'Bình thường', ENGORGED: 'Cương tức', CRACKED: 'Nứt đầu vú', MASTITIS: 'Viêm, áp xe' } as const;
export const EXCRETION_LABELS = { NORMAL: 'Bình thường', ABNORMAL: 'Bất thường' } as const;
export const INFANT_FEEDING_LABELS = { BREAST: 'Bú mẹ hoàn toàn', MIXED: 'Bú mẹ và sữa ngoài', FORMULA: 'Sữa ngoài' } as const;
export const SUCKLING_LABELS = { GOOD: 'Tốt', POOR: 'Kém' } as const;
export const CORD_LABELS = { FALLEN: 'Rụng, khô', ATTACHED: 'Chưa rụng', INFECTED: 'Đỏ, chảy dịch' } as const;
export const JAUNDICE_LABELS = { NONE: 'Không', MILD: 'Nhẹ', LIMBS: 'Lan tay chân' } as const;
export const CONTRACEPTION_COUNSELING_LABELS = { DONE: 'Đã tư vấn', NOT_YET: 'Chưa' } as const;
export const POSTPARTUM_ACTION_LABELS = { TREAT: 'Điều trị tại đây', EARLY_VISIT: 'Hẹn khám lại sớm', TRANSFER: 'Chuyển tuyến' } as const;

export const POSTPARTUM_LIMITS = { infantWeightGram: { min: 300, max: 15_000 }, text: 500, epdsTotal: 30, epdsQuestions: 10 } as const;
export const MOOD_ANSWER_LABELS = { NO: 'Không', YES: 'Có', DECLINED: 'Không muốn trả lời' } as const;
export const EPDS_LEVEL_LABELS: Record<EpdsLevel, string> = { LOW: 'Thấp', WATCH: 'Cần lưu ý', HIGH: 'Nguy cơ cao' };
/** Hai mốc sửa được ở Cấu hình; chưa có điểm cắt kiểm định cho người Việt. */
export const DEFAULT_EPDS_SETTINGS = { epdsWatchFrom: 9, epdsHighFrom: 13 } as const;
export const epdsLevel = (total: number, t: { watchFrom: number; highFrom: number }): EpdsLevel => (total >= t.highFrom ? 'HIGH' : total >= t.watchFrom ? 'WATCH' : 'LOW');

/** Ngưỡng cảnh báo. Chờ bác sĩ sản thẩm định. */
export const POSTPARTUM_ALERT_THRESHOLDS = { temperatureC: 38, bpSystolic: 140, bpDiastolic: 90 } as const;
export interface PostpartumAlert {
  field: 'temperature' | 'bloodPressure' | 'lochia' | 'wound' | 'breast' | 'infant' | 'selfHarm';
  text: string;
}
export interface PostpartumMeasures {
  temperatureC: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  exam: Pick<PostpartumExamContent, 'lochia' | 'wound' | 'breast' | 'infants'> | null;
  /** Tên bé theo thứ tự `exam.infants`; một bé thì "bé". */
  infantNames: readonly string[];
  cesarean: boolean;
  /** Điểm câu 10; `null` khi chưa làm hoặc người xem không được thấy. */
  epdsItem10: number | null;
}
export function postpartumAlerts(m: PostpartumMeasures): PostpartumAlert[] {
  const T = POSTPARTUM_ALERT_THRESHOLDS;
  const alerts: PostpartumAlert[] = [];
  if (m.temperatureC !== null && m.temperatureC >= T.temperatureC) alerts.push({ field: 'temperature', text: `nhiệt độ ${String(m.temperatureC).replace('.', ',')} °C` });
  const { lochia, wound, breast, infants = [] } = m.exam ?? {};
  if (lochia === 'FOUL') alerts.push({ field: 'lochia', text: 'sản dịch hôi' });
  if (lochia === 'HEAVY') alerts.push({ field: 'lochia', text: 'sản dịch nhiều' });
  if ((m.bpSystolic ?? 0) >= T.bpSystolic || (m.bpDiastolic ?? 0) >= T.bpDiastolic) alerts.push({ field: 'bloodPressure', text: `huyết áp ${m.bpSystolic ?? '?'}/${m.bpDiastolic ?? '?'} mmHg` });
  if (wound === 'RED' || wound === 'DISCHARGE') alerts.push({ field: 'wound', text: `${woundName(m.cesarean).toLocaleLowerCase('vi-VN')} ${wound === 'RED' ? 'đỏ, sưng' : 'chảy dịch'}` });
  if (breast === 'MASTITIS') alerts.push({ field: 'breast', text: 'vú viêm, áp xe' });
  infants.forEach((b, i) => {
    const signs = [b.suckling === 'POOR' && 'bú kém', b.cord === 'INFECTED' && 'rốn đỏ, chảy dịch', b.jaundice === 'LIMBS' && 'vàng da lan tay chân'].filter(Boolean);
    if (signs.length > 0) alerts.push({ field: 'infant', text: `${m.infantNames[i] ?? 'bé'} ${signs.join(', ')}` });
  });
  if ((m.epdsItem10 ?? 0) > 0) alerts.push({ field: 'selfHarm', text: 'có ý nghĩ tự làm hại bản thân' });
  return alerts;
}
export const woundName = (cesarean: boolean): string => (cesarean ? 'Vết mổ' : 'Vết khâu tầng sinh môn');

const lower = (s: string): string => s.toLocaleLowerCase('vi-VN');
/** "4.900 g, bú tốt, rốn rụng, khô, không vàng da"; chưa ghi gì thì rỗng. */
export function postpartumInfantText(b: Omit<PostpartumInfant, 'infantId'>): string {
  return [
    b.weightGram !== null && `${String(b.weightGram).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`,
    b.suckling && `bú ${lower(SUCKLING_LABELS[b.suckling])}`,
    b.cord && `rốn ${lower(CORD_LABELS[b.cord])}`,
    b.jaundice && (b.jaundice === 'NONE' ? 'không vàng da' : `vàng da ${lower(JAUNDICE_LABELS[b.jaundice])}`),
  ]
    .filter(Boolean)
    .join(', ');
}

/** "6 tuần 1 ngày", "4 ngày". */
export function formatPostpartumAge(days: number): string {
  const [weeks, rest] = [Math.floor(days / 7), days % 7];
  return [weeks > 0 && `${weeks} tuần`, (rest > 0 || weeks === 0) && `${rest} ngày`].filter(Boolean).join(' ');
}

/** Thời gian cảnh báo tránh thai sau sinh: 6 tháng. */
export const POSTPARTUM_CONTRACEPTION_DAYS = 183;
/**
 * Câu cảnh báo khi chọn biện pháp lúc mới sinh hoặc đang cho con bú; `null` = không cần. Chưa hỏi nuôi con thì coi như đang cho con bú. Theo Tiêu chí y tế của WHO (bản 5), chờ bác sĩ thẩm định.
 */
export function postpartumContraceptionWarning(p: { typeCode: string; group: ContraceptiveGroup | null; days: number; breastfeeding: boolean | null }): string | null {
  const { typeCode, group, days } = p;
  if (days < 0 || days >= POSTPARTUM_CONTRACEPTION_DAYS) return null;
  const nursing = p.breastfeeding === null ? 'Có thể đang cho con bú' : 'Đang cho con bú';
  if (typeCode === 'COMBINED_PILL') {
    if (p.breastfeeding !== false) return `${nursing}, sau sinh chưa đủ 6 tháng: thuốc có estrogen có thể làm giảm sữa.`;
    return days < 21 ? 'Sau sinh chưa đủ 3 tuần: thuốc có estrogen làm tăng nguy cơ huyết khối.' : null;
  }
  if (group === 'INJECTION' && p.breastfeeding !== false && days < 42) return `${nursing}, sau sinh chưa đủ 6 tuần: chưa nên tiêm thuốc tránh thai.`;
  if (group === 'IUD' && days >= 2 && days < 28) return 'Sau sinh từ 48 giờ đến 4 tuần: đặt vòng dễ tuột, nên chờ đủ 4 tuần.';
  return null;
}

export const POSTPARTUM_CONTACT_LABELS: Record<PostpartumContactResult, string> = { BOOKED: 'Đã hẹn lịch', NO_ANSWER: 'Không nghe máy', SEEN_ELSEWHERE: 'Đã khám nơi khác', STOPPED: 'Không khám nữa' };

// ---------- Thang EPDS

export interface EpdsQuestion {
  text: string;
  options: readonly string[];
  /** Câu 3 và 5 đến 10 tính ngược: lựa chọn trên cùng 3 điểm. */
  reversed: boolean;
}
/** Bản dịch dùng tạm, chờ bác sĩ tâm thần đọc lại. Thứ tự câu và lựa chọn theo bản gốc (Cox, Holden, Sagovsky, 1987). */
export const EPDS_QUESTIONS: readonly EpdsQuestion[] = [
  {
    text: 'Tôi vẫn có thể cười và nhận ra khía cạnh hài hước của mọi việc',
    options: ['Nhiều như trước đây', 'Hơi ít hơn trước', 'Giảm đi rõ rệt so với trước', 'Hoàn toàn không thể'],
    reversed: false,
  },
  {
    text: 'Tôi hào hứng mong đợi những điều sắp tới',
    options: ['Nhiều như trước đây', 'Ít hơn trước một chút', 'Ít hơn trước rất nhiều', 'Hầu như không còn'],
    reversed: false,
  },
  {
    text: 'Tôi tự trách mình một cách không cần thiết khi có chuyện không hay xảy ra',
    options: ['Có, hầu như lúc nào cũng vậy', 'Có, khá thường xuyên', 'Không thường xuyên lắm', 'Không, chưa bao giờ'],
    reversed: true,
  },
  {
    text: 'Tôi cảm thấy lo âu hoặc bồn chồn mà không có lý do chính đáng',
    options: ['Không hề có', 'Rất hiếm khi', 'Có, thỉnh thoảng', 'Có, rất thường xuyên'],
    reversed: false,
  },
  {
    text: 'Tôi cảm thấy sợ hãi hoặc hoảng loạn mà không có lý do rõ ràng',
    options: ['Có, rất thường xuyên', 'Có, thỉnh thoảng', 'Không, không nhiều lắm', 'Không hề có'],
    reversed: true,
  },
  {
    text: 'Mọi việc dồn dập khiến tôi thấy quá tải',
    options: ['Có, phần lớn thời gian tôi không thể xoay xở nổi', 'Có, thỉnh thoảng tôi không xoay xở tốt như bình thường', 'Không, hầu hết thời gian tôi vẫn xoay xở khá tốt', 'Không, tôi vẫn giải quyết tốt như mọi khi'],
    reversed: true,
  },
  {
    text: 'Tôi buồn bã đến mức khó ngủ',
    options: ['Có, hầu như lúc nào cũng vậy', 'Có, khá thường xuyên', 'Không thường xuyên lắm', 'Không hề có'],
    reversed: true,
  },
  {
    text: 'Tôi cảm thấy buồn phiền hoặc khổ sở',
    options: ['Có, hầu như lúc nào cũng vậy', 'Có, khá thường xuyên', 'Không thường xuyên lắm', 'Không hề có'],
    reversed: true,
  },
  {
    text: 'Tôi đau khổ đến mức bật khóc',
    options: ['Có, hầu như lúc nào cũng vậy', 'Có, khá thường xuyên', 'Chỉ thỉnh thoảng', 'Không, chưa bao giờ'],
    reversed: true,
  },
  {
    text: 'Ý nghĩ tự làm hại bản thân đã xuất hiện trong đầu tôi',
    options: ['Có, khá thường xuyên', 'Thỉnh thoảng', 'Hầu như không bao giờ', 'Không bao giờ'],
    reversed: true,
  },
];
export const EPDS_PROMPT = 'Chọn câu trả lời đúng nhất với cảm xúc của bạn trong 7 ngày qua.';
export const EPDS_CITATION = 'Cox JL, Holden JM, Sagovsky R. Detection of postnatal depression: development of the 10-item Edinburgh Postnatal Depression Scale. British Journal of Psychiatry 1987; 150: 782-786.';
/** Điểm của lựa chọn thứ `option`; đổi hai chiều được. */
export const epdsScore = (question: number, option: number): number => (EPDS_QUESTIONS[question]!.reversed ? 3 - option : option);

// ---------- Tờ in

export const POSTPARTUM_DANGER_SIGNS = [
  'Mẹ: sốt, ra máu nhiều, sản dịch hôi, đau đầu nhiều, nhìn mờ, đau hoặc sưng bắp chân, vú sưng đỏ kèm sốt.',
  'Mẹ: buồn nhiều, mất ngủ kéo dài, có ý nghĩ làm hại bản thân hoặc bé.',
  'Bé: bỏ bú, sốt hoặc lạnh, thở nhanh, vàng da lan tay chân, rốn đỏ hoặc chảy dịch.',
] as const;
