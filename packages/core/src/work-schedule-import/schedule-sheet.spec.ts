import { describe, expect, it } from 'vitest';
import { columnLetter, daysInScheduleMonth, detectScheduleMonth, findScheduleHeader, parseDayHeader, splitShiftTokens } from './schedule-sheet';

const days = (n: number) => Array.from({ length: n }, (_, i) => `${i + 1} (T${(i % 7) + 2})`);

describe('parseDayHeader', () => {
  it('nhận số ngày dưới nhiều dạng, từ chối chữ khác', () => {
    expect(parseDayHeader('5')).toBe(5);
    expect(parseDayHeader('05')).toBe(5);
    expect(parseDayHeader('5 (T6)')).toBe(5);
    expect(parseDayHeader('Ngày 12')).toBe(12);
    expect(parseDayHeader('05/11')).toBe(5);
    expect(parseDayHeader('05/11/2026')).toBe(5);
    expect(parseDayHeader('32')).toBeNull();
    expect(parseDayHeader('0')).toBeNull();
    expect(parseDayHeader('Tổng công')).toBeNull();
  });
});

describe('findScheduleHeader', () => {
  it('tìm dòng tiêu đề sau dòng ghi chú; nhận Mã NV + Họ tên + cột ngày + cột lạ', () => {
    const grid = [['Lịch tháng 11/2026'], ['Mã nhân viên', 'Họ tên', ...days(30), 'Tổng công']];
    const header = findScheduleHeader(grid)!;
    expect(header.row).toBe(2);
    expect(header.codeCol).toBe(1);
    expect(header.nameCol).toBe(2);
    expect(header.dayCols).toHaveLength(30);
    expect(header.dayCols[0]).toEqual({ col: 3, day: 1 });
    expect(header.otherHeaders).toEqual([{ col: 33, text: 'Tổng công' }]);
  });

  it('chỉ có cột Họ tên (không có mã) vẫn dùng được; cột đảo thứ tự', () => {
    const header = findScheduleHeader([[...days(28), 'Họ và tên KH'.replace(' KH', '')]])!;
    expect(header.codeCol).toBeNull();
    expect(header.nameCol).toBe(29);
    expect(header.dayCols).toHaveLength(28);
  });

  it('không có cột nhân viên hoặc ít hơn 7 cột ngày → không phải bảng lịch', () => {
    expect(findScheduleHeader([[...days(30)]])).toBeNull();
    expect(findScheduleHeader([['Mã nhân viên', ...days(5)]])).toBeNull();
    expect(findScheduleHeader([])).toBeNull();
  });

  it('chỉ dò trong 10 dòng đầu; ngày lặp lấy cột đầu', () => {
    const filler = Array.from({ length: 10 }, () => ['x']);
    expect(findScheduleHeader([...filler, ['Mã nhân viên', ...days(30)]])).toBeNull();
    const dup = findScheduleHeader([['Mã nhân viên', ...days(10), '3']])!;
    expect(dup.dayCols).toHaveLength(10);
  });
});

describe('detectScheduleMonth', () => {
  it('đoán từ tên sheet/dòng ghi chú; thiếu năm thì lấy năm của tháng dự phòng', () => {
    expect(detectScheduleMonth(['Tháng 11/2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['LỊCH LÀM VIỆC T11-2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['Tháng 11 năm 2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['11/2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['Tháng 11 2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['Tháng 11 2026'], null)).toBe('2026-11');
    expect(detectScheduleMonth(['Tháng 3'], '2027-01')).toBe('2027-03');
    expect(detectScheduleMonth(['Tháng 3'], null)).toBeNull();
    expect(detectScheduleMonth(['Sheet1', 'Tháng 10'], '2026-11')).toBe('2026-10');
  });

  it('không đoán bừa: tháng ngoài 1–12, chữ không liên quan', () => {
    expect(detectScheduleMonth(['Tháng 13/2026'], null)).toBeNull();
    expect(detectScheduleMonth(['Danh sách nhân viên', 'Mã nhân viên'], '2026-11')).toBeNull();
  });
});

describe('daysInScheduleMonth / splitShiftTokens / columnLetter', () => {
  it('số ngày của tháng kể cả năm nhuận', () => {
    expect(daysInScheduleMonth('2026-11')).toBe(30);
    expect(daysInScheduleMonth('2026-12')).toBe(31);
    expect(daysInScheduleMonth('2028-02')).toBe(29);
    expect(daysInScheduleMonth('2026-02')).toBe(28);
  });

  it('tách ký hiệu ca và chữ cái cột', () => {
    expect(splitShiftTokens('S')).toEqual(['S']);
    expect(splitShiftTokens('CA00001, CA00002')).toEqual(['CA00001', 'CA00002']);
    expect(splitShiftTokens('S;C\n T + OFF')).toEqual(['S', 'C', 'T', 'OFF']);
    expect(splitShiftTokens('  ')).toEqual([]);
    expect(columnLetter(1)).toBe('A');
    expect(columnLetter(26)).toBe('Z');
    expect(columnLetter(27)).toBe('AA');
    expect(columnLetter(33)).toBe('AG');
  });
});
