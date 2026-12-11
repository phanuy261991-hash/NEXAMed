import { describe, expect, it } from 'vitest';
import {
  evaluateLabValue,
  formatLabReferenceText,
  parseLabNumber,
  selectLabReference,
  type LabReferenceRow,
} from './lab-reference';

function row(partial: Partial<LabReferenceRow>): LabReferenceRow {
  return {
    sex: 'ANY',
    ageFromYears: 0,
    ageToYears: null,
    lowValue: null,
    highValue: null,
    lowInclusive: true,
    highInclusive: true,
    normalText: null,
    displayText: null,
    ...partial,
  };
}

// HGB (g/L) — đúng ví dụ ở mockup: Nam ≥15 / Nữ ≥15 / Chung 1-14 / Chung sơ sinh.
const HGB: LabReferenceRow[] = [
  row({ sex: 'MALE', ageFromYears: 15, lowValue: 130, highValue: 175 }),
  row({ sex: 'FEMALE', ageFromYears: 15, lowValue: 120, highValue: 160 }),
  row({ sex: 'ANY', ageFromYears: 1, ageToYears: 14, lowValue: 110, highValue: 150 }),
  row({ sex: 'ANY', ageFromYears: 0, ageToYears: 0, lowValue: 145, highValue: 225 }),
];

describe('selectLabReference', () => {
  it('chọn đúng dòng theo giới tính + tuổi', () => {
    expect(selectLabReference(HGB, { gender: 'male', ageYears: 40 })?.lowValue).toBe(130);
    expect(selectLabReference(HGB, { gender: 'female', ageYears: 40 })?.lowValue).toBe(120);
    expect(selectLabReference(HGB, { gender: 'female', ageYears: 8 })?.lowValue).toBe(110);
    expect(selectLabReference(HGB, { gender: 'male', ageYears: 0 })?.lowValue).toBe(145);
  });

  it('ranh giới tuổi tính cả hai đầu (14 và 15)', () => {
    expect(selectLabReference(HGB, { gender: 'male', ageYears: 14 })?.highValue).toBe(150);
    expect(selectLabReference(HGB, { gender: 'male', ageYears: 15 })?.highValue).toBe(175);
  });

  it('giới tính "other"/chưa rõ chỉ khớp dòng ANY; tuổi chưa biết chỉ khớp dòng không ràng buộc tuổi', () => {
    expect(selectLabReference(HGB, { gender: 'other', ageYears: 40 })).toBeNull();
    expect(selectLabReference(HGB, { gender: 'male', ageYears: null })).toBeNull();
    const open = [row({ lowValue: 1, highValue: 2 })];
    expect(selectLabReference(open, { gender: null, ageYears: null })?.lowValue).toBe(1);
  });

  it('dòng cụ thể hơn thắng: giới tính cụ thể > ANY, khoảng tuổi hẹp > rộng, bất kể thứ tự', () => {
    const rows = [
      row({ sex: 'ANY', lowValue: 1, highValue: 100 }),
      row({ sex: 'ANY', ageFromYears: 18, ageToYears: 65, lowValue: 2, highValue: 90 }),
      row({ sex: 'FEMALE', lowValue: 3, highValue: 80 }),
    ];
    expect(selectLabReference(rows, { gender: 'female', ageYears: 30 })?.lowValue).toBe(3);
    expect(selectLabReference(rows, { gender: 'male', ageYears: 30 })?.lowValue).toBe(2);
    expect(selectLabReference(rows, { gender: 'male', ageYears: 80 })?.lowValue).toBe(1);
  });

  it('không dòng nào khớp → null', () => {
    expect(selectLabReference([], { gender: 'male', ageYears: 30 })).toBeNull();
  });
});

describe('evaluateLabValue', () => {
  const ref = HGB[0]!;

  it('gắn cờ Thấp / Cao / Bình thường theo ngưỡng', () => {
    expect(evaluateLabValue('NUMBER', 104, ref)).toBe('LOW');
    expect(evaluateLabValue('NUMBER', 180, ref)).toBe('HIGH');
    expect(evaluateLabValue('NUMBER', 150, ref)).toBe('NORMAL');
  });

  it('biên: bằng ngưỡng là bình thường khi bao gồm, bất thường khi loại trừ', () => {
    expect(evaluateLabValue('NUMBER', 130, ref)).toBe('NORMAL');
    expect(evaluateLabValue('NUMBER', 175, ref)).toBe('NORMAL');
    const exclusive = row({ highValue: 0.03, highInclusive: false });
    expect(evaluateLabValue('NUMBER', 0.03, exclusive)).toBe('HIGH');
    expect(evaluateLabValue('NUMBER', 0, exclusive)).toBe('NORMAL');
  });

  it('chấp nhận dấu phẩy thập phân kiểu Việt và chuỗi số', () => {
    expect(evaluateLabValue('NUMBER', '5,3', row({ lowValue: 4, highValue: 6 }))).toBe('NORMAL');
    expect(evaluateLabValue('NUMBER', 'abc', ref)).toBeNull();
    expect(parseLabNumber('  12,5 ')).toBe(12.5);
    expect(parseLabNumber('')).toBeNull();
  });

  it('một đầu ngưỡng: chỉ có ngưỡng cao ("< 0.03")', () => {
    const onlyHigh = row({ highValue: 0.03, highInclusive: false });
    expect(evaluateLabValue('NUMBER', 0.01, onlyHigh)).toBe('NORMAL');
    expect(evaluateLabValue('NUMBER', 0.5, onlyHigh)).toBe('HIGH');
  });

  it('chỉ số chữ: so khớp giá trị bình thường, không phân biệt hoa/thường/dấu', () => {
    const neg = row({ normalText: 'Âm tính' });
    expect(evaluateLabValue('CHOICE', 'am tinh', neg)).toBe('NORMAL');
    expect(evaluateLabValue('CHOICE', 'Dương tính', neg)).toBe('ABNORMAL');
    expect(evaluateLabValue('TEXT', '', neg)).toBeNull();
  });

  it('không có tham chiếu hoặc không có ngưỡng → null (không kết luận)', () => {
    expect(evaluateLabValue('NUMBER', 5, null)).toBeNull();
    expect(evaluateLabValue('NUMBER', 5, row({}))).toBeNull();
    expect(evaluateLabValue('CHOICE', 'x', row({}))).toBeNull();
  });
});

