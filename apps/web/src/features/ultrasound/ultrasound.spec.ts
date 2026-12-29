import { describe, expect, it } from 'vitest';
import type { ParaclinicalResultSection, PregnancyUltrasound, PregnancyUltrasoundListResponse } from '@nexamed/shared';
import { fetalSexFields, initDraft, toSaveSection } from '../paraclinical-result/section-draft';
import { growthChart, growthScans, spreadLabels } from './growth-chart-model';
import { fillFromScan, hasOutOfRange, scanFindings, scanOfEncounter, scanSummary, scanTable, usesScan } from './scan-summary';
import { adoptTemplate, applyTemplate, emptyScanDraft, fetusNamesOf, gestationalDaysAt, initialTemplate, measurementsOf, parseNumber, parseSize, parseSizes, reportTexts, scanDraft, scanErrors, type ReportDraft } from './ultrasound-form';
import { ULTRASOUND_TOKENS, emptyFetus, emptyMeasurements, percentileOf, type UltrasoundMeasurements } from './ultrasound-model';

const at = { dueDate: '2027-03-22', on: '2026-12-28' }; // 28 tuần
const growthDraft = () => {
  const d = emptyScanDraft('FETAL_GROWTH', [null]);
  Object.assign(d.fetuses[0]!, { bpd: '71', hc: '262,5', ac: '240', fl: '53', heartRate: '148', presentation: 'CEPHALIC' });
  return d;
};
const growth = measurementsOf(growthDraft(), at);
const template = { id: 't1', measureKind: 'FETAL_GROWTH' as const, isDefault: true, descriptionText: `Tim thai [${ULTRASOUND_TOKENS.HEART_RATE}].`, conclusionText: `Thai [${ULTRASOUND_TOKENS.GESTATION}].` };
const blank: ReportDraft = { templateId: '', scan: null, description: '', descriptionSource: null, conclusion: '', conclusionSource: null };

describe('nhập số đo siêu âm', () => {
  it('đọc số có dấu phẩy, kích thước và danh sách nang', () => {
    expect([parseNumber('62,5'), parseNumber(' 62.5 '), parseNumber(''), parseNumber('62,55'), parseNumber('-1')]).toEqual([62.5, 62.5, null, Number.NaN, Number.NaN]);
    expect([parseSize('30 x 18,5'), parseSize('28'), parseSize(''), parseSize('30 x'), parseSize('1x2x3')]).toEqual([{ length: 30, width: 18.5 }, { length: 28, width: null }, null, 'INVALID', 'INVALID']);
    expect([parseSizes('19, 12'), parseSizes('19 12,5'), parseSizes('9,5'), parseSizes(''), parseSizes('a')]).toEqual([[19, 12], [19, 12.5], [9.5], [], 'INVALID']);
  });

  it('báo lỗi theo ô, chỉ ở ô của loại mẫu đang chọn', () => {
    const d = growthDraft();
    d.fetuses[0]!.bpd = '7100';
    d.fetuses[0]!.heartRate = '148,5';
    d.endometrium = 'abc';
    expect(Object.keys(scanErrors(d))).toEqual(['fetus.0.bpd', 'fetus.0.heartRate']);
    const g = { ...d, kind: 'GYNECOLOGY' as const, rightOvary: '30', masses: [{ location: '', kind: '', size: '', note: '' }] };
    expect(Object.keys(scanErrors(g)).sort()).toEqual(['endometrium', 'mass.0.kind', 'mass.0.size', 'rightOvary']);
  });

  it('tính cân nặng, tuổi thai; đọc lại bản đã lưu ra đúng số đã gõ', () => {
    expect(gestationalDaysAt(at)).toBe(196);
    expect([gestationalDaysAt({ dueDate: null, on: at.on }), gestationalDaysAt({ dueDate: '2030-01-01', on: at.on })]).toEqual([null, null]);
    expect(growth.fetuses[0]!.efwGram).toBeGreaterThan(900);
    expect(measurementsOf(scanDraft(growth), at)).toEqual(growth);
    expect(scanDraft(growth).fetuses[0]!.hc).toBe('262,5');
  });

  it('tên thai theo hồ sơ, thiếu tên thì đánh số', () => {
    const p = { fetusCount: 2, fetusNames: ['Thai A'] } as Parameters<typeof fetusNamesOf>[0];
    expect([fetusNamesOf(p), fetusNamesOf(null)]).toEqual([['Thai A', 'Thai 2'], [null]]);
  });
});

