import { describe, expect, it } from 'vitest';
import { prescriptionDrugName, prescriptionRouteName, toxicFirst } from './prescription-drug-name';

const one = (name: string, concentration: string | null, ingredient: string, strengthText: string | null = null, isTraditional = false) => ({
  name,
  concentration,
  isTraditional,
  ingredients: [{ name: ingredient, strengthText }],
});

describe('prescriptionDrugName (Thông tư 26/2025, Điều 6 khoản 5)', () => {
  it.each([
    ['tên không kèm hàm lượng', one('Panadol', '500mg', 'Paracetamol'), 'paracetamol (Panadol) 500mg', 'Panadol (paracetamol) 500mg'],
    ['hàm lượng nằm sẵn trong tên', one('Panadol 500 mg', '500 mg', 'Paracetamol'), 'paracetamol (Panadol) 500mg', 'Panadol (paracetamol) 500mg'],
    ['tên chỉ kèm con số', one('Hapacol 150', '150mg', 'Paracetamol'), 'paracetamol (Hapacol) 150mg', 'Hapacol (paracetamol) 150mg'],
    ['chưa ghi hàm lượng thuốc, lấy của hoạt chất', one('Nolvadex', null, 'Tamoxifen', '20mg'), 'tamoxifen (Nolvadex) 20mg', 'Nolvadex (tamoxifen) 20mg'],
    ['tên thương mại trùng hoạt chất', one('Paracetamol 500mg', '500mg', 'Paracetamol'), 'paracetamol 500mg', 'paracetamol 500mg'],
    ['không có hàm lượng nào', one('Panadol', null, 'Paracetamol'), 'paracetamol (Panadol)', 'Panadol (paracetamol)'],
    ['dung dịch', one('Ventolin', '2 mg / 5 ml', 'Salbutamol'), 'salbutamol (Ventolin) 2mg/5ml', 'Ventolin (salbutamol) 2mg/5ml'],
  ])('một hoạt chất: %s', (_label, input, onPrescription, forPatient) => {
    expect(prescriptionDrugName(input)).toBe(onPrescription);
    expect(prescriptionDrugName(input, 'patient')).toBe(forPatient);
  });

  it('nhiều hoạt chất, thuốc cổ truyền và thuốc chưa khai hoạt chất giữ tên thương mại', () => {
    const two = { name: 'Augmentin 1g', concentration: '875mg/125mg', isTraditional: false, ingredients: [{ name: 'Amoxicilin', strengthText: null }, { name: 'Acid clavulanic', strengthText: null }] };
    expect(prescriptionDrugName(two)).toBe('Augmentin 1g');
    expect(prescriptionDrugName(one('Bổ phế', null, 'Cát cánh', null, true))).toBe('Bổ phế');
    expect(prescriptionDrugName({ name: 'Thuốc lạ', concentration: '5mg', isTraditional: false, ingredients: [] }, 'patient')).toBe('Thuốc lạ');
  });
});

describe('đường dùng và thứ tự dòng', () => {
  it('tên viết tắt đổi sang tên đầy đủ, tên thường giữ nguyên', () => {
    expect(prescriptionRouteName({ name: 'Uống', fullName: 'Đường uống' })).toBe('Uống');
    expect(prescriptionRouteName({ name: 'Tiêm IV', fullName: 'Tiêm tĩnh mạch' })).toBe('Tiêm tĩnh mạch');
    expect(prescriptionRouteName({ name: 'Khác', fullName: 'Đường dùng khác' })).toBe('Đường dùng khác');
    expect(prescriptionRouteName({ name: 'Tiêm IV', fullName: null })).toBe('Tiêm IV');
  });

  it('thuốc độc lên đầu, các dòng còn lại giữ thứ tự', () => {
    expect(toxicFirst(['a', 'X', 'b', 'Y'], (i) => i === i.toUpperCase())).toEqual(['X', 'Y', 'a', 'b']);
  });
});
