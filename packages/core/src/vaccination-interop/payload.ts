import { officialWardCode } from '../geo/official-ward-codes';
import { officialEthnicityCode, officialProvinceCode } from '../medical-record/official-codes';

/** Địa chỉ theo mã nội bộ của danh mục Tỉnh, Phường/Xã. */
export interface ImmunizationAddress {
  provinceCode: string | null;
  wardCode: string | null;
  detail: string | null;
}

export interface ImmunizationPerson {
  fullName: string | null;
  birthYear: number | null;
  nationalId: string | null;
}

/** Dữ liệu hiện tại của bệnh nhân (đọc lại mỗi lần gửi). */
export interface ImmunizationSubjectInput {
  nationalId: string | null;
  fullName: string;
  /** `YYYY-MM-DD`. */
  dob: string;
  gender: string;
  /** Mã danh mục nội bộ. */
  ethnicity: string | null;
  nationality: string | null;
  current: ImmunizationAddress;
  permanent: ImmunizationAddress;
  hometown: ImmunizationAddress;
  birth: ImmunizationAddress;
  birthRegistration: ImmunizationAddress;
  father: ImmunizationPerson;
  mother: ImmunizationPerson;
  /** Người thân ghi ở hồ sơ, khi không phải bố hoặc mẹ. */
  guardianName: string | null;
}

export interface ImmunizationDoseInput {
  /** "Tên vắc-xin gửi đi" ở danh mục; trống thì gửi tên sản phẩm đã tiêm. */
  interopName: string | null;
  productName: string | null;
  vaccineName: string;
  antigen: string | null;
  /** Ngày tiêm giờ Việt Nam, `YYYY-MM-DD`. */
  administeredDate: string;
  doseNo: number;
  batchNo: string | null;
  /** Phản ứng sau tiêm đã ghi nhận; `null` = chưa có kết quả theo dõi hoặc không có phản ứng. */
  reaction: string | null;
}

export interface ImmunizationMissing {
  code: string;
  scope: 'PATIENT' | 'VACCINE';
  message: string;
}

const MAX_VACCINE_NAME = 150;
const MAX_BATCH_NO = 20;
const text = (v: string | null | undefined): string | null => v?.trim() || null;

/** Mã chính thức của một địa chỉ; `null` khi thiếu hoặc hồ sơ cũ gõ tay tên tỉnh/xã. */
export function officialAddress(a: ImmunizationAddress): { province: string; ward: string } | null {
  const province = officialProvinceCode(a.provinceCode);
  const ward = officialWardCode(a.wardCode);
  return province && ward ? { province, ward } : null;
}

const PLACES = [
  ['current', 'CURRENT_ADDRESS', 'Nơi ở hiện tại (tỉnh, xã), sửa ở hồ sơ bệnh nhân'],
  ['permanent', 'PERMANENT_ADDRESS', 'Nơi thường trú (tỉnh, xã)'],
  ['hometown', 'HOMETOWN', 'Quê quán (tỉnh, xã)'],
  ['birth', 'BIRTH_PLACE', 'Nơi sinh (tỉnh, xã)'],
  ['birthRegistration', 'BIRTH_REGISTRATION', 'Nơi khai sinh (tỉnh, xã)'],
] as const;

/** Các mục bắt buộc của bệnh nhân còn thiếu. */
export function missingImmunizationSubject(s: ImmunizationSubjectInput): ImmunizationMissing[] {
  const out: ImmunizationMissing[] = [];
  if (!text(s.nationalId)) out.push({ code: 'NATIONAL_ID', scope: 'PATIENT', message: 'Số định danh cá nhân' });
  if (!officialEthnicityCode(s.ethnicity)) out.push({ code: 'ETHNICITY', scope: 'PATIENT', message: 'Dân tộc' });
  for (const [key, code, message] of PLACES) if (!officialAddress(s[key])) out.push({ code, scope: 'PATIENT', message });
  return out;
}

const sentVaccineName = (d: ImmunizationDoseInput) => text(d.interopName) ?? text(d.productName) ?? d.vaccineName;

/** Các mục của vắc-xin còn thiếu (nhập ở danh mục Vắc-xin; phần mềm không tự điền). */
export function missingImmunizationDose(d: ImmunizationDoseInput): ImmunizationMissing[] {
  const out: ImmunizationMissing[] = [];
  if (!text(d.antigen)) out.push({ code: 'ANTIGEN', scope: 'VACCINE', message: `Kháng nguyên của vắc-xin ${d.vaccineName}, nhập ở danh mục Vắc-xin` });
  if (sentVaccineName(d).length > MAX_VACCINE_NAME) out.push({ code: 'VACCINE_NAME', scope: 'VACCINE', message: `Tên vắc-xin gửi đi của ${d.vaccineName} (tên sản phẩm dài quá ${MAX_VACCINE_NAME} ký tự), nhập ở danh mục Vắc-xin` });
  return out;
}

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** 0 nam, 1 nữ, 2 chưa xác định. */
const genderCode = (g: string) => (g === 'male' ? 0 : g === 'female' ? 1 : 2);