describe('câu theo mẫu', () => {
  it('câu tự cập nhật theo số cho tới khi sửa tay; đổi mẫu giữ số đã nhập', () => {
    const d = { ...applyTemplate(blank, template, [null]), scan: growthDraft() };
    expect(reportTexts(d, growth)).toEqual({ description: expect.stringContaining('148') as string, conclusion: expect.stringContaining('28 tuần') as string });
    expect(reportTexts({ ...d, conclusion: 'Sửa tay', conclusionSource: null }, growth).conclusion).toBe('Sửa tay');
    expect(applyTemplate(d, { ...template, id: 't2', measureKind: 'MORPHOLOGY' }, [null]).scan!.fetuses[0]!.bpd).toBe('71');
  });

  it('mở lại bản đã lưu: câu còn nguyên thì theo mẫu tiếp, câu đã sửa thì giữ', () => {
    const texts = reportTexts({ ...applyTemplate(blank, template, [null]), scan: growthDraft() }, growth);
    const d = adoptTemplate({ ...blank, scan: scanDraft(growth), description: `${texts.description} Thêm.`, conclusion: texts.conclusion }, growth, [template]);
    expect([d.templateId, d.descriptionSource, d.conclusionSource]).toEqual(['t1', null, template.conclusionText]);
  });

  it('mẫu tự dùng: mặc định trước, một mẫu duy nhất, mẫu chỉ có chữ thì không', () => {
    const other = { ...template, id: 't2', isDefault: false };
    expect([initialTemplate([other, template])?.id, initialTemplate([other])?.id, initialTemplate([other, { ...other, id: 't3' }]), initialTemplate([{ ...template, measureKind: null }])]).toEqual(['t1', 't2', null, null]);
  });
});

const section = { itemId: 'i1', indicators: [], measurements: null, descriptionText: null, conclusionText: null, noFetalSexConfirmed: false, isFetal: true, images: [], ultrasound: { pregnancy: { dueDate: at.dueDate, fetusCount: 1, fetusNames: [] } } } as unknown as ParaclinicalResultSection;
describe('chữ chỉ giới tính thai', () => {
  it('nêu đúng mục có chữ, siêu âm phụ khoa thì không xét', () => {
    const d = { ...initDraft(section), scan: growthDraft(), description: 'Thai nhi là bé trai', conclusion: 'Bình thường' };
    expect(fetalSexFields(section, d, at.on)).toEqual(['Mô tả']);
    expect(fetalSexFields(section, { ...d, scan: emptyScanDraft('GYNECOLOGY', [null]) }, at.on)).toEqual([]);
    expect(toSaveSection(section, d, at.on)).toMatchObject({ itemId: 'i1', conclusionText: 'Bình thường', noFetalSexConfirmed: false, measurements: { kind: 'FETAL_GROWTH' } });
  });
});

const scan = (p: Partial<PregnancyUltrasound>): PregnancyUltrasound => ({ itemId: 'i1', encounterId: 'e1', serviceName: 'Siêu âm thai', status: 'COMPLETED', on: at.on, resultedAt: '2026-12-28T02:25:00.000Z', gestationalDays: 196, measurements: growth, ...p });
const twins: UltrasoundMeasurements = { ...growth, fetuses: ['Thai A', 'Thai B'].map((name, i) => ({ ...growth.fetuses[0]!, name, heartRate: 140 + i })) };
const list = (...items: PregnancyUltrasound[]) => ({ fetusCount: 1, fetusNames: [], items }) as PregnancyUltrasoundListResponse;

