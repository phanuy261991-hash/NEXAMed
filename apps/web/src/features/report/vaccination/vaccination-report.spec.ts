import { describe, expect, it } from 'vitest';
import type { VaccinationDoseReport, VaccinationNotGivenReport, VaccinationPackReport, VaccinationRegisterRow } from '@nexamed/shared';
import { reportsOfEnabledPacks } from '../report-catalog';
import { countOrDash, describeDoseChange, dueBadge, parseVaccinationReportTab, percentFixed, reactionBadge, reactionRowLabel } from './vaccination-report-model';
import { buildVaccinationDosesPrintSpec, buildVaccinationNotGivenPrintSpec, buildVaccinationPacksPrintSpec, buildVaccinationRegisterPrintSpec } from './vaccination-print-builders';

const ctx = { from: '2026-12-01', to: '2026-12-22', scopeLabel: null };
const now = new Date('2026-12-22T02:14:00Z');
const head = { generatedAt: now.toISOString(), from: ctx.from, to: ctx.to, branchCount: 1 };
const patient = { patientId: 'p', patientCode: 'BN000214', patientName: 'Trương Mỹ Ánh' };

describe('nhãn báo cáo tiêm chủng', () => {
  it('tab lạ về tab đầu', () => {
    expect(parseVaccinationReportTab('packs')).toBe('packs');
    expect(parseVaccinationReportTab('x')).toBe('doses');
    expect(parseVaccinationReportTab(null)).toBe('doses');
  });

  it('định dạng số, tỷ lệ, so với kỳ trước', () => {
    expect(countOrDash(0)).toBe('–');
    expect(countOrDash(1234)).toBe('1.234');
    expect(percentFixed(5)).toBe('5,0%');
    expect(percentFixed(null)).toBe('–');
    expect(describeDoseChange(8)).toEqual({ text: '▲ 8,0% so với kỳ trước', tone: 'good' });
    expect(describeDoseChange(-12.5)).toEqual({ text: '▼ 12,5% so với kỳ trước', tone: 'bad' });
    expect(describeDoseChange(0).text).toBe('Không đổi so với kỳ trước');
    expect(describeDoseChange(null).text).toBe('Kỳ trước chưa có mũi nào');
  });

  it('badge đến hạn và sau tiêm', () => {
    expect(dueBadge(-14)).toEqual({ label: 'Quá hạn 14 ngày', tone: 'danger' });
    expect(dueBadge(0)).toEqual({ label: 'Hôm nay', tone: 'warning' });
    expect(dueBadge(3).label).toBe('Còn 3 ngày');
    expect(reactionBadge(null)).toEqual({ label: 'Đang theo dõi', tone: 'info' });
    expect(reactionBadge('SEVERE').label).toBe('Cần xử lý');
    expect(reactionRowLabel('SEVERE')).toBe('Phản ứng cần xử lý');
  });
});

it('danh mục báo cáo: gói Tiêm chủng tắt thì không có báo cáo tiêm chủng', () => {
  const ids = (packs: Parameters<typeof reportsOfEnabledPacks>[0]) => reportsOfEnabledPacks(packs).filter((r) => r.group === 'Tiêm chủng').map((r) => r.id);
  expect(ids([])).toEqual([]);
  expect(ids(['vaccination'])).toEqual(['vaccination-doses', 'vaccination-register', 'vaccination-not-given', 'vaccination-packs']);
  expect(reportsOfEnabledPacks([]).length).toBeGreaterThan(10);
});

