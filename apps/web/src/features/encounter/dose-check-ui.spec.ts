import { describe, expect, it } from 'vitest';
import type { PrescriptionDoseCheck } from '@nexamed/shared';
import { applySuggestionPatch, blockedDoseDrugNames, doseFindingState, formatDoseValue } from './dose-check-ui';

const ACK = { at: '2026-12-10T01:00:00.000Z', byName: 'BS A', reason: null };
const finding = (over: Partial<PrescriptionDoseCheck['findings'][number]> = {}): PrescriptionDoseCheck['findings'][number] => ({
  key: 'dose:OVER_MAX_PER_DAY:d1:r1',
  code: 'OVER_MAX_PER_DAY',
  itemId: 'i1',
  drugId: 'd1',
  severity: 'blockable',
  message: 'x',
  acknowledged: null,
  ...over,
});
const check = (over: Partial<PrescriptionDoseCheck> = {}): PrescriptionDoseCheck => ({ blockEnabled: false, unavailable: false, findings: [], inRule: [], suggestions: [], weightNotice: null, ...over });

describe('doseFindingState', () => {
  it('chặn chỉ khi bật chặn và vi phạm loại chặn được — đã bỏ qua trước đó cũng không còn hiệu lực', () => {
    expect(doseFindingState(finding(), true)).toBe('block');
    expect(doseFindingState(finding({ acknowledged: ACK }), true)).toBe('block');
    expect(doseFindingState(finding(), false)).toBe('warn');
    expect(doseFindingState(finding({ acknowledged: ACK }), false)).toBe('ack');
    expect(doseFindingState(finding({ severity: 'warning' }), true)).toBe('warn');
  });
});

describe('blockedDoseDrugNames', () => {
  const lines = [
    { drugId: 'd1', drugName: 'Paracetamol' },
    { drugId: null, drugName: 'Thuốc tự do' },
    { drugId: 'd2', drugName: 'Amoxicillin' },
  ];
  it('liệt kê thuốc bị chặn khi bật chặn', () => {
    expect(blockedDoseDrugNames(check({ blockEnabled: true, findings: [finding(), finding({ key: 'k2' })] }), lines)).toEqual(['Paracetamol']);
  });
  it('không chặn khi tắt chặn, khi chưa kiểm được liều, hoặc cảnh báo thường', () => {
    expect(blockedDoseDrugNames(check({ findings: [finding()] }), lines)).toEqual([]);
    expect(blockedDoseDrugNames(check({ blockEnabled: true, unavailable: true, findings: [finding()] }), lines)).toEqual([]);
    expect(blockedDoseDrugNames(check({ blockEnabled: true, findings: [finding({ severity: 'warning' })] }), lines)).toEqual([]);
    expect(blockedDoseDrugNames(null, lines)).toEqual([]);
  });
});

describe('applySuggestionPatch', () => {
  const base = { doseMode: 'SCHEDULED' as const, doseMorning: '', doseNoon: '', doseAfternoon: '', doseEvening: '' };
  it('chưa có liều → Sáng – Trưa – Chiều', () => {
    expect(applySuggestionPatch(base, 2.5)).toEqual({ doseMorning: '2.5', doseNoon: '2.5', doseAfternoon: '2.5' });
  });
  it('đã có liều ở các buổi → chỉ điền các buổi đó', () => {
    expect(applySuggestionPatch({ ...base, doseMorning: '5', doseEvening: '5' }, 2.5)).toEqual({ doseMorning: '2.5', doseEvening: '2.5' });
  });
  it('khi cần → liều mỗi lần', () => {
    expect(applySuggestionPatch({ ...base, doseMode: 'AS_NEEDED' }, 7.5)).toEqual({ singleDose: '7.5' });
  });
  it('định dạng số gọn', () => {
    expect(formatDoseValue(2.5)).toBe('2.5');
    expect(formatDoseValue(0.1 + 0.2)).toBe('0.3');
  });
});
