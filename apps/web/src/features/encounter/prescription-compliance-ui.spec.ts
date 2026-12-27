import { describe, expect, it } from 'vitest';
import type { PrescriptionComplianceIssueDto } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import {
  blockingRows,
  complianceIssuesOf,
  complianceVerb,
  durationExceededText,
  durationIssueOfLine,
  durationMissingOfLine,
  lineFieldsToFix,
  routeMissingOfLine,
  openIssuesAfter,
  parseWeightGram,
  type PrescriptionLegalState,
} from './prescription-compliance-ui';

const issue = (over: Partial<PrescriptionComplianceIssueDto>): PrescriptionComplianceIssueDto => ({ code: 'RESIDENCE_MISSING', blocking: true, message: '', itemId: null, drugName: null, maxDays: null, kind: null, ...over });

describe('blockingRows', () => {
  it('bỏ mục chỉ nhắc, dẫn đúng chỗ sửa', () => {
    const rows = blockingRows([
      issue({}),
      issue({ code: 'DURATION_MISSING', itemId: 'a', drugName: 'Hapacol' }),
      issue({ code: 'DURATION_EXCEEDED', itemId: 'b', drugName: 'Morphin', maxDays: 7, kind: 'N' }),
      issue({ code: 'TREATMENT_TERM_MISSING', kind: 'N' }),
      issue({ code: 'TREATMENT_TERM_MISSING', kind: 'H' }),
      issue({ code: 'LICENSE_MISSING', blocking: false }),
    ]);
    expect(rows.map((r) => [r.title, r.target])).toEqual([['Nơi cư trú', 'INFO'], ['Hapacol', 'LINE'], ['Morphin', 'LINE'], ['Đơn “N”', 'OPTION'], ['Đơn “H”', 'OPTION']]);
    expect(rows[2]!.reason).toBe('chỉ được kê tối đa 07 ngày');
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });
});

it.each([
  [['NARCOTIC_COMMITMENT_MISSING', 'TREATMENT_TERM_MISSING'], 'bổ sung'],
  [['LONG_TERM_NOT_CANCER'], 'sửa'],
  [['NARCOTIC_DISABLED'], 'xử lý'],
  [['LONG_TERM_NOT_CANCER', 'RESIDENCE_MISSING'], 'xử lý'],
] as const)('tiêu đề khung %j: cần %s', (codes, verb) => expect(complianceVerb(blockingRows(codes.map((code) => issue({ code }))))).toBe(verb));

it.each([
  [{ maxDays: 7, kind: 'N' as const }, 'Bệnh cấp tính: tối đa 07 ngày.'],
  [{ maxDays: 30 }, 'Chẩn đoán này chỉ được kê tối đa 30 ngày.'],
  [{ maxDays: 30, kind: 'H' as const }, 'Điều trị dài ngày: tối đa 30 ngày.'],
  [{ maxDays: 90 }, 'Bệnh trong danh mục Bộ Y tế: tối đa 90 ngày.'],
])('durationExceededText %j', (over, text) => expect(durationExceededText(issue({ code: 'DURATION_EXCEEDED', ...over }))).toBe(text));

it.each([['12,5', 12500], ['12.5', 12500], [' 3 ', 3000], ['0,5', 500], ['0,4', null], ['301', null], ['', null], ['12kg', null], ['1,2,3', null], ['-5', null]])('parseWeightGram(%j) = %s', (text, gram) => expect(parseWeightGram(text)).toBe(gram));

describe('complianceIssuesOf', () => {
  it('chỉ nhận lỗi PRESCRIPTION_NOT_COMPLIANT có danh sách', () => {
    const issues = [issue({})];
    expect(complianceIssuesOf(new ApiError('PRESCRIPTION_NOT_COMPLIANT', 'x', { issues }))).toEqual(issues);
    expect(complianceIssuesOf(new ApiError('PRESCRIPTION_NOT_COMPLIANT', 'x'))).toBeNull();
    expect(complianceIssuesOf(new ApiError('CONCURRENT_MODIFICATION', 'x', { issues }))).toBeNull();
    expect(complianceIssuesOf(new Error('x'))).toBeNull();
  });
});

it('tìm lỗi số ngày theo tên thuốc của dòng', () => {
  const issues = [issue({ code: 'DURATION_EXCEEDED', drugName: 'A', maxDays: 30 }), issue({ code: 'DURATION_MISSING', drugName: 'B' })];
  expect(durationIssueOfLine({ issues }, 'A')?.maxDays).toBe(30);
  expect(durationIssueOfLine({ issues }, 'B')).toBeNull();
  expect(durationIssueOfLine(null, 'A')).toBeNull();
  expect([durationMissingOfLine(issues, 'B'), durationMissingOfLine(issues, 'A'), durationMissingOfLine(undefined, 'B')]).toEqual([true, false, false]);
});

it('openIssuesAfter bỏ mục đã bổ sung trong hộp Sửa đơn, giữ mục còn lại', () => {
  const issues = [issue({}), issue({ code: 'CHILD_ESCORT_MISSING' }), issue({ code: 'STABLE_NOT_CONFIRMED' }), issue({ code: 'TREATMENT_TERM_MISSING', kind: 'N' }), issue({ code: 'TREATMENT_TERM_MISSING', kind: 'H' })];
  const none: PrescriptionLegalState = { escortName: null, escortRelation: null, stableConfirmed: false, treatmentTermN: null, treatmentTermH: null };
  expect(openIssuesAfter(issues, none)).toHaveLength(5);
  expect(openIssuesAfter(issues, { ...none, escortName: 'Lan', stableConfirmed: true, treatmentTermN: 'ACUTE' }).map((i) => [i.code, i.kind])).toEqual([['RESIDENCE_MISSING', null], ['TREATMENT_TERM_MISSING', 'H']]);
});

it('đơn N dài ngày không phải ung thư: hết báo khi đổi sang cấp tính', () => {
  const issues = [issue({ code: 'LONG_TERM_NOT_CANCER', kind: 'N' })];
  const legal = (treatmentTermN: 'ACUTE' | 'LONG_TERM'): PrescriptionLegalState => ({ escortName: null, escortRelation: null, stableConfirmed: false, treatmentTermN, treatmentTermH: null });
  expect(blockingRows(issues)).toMatchObject([{ title: 'Đơn “N”', reason: '“Dài ngày” chỉ dùng cho người bệnh ung thư. Bệnh khác chọn “Cấp tính”, tối đa 07 ngày', target: 'SET_ACUTE' }]);
  expect([openIssuesAfter(issues, legal('LONG_TERM')).length, openIssuesAfter(issues, legal('ACUTE')).length]).toEqual([1, 0]);
});

it('thiếu đường dùng, thời điểm dùng: báo theo thuốc và dẫn tới đúng ô', () => {
  const issues = [issue({ code: 'ROUTE_MISSING', drugName: 'A' }), issue({ code: 'USAGE_TIMING_MISSING', drugName: 'A' })];
  expect(blockingRows(issues).map((r) => [r.title, r.reason, r.target])).toEqual([['A', 'chưa chọn đường dùng', 'LINE'], ['A', 'chưa chọn thời điểm dùng', 'LINE']]);
  expect([routeMissingOfLine(issues, 'A'), routeMissingOfLine(issues, 'B'), routeMissingOfLine(undefined, 'A')]).toEqual([true, false, false]);
  expect(issues.map((i) => lineFieldsToFix(i.code))).toEqual([['route'], ['timing']]);
  expect(lineFieldsToFix('DURATION_MISSING')).toEqual(['max-days', 'days']);
});
