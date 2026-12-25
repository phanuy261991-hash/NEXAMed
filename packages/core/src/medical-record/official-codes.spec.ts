import { describe, expect, it } from 'vitest';
import { PROVINCE_ITEMS } from '../geo/data';
import { ETHNICITY_ITEMS } from '../reference-catalog/data';
import { officialEthnicityCode, officialProvinceCode } from './official-codes';

const byName = (items: readonly { code: string; name: string }[], name: string): string => items.find((i) => i.name === name)!.code;

describe('mã chính thức trên biểu mẫu Bộ Y tế', () => {
  it('đủ 34 tỉnh, không trùng, đúng tên (Quyết định 19/2025/QĐ-TTg)', () => {
    const codes = PROVINCE_ITEMS.map((p) => officialProvinceCode(p.code));
    expect(codes).not.toContain(null);
    expect(new Set(codes).size).toBe(34);
    const expected = {
      'Thành phố Hà Nội': '01', 'Tỉnh Cao Bằng': '04', 'Tỉnh Tuyên Quang': '08', 'Tỉnh Điện Biên': '11', 'Tỉnh Lai Châu': '12', 'Tỉnh Sơn La': '14', 'Tỉnh Lào Cai': '15',
      'Tỉnh Thái Nguyên': '19', 'Tỉnh Lạng Sơn': '20', 'Tỉnh Quảng Ninh': '22', 'Tỉnh Bắc Ninh': '24', 'Tỉnh Phú Thọ': '25', 'Thành phố Hải Phòng': '31', 'Tỉnh Hưng Yên': '33',
      'Tỉnh Ninh Bình': '37', 'Tỉnh Thanh Hóa': '38', 'Tỉnh Nghệ An': '40', 'Tỉnh Hà Tĩnh': '42', 'Tỉnh Quảng Trị': '44', 'Thành phố Huế': '46', 'Thành phố Đà Nẵng': '48',
      'Tỉnh Quảng Ngãi': '51', 'Tỉnh Gia Lai': '52', 'Tỉnh Khánh Hòa': '56', 'Tỉnh Đắk Lắk': '66', 'Tỉnh Lâm Đồng': '68', 'Tỉnh Đồng Nai': '75', 'Thành phố Hồ Chí Minh': '79',
      'Tỉnh Tây Ninh': '80', 'Tỉnh Đồng Tháp': '82', 'Tỉnh Vĩnh Long': '86', 'Tỉnh An Giang': '91', 'Thành phố Cần Thơ': '92', 'Tỉnh Cà Mau': '96',
    };
    expect(Object.fromEntries(PROVINCE_ITEMS.map((p) => [p.name, officialProvinceCode(p.code)]))).toEqual(expected);
  });

  it('đủ 54 dân tộc, không trùng, đúng tên ở các mục hệ thống đánh số khác', () => {
    const codes = ETHNICITY_ITEMS.map((e) => officialEthnicityCode(e.code));
    expect([...codes].sort()).toEqual(Array.from({ length: 54 }, (_, i) => String(i + 1).padStart(2, '0')));
    const expected = { Kinh: '01', Tày: '02', Hoa: '04', Khmer: '05', Mường: '06', Ngái: '11', 'Ê Đê': '12', 'Ba Na': '13', 'Xơ Đăng': '14', 'Kơ Ho': '16', Chăm: '17', 'Khơ Mú': '29', Co: '30', Kháng: '33', 'Hà Nhì': '35', 'La Hủ': '41', Lự: '42', 'Pà Thẻn': '46', 'Si La': '50', 'Rơ Măm': '54' };
    for (const [name, code] of Object.entries(expected)) expect(officialEthnicityCode(byName(ETHNICITY_ITEMS, name)), name).toBe(code);
  });

  it('mã lạ hoặc rỗng → null (ô để trống)', () => {
    for (const code of [null, undefined, '', '0', '99', 'DT-KHAC']) {
      expect(officialProvinceCode(code)).toBeNull();
      expect(officialEthnicityCode(code)).toBeNull();
    }
  });
});
