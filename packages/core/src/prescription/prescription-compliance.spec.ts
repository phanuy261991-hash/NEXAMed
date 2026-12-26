import { describe, expect, it } from 'vitest';
import { findLongTermDisease, LONG_TERM_DISEASES } from './long-term-diseases';
import { evaluatePrescriptionCompliance, hasPrescriptionResidence, type PrescriptionComplianceInput, type PrescriptionComplianceLine } from './prescription-compliance';

const line = (over: Partial<PrescriptionComplianceLine> = {}): PrescriptionComplianceLine => ({ itemId: 'i1', drugName: 'Thuốc A', kind: 'C', durationDays: 7, hasRoute: true, hasUsageTiming: true, asNeeded: false, ...over });
const check = (over: Partial<PrescriptionComplianceInput> = {}) =>
  evaluatePrescriptionCompliance({
    hasResidence: true, ageMonths: 400, weightGram: null, escortName: null, icd10Codes: ['K29.7'], stableConfirmed: false, termN: null, termH: null, licenseNo: '001/BYT', narcotic: null, lines: [line()], ...over,
  });
const codes = (over: Partial<PrescriptionComplianceInput> = {}) => check(over).map((i) => i.code);

describe('findLongTermDisease (Phụ lục VII, TT 26/2025)', () => {
  it('đủ 252 dòng, số thứ tự liên tục, chỉ hai dòng không có mã', () => {
    expect(LONG_TERM_DISEASES.map((d) => d.no)).toEqual(Array.from({ length: 252 }, (_, i) => i + 1));
    expect(LONG_TERM_DISEASES.filter((d) => d.icd10 === '').map((d) => d.no)).toEqual([97, 138]);
  });
  it('mọi dòng có mã đều tự khớp với mã đầu tiên của mình', () => {
    for (const d of LONG_TERM_DISEASES.filter((x) => x.icd10 !== '')) expect(findLongTermDisease(/^[A-Z]\d\d(\.\d+)?/.exec(d.icd10)![0]), d.name).not.toBeNull();
  });
  it.each([
    ['I10', true], ['C50.9', true], ['B22', true], ['Z21', true], ['B25', false],
    ['E11', true], ['E11.9', true], ['E11.0', false], ['E14.1', false], ['E15', false],
    ['F11.2', true], ['F11.1', false], ['F11', false], ['F79.8', true], ['F98.9', true],
    ['Q25.7', true], ['Q25', false], ['Q26.3', true], ['I23.1', true], ['I24', false], ['I25.1', true], ['K29.7', false], ['e11.9*', true], ['', false],
  ])('%s → %s', (code, allowed) => expect(findLongTermDisease(code) !== null).toBe(allowed));
});

