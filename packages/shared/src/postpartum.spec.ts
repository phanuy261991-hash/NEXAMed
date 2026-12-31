import { describe, expect, it } from 'vitest';
import { antenatalScheduleSchema, DEFAULT_ANTENATAL_SCHEDULE } from './antenatal-schedule';
import { epdsInputSchema, epdsLevel, formatPostpartumAge, formatPostpartumExamText, postpartumAlerts, postpartumContraceptionWarning, savePostpartumScreeningRequestSchema, type PostpartumExamContent } from './postpartum';

const infant = { infantId: '0198c1de-0000-7000-8000-000000000001', weightGram: 4900, suckling: 'GOOD', cord: 'FALLEN', jaundice: 'NONE' } as const;
const exam: PostpartumExamContent = { involution: 'NOT_PALPABLE', lochia: 'ENDED', wound: 'DRY', breast: 'NORMAL', excretion: null, feeding: 'BREAST', infants: [infant], conclusion: 'Hậu sản ổn định', contraception: 'DONE', action: null, actionNote: '' };
const measures = { temperatureC: 36.8, bpSystolic: 115, bpDiastolic: 75, exam, infantNames: ['bé'], cesarean: true, epdsItem10: 0 };

describe('dấu hiệu nguy hiểm sau sinh', () => {
  it('bình thường thì không báo; 38 độ, 140/90, sản dịch hôi thì báo', () => {
    expect(postpartumAlerts(measures)).toEqual([]);
    expect(postpartumAlerts({ ...measures, temperatureC: 38.6, bpSystolic: 150, bpDiastolic: 95, exam: { ...exam, lochia: 'FOUL' } }).map((a) => a.text)).toEqual(['nhiệt độ 38,6 °C', 'sản dịch hôi', 'huyết áp 150/95 mmHg']);
    expect(postpartumAlerts({ ...measures, temperatureC: 37.9, bpSystolic: 139, bpDiastolic: 89 })).toEqual([]);
    expect(postpartumAlerts({ ...measures, bpDiastolic: 90 })).toHaveLength(1);
  });
  it('vết khâu theo cách sinh, từng bé, câu 10', () => {
    const bad = { ...exam, wound: 'RED', breast: 'MASTITIS', infants: [infant, { ...infant, suckling: 'POOR', jaundice: 'LIMBS' }] } as const;
    expect(postpartumAlerts({ ...measures, cesarean: false, infantNames: ['Bé A', 'Bé B'], exam: { ...bad, infants: [...bad.infants] }, epdsItem10: 1 }).map((a) => a.text)).toEqual(['vết khâu tầng sinh môn đỏ, sưng', 'vú viêm, áp xe', 'Bé B bú kém, vàng da lan tay chân', 'có ý nghĩ tự làm hại bản thân']);
  });
});

describe('thang EPDS', () => {
  const answers = [1, 1, 2, 2, 1, 2, 2, 2, 1, 0];
  it('tổng và câu 10 phải khớp câu trả lời', () => {
    expect(epdsInputSchema.safeParse({ answers, total: 14, item10: 0, documentId: null }).success).toBe(true);
    expect(epdsInputSchema.safeParse({ answers, total: 13, item10: 0, documentId: null }).success).toBe(false);
    expect(epdsInputSchema.safeParse({ answers: null, total: 2, item10: 3, documentId: null }).success).toBe(false);
    expect(epdsInputSchema.safeParse({ answers: null, total: 30, item10: 0, documentId: null }).success).toBe(false);
  });
  it('mốc theo cấu hình; câu 10 có điểm thì phải chọn bác sĩ', () => {
    expect([8, 9, 12, 13].map((t) => epdsLevel(t, { watchFrom: 9, highFrom: 13 }))).toEqual(['LOW', 'WATCH', 'WATCH', 'HIGH']);
    const body = { lowMood: 'YES', lowInterest: 'NO', epds: { answers: null, total: 7, item10: 1, documentId: null }, notifiedDoctorId: null };
    expect(savePostpartumScreeningRequestSchema.safeParse(body).success).toBe(false);
    expect(savePostpartumScreeningRequestSchema.safeParse({ ...body, notifiedDoctorId: infant.infantId }).success).toBe(true);
  });
});

it('đoạn chữ vào bệnh án in', () => {
  expect(formatPostpartumAge(43)).toBe('6 tuần 1 ngày');
  expect(formatPostpartumAge(7)).toBe('1 tuần');
  expect(formatPostpartumAge(4)).toBe('4 ngày');
  expect(formatPostpartumExamText(exam, 43, true, ['Bé'])).toBe('Khám sau sinh 6 tuần 1 ngày: tử cung không sờ thấy trên vệ, đã hết sản dịch, vết mổ khô, liền, vú bình thường, nuôi con: bú mẹ hoàn toàn. Bé: 4.900 g, bú tốt, rốn rụng, khô, không vàng da. Kết luận: Hậu sản ổn định.');
});

it('cảnh báo tránh thai sau sinh', () => {
  const warn = (typeCode: string, group: 'IUD' | 'IMPLANT' | 'INJECTION' | null, days: number, breastfeeding: boolean | null) => postpartumContraceptionWarning({ typeCode, group, days, breastfeeding }) !== null;
  expect(warn('COMBINED_PILL', null, 43, true)).toBe(true);
  expect(warn('COMBINED_PILL', null, 43, null)).toBe(true);
  expect(warn('COMBINED_PILL', null, 43, false)).toBe(false);
  expect(warn('COMBINED_PILL', null, 20, false)).toBe(true);
  expect(warn('COMBINED_PILL', null, 183, true)).toBe(false);
  expect(warn('DMPA', 'INJECTION', 41, true)).toBe(true);
  expect(warn('DMPA', 'INJECTION', 42, true)).toBe(false);
  expect([1, 2, 27, 28].map((d) => warn('TCU380A', 'IUD', d, true))).toEqual([false, true, true, false]);
  expect(warn('PROGESTIN_PILL', null, 5, true)).toBe(false);
});

it('danh mục mốc lưu trước khi có phần sau sinh vẫn đọc được', () => {
  const { postpartum, ...old } = DEFAULT_ANTENATAL_SCHEDULE;
  expect(antenatalScheduleSchema.parse(old).postpartum).toEqual(postpartum);
});
