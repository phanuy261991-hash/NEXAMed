import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESCRIPTION_INFO_CONFIG, type PrescriptionPrintInfo } from '@nexamed/shared';
import { ALL_ON_PRESCRIPTION_INFO, formatWeightKg, resolvePrescriptionPrintFields } from './prescription-print-fields';

const adult: PrescriptionPrintInfo = {
  patientCode: 'BN2610003068',
  nationalId: '079188001234',
  address: { street: '12 Lê Văn Sỹ' },
  phone: '0933555666',
  weightGram: 54_000,
  ageMonths: 440,
  guardian: null,
  insurance: null,
  pregnancy: null,
  diagnoses: [],
};
const child: PrescriptionPrintInfo = { ...adult, nationalId: null, weightGram: null, ageMonths: 48, guardian: { fullName: 'Nguyễn Văn Nam', relationship: 'Bố' } };
const resolve = (over: Partial<Parameters<typeof resolvePrescriptionPrintFields>[0]> = {}) =>
  resolvePrescriptionPrintFields({ config: ALL_ON_PRESCRIPTION_INFO, kind: 'C', printInfo: adult, addressLine: '12 Lê Văn Sỹ, Phường 14', ...over });

describe('ALL_ON_PRESCRIPTION_INFO', () => {
  it('khớp mặc định ở @nexamed/shared (web chỉ có bản sao, test này chặn lệch)', () => {
    expect(ALL_ON_PRESCRIPTION_INFO).toEqual(DEFAULT_PRESCRIPTION_INFO_CONFIG);
  });
});

describe('formatWeightKg', () => {
  it.each([
    [54_000, '54 kg'],
    [56_500, '56,5 kg'],
    [3_250, '3,25 kg'],
  ])('%i g → %s', (g, text) => expect(formatWeightKg(g)).toBe(text));
});

describe('resolvePrescriptionPrintFields', () => {
  const HIDDEN = { mode: 'hidden' };
  const DOTS = { mode: 'dots' };

  it('người lớn, đơn thường: đủ thông tin; không tháng tuổi, không người đưa trẻ, không mục N/H', () => {
    expect(resolve()).toEqual({
      patientCode: { mode: 'value', value: 'BN2610003068' },
      nationalId: { mode: 'value', value: '079188001234' },
      phone: { mode: 'value', value: '0933555666' },
      weight: { mode: 'value', value: '54 kg' },
      address: { mode: 'value', value: '12 Lê Văn Sỹ, Phường 14' },
      ageText: null,
      escort: null,
      course: false,
      quantityInWords: false,
      receiver: false,
      purchaseWithinDays: 5,
    });
  });

  it('tắt hết mục tuỳ chọn: mục bắt buộc của TT 26/2025 vẫn in', () => {
    const off = { showPatientCode: false, showWeight: false, showCourse: false, showReceiverBox: false, showPurchaseAdvice: false, purchaseWithinDays: 5 };
    const f = resolve({ config: off, kind: 'N' });
    expect([f.patientCode, f.weight]).toEqual([HIDDEN, HIDDEN]);
    expect(f).toMatchObject({ nationalId: { mode: 'value' }, phone: { mode: 'value' }, address: { mode: 'value' }, quantityInWords: true, course: false, receiver: false, purchaseWithinDays: null });
    // Trẻ dưới 72 tháng: cân nặng, tháng tuổi, người đưa trẻ không tắt được.
    expect(resolve({ config: off, printInfo: { ...child, weightGram: 14_000 } })).toMatchObject({ weight: { value: '14 kg' }, ageText: '48 tháng', escort: { name: 'Nguyễn Văn Nam', relationship: 'Bố' } });
  });

  it('thiếu dữ liệu: số giấy tờ tự ẩn, nơi cư trú và điện thoại để dòng chấm', () => {
    const f = resolve({ printInfo: { ...adult, nationalId: null, phone: '', weightGram: null }, addressLine: '' });
    expect([f.nationalId, f.phone, f.address, f.weight]).toEqual([HIDDEN, DOTS, DOTS, HIDDEN]);
    expect(resolve({ printInfo: child }).weight).toEqual(DOTS);
    expect(resolve({ printInfo: { ...child, guardian: null } }).escort).toEqual({ name: null, relationship: null });
  });

  it('mốc 72 tháng', () => {
    expect(resolve({ printInfo: { ...child, ageMonths: 71 } })).toMatchObject({ ageText: '71 tháng', escort: { name: 'Nguyễn Văn Nam' } });
    expect(resolve({ printInfo: { ...child, ageMonths: 72 } })).toMatchObject({ ageText: null, escort: null });
  });

  it('mục riêng đơn N/H; đơn N mua theo đợt nên không in câu thời hạn mua thuốc', () => {
    expect(resolve({ kind: 'N' })).toMatchObject({ course: true, quantityInWords: true, receiver: true, purchaseWithinDays: null });
    expect(resolve({ kind: 'H' })).toMatchObject({ course: false, quantityInWords: false, receiver: true, purchaseWithinDays: 5 });
    for (const kind of ['C', 'Y', null] as const) expect(resolve({ kind })).toMatchObject({ course: false, quantityInWords: false, receiver: false });
    expect(resolve({ config: { ...ALL_ON_PRESCRIPTION_INFO, purchaseWithinDays: 3 } }).purchaseWithinDays).toBe(3);
  });

  it('chưa nạp thông tin bệnh nhân (printInfo = null)', () => {
    expect(resolve({ printInfo: null, addressLine: '' })).toMatchObject({ patientCode: HIDDEN, nationalId: HIDDEN, phone: DOTS, address: DOTS, weight: HIDDEN, ageText: null, escort: null });
  });
});