describe('bản in', () => {
  const doses: VaccinationDoseReport = {
    ...head,
    summary: { pack: 1, single: 1, total: 2, patients: 2, previousTotal: 0, changePercent: null, packPercent: 50, singlePercent: 50, dosesPerPatient: 1 },
    byVaccine: [{ vaccineId: 'v', vaccineName: 'Cúm', dose1: 2, dose2: 0, dose3: 0, dose4Plus: 0, pack: 1, single: 1, total: 2 }],
    byAge: [{ group: 'UNDER_2M', patients: 2, doses: 2, percent: 100 }],
    byBranch: [{ branchId: 'b', branchName: 'Quận 1', pack: 1, single: 1, total: 2 }],
  };

  it('Mũi đã tiêm: tổng cộng, bộ lọc; bảng chi nhánh chỉ khi gộp nhiều chi nhánh', () => {
    const spec = buildVaccinationDosesPrintSpec(doses, { ...ctx, filterLines: ['Vắc-xin: Cúm'] }, now);
    expect(spec.title).toBe('Báo cáo mũi đã tiêm');
    expect(spec.landscape).toBeUndefined();
    expect(spec.subtitleLines).toEqual(['Từ 01/12/2026 đến 22/12/2026', 'Vắc-xin: Cúm']);
    expect(spec.infoLines).toEqual(['Mũi đã tiêm: 2 · Người tiêm: 2 · Trong gói: 1 · Tiêm lẻ: 1']);
    expect(spec.sections.map((s) => s.title)).toEqual(['Theo vắc-xin và mũi', 'Theo nhóm tuổi']);
    expect(spec.sections[0]!.rows).toEqual([['Cúm', '2', '–', '–', '–', '1', '1', '2']]);
    expect(spec.sections[0]!.totalRows).toEqual([['Tổng cộng', '2', '–', '–', '–', '1', '1', '2']]);
    expect(spec.note).toBe('In lúc 22/12/2026 09:14');
    expect(buildVaccinationDosesPrintSpec({ ...doses, branchCount: 2 }, ctx, now).sections.map((s) => s.title)).toContain('Theo chi nhánh');
  });

  it('Sổ tiêm: giấy ngang, ô hai dòng, ghi rõ khi bị cắt', () => {
    const row: VaccinationRegisterRow = { recordId: 'r', administeredAt: '2026-12-22T01:42:00Z', ...patient, patientDob: '2026-06-14', vaccineName: 'Phế cầu', doseNo: 3, productName: 'Prevenar 13', batchNo: 'PC26-0418', expiryDate: '2027-08-31', kind: 'PACK', nurseName: 'Trần Thu Hà', branchName: 'Quận 1', reaction: null };
    const spec = buildVaccinationRegisterPrintSpec([row], 1, ctx, now);
    expect(spec.landscape).toBe(true);
    expect(spec.sections[0]!.rows[0]).toEqual(['1', '22/12/2026\n08:42', 'Trương Mỹ Ánh\nBN000214', '14/06/2026', 'Phế cầu, mũi 3\nPrevenar 13', 'PC26-0418', '31/08/2027', 'Trong gói', 'Trần Thu Hà', 'Đang theo dõi']);
    expect(spec.note).toBe('Tổng 1 mũi · In lúc 22/12/2026 09:14');
    expect(buildVaccinationRegisterPrintSpec([row], 6000, ctx, now).note).toContain('Chỉ in 1 trong 6.000 mũi');
  });

  it('Không tiêm: tiền chờ hoàn, mũi trong gói không có số tiền', () => {
    const report: VaccinationNotGivenReport = {
      ...head,
      summary: { notGiven: 1, notGivenPercent: 50, pendingRefundAmount: 0, pendingRefundCount: 0, administered: 1, mild: 0, mildPercent: 0, severe: 1, severePercent: 100, earlyLeave: 0 },
      reasons: [{ reason: 'FEVER', pack: 1, single: 0, total: 1 }],
      reactions: [{ reaction: 'SEVERE', doses: 1, percent: 100 }],
      notGivenItems: [{ orderItemId: 'i', date: '2026-12-18', ...patient, vaccineName: 'Cúm', doseNo: 1, kind: 'PACK', reason: 'FEVER', note: 'Đo 38,2°C', money: 'RETURNED_TO_PACK', amount: null, branchName: 'Quận 1' }],
      reactionItems: [{ recordId: 'r', date: '2026-12-19', ...patient, vaccineName: 'Cúm', doseNo: 1, batchNo: null, reaction: 'SEVERE', note: null, branchName: 'Quận 1' }],
    };
    const spec = buildVaccinationNotGivenPrintSpec(report, ctx, now);
    expect(spec.sections[2]!.rows[0]).toEqual(['18/12/2026', 'Trương Mỹ Ánh\nBN000214', 'Cúm, mũi 1', 'Trong gói', 'Sốt\nĐo 38,2°C', 'Trả về gói', '–']);
    expect(spec.sections[3]!.rows[0]).toEqual(['19/12/2026', 'Trương Mỹ Ánh\nBN000214', 'Cúm, mũi 1', '', 'Cần xử lý', '']);
  });

  it('Gói và mũi đến hạn: có người nhà và số điện thoại', () => {
    const report: VaccinationPackReport = {
      ...head,
      today: '2026-12-22',
      dueUntil: '2027-01-21',
      summary: { packs: 0, amount: 0, doses: 0, given: 0, remaining: 0, overdue: 1, upcoming: 0 },
      packs: [],
      dueTotal: 1,
      dueItems: [{ packItemId: 'x', ...patient, patientDob: '2026-02-03', guardianName: 'Chị Hồng', phone: '0900000214', vaccineName: 'Phế cầu', doseNo: 3, packName: 'Gói 0-12 tháng', plannedDate: '2026-12-08', daysLeft: -14, appointmentDate: null, branchName: 'Quận 1' }],
    };
    const spec = buildVaccinationPacksPrintSpec(report, ctx, now);
    expect(spec.sections[0]!.totalRows).toEqual([]);
    expect(spec.sections[1]!.rows[0]).toEqual(['Trương Mỹ Ánh\nBN000214', '03/02/2026', 'Chị Hồng\n0900000214', 'Phế cầu, mũi 3', 'Gói 0-12 tháng', '08/12/2026', 'Quá hạn 14 ngày', 'Chưa có']);
  });
});