describe('các lần siêu âm của thai kỳ', () => {
  it('biểu đồ: cũ nhất trước, lần đang nhập thay bản đã lưu, mỗi thai một đường', () => {
    const scans = growthScans(list(scan({}), scan({ itemId: 'i0', on: '2026-11-30', gestationalDays: 168 }), scan({ itemId: 'x', measurements: null })), { itemId: 'i1', on: at.on, gestationalDays: 196, measurements: twins });
    expect(scans.map((s) => s.itemId)).toEqual(['i0', 'i1']);
    const chart = growthChart('EFW', scans);
    expect(chart.series.map((s) => [s.name, s.points.length])).toEqual([[null, 1], ['Thai A', 1], ['Thai B', 1]]);
    expect(chart.curves.map((c) => [c.percentile, c.values.length])).toEqual([5, 10, 50, 90, 95].map((p) => [p, 27]));
    for (const c of chart.curves) expect(Math.max(...c.values)).toBeLessThanOrEqual(chart.max);
    expect(growthChart('AC', growthScans(list(scan({ gestationalDays: 70 })))).latest).toBeNull();
    expect(spreadLabels([10, 11, 40], 10)[1]! - spreadLabels([10, 11, 40], 10)[0]!).toBe(10);
  });

  it('dòng phụ theo trạng thái', () => {
    expect([scanSummary(scan({ status: 'ORDERED' })), scanSummary(scan({ status: 'RESULTED' })), scanSummary(scan({}))]).toEqual(['Chưa gọi vào phòng', 'Đã nhập kết quả, chờ duyệt', expect.stringMatching(/^28 tuần\. Cân nặng ước tính 1\.\d{3} g$/)]);
    expect(scanSummary(scan({ measurements: twins }))).toMatch(/thai A .+, thai B /);
    expect(scanSummary(scan({ measurements: null }))).toBe('28 tuần');
  });

  it('phiếu khám thai: số ngoài khoảng 10 đến 90 mới tô đỏ', () => {
    const rows = scanFindings(growth, 196);
    expect(rows.map((r) => r.label)).toEqual(['Cân nặng ước tính', 'Chu vi bụng thai', 'Chu vi đầu', 'Xương đùi']);
    for (const [key, i] of [['AC', 1], ['HC', 2]] as const) {
      const side = percentileOf(key, 196, key === 'AC' ? 240 : 262.5)!.side;
      expect(rows[i]!.parts[0]!.alert).toBe(side !== 'NORMAL');
    }
    const small = { ...growth, fetuses: [{ ...growth.fetuses[0]!, ac: 200 }] };
    expect([hasOutOfRange(small, 196), scanFindings(small, 196)[1]!.parts[0]!.alert, hasOutOfRange(small, null)]).toEqual([true, true, false]);
  });

  it('chỉ lấy siêu âm của chính lượt khám, không đè số bác sĩ đã gõ', () => {
    expect([scanOfEncounter(list(scan({})), 'e2'), scanOfEncounter(list(scan({ measurements: { ...emptyMeasurements('FETAL_GROWTH', [emptyFetus()]) } })), 'e1'), scanOfEncounter(list(scan({})), 'e1')?.itemId]).toEqual([null, null, 'i1']);
    const draft = (heartRate: string, name: string | null = null) => ({ name, heartRate, presentation: '', movement: '' }) as Parameters<typeof fillFromScan>[0][number];
    expect(fillFromScan([draft('')], growth)[0]).toMatchObject({ heartRate: '148', presentation: 'CEPHALIC' });
    expect(fillFromScan([draft('150')], growth)[0]).toMatchObject({ heartRate: '150', presentation: 'CEPHALIC' });
    expect(fillFromScan([draft('', 'Thai B'), draft('', 'Thai A')], twins).map((f) => f.heartRate)).toEqual(['141', '140']);
    expect([usesScan([draft('150')], growth), usesScan(fillFromScan([draft('')], growth), growth)]).toEqual([false, true]);
  });

  it('bảng in tóm tắt: mỗi thai một dòng', () => {
    expect(scanTable(null)).toEqual([]);
    expect(scanTable(list(scan({ measurements: twins }))).map((r) => [r[0], r[1], r.length])).toEqual([['28/12/2026, thai A', '28 tuần', 7], ['28/12/2026, thai B', '28 tuần', 7]]);
  });
});
