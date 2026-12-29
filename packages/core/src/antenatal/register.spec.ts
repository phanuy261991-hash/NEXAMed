import { describe, expect, it } from 'vitest';
import { ANTENATAL_REGISTER_COLUMNS, type AntenatalExamContent } from '@nexamed/shared';
import { buildAntenatalRegisterRow, withDoctorTitle, type RegisterPregnancy, type RegisterVisit } from './register';

const exam: AntenatalExamContent = {
  edema: 'NONE', anemia: 'NONE', urineProtein: null, hemoglobinGPerL: 112, pelvis: 'NORMAL', fundalHeightMm: 320, abdominalGirthMm: 980,
  fetuses: [{ name: null, heartRate: 142, presentation: 'CEPHALIC', movement: null }],
  counseling: [], counselingNote: '', conclusion: 'Theo dõi tiền sản giật', birthPrognosis: 'RISK', nextVisitNote: '',
};
const pregnancy = (p: Partial<RegisterPregnancy>): RegisterPregnancy => ({ year: 2022, outcome: 'TERM', livingCount: 1, deliveryMethodName: 'Sinh mổ', restricted: false, careEpisodeId: null, ...p });
const visit = (extra: Partial<RegisterVisit> = {}): RegisterVisit => ({
  index: 1, encounterId: 'e1', careEpisodeId: 'c1', visitOn: '2026-12-28',
  patient: { fullName: 'Trần Thị Mẫu', dob: '1998-08-09', nationalId: '079198000611', insuranceCardNo: null, address: '15 Kỳ Đồng', occupation: 'Kế toán', ethnicity: 'Kinh', conditions: [], personalHistory: null },
  history: { pregnancies: [pregnancy({})], manualPara: null, hasRestrictedNote: false, surgeries: null, gynecologicalDiseases: null },
  canViewRestricted: false, lastPeriodOn: '2026-05-02', gestationalDays: 240, dueDate: '2027-02-06', heightMm: 1560,
  vitals: { weightGram: 64_800, heightMm: 1560, bpSystolic: 144, bpDiastolic: 92, pulse: null, urineProtein: 'PLUS_1', fundalHeightMm: null, abdominalGirthMm: null, measuredAt: '', byName: null },
  exam, doctorName: 'Phạm Minh Đức',
  results: [
    { encounterId: 'e0', signedOn: '2026-08-01', hasHidden: true, values: [{ valueText: 'Có thông tin hạn chế', antenatalUse: 'HIV' }, { valueText: 'Âm tính', antenatalUse: 'HBSAG' }] },
    { encounterId: 'e0', signedOn: '2026-11-01', hasHidden: false, values: [{ valueText: '4.6', antenatalUse: 'GLUCOSE' }, { valueText: '8.1', antenatalUse: 'GLUCOSE' }] },
  ],
  ...extra,
});
/** Ô theo số cột in trên mẫu. */
const at = (row: { cells: string[] }, column: number) => row.cells[column - 1];

describe('buildAntenatalRegisterRow', () => {
  it('đủ 29 ô đúng thứ tự mẫu, số đo thiếu ở phiếu lấy từ sinh hiệu', () => {
    const row = buildAntenatalRegisterRow(visit());
    expect(row.cells).toHaveLength(ANTENATAL_REGISTER_COLUMNS.length);
    expect(row.cells).toEqual([
      '1', 'Trần Thị Mẫu', '09/08/1998', '079198000611', '', '15 Kỳ Đồng', 'Kế toán', 'Kinh', '28/12/2026', 'PARA 1-0-0-1, sinh mổ 2022', '02/05/2026\n34 tuần 2 ngày\n06/02/2027', '2',
      '64,8', '156', '144/92', '32', '98', 'Bình thường', 'Không, 11,2', '1+', 'Hạn chế', '', 'Âm tính', '4,6; 8,1', '142', 'Đầu', 'Đẻ có nguy cơ', 'BS. Phạm Minh Đức', 'Theo dõi tiền sản giật',
    ]);
    expect(row.masked).toEqual([20]);
  });

  it('HIV, giang mai: chưa xét nghiệm thì để trống; người được xem thấy kết quả; quên che ở nguồn vẫn bị che ở đây', () => {
    const results = [{ encounterId: 'e0', signedOn: '2026-08-01', hasHidden: false, values: [{ valueText: 'Âm tính', antenatalUse: 'HIV' as const }] }];
    expect(at(buildAntenatalRegisterRow(visit({ results: [] })), 21)).toBe('');
    expect(at(buildAntenatalRegisterRow(visit({ results, canViewRestricted: true })), 21)).toBe('Âm tính');
    expect(at(buildAntenatalRegisterRow(visit({ results })), 21)).toBe('Hạn chế');
  });

  it('kết quả sau ngày khám chỉ tính khi do chính lượt này chỉ định', () => {
    const late = (encounterId: string) => visit({ results: [{ encounterId, signedOn: '2026-12-30', hasHidden: false, values: [{ valueText: 'Âm tính', antenatalUse: 'HBSAG' }] }] });
    expect(at(buildAntenatalRegisterRow(late('e1')), 23)).toBe('Âm tính');
    expect(at(buildAntenatalRegisterRow(late('khác')), 23)).toBe('');
  });

  it('tiền sử có phá thai: che PARA và lần có thai, không lộ dòng bị che', () => {
    const history = { ...visit().history!, pregnancies: [pregnancy({}), pregnancy({ year: 2020, outcome: 'ABORTION', restricted: true, livingCount: null, deliveryMethodName: null })] };
    const hidden = buildAntenatalRegisterRow(visit({ history, results: [] }));
    expect([at(hidden, 10), at(hidden, 12), hidden.masked]).toEqual(['Có thông tin hạn chế, sinh mổ 2022', 'Hạn chế', [11]]);
    const shown = buildAntenatalRegisterRow(visit({ history, canViewRestricted: true }));
    expect([at(shown, 10), at(shown, 12)]).toEqual(['PARA 1-0-1-1, sinh mổ 2022', '3']);
  });

  it('thai kỳ đã kết thúc: lần sinh do chính hồ sơ này ghi không tính vào tiền sử của các lần khám', () => {
    const history = { ...visit().history!, pregnancies: [pregnancy({}), pregnancy({ year: 2026, careEpisodeId: 'c1' }), pregnancy({ year: 2028, careEpisodeId: 'c2' })] };
    expect(at(buildAntenatalRegisterRow(visit({ history })), 12)).toBe('2');
  });

  it('đa thai ghi từng thai; chưa có tiền sử thì để trống', () => {
    const fetuses = [{ name: 'Thai A', heartRate: 146, presentation: 'CEPHALIC' as const, movement: null }, { name: 'Thai B', heartRate: 152, presentation: 'BREECH' as const, movement: null }];
    const row = buildAntenatalRegisterRow(visit({ history: null, exam: { ...exam, fetuses, conclusion: '' } }));
    expect([at(row, 10), at(row, 12), at(row, 25), at(row, 26), at(row, 29)]).toEqual(['', '', 'A 146, B 152', 'A đầu, B mông', 'Hai thai']);
  });

  it('tên bác sĩ có sẵn học vị thì giữ nguyên', () => {
    expect([withDoctorTitle('Lê An'), withDoctorTitle('BS. Lê An'), withDoctorTitle('ThS.BS Lê An')]).toEqual(['BS. Lê An', 'BS. Lê An', 'ThS.BS Lê An']);
  });
});
