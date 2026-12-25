import { describe, expect, it } from 'vitest';
import { buildImmunizationPayload, missingImmunizationDose, missingImmunizationSubject, parentRoleOf, type ImmunizationDoseInput, type ImmunizationSubjectInput } from './payload';
import { immunizationNextLoginAt, immunizationTokenUsable } from './token';

const albá = { provinceCode: '24', wardCode: '60319078', detail: 'Thôn 1' };
const daLat = { provinceCode: '26', wardCode: '70305005', detail: null };
const nobody = { fullName: null, birthYear: null, nationalId: null };
const subject: ImmunizationSubjectInput = {
  nationalId: '052326000001', fullName: 'Trần Bé An', dob: '2026-03-05', gender: 'female', ethnicity: '1', nationality: 'VNM',
  current: albá, permanent: albá, hometown: daLat, birth: daLat, birthRegistration: albá,
  father: nobody, mother: { fullName: 'Nguyễn Thị Mẹ', birthYear: 1995, nationalId: '052195000002' }, guardianName: null,
};
const dose: ImmunizationDoseInput = { interopName: null, productName: 'Hexaxim', vaccineName: '6 trong 1', antigen: 'DTaP-IPV-Hib-HepB', administeredDate: '2026-12-25', doseNo: 2, batchNo: 'LO123', reaction: null };

describe('gói mũi tiêm theo Quyết định 96/QĐ-PB', () => {
  it('đủ dữ liệu: đúng tên trường, mã chính thức, ngày dd/mm/yyyy; ô không có dữ liệu thì bỏ khỏi gói', () => {
    expect(missingImmunizationSubject(subject)).toEqual([]);
    expect(missingImmunizationDose(dose)).toEqual([]);
    expect(buildImmunizationPayload(subject, dose, 'Phòng tiêm A')).toEqual({
      SoDinhDanh: '052326000001', HoVaTen: 'Trần Bé An', NgayThangNamSinh: '05/03/2026', GioiTinh: 1, MaDanToc: '01',
      MaTinhNoiSinh: '68', MaXaNoiSinh: '24846', MaTinhNoiDKKhaiSinh: '52', MaXaNoiDKKhaiSinh: '23954', MaTinhQueQuan: '68', MaXaQueQuan: '24846',
      MaTinhNoiThuongTru: '52', MaXaNoiThuongTru: '23954', MaTinhNoiOHienTai: '52', MaXaNoiOHienTai: '23954',
      TenVacXin: 'Hexaxim', NgayTiem: '25/12/2026', ThuTuMuiTiem: 2, CoSoTiem: 'Phòng tiêm A', KhangNguyen: 'DTaP-IPV-Hib-HepB',
      DiaChiChiTietNoiDKKhaiSinh: 'Thôn 1', DiaChiChiTietNoiThuongTru: 'Thôn 1', DiaChiChiTietNoiOHienTai: 'Thôn 1',
      TenMe: 'Nguyễn Thị Mẹ', NamSinhMe: '1995', CMTMe: '052195000002', QuocTich: 'VNM', SoLo: 'LO123',
    });
  });

  it('tên gửi đi ở danh mục thắng tên sản phẩm; số lô quá 20 ký tự thì bỏ, không cắt', () => {
    const p = buildImmunizationPayload(subject, { ...dose, interopName: 'HEXAXIM 0,5ml', batchNo: 'X'.repeat(21), reaction: 'Phản ứng nhẹ: sưng' }, 'A');
    expect(p).toMatchObject({ TenVacXin: 'HEXAXIM 0,5ml', PhanUngSauTiem: 'Phản ứng nhẹ: sưng' });
    expect(p).not.toHaveProperty('SoLo');
  });

  it('liệt kê đúng mục thiếu; địa chỉ gõ tay coi như thiếu', () => {
    const missing = missingImmunizationSubject({ ...subject, nationalId: ' ', ethnicity: null, current: { provinceCode: 'Gia Lai', wardCode: 'Albá', detail: null }, hometown: { provinceCode: null, wardCode: null, detail: null } });
    expect(missing.map((m) => m.code)).toEqual(['NATIONAL_ID', 'ETHNICITY', 'CURRENT_ADDRESS', 'HOMETOWN']);
    expect(missingImmunizationDose({ ...dose, antigen: null, productName: 'x'.repeat(151) }).map((m) => m.code)).toEqual(['ANTIGEN', 'VACCINE_NAME']);
  });

  it('nhận ra bố, mẹ từ quan hệ ghi tự do', () => {
    expect(['Bố', 'cha ruột', 'BA'].map(parentRoleOf)).toEqual(['father', 'father', 'father']);
    expect(['Mẹ', 'mẹ đẻ', 'Má'].map(parentRoleOf)).toEqual(['mother', 'mother', 'mother']);
    expect(['Bà ngoại', '', null].map(parentRoleOf)).toEqual([null, null, null]);
  });
});

describe('token 6 giờ, lấy lại sau 15 phút', () => {
  const t0 = new Date('2026-12-25T00:00:00Z');
  const after = (min: number) => new Date(t0.getTime() + min * 60_000);
  it('dùng tới trước hạn 10 phút; chỉ đăng nhập lại sau 15 phút', () => {
    expect(immunizationTokenUsable(null, t0)).toBe(false);
    expect(immunizationTokenUsable(t0, after(349))).toBe(true);
    expect(immunizationTokenUsable(t0, after(350))).toBe(false);
    expect(immunizationNextLoginAt(null, t0)).toBeNull();
    expect(immunizationNextLoginAt(t0, after(14))).toEqual(after(15));
    expect(immunizationNextLoginAt(t0, after(15))).toBeNull();
  });
});
