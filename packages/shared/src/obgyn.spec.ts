import { describe, expect, it } from 'vitest';
import { DIAGRAM_SHAPES, examMarkPosition, formatGynecologicalExamText, gynecologicalExamContentSchema, type GynecologicalExamContent } from './gynecological-exam';
import { computePara, formatObgynHistoryText, saveObgynHistoryRequestSchema, type ObgynHistory, type Pregnancy } from './obgyn-history';

const pregnancy = (over: Partial<Pregnancy> = {}): Pregnancy => ({
  id: 'x', year: 2021, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'NORMAL', deliveryMethodName: 'Sinh thường', abortionMethod: null, infantCount: 1, infantWeightGram: 3100, livingCount: 1, note: null, restricted: false, careEpisodeId: null, ...over,
});
const loss = (outcome: Pregnancy['outcome'], over: Partial<Pregnancy> = {}) => pregnancy({ outcome, deliveryMethod: null, deliveryMethodName: null, infantCount: null, infantWeightGram: null, livingCount: null, gestationalWeeks: 8, ...over });
const history = (over: Partial<ObgynHistory> = {}): ObgynHistory => ({
  id: 'h', menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null,
  contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null, para: null, manualPara: null, pregnancies: [], restrictedNote: null, hasHidden: false, updatedAt: '2026-12-28T00:00:00.000Z', updatedByName: null, version: 1, ...over,
});

describe('tiền sử sản phụ khoa', () => {
  it('PARA: đủ tháng, non tháng, sẩy phá ngoài tử cung gộp chung, con hiện sống cộng theo từng lần sinh', () => {
    expect(computePara([])).toEqual({ term: 0, preterm: 0, abortion: 0, living: 0 });
    expect(computePara([pregnancy(), pregnancy({ outcome: 'PRETERM', infantCount: 2, livingCount: 2 }), pregnancy({ livingCount: 0 }), loss('MISCARRIAGE'), loss('ABORTION'), loss('ECTOPIC')])).toEqual({ term: 2, preterm: 1, abortion: 3, living: 3 });
  });

  it('câu in bệnh án: bỏ mục trống, không lặp dấu chấm, báo có phần bị che', () => {
    expect(formatObgynHistoryText(null)).toBe('');
    expect(formatObgynHistoryText(history())).toBe('');
    expect(
      formatObgynHistoryText(history({ para: { term: 1, preterm: 0, abortion: 1, living: 1 }, pregnancies: [pregnancy(), loss('MISCARRIAGE', { year: 2023 })], menarcheAge: 13, cycleMinDays: 28, cycleMaxDays: 30, periodDays: 5, dysmenorrhea: 'NONE', contraceptionCurrent: 'CONDOM', contraceptionPast: 'Thuốc uống', lastPeriodOn: '2026-12-12', surgeries: 'Nội soi u nang.' })),
    ).toBe('PARA 1-0-1-1. 2021: sinh đủ tháng, sinh thường, 39 tuần, bé 3.100 g; 2023: sẩy thai, 8 tuần. Có kinh năm 13 tuổi, chu kỳ 28–30 ngày, hành kinh 5 ngày, không đau bụng kinh. Kinh cuối 12/12/2026. Tránh thai: bao cao su; đã dùng thuốc uống. Phẫu thuật phụ khoa: Nội soi u nang');
    expect(formatObgynHistoryText(history({ hasHidden: true, menopausal: true, menopauseAge: 51 }))).toBe('Đã mãn kinh năm 51 tuổi. Có thông tin hạn chế');
  });

  it('schema chặn dữ liệu mâu thuẫn', () => {
    const base = { ...history(), pregnancies: [], sawRestricted: true, manualPara: null, version: undefined };
    const ok = (over: object) => saveObgynHistoryRequestSchema.safeParse({ ...base, ...over }).success;
    expect(ok({})).toBe(true);
    expect(ok({ cycleMinDays: 30, cycleMaxDays: 28 })).toBe(false);
    expect(ok({ menopausal: true, lastPeriodOn: '2026-01-01' })).toBe(false);
    expect(ok({ menopauseAge: 50 })).toBe(false);
    const send = (p: Pregnancy) => ({ pregnancies: [{ ...p, id: undefined }] });
    expect(ok(send(pregnancy()))).toBe(true);
    expect(ok(send(pregnancy({ livingCount: 2 })))).toBe(false);
    expect(ok(send(pregnancy({ livingCount: null })))).toBe(false);
    expect(ok(send(loss('MISCARRIAGE', { abortionMethod: 'MEDICAL' })))).toBe(false);
  });
});

describe('phiếu khám phụ khoa', () => {
  const none = { status: null, note: '' } as const;
  const exam = (over: Partial<GynecologicalExamContent> = {}): GynecologicalExamContent => ({
    findings: { vulva: none, vagina: none, cervix: none, uterus: none, adnexaRight: none, adnexaLeft: none }, discharge: { amount: null, color: null, texture: null, odor: null }, marks: [], note: '', ...over,
  });

  it('câu in: trống thì rỗng; bất thường chỉ ghi mô tả; khí hư đứng sau âm đạo', () => {
    expect(formatGynecologicalExamText(null)).toBe('');
    expect(formatGynecologicalExamText(exam())).toBe('');
    const c = exam({ findings: { ...exam().findings, vulva: { status: 'NORMAL', note: '' }, vagina: { status: 'ABNORMAL', note: 'Niêm mạc đỏ.' }, uterus: { status: 'NORMAL', note: 'Ngả trước' }, adnexaLeft: { status: 'NOT_EXAMINED', note: '' } }, discharge: { amount: 'Nhiều', color: 'Vàng', texture: null, odor: 'Hôi' } });
    expect(formatGynecologicalExamText(c)).toBe('Khám phụ khoa: Âm hộ: bình thường. Âm đạo: niêm mạc đỏ. Khí hư: lượng nhiều, vàng, hôi. Tử cung: bình thường, ngả trước. Phần phụ trái: không khám.');
  });

  it('vị trí: giờ trên cổ tử cung, bên phải người bệnh nằm bên trái hình', () => {
    const at = (diagram: 'CERVIX' | 'UTERUS', x: number, y: number) => examMarkPosition({ diagram, x, y });
    expect([at('CERVIX', 120, 40), at('CERVIX', 200, 120), at('CERVIX', 120, 200), at('CERVIX', 40, 120), at('CERVIX', 78, 47), at('CERVIX', 121, 121)]).toEqual(['12', '3', '6', '9', '11'].map((h) => `Cổ tử cung, ${h} giờ`).concat('Cổ tử cung, lỗ ngoài'));
    expect([at('UTERUS', 80, 96), at('UTERUS', 260, 96), at('UTERUS', 170, 55), at('UTERUS', 170, 110), at('UTERUS', 170, 190), at('UTERUS', 170, 225)]).toEqual(['Phần phụ phải', 'Phần phụ trái', 'Đáy tử cung', 'Thân tử cung', 'Cổ tử cung', 'Âm đạo']);
  });

  it('từ chối vị trí ngoài khung hình của đúng sơ đồ', () => {
    const mark = (diagram: 'CERVIX' | 'UTERUS') => gynecologicalExamContentSchema.safeParse(exam({ marks: [{ diagram, x: DIAGRAM_SHAPES.CERVIX.width + 1, y: 10, kind: 'POLYP', note: '' }] })).success;
    expect(mark('CERVIX')).toBe(false);
    expect(mark('UTERUS')).toBe(true);
  });
});
