import { describe, expect, it } from 'vitest';
import type { AntenatalExamContent, AntenatalMilestone, AntenatalVisit } from '@nexamed/shared';
import { bloodGroupText, dangerSignsFor, kickCountDays, summaryPaper, visitPaper, type AntenatalPrintData } from './print-model';
import { REGISTER_ROWS_PER_SHEET, registerRangeError, registerSheets } from './register-model';

const exam: AntenatalExamContent = {
  edema: 'NONE', anemia: 'NONE', urineProtein: 'NEGATIVE', hemoglobinGPerL: null, pelvis: null, fundalHeightMm: 140, abdominalGirthMm: null,
  fetuses: [{ name: null, heartRate: 148, presentation: null, movement: null }], counseling: ['NUTRITION'], counselingNote: '', conclusion: 'Thai phát triển bình thường', birthPrognosis: null, nextVisitNote: '',
};
const visit = (encounterId: string, visitOn: string, gestationalDays: number, weightGram: number): AntenatalVisit => ({
  encounterId, visitOn, gestationalDays, doctorName: 'Phạm Minh Đức', exam,
  vitals: { weightGram, heightMm: 1560, bpSystolic: 112, bpDiastolic: 70, pulse: null, urineProtein: null, fundalHeightMm: null, abdominalGirthMm: null, measuredAt: '', byName: null },
});
const milestone = (m: Partial<AntenatalMilestone>): AntenatalMilestone => ({ key: 'K', name: 'Mốc', fromDay: 0, toDay: 98, fromOn: null, toOn: null, status: 'DONE', doneOn: '2026-10-01', resultText: null, place: null, note: null, services: [], ...m });
const signs: AntenatalPrintData['dangerSigns'] = ['Đau bụng\nRa máu', 'Đau bụng\nRa nước', 'Phù\n'];
const data: AntenatalPrintData = {
  patient: { fullName: 'Trần Thị Mẫu', patientCode: 'BN000001', dob: '1990-03-14', phone: '0900000021', allergens: [{ name: 'Penicillin' }] as AntenatalPrintData['patient']['allergens'] },
  episode: { dueDate: '2027-06-26', datingMethod: 'ULTRASOUND', fetusCount: 1, riskLevel: 'HIGH', riskFactors: [], riskOther: 'huyết áp cao' },
  visits: [visit('e2', '2026-12-28', 100, 56_800), visit('e1', '2026-11-30', 72, 55_000)],
  fetusCount: 1, prePregnancyWeightGram: 54_000, heightMm: 1560, gestationalDays: 100,
  milestones: [milestone({ name: 'Nhóm máu', resultText: 'Nhóm máu ABO A, Rh Dương, HGB 118 g/L' }), milestone({ key: 'H', name: 'HIV', resultText: 'Có thông tin hạn chế' }), milestone({ key: 'D', name: 'Độ mờ da gáy', status: 'DECLINED', doneOn: null }), milestone({ key: 'U', status: 'UPCOMING' })],
  history: { para: { term: 1, preterm: 0, abortion: 0, living: 1 }, hasHidden: false },
  medications: { fromPrescriptions: [{ drugName: 'Sắt và acid folic', prescriptionNo: null, signedDate: '2026-12-01', remainingDays: 5 }], external: [], canManage: false },
  dangerSigns: signs,
  ultrasounds: null,
};

describe('giấy in khám thai', () => {
  it('phiếu khám: đúng lần khám, dấu hiệu theo 3 tháng, không in ô nội bộ', () => {
    const p = visitPaper(data, 'e2')!;
    expect([p.order, p.dangerSigns]).toEqual([2, ['Đau bụng', 'Ra nước']]);
    expect(p.info).toContainEqual(['PARA', '1-0-0-1']);
    expect(p.findings).toEqual([['Cân nặng', '56,8 kg, tăng 2,8 kg'], ['Huyết áp', '112/70 mmHg'], ['Phù', 'Không'], ['Protein niệu', 'Âm tính'], ['Bề cao tử cung', '14 cm'], ['Tim thai', '148 lần/phút'], ['Kết luận', 'Thai phát triển bình thường']]);
    expect(visitPaper(data, 'khác')).toBeNull();
  });

  it('người in không xem được hồ sơ thai kỳ hay phần hạn chế: bỏ dự sinh, PARA ghi có thông tin hạn chế', () => {
    const info = visitPaper({ ...data, episode: null, history: { para: null, hasHidden: true } }, 'e2')!.info;
    expect(info.map(([label]) => label)).not.toContain('Dự sinh');
    expect(info).toContainEqual(['PARA', 'Có thông tin hạn chế']);
  });

  it('tóm tắt: lần khám cũ nhất trước, chỉ mốc đã có kết quả, giữ câu che', () => {
    const s = summaryPaper(data, '2026-12-28');
    expect(s.info).toEqual(expect.arrayContaining([['Dự sinh', '26/06/2027, theo siêu âm'], ['Nhóm máu', 'ABO A, Rh Dương'], ['Dị ứng', 'Penicillin'], ['Nguy cơ', 'Nguy cơ cao: huyết áp cao']]));
    expect(s.milestones).toEqual([['Nhóm máu', '01/10/2026', 'Nhóm máu ABO A, Rh Dương, HGB 118 g/L'], ['HIV', '01/10/2026', 'Có thông tin hạn chế'], ['Độ mờ da gáy', '', 'Người bệnh từ chối']]);
    expect(s.visits.map((v) => v[0])).toEqual(['30/11/2026', '28/12/2026']);
    expect(s.medications).toBe('Sắt và acid folic');
  });

  it('dấu hiệu nguy hiểm khi chưa rõ tuổi thai: gộp, không lặp', () => {
    expect([dangerSignsFor(signs, null), dangerSignsFor(signs, 97), dangerSignsFor(signs, 196)]).toEqual([['Đau bụng', 'Ra máu', 'Ra nước', 'Phù'], ['Đau bụng', 'Ra máu'], ['Phù']]);
    expect(bloodGroupText([milestone({ resultText: 'Âm tính' })])).toBe('');
  });

  it('phiếu đếm cử động đủ 14 ngày, qua năm mới đúng ngày', () => {
    expect([kickCountDays('2026-12-28').length, kickCountDays('2026-12-28').at(-1)]).toEqual([14, '10/01/2027']);
  });
});

describe('sổ khám thai', () => {
  it('mỗi nhóm dòng thành hai trang đi liền', () => {
    const rows = Array.from({ length: REGISTER_ROWS_PER_SHEET + 1 }, (_, i) => ({ encounterId: String(i), cells: [], masked: [] }));
    expect(registerSheets(rows, 12, 29).map((s) => [s.rows.length, s.from, s.to])).toEqual([[12, 0, 12], [12, 12, 29], [1, 0, 12], [1, 12, 29]]);
  });
  it('khoảng ngày', () => {
    expect([registerRangeError('2026-01-01', '2026-12-31'), registerRangeError('2026-01-01', '2027-01-02')?.length, registerRangeError('2026-02-01', '2026-01-01')?.length, registerRangeError('', '2026-01-01')?.length].map(Boolean)).toEqual([false, true, true, true]);
  });
});
