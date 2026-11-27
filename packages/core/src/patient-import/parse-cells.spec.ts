import { describe, expect, it } from 'vitest';
import { parseImportDate, parseImportGender, parseImportNationalId, parseImportPhone, patientIdentityKey } from './parse-cells';

const ok = <T>(value: T | null) => ({ ok: true, value });
const bad = { ok: false };

describe('parseImportDate', () => {
  it('nhận dd/mm/yyyy theo thứ tự ngày-tháng-năm, một hoặc hai chữ số, nhiều dấu phân cách', () => {
    expect(parseImportDate('12/03/1985')).toEqual(ok('1985-03-12'));
    expect(parseImportDate('2/3/1985')).toEqual(ok('1985-03-02'));
    expect(parseImportDate('12-03-1985')).toEqual(ok('1985-03-12'));
    expect(parseImportDate('12.03.1985')).toEqual(ok('1985-03-12'));
    expect(parseImportDate(' 12/03/1985 ')).toEqual(ok('1985-03-12'));
  });
  it('nhận yyyy-mm-dd (kể cả có giờ) — dạng bộ đọc đổi ô ngày thật sang', () => {
    expect(parseImportDate('1985-03-12')).toEqual(ok('1985-03-12'));
    expect(parseImportDate('1985-03-12T00:00:00.000Z')).toEqual(ok('1985-03-12'));
  });
  it('nhận số thứ tự ngày của Excel (31118 = 12/03/1985)', () => {
    expect(parseImportDate(31118)).toEqual(ok('1985-03-12'));
  });
  it('ngày không tồn tại, tháng 13, năm 2 chữ số, chỉ có năm → lỗi', () => {
    expect(parseImportDate('31/02/1990')).toEqual(bad);
    expect(parseImportDate('12/13/1990')).toEqual(bad);
    expect(parseImportDate('12/03/85')).toEqual(bad);
    expect(parseImportDate('1985')).toEqual(bad);
    expect(parseImportDate(1985)).toEqual(bad);
    expect(parseImportDate('không rõ')).toEqual(bad);
    expect(parseImportDate('01/01/1899')).toEqual(bad);
  });
  it('ô trống → null (người gọi tự báo thiếu)', () => {
    expect(parseImportDate(null)).toEqual(ok(null));
    expect(parseImportDate('')).toEqual(ok(null));
    expect(parseImportDate('   ')).toEqual(ok(null));
  });
});

describe('parseImportGender', () => {
  it('Nam/Nữ/Khác không phân biệt hoa thường và dấu', () => {
    expect(parseImportGender('Nam')).toEqual(ok('male'));
    expect(parseImportGender('NỮ')).toEqual(ok('female'));
    expect(parseImportGender('nu')).toEqual(ok('female'));
    expect(parseImportGender('Khác')).toEqual(ok('other'));
    expect(parseImportGender('female')).toEqual(ok('female'));
  });
  it('giá trị lạ → lỗi, trống → null', () => {
    expect(parseImportGender('Không rõ')).toEqual(bad);
    expect(parseImportGender('')).toEqual(ok(null));
  });
});

describe('parseImportPhone', () => {
  it('bỏ khoảng trắng, chấm, gạch, ngoặc', () => {
    expect(parseImportPhone('0912 345 678')).toEqual(ok('0912345678'));
    expect(parseImportPhone('0912.345.678')).toEqual(ok('0912345678'));
    expect(parseImportPhone('(028) 3822-1234')).toEqual(ok('02838221234'));
  });
  it('đổi +84 và 84 (11 chữ số) về 0', () => {
    expect(parseImportPhone('+84912345678')).toEqual(ok('0912345678'));
    expect(parseImportPhone('84912345678')).toEqual(ok('0912345678'));
  });
  it('ô kiểu số 9 chữ số: Excel đã nuốt số 0 đầu → thêm lại; chuỗi 9 chữ số giữ nguyên', () => {
    expect(parseImportPhone(912345678)).toEqual(ok('0912345678'));
    expect(parseImportPhone('912345678')).toEqual(ok('912345678'));
  });
  it('ngắn quá, dài quá, có chữ → lỗi', () => {
    expect(parseImportPhone('0912 34')).toEqual(bad);
    expect(parseImportPhone('09123456789012345')).toEqual(bad);
    expect(parseImportPhone('091234abc8')).toEqual(bad);
  });
});

describe('parseImportNationalId', () => {
  it('12 chữ số (CCCD) hoặc 9 chữ số (CMND cũ)', () => {
    expect(parseImportNationalId('079085123456')).toEqual(ok('079085123456'));
    expect(parseImportNationalId('079 085 123 456')).toEqual(ok('079085123456'));
    expect(parseImportNationalId('123456789')).toEqual(ok('123456789'));
  });
  it('ô kiểu số mất số 0 đầu → thêm lại', () => {
    expect(parseImportNationalId(79085123456)).toEqual(ok('079085123456'));
    expect(parseImportNationalId(12345678)).toEqual(ok('012345678'));
  });
  it('10 hoặc 11 chữ số (dạng chuỗi), có chữ → lỗi', () => {
    expect(parseImportNationalId('0790851234')).toEqual(bad);
    expect(parseImportNationalId('07908512345')).toEqual(bad);
    expect(parseImportNationalId('07908512345A')).toEqual(bad);
  });
});

describe('patientIdentityKey', () => {
  it('cùng người dù khác hoa thường, dấu, khoảng trắng', () => {
    expect(patientIdentityKey('Nguyễn  Văn An', '1985-03-12')).toBe(patientIdentityKey('nguyen van an', '1985-03-12'));
  });
  it('khác ngày sinh thì khác khoá', () => {
    expect(patientIdentityKey('Nguyễn Văn An', '1985-03-12')).not.toBe(patientIdentityKey('Nguyễn Văn An', '1985-03-13'));
  });
});
