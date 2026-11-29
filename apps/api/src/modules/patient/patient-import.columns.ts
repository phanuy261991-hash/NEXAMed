import { PATIENT_IMPORT_EXAMPLE_PREFIX } from '@nexamed/shared';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';

/**
 * Định nghĩa cột + dữ liệu ví dụ của file Excel "Bệnh nhân" (docs/DECISIONS.md #308) — MỘT nguồn dùng chung cho file mẫu và bộ đọc nên hai nơi không lệch nhau. Tiêu đề cột = nhãn + dấu hiệu:
 * ` *` bắt buộc. Nhãn KHÔNG được chứa `*` hay `(` — bộ đọc cắt từ ký tự đó trở đi để lấy lại nhãn. `aliases` là tên gọi khác thường gặp trong sổ
 * bệnh nhân của phòng khám ("Phái", "Nơi ở", "Mã BN"...) để file có sẵn vẫn được nhận diện mà không phải đổi tiêu đề.
 */
export type PatientColumnRequirement = 'required' | 'optional';

export interface PatientImportColumn extends ImportColumnBase {
  requirement: PatientColumnRequirement;
}

export const SHEET_PATIENTS = 'Bệnh nhân';
export const SHEET_GUIDE = 'Hướng dẫn';
export const SHEET_CATALOG = 'Danh mục hiện có';

/** Tên cột dùng trong thông báo lỗi dòng — luôn lấy từ `label` để thông báo và tiêu đề file không lệch nhau. */
export const COLUMN = {
  fullName: 'Họ và tên',
  dob: 'Ngày sinh',
  gender: 'Giới tính',
  phone: 'Số điện thoại',
  nationalId: 'CCCD/CMND',
  legacyCode: 'Mã hồ sơ cũ',
  address: 'Địa chỉ',
  ward: 'Phường/Xã',
  province: 'Tỉnh/Thành',
  ethnicity: 'Dân tộc',
  nationality: 'Quốc tịch',
  occupation: 'Nghề nghiệp',
} as const;

const REQUIREMENT_MARK: Record<PatientColumnRequirement, string> = {
  required: ' *',
  optional: '',
};

export function patientColumnHeaderText(column: PatientImportColumn): string {
  return column.label + REQUIREMENT_MARK[column.requirement];
}

