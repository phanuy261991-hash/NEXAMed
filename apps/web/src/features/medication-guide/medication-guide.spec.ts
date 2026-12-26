import { describe, expect, it } from 'vitest';
import type { MedicationGuide, MedicationGuideItem } from '@nexamed/shared';
import { buildGuideText } from './medication-guide';

const item = (patch: Partial<MedicationGuideItem>): MedicationGuideItem => ({
  id: 'i1',
  patientName: 'Thuốc A',
  doseMorning: 0,
  doseNoon: 0,
  doseAfternoon: 0,
  doseEvening: 0,
  durationDays: 5,
  doseMode: 'SCHEDULED',
  singleDose: null,
  doseUnitName: null,
  unitCode: 'VIEN',
  routeName: null,
  usageTiming: null,
  instruction: null,
  ...patch,
});
const guide = (patch: Partial<MedicationGuide>): MedicationGuide => ({
  patientFullName: 'Nguyễn Gia Bảo',
  patientDob: '2025-10-10',
  weightGram: 9800,
  signedAt: '2026-12-25T03:42:00.000Z',
  doctorName: 'BS. Khoa',
  advice: null,
  followUpDate: null,
  items: [],
  ...patch,
});
const unitName = (code: string) => (code === 'VIEN' ? 'Viên' : code);

describe('buildGuideText', () => {
  it('bệnh nhi: tuổi theo tháng tính tới ngày ký đơn, cân nặng số lẻ, ngày khám lại kèm thứ', () => {
    expect(buildGuideText(guide({ followUpDate: '2026-12-30' }), unitName)).toMatchObject({ isChild: true, ageText: '14 tháng', weightText: '9,8 kg', dateText: '25/12/2026', followUpText: 'Thứ Tư, 30/12/2026' });
  });

  it('đủ 16 tuổi thì không còn gọi là bé; chưa đo cân nặng thì bỏ trống', () => {
    expect(buildGuideText(guide({ patientDob: '2010-12-26' }), unitName).isChild).toBe(true);
    expect(buildGuideText(guide({ patientDob: '2010-12-25', weightGram: null }), unitName)).toMatchObject({ isChild: false, weightText: null });
  });

  it('liều theo đơn vị liều viết số thập phân, theo viên viết phân số; buổi không dùng là null', () => {
    const { scheduled } = buildGuideText(
      guide({ items: [item({ doseMorning: 2.5, doseEvening: 5, doseUnitName: 'ml', unitCode: 'HOP' }), item({ id: 'i2', doseNoon: 0.5, instruction: ' Uống sau ăn ' })] }),
      unitName,
    );
    expect(scheduled[0]!.doses).toEqual(['2,5 ml', null, null, '5 ml']);
    expect(scheduled[1]).toMatchObject({ no: 2, doses: [null, '½ viên', null, null], instruction: 'Uống sau ăn' });
  });

  it('đơn vị liều viết hoa chữ đầu trong danh mục thì in chữ thường, ký hiệu giữ nguyên', () => {
    const dose = (doseUnitName: string) => buildGuideText(guide({ items: [item({ doseMorning: 2, doseUnitName })] }), unitName).scheduled[0]!.doses![0];
    expect([dose('Giọt'), dose('mL'), dose('IU')]).toEqual(['2 giọt', '2 mL', '2 IU']);
  });

  it('thuốc khi cần đứng sau, đánh số liền; dòng không ghi liều buổi nào thì không có khung buổi', () => {
    const text = buildGuideText(
      guide({ items: [item({ id: 'prn', doseMode: 'AS_NEEDED', singleDose: 5, doseUnitName: 'ml', durationDays: null }), item({ id: 'x', unitCode: null, instruction: 'Bôi vùng da khô' })] }),
      unitName,
    );
    expect(text.scheduled).toEqual([{ id: 'x', no: 1, name: 'Thuốc A', days: 5, doses: null, instruction: 'Bôi vùng da khô' }]);
    expect(text.asNeeded).toMatchObject([{ id: 'prn', no: 2, dose: '5 ml' }]);
  });

  it('cách dùng ghép từ đường dùng, thời điểm và phần bác sĩ gõ thêm', () => {
    const text = buildGuideText(guide({ items: [item({ routeName: 'Uống', usageTiming: 'BEFORE_MEAL', instruction: 'Lắc đều' })] }), () => '');
    expect(text.scheduled[0]!.instruction).toBe('Uống trước ăn. Lắc đều');
  });
});