describe('evaluatePrescriptionCompliance', () => {
  it('đơn đủ thông tin: không có mục nào', () => expect(check()).toEqual([]));

  it('mỗi dòng phải có đường dùng và thời điểm dùng; dòng "Khi cần" dùng câu dặn thay thời điểm', () => {
    const missing = { hasRoute: false, hasUsageTiming: false };
    expect(codes({ lines: [line(missing)] })).toEqual(['ROUTE_MISSING', 'USAGE_TIMING_MISSING']);
    expect(codes({ lines: [line({ ...missing, asNeeded: true })] })).toEqual(['ROUTE_MISSING']);
    expect(codes({ lines: [line({ ...missing, kind: 'Y' })] })).toEqual(['ROUTE_MISSING', 'USAGE_TIMING_MISSING']);
  });

  it('trả đủ mọi mục thiếu trong một lần', () => {
    expect(codes({ hasResidence: false, ageMonths: 34, licenseNo: ' ', lines: [line({ durationDays: null }), line({ itemId: 'i2', durationDays: 45 })] })).toEqual([
      'RESIDENCE_MISSING', 'CHILD_WEIGHT_MISSING', 'CHILD_ESCORT_MISSING', 'DURATION_MISSING', 'DURATION_EXCEEDED', 'LICENSE_MISSING',
    ]);
  });

  it('cân nặng và người đưa trẻ chỉ bắt buộc dưới 72 tháng', () => {
    expect(codes({ ageMonths: 71 })).toEqual(['CHILD_WEIGHT_MISSING', 'CHILD_ESCORT_MISSING']);
    expect(codes({ ageMonths: 71, weightGram: 14000, escortName: 'Trần Thị Lan' })).toEqual([]);
    expect(codes({ ageMonths: 72 })).toEqual([]);
  });

  it('bệnh ngoài danh mục: 30 ngày được, 31 ngày không, xác nhận ổn định cũng không mở', () => {
    expect(codes({ lines: [line({ durationDays: 30 })] })).toEqual([]);
    expect(check({ stableConfirmed: true, lines: [line({ durationDays: 31 })] })).toMatchObject([{ code: 'DURATION_EXCEEDED', itemId: 'i1', maxDays: 30, blocking: true }]);
  });

  it('bệnh trong danh mục: trên 30 ngày phải xác nhận ổn định, tối đa 90', () => {
    const lines = (d: number) => ({ icd10Codes: ['K29.7', 'I10'], lines: [line({ durationDays: d })] });
    expect(codes(lines(30))).toEqual([]);
    expect(codes(lines(31))).toEqual(['STABLE_NOT_CONFIRMED']);
    expect(codes({ ...lines(90), stableConfirmed: true })).toEqual([]);
    expect(check({ ...lines(91), stableConfirmed: true })).toMatchObject([{ code: 'DURATION_EXCEEDED', maxDays: 90 }]);
  });

  it.each([
    ['N', 'ACUTE', 7], ['N', 'LONG_TERM', 30], ['H', 'ACUTE', 10], ['H', 'LONG_TERM', 30],
  ] as const)('đơn %s %s: tối đa %i ngày, kể cả khi bệnh thuộc Phụ lục VII', (kind, term, max) => {
    const over = (d: number) => ({ icd10Codes: ['C50.9'], stableConfirmed: true, termN: term, termH: term, lines: [line({ kind, durationDays: d })] });
    expect(codes(over(max))).toEqual([]);
    expect(check(over(max + 1))).toMatchObject([{ code: 'DURATION_EXCEEDED', maxDays: max, kind }]);
  });

  it('đơn N/H chưa chọn cấp tính hay dài ngày: báo theo từng loại, không đoán mức cấp tính', () => {
    expect(check({ icd10Codes: ['C34.9'], lines: [line({ kind: 'N', durationDays: 10 }), line({ kind: 'H' })] })).toMatchObject([{ code: 'TREATMENT_TERM_MISSING', kind: 'N' }, { code: 'TREATMENT_TERM_MISSING', kind: 'H' }]);
  });

  it('đơn N dài ngày chỉ cho bệnh ung thư; bệnh khác tối đa 7 ngày dù chọn gì', () => {
    const n = (termN: 'ACUTE' | 'LONG_TERM' | null, durationDays: number) => check({ termN, lines: [line({ kind: 'N', durationDays })] }).map((i) => [i.code, i.maxDays]);
    expect(n('LONG_TERM', 7)).toEqual([['LONG_TERM_NOT_CANCER', null]]);
    expect(n('LONG_TERM', 8)).toEqual([['LONG_TERM_NOT_CANCER', null], ['DURATION_EXCEEDED', 7]]);
    expect(n(null, 8)).toEqual([['TREATMENT_TERM_MISSING', null], ['DURATION_EXCEEDED', 7]]);
    expect(n('ACUTE', 7)).toEqual([]);
    expect(codes({ termN: 'LONG_TERM', termH: 'LONG_TERM', lines: [line({ kind: 'H', durationDays: 30 })] })).toEqual([]);
  });

  it('điều kiện của đơn N: chưa bật thì không hỏi thêm danh sách, thiếu cam kết báo riêng; đơn không có thuốc N thì bỏ qua', () => {
    const n = (over: object, kind: 'N' | 'H' = 'N') => codes({ termN: 'ACUTE', termH: 'ACUTE', narcotic: { enabled: true, signerListed: true, hasCommitment: true, ...over }, lines: [line({ kind })] });
    expect(n({})).toEqual([]);
    expect(n({ enabled: false, signerListed: false })).toEqual(['NARCOTIC_DISABLED']);
    expect(n({ signerListed: false, hasCommitment: false })).toEqual(['NARCOTIC_PRESCRIBER_NOT_LISTED', 'NARCOTIC_COMMITMENT_MISSING']);
    expect(n({ enabled: false, hasCommitment: false }, 'H')).toEqual([]);
  });

  it('thuốc cổ truyền không bị giới hạn số ngày', () => expect(codes({ lines: [line({ kind: 'Y', durationDays: 45 }), line({ kind: 'Y', durationDays: null })] })).toEqual([]));

  it('thiếu số giấy phép chỉ nhắc, không chặn', () => expect(check({ licenseNo: null })).toMatchObject([{ code: 'LICENSE_MISSING', blocking: false }]));
});

describe('hasPrescriptionResidence', () => {
  it.each([
    [null, false], [{}, false], [{ province: '79' }, false], [{ street: '  ' }, false], [{ ward: '1' }, true], [{ street: '12 Nguyễn Trãi' }, true],
  ])('%j → %s', (address, ok) => expect(hasPrescriptionResidence(address)).toBe(ok));
});