/**
 * Dựng gói `POST /doi_tuong_tiem` theo Quyết định 96/QĐ-PB mục 5. CHỈ gọi khi hai hàm `missing*` đều trả rỗng. Ô không bắt buộc mà không có dữ liệu thì bỏ khỏi gói,
 * không gửi giá trị đoán; số lô dài quá 20 ký tự cũng bỏ vì cắt ngắn sẽ thành số lô sai.
 */
export function buildImmunizationPayload(s: ImmunizationSubjectInput, d: ImmunizationDoseInput, facilityName: string): Record<string, string | number> {
  const place = (a: ImmunizationAddress) => {
    const codes = officialAddress(a);
    if (!codes) throw new Error('Thiếu địa chỉ bắt buộc.');
    return codes;
  };
  const [current, permanent, hometown, birth, registration] = [s.current, s.permanent, s.hometown, s.birth, s.birthRegistration].map(place) as [ReturnType<typeof place>, ReturnType<typeof place>, ReturnType<typeof place>, ReturnType<typeof place>, ReturnType<typeof place>];
  const batchNo = text(d.batchNo);
  const optional: Record<string, string | null> = {
    DiaChiChiTietNoiSinh: text(s.birth.detail),
    DiaChiChiTietNoiDKKhaiSinh: text(s.birthRegistration.detail),
    // Tên trường nguyên văn trong tài liệu cho "Địa chỉ chi tiết quê quán".
    QueQuanNoiDKKhaiSinh: text(s.hometown.detail),
    DiaChiChiTietNoiThuongTru: text(s.permanent.detail),
    DiaChiChiTietNoiOHienTai: text(s.current.detail),
    TenBo: text(s.father.fullName),
    NamSinhBo: s.father.birthYear ? String(s.father.birthYear) : null,
    CMTBo: text(s.father.nationalId),
    TenMe: text(s.mother.fullName),
    NamSinhMe: s.mother.birthYear ? String(s.mother.birthYear) : null,
    CMTMe: text(s.mother.nationalId),
    TenNguoiBaoHo: text(s.guardianName),
    QuocTich: s.nationality && /^[A-Z]{3}$/.test(s.nationality) ? s.nationality : null,
    SoLo: batchNo && batchNo.length <= MAX_BATCH_NO ? batchNo : null,
    PhanUngSauTiem: text(d.reaction)?.slice(0, 255) ?? null,
  };
  return {
    SoDinhDanh: s.nationalId!.trim(),
    HoVaTen: s.fullName,
    NgayThangNamSinh: ddmmyyyy(s.dob),
    GioiTinh: genderCode(s.gender),
    MaDanToc: officialEthnicityCode(s.ethnicity)!,
    MaTinhNoiSinh: birth.province,
    MaXaNoiSinh: birth.ward,
    MaTinhNoiDKKhaiSinh: registration.province,
    MaXaNoiDKKhaiSinh: registration.ward,
    MaTinhQueQuan: hometown.province,
    MaXaQueQuan: hometown.ward,
    MaTinhNoiThuongTru: permanent.province,
    MaXaNoiThuongTru: permanent.ward,
    MaTinhNoiOHienTai: current.province,
    MaXaNoiOHienTai: current.ward,
    TenVacXin: sentVaccineName(d),
    NgayTiem: ddmmyyyy(d.administeredDate),
    ThuTuMuiTiem: d.doseNo,
    CoSoTiem: facilityName,
    KhangNguyen: d.antigen!.trim(),
    ...Object.fromEntries(Object.entries(optional).filter((e): e is [string, string] => e[1] !== null)),
  };
}

/** Quan hệ người thân ghi tự do ở hồ sơ → bố hay mẹ (để lấy sẵn tên), không nhận ra thì `null`. */
export function parentRoleOf(relationship: string | null | undefined): 'father' | 'mother' | null {
  const r = (relationship ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+(đẻ|ruột)$/, '');
  if (['bố', 'ba', 'cha', 'bố/cha', 'cha/bố'].includes(r)) return 'father';
  if (['mẹ', 'má'].includes(r)) return 'mother';
  return null;
}