describe('formatLabReferenceText', () => {
  it('ưu tiên displayText người dùng gõ (kể cả nhiều dòng)', () => {
    const t = 'Bình thường: < 5.7\nTiền tiểu đường: 5.7 - 6.4';
    expect(formatLabReferenceText(row({ displayText: t, lowValue: 1, highValue: 2 }))).toBe(t);
  });

  it('tự sinh từ ngưỡng', () => {
    expect(formatLabReferenceText(row({ lowValue: 4, highValue: 10 }))).toBe('4 - 10');
    expect(formatLabReferenceText(row({ highValue: 0.03, highInclusive: false }))).toBe('< 0.03');
    expect(formatLabReferenceText(row({ highValue: 1 }))).toBe('≤ 1');
    expect(formatLabReferenceText(row({ lowValue: 90 }))).toBe('≥ 90');
    expect(formatLabReferenceText(row({ lowValue: 90, lowInclusive: false }))).toBe('> 90');
  });

  it('tôn trọng số lẻ thập phân của chỉ số', () => {
    expect(formatLabReferenceText(row({ lowValue: 4, highValue: 10 }), 2)).toBe('4.00 - 10.00');
  });

  it('chỉ số chữ dùng normalText; không có gì thì rỗng', () => {
    expect(formatLabReferenceText(row({ normalText: 'Âm tính' }))).toBe('Âm tính');
    expect(formatLabReferenceText(row({}))).toBe('');
    expect(formatLabReferenceText(null)).toBe('');
  });
});

describe('selectLabReference — mốc tuổi theo ngày/tháng/năm (#339)', () => {
  const NEWBORN = row({ ageFromYears: 0, ageFromUnit: 'DAY', ageToYears: 28, ageToUnit: 'DAY', lowValue: 14, highValue: 24 });
  const INFANT = row({ ageFromYears: 1, ageFromUnit: 'MONTH', ageToYears: 11, ageToUnit: 'MONTH', lowValue: 9.5, highValue: 13.5 });
  const CHILD = row({ ageFromYears: 1, ageToYears: 5, lowValue: 11, highValue: 14 }); // dòng cũ: không có đơn vị = năm
  const rows = [NEWBORN, INFANT, CHILD];
  const at = (dob: string, asOf: string) => selectLabReference(rows, { gender: 'male', ageYears: 0, dob, asOf });

  it('trẻ 20 ngày tuổi → dòng 0–28 ngày; mốc "đến" tính trọn ngày thứ 28', () => {
    expect(at('2026-11-20', '2026-12-10')).toBe(NEWBORN); // 20 ngày
    expect(at('2026-11-12', '2026-12-10')).toBe(NEWBORN); // đúng 28 ngày
  });

  it('ngày thứ 29 không còn thuộc dòng sơ sinh; chưa đủ 1 tháng thì không có dòng nào', () => {
    expect(at('2026-11-11', '2026-12-10')).toBeNull(); // 29 ngày, chưa tròn 1 tháng (11/11 → 11/12)
  });

  it('đủ 1 tháng → dòng 1–11 tháng; hết tháng thứ 11 vẫn trong dòng đó, tròn 12 tháng sang dòng năm', () => {
    expect(at('2026-11-10', '2026-12-10')).toBe(INFANT);
    expect(at('2025-12-20', '2026-12-10')).toBe(INFANT); // 11 tháng 20 ngày
    expect(at('2025-12-10', '2026-12-10')).toBe(CHILD); // đúng 1 tuổi
  });

  it('dòng cũ (không đơn vị) giữ nguyên nghĩa theo năm: 1–5 năm gồm đến trước sinh nhật 6 tuổi', () => {
    expect(at('2021-01-01', '2026-12-10')).toBe(CHILD); // 5 tuổi 11 tháng
    expect(at('2020-12-10', '2026-12-10')).toBeNull(); // đúng 6 tuổi
  });

  it('khoảng hẹp hơn thắng khi hai dòng cùng khớp (28 ngày vừa trùng 0–28 ngày và 1 tháng ở tháng ngắn)', () => {
    const wide = row({ ageFromYears: 0, ageFromUnit: 'DAY', ageToYears: 3, ageToUnit: 'MONTH', lowValue: 1, highValue: 2 });
    const narrow = row({ ageFromYears: 0, ageFromUnit: 'DAY', ageToYears: 28, ageToUnit: 'DAY', lowValue: 3, highValue: 4 });
    expect(selectLabReference([wide, narrow], { gender: null, ageYears: 0, dob: '2026-11-20', asOf: '2026-12-10' })).toBe(narrow);
  });

  it('không có ngày sinh: dòng tính theo năm vẫn khớp như trước', () => {
    expect(selectLabReference([CHILD], { gender: 'male', ageYears: 3 })).toBe(CHILD);
    expect(selectLabReference([CHILD], { gender: 'male', ageYears: 6 })).toBeNull();
    expect(selectLabReference([CHILD], { gender: 'male', ageYears: null })).toBeNull();
  });
});