export const PATIENT_COLUMNS: PatientImportColumn[] = [
  {
    key: 'fullName',
    label: COLUMN.fullName,
    requirement: 'required',
    width: 28,
    aliases: ['Họ tên', 'Tên bệnh nhân', 'Tên khách hàng', 'Tên BN', 'Tên KH'],
    guide: `Họ tên đầy đủ, tối đa 200 ký tự. KHÔNG đặt họ tên bắt đầu bằng "${PATIENT_IMPORT_EXAMPLE_PREFIX}" — dòng đó được coi là dòng ví dụ và bị bỏ qua.`,
  },
  {
    key: 'dob',
    label: COLUMN.dob,
    requirement: 'required',
    width: 14,
    date: true,
    aliases: ['Ngày tháng năm sinh'],
    guide: 'Ngày/tháng/năm đầy đủ, dạng dd/mm/yyyy (ví dụ 12/03/1985) hoặc ô ngày của Excel. Chỉ có năm sinh, năm 2 chữ số hoặc ngày ở tương lai là lỗi.',
  },
  { key: 'gender', label: COLUMN.gender, requirement: 'required', width: 12, aliases: ['Phái', 'Giới'], guide: 'Nam, Nữ hoặc Khác.' },
  {
    key: 'phone',
    label: COLUMN.phone,
    requirement: 'required',
    width: 16,
    text: true,
    aliases: ['Điện thoại', 'SĐT', 'SDT', 'Di động', 'Số ĐT'],
    guide: 'Chỉ gồm chữ số (8 đến 15 chữ số), có thể có khoảng trắng hoặc dấu chấm ngăn cách, ví dụ 0912 345 678. +84 được đổi về 0.',
  },
  {
    key: 'nationalId',
    label: COLUMN.nationalId,
    requirement: 'optional',
    width: 16,
    text: true,
    aliases: ['CCCD', 'CMND', 'Số CCCD', 'Số CMND', 'Căn cước', 'Số căn cước'],
    guide: 'CCCD 12 chữ số hoặc CMND cũ 9 chữ số. Bắt buộc với người từ 18 tuổi NẾU phòng khám bật "Bắt buộc CCCD từ 18 tuổi" ở Cấu hình chung (đúng quy tắc khi thêm hồ sơ tay); tắt công tắc hoặc dưới 18 tuổi thì để trống được. Có ghi thì phải đúng định dạng. Mỗi số chỉ thuộc một hồ sơ.',
  },
  {
    key: 'legacyCode',
    label: COLUMN.legacyCode,
    requirement: 'optional',
    width: 16,
    text: true,
    aliases: ['Mã BN', 'Mã bệnh nhân', 'Mã khách hàng', 'Mã KH', 'Mã hồ sơ'],
    guide: 'Mã bệnh nhân trong sổ/phần mềm cũ, tối đa 50 ký tự. Mã bệnh nhân mới do hệ thống cấp (file không tự đặt mã); mã cũ được lưu lại để tìm kiếm và đối chiếu.',
  },
  { key: 'address', label: COLUMN.address, requirement: 'optional', width: 32, aliases: ['Nơi ở', 'Địa chỉ liên hệ', 'Địa chỉ thường trú'], guide: 'Số nhà, đường (hoặc cả địa chỉ nếu sổ cũ không tách cột), tối đa 255 ký tự.' },
  { key: 'ward', label: COLUMN.ward, requirement: 'optional', width: 18, aliases: ['Phường', 'Xã'], guide: 'Phường/Xã (chữ tự do).' },
  { key: 'province', label: COLUMN.province, requirement: 'optional', width: 18, aliases: ['Tỉnh', 'Thành phố'], guide: 'Tỉnh/Thành phố (chữ tự do).' },
  {
    key: 'ethnicity',
    label: COLUMN.ethnicity,
    requirement: 'optional',
    width: 16,
    guide: 'Gõ TÊN dân tộc (Kinh, Tày...). Tên chưa có trong danh mục thì chọn mục có sẵn hoặc tạo mới ở bước "Ghép tên" của hộp nhập.',
  },
  { key: 'nationality', label: COLUMN.nationality, requirement: 'optional', width: 16, guide: 'Gõ TÊN quốc tịch (Việt Nam...). Tên chưa có trong danh mục xử lý ở bước "Ghép tên".' },
  { key: 'occupation', label: COLUMN.occupation, requirement: 'optional', width: 20, guide: 'Gõ TÊN nghề nghiệp. Tên chưa có trong danh mục xử lý ở bước "Ghép tên".' },
];

/** Dữ liệu ví dụ trong file mẫu (3 dòng) — Họ tên bắt đầu bằng `VD-` nên bị bỏ qua khi nhập. */
export const PATIENT_EXAMPLES: ImportRecord[] = [
  { fullName: 'VD-Nguyễn Văn An', dob: '12/03/1985', gender: 'Nam', phone: '0912345678', nationalId: '079085123456', legacyCode: 'BN-0001', address: '12 Lê Lợi', ward: 'Bến Nghé', province: 'TP. Hồ Chí Minh', ethnicity: 'Kinh', nationality: 'Việt Nam', occupation: 'Nhân viên văn phòng' },
  { fullName: 'VD-Lê Thị Hoa', dob: '05/07/1992', gender: 'Nữ', phone: '0988111222', nationalId: '079192654321', legacyCode: 'BN-0002', address: '45 Trần Hưng Đạo', province: 'TP. Hồ Chí Minh' },
  { fullName: 'VD-Trần Bảo Ngọc', dob: '20/11/2018', gender: 'Nữ', phone: '0903456789', legacyCode: 'BN-0003', address: '8 Nguyễn Trãi' },
];
