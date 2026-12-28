import { describe, expect, it } from 'vitest';
import type { ObgynHistory } from '@nexamed/shared';
import {
  hasAnyObgynHistoryInput,
  livingOptions,
  obgynHistoryRows,
  obgynHistoryToFormValues,
  obgynHistoryToRequest,
  parseWhole,
  pregnancyDetail,
  pregnancyFromForm,
  pregnancyToFormValues,
  toPregnancyDrafts,
  validateObgynHistory,
  validatePregnancy,
} from './obgyn-history-view';

const ITEM: ObgynHistory = {
  id: 'h', menarcheAge: 13, cycleMinDays: 28, cycleMaxDays: 30, periodDays: 5, flow: 'NORMAL', dysmenorrhea: 'MILD', lastPeriodOn: '2026-12-12', lastPeriodUnknown: false, menopausal: false, menopauseAge: null,
  contraceptionCurrent: 'CONDOM', contraceptionPast: 'Thuốc uống (2022)', surgeries: 'Nội soi u nang', gynecologicalDiseases: null, para: { term: 1, preterm: 0, abortion: 0, living: 1 }, manualPara: null,
  pregnancies: [{ id: 'p1', year: 2021, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'NORMAL', deliveryMethodName: 'Sinh thường', abortionMethod: null, infantCount: 1, infantWeightGram: 3100, livingCount: 1, note: null, restricted: false, careEpisodeId: null }],
  restrictedNote: 'Chlamydia', hasHidden: false, updatedAt: '2026-12-28T00:00:00.000Z', updatedByName: null, version: 3,
};
const OPTIONS = { today: '2026-12-28', manualPara: false };

describe('Tiền sử sản phụ khoa ở web', () => {
  it('mở ra rồi lưu không sửa gì thì gửi lại đúng dữ liệu cũ', () => {
    const sent = obgynHistoryToRequest(obgynHistoryToFormValues(ITEM), toPregnancyDrafts(ITEM), { version: 3, sawRestricted: true, manualPara: false });
    const { pregnancies, sawRestricted, ...fields } = sent;
    expect(ITEM).toMatchObject(fields);
    expect(ITEM.pregnancies[0]).toMatchObject(pregnancies[0]!);
    expect([pregnancies.length, sawRestricted, Object.keys(fields).length]).toEqual([1, true, 16]);
  });

  it('người không thấy phần hạn chế: ô trống không gửi lên, ô có chữ thì gửi', () => {
    const values = obgynHistoryToFormValues({ ...ITEM, restrictedNote: null, hasHidden: true });
    const send = (restrictedNote: string) => obgynHistoryToRequest({ ...values, restrictedNote }, [], { sawRestricted: false, manualPara: false });
    expect(send(' ')).not.toHaveProperty('restrictedNote');
    expect(send(' ')).not.toHaveProperty('manualPara');
    expect(send('HIV âm tính').restrictedNote).toBe('HIV âm tính');
  });

  it('mãn kinh thì bỏ ngày kinh cuối; không nhớ thì bỏ ngày', () => {
    const v = obgynHistoryToFormValues(ITEM);
    expect(obgynHistoryToRequest({ ...v, menopausal: true, menopauseAge: '51', lastPeriodUnknown: true }, [], { sawRestricted: true, manualPara: false })).toMatchObject({ lastPeriodOn: null, lastPeriodUnknown: false, menopauseAge: 51 });
    expect(obgynHistoryToRequest({ ...v, lastPeriodUnknown: true }, [], { sawRestricted: true, manualPara: false })).toMatchObject({ lastPeriodOn: null, lastPeriodUnknown: true });
  });

  it('kiểm khoảng, chu kỳ ngược, ngày tương lai, PARA gõ tay phải đủ bốn số', () => {
    const v = obgynHistoryToFormValues(null);
    expect(validateObgynHistory(v, OPTIONS)).toEqual({});
    expect(hasAnyObgynHistoryInput(v, [])).toBe(false);
    expect(Object.keys(validateObgynHistory({ ...v, menarcheAge: '5', periodDays: 'x', cycleMinDays: '30', cycleMaxDays: '28', lastPeriodOn: '2026-12-29' }, OPTIONS)).sort()).toEqual(['cycleMaxDays', 'lastPeriodOn', 'menarcheAge', 'periodDays']);
    expect(Object.keys(validateObgynHistory({ ...v, paraTerm: '1' }, { ...OPTIONS, manualPara: true }))).toHaveLength(3);
    expect(validateObgynHistory({ ...v, paraTerm: '1' }, OPTIONS)).toEqual({});
  });

  it('dòng hiển thị bỏ mục trống và đánh dấu mục hạn chế', () => {
    expect(obgynHistoryRows(ITEM).map((r) => [r.label, r.value])).toEqual([
      ['Có kinh', 'Năm 13 tuổi'],
      ['Kinh cuối', '12/12/2026'],
      ['Chu kỳ', '28–30 ngày, hành kinh 5 ngày'],
      ['Lượng kinh', 'Vừa, đau bụng kinh nhẹ'],
      ['Tránh thai', 'Bao cao su; đã dùng thuốc uống (2022)'],
      ['Phẫu thuật', 'Nội soi u nang'],
      ['Bệnh lây qua đường tình dục', 'Chlamydia'],
    ]);
    expect(obgynHistoryRows(ITEM).filter((r) => r.restricted)).toHaveLength(1);
  });

  it('lần mang thai: đổi kết quả thì bỏ ô không còn dùng, phá thai tự hạn chế', () => {
    const v = pregnancyToFormValues(toPregnancyDrafts(ITEM)[0]!);
    expect(v.infantWeightGram).toBe('3.100');
    expect(validatePregnancy(v, { minYear: 2007, maxYear: 2026 })).toEqual({});
    expect(pregnancyDetail(pregnancyFromForm(v, { key: 'a', careEpisodeId: null }, 'Sinh thường'))).toBe('Sinh thường, bé 3.100 g');
    expect(pregnancyFromForm({ ...v, outcome: 'ABORTION', abortionMethod: 'MEDICAL' }, { key: 'a', careEpisodeId: null }, 'Sinh thường')).toMatchObject({ deliveryMethod: null, deliveryMethodName: null, infantCount: null, livingCount: null, infantWeightGram: null, abortionMethod: 'MEDICAL', restricted: true });
    expect(Object.keys(validatePregnancy({ ...pregnancyToFormValues(null), year: '2001', outcome: 'TERM' }, { minYear: 2007, maxYear: 2026 }))).toEqual(['year', 'livingCount']);
  });

  it('số nhập và lựa chọn tình trạng con', () => {
    expect([parseWhole(''), parseWhole('3.100'), parseWhole('3100'), parseWhole('3,1'), parseWhole('3.1')]).toEqual([null, 3100, 3100, Number.NaN, Number.NaN]);
    expect(livingOptions('1').map((o) => o.label)).toEqual(['Còn sống', 'Đã mất']);
    expect(livingOptions('2').map((o) => o.value)).toEqual(['2', '1', '0']);
    expect(livingOptions('')).toEqual([]);
  });
});
