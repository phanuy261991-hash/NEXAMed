import { describe, expect, it } from 'vitest';
import {
  birthTermHint,
  datingHistoryText,
  emptyDating,
  episodeGestation,
  episodeOutcomeText,
  isDatingBlank,
  pregnancyPrintText,
  pregnancyTagText,
  readDating,
  resizeInfants,
  riskReasonText,
  ultrasoundCompareText,
  validateInfants,
} from './pregnancy-view';

const ctx = { today: '2026-12-28', openedOn: '2026-10-05' };

describe('ô nhập cách tính ngày dự sinh', () => {
  it('kinh cuối và siêu âm ra đúng ngày của mockup', () => {
    expect(readDating(emptyDating('LMP', '2026-08-25'), ctx)).toMatchObject({ dueDate: '2027-06-01', errors: {} });
    expect(readDating({ ...emptyDating('ULTRASOUND', '2026-11-16'), weeks: '10', days: '5' }, ctx)).toMatchObject({ dueDate: '2027-06-09', input: { referenceDays: 75, embryoDay: null } });
    expect(readDating({ ...emptyDating('ULTRASOUND', '2026-11-16'), weeks: '10' }, ctx).input?.referenceDays).toBe(70);
    expect(readDating({ ...emptyDating('EMBRYO_TRANSFER', '2026-10-14') }, ctx)).toMatchObject({ dueDate: '2027-07-02', input: { embryoDay: 5 } });
  });

  it('chặn thiếu ô, sai khoảng, ngày sau hôm nay và gõ nhầm năm', () => {
    expect(readDating(emptyDating('LMP'), ctx)).toMatchObject({ input: null, errors: { referenceOn: 'Nhập ngày.' } });
    expect(readDating(emptyDating('IUI', '2026-12-29'), ctx).errors.referenceOn).toBe('Không được sau hôm nay.');
    expect(readDating(emptyDating('ULTRASOUND', '2026-11-16'), ctx).errors.weeks).toBe('Nhập tuổi thai.');
    for (const [weeks, days] of [['3', '6'], ['42', '1'], ['10', '7'], ['mười', '']]) expect(readDating({ ...emptyDating('ULTRASOUND', '2026-11-16'), weeks: weeks!, days: days! }, ctx).errors.weeks).toContain('Từ 4 đến 42 tuần');
    expect(readDating(emptyDating('LMP', '2025-08-25'), ctx)).toMatchObject({ input: null, errors: { referenceOn: expect.stringContaining('từ 0 đến 44 tuần') } });
  });

  it('chưa xác định là hợp lệ; ô trống coi như không đổi', () => {
    expect(readDating(emptyDating('UNKNOWN'), ctx)).toMatchObject({ dueDate: null, input: { method: 'UNKNOWN' } });
    expect(isDatingBlank(emptyDating('ULTRASOUND'))).toBe(true);
    expect(isDatingBlank({ ...emptyDating('ULTRASOUND'), weeks: '10' })).toBe(false);
  });

  it('câu so sánh siêu âm', () => {
    const lmp = { method: 'LMP' as const, dueDate: '2027-06-01' };
    expect(ultrasoundCompareText(lmp, { referenceOn: '2026-11-16', dueDate: '2027-06-09' })).toEqual({ text: 'Lệch 8 ngày, quá mức 7 ngày ở tuần thai này. Nên đổi sang ngày theo siêu âm.', suggestChange: true });
    expect(ultrasoundCompareText(lmp, { referenceOn: '2026-11-16', dueDate: '2027-06-08' })).toEqual({ text: 'Lệch 7 ngày, trong mức cho phép 7 ngày. Giữ ngày đang dùng.', suggestChange: false });
    expect(ultrasoundCompareText({ ...lmp, method: 'ULTRASOUND' }, { referenceOn: '2026-12-20', dueDate: '2027-06-20' })).toEqual({ text: 'Lệch 19 ngày. Ngày đang dùng đã tính theo siêu âm nên không cần đổi.', suggestChange: false });
  });
});

describe('chữ hiển thị', () => {
  it('nhãn ở hàng đợi', () => {
    const tag = { gestationalDays: 117, overdue: false, fetusCount: 1, highRisk: false };
    expect(pregnancyTagText(tag)).toBe('Thai 16 tuần 5 ngày');
    expect(pregnancyTagText({ ...tag, gestationalDays: 112, fetusCount: 2 })).toBe('Thai 16 tuần, 2 thai');
    expect(pregnancyTagText({ ...tag, gestationalDays: null })).toBe('Đang mang thai');
    expect(pregnancyTagText({ ...tag, gestationalDays: null, overdue: true })).toBe('Quá ngày dự sinh, cần cập nhật kết quả');
  });

  it('dòng in: thiếu quyền thì không có ngày dự sinh', () => {
    expect(pregnancyPrintText({ gestationalDays: 117, dueDate: '2027-06-09' })).toBe('16 tuần 5 ngày (dự sinh 09/06/2027)');
    expect(pregnancyPrintText({ gestationalDays: 117, dueDate: null })).toBe('16 tuần 5 ngày');
  });

  it('lý do nguy cơ, lần đổi ngày và kết quả', () => {
    expect(riskReasonText({ riskFactors: ['PRIOR_CESAREAN', 'AGE_35'], riskOther: 'Thiếu máu' })).toBe('Mổ lấy thai cũ, tuổi từ 35, thiếu máu');
    expect(datingHistoryText({ method: 'LMP', referenceOn: '2026-08-25', referenceDays: null, embryoDay: null })).toBe('Kinh cuối 25/08/2026');
    expect(datingHistoryText({ method: 'ULTRASOUND', referenceOn: '2026-11-16', referenceDays: 75, embryoDay: null })).toBe('Siêu âm 16/11/2026, thai 10 tuần 5 ngày');
    expect(episodeOutcomeText({ outcome: 'TERM', dueDate: '2027-06-09', closedOn: '2027-06-02' })).toBe('Sinh đủ tháng, 39 tuần');
    expect(episodeOutcomeText({ outcome: 'LOST', dueDate: '2027-06-09', closedOn: '2027-06-02' })).toBe('Mất theo dõi');
    expect(episodeOutcomeText({ outcome: null, dueDate: null, closedOn: '2024-10-02' })).toBeNull();
  });

  it('mốc 42 tuần và nhắc loại sinh không khớp tuổi thai', () => {
    expect(episodeGestation('2027-06-09', '2027-06-22')).toEqual({ days: 293, overdue: false });
    expect(episodeGestation('2027-06-09', '2027-06-23')).toEqual({ days: 294, overdue: true });
    expect(birthTermHint('TERM', 258)).toBe('Thai 36 tuần 6 ngày, thường ghi là sinh non.');
    expect(birthTermHint('PRETERM', 259)).toBe('Thai 37 tuần, thường ghi là sinh đủ tháng.');
    expect(birthTermHint('TERM', 259)).toBeNull();
    expect(birthTermHint('MISCARRIAGE', 100)).toBeNull();
  });
});

describe('từng bé ở hộp Kết thúc', () => {
  it('đổi số con giữ phần đã nhập; tình trạng bắt buộc, cân nặng trong khoảng', () => {
    const rows = resizeInfants([{ weight: '3.150', living: '1' }], 2);
    expect(rows).toEqual([{ weight: '3.150', living: '1' }, { weight: '', living: '' }]);
    expect(validateInfants(rows)).toEqual([{}, { living: 'Chọn tình trạng.' }]);
    expect(validateInfants([{ weight: '31', living: '1' }])[0]?.weight).toContain('Từ 200');
  });
});
