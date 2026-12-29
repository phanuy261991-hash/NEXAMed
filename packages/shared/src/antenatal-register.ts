import { z } from 'zod';

/** Sổ khám thai, mẫu A3/CSYT (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Ô chữ do máy chủ dựng nên trang, bản in và Excel luôn giống nhau. */
export const ANTENATAL_REGISTER_COLUMNS = [
  'TT',
  'Họ và tên',
  'Ngày sinh',
  'ĐDCN/ Giấy tờ tùy thân',
  'Thẻ BHYT',
  'Địa chỉ',
  'Nghề nghiệp',
  'Dân tộc',
  'Ngày khám thai',
  'Tiền sử sức khỏe & sinh đẻ',
  'Ngày đầu kinh cuối/ Tuần thai/ Dự kiến sinh',
  'Lần có thai thứ mấy',
  'Trọng lượng mẹ',
  'Chiều cao mẹ',
  'Huyết áp',
  'Chiều cao TC',
  'Vòng bụng',
  'Khung chậu',
  'Thiếu máu/ Huyết sắc tố',
  'Protein niệu',
  'XN HIV',
  'XN GM',
  'XN VGB',
  'XN đường huyết',
  'Tim thai',
  'Ngôi thai',
  'Tiên lượng đẻ',
  'Người khám',
  'Ghi chú',
] as const;
/** Mẫu in chia hai phần: cột 1 đến 12, rồi 13 đến 29. */
export const ANTENATAL_REGISTER_FIRST_PART = 12;
export const ANTENATAL_REGISTER_MASK = 'Hạn chế';

export const ANTENATAL_REGISTER_LIMITS = { days: 366, screenRows: 1_000, exportRows: 10_000 } as const;

const dateOnly = z.string().date('Ngày không hợp lệ.');
const DAY_MS = 86_400_000;
export const antenatalRegisterQuerySchema = z
  .object({ from: dateOnly, to: dateOnly, doctorId: z.string().uuid().optional() })
  .refine((q) => q.from <= q.to, { message: 'Từ ngày phải trước Đến ngày.', path: ['to'] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / DAY_MS < ANTENATAL_REGISTER_LIMITS.days, { message: 'Chọn khoảng tối đa 1 năm.', path: ['to'] });
export type AntenatalRegisterQuery = z.infer<typeof antenatalRegisterQuerySchema>;

export const antenatalRegisterRowSchema = z.object({
  encounterId: z.string().uuid(),
  /** Đúng thứ tự `columns`; xuống dòng bằng `\n`, chưa có thì rỗng. */
  cells: z.array(z.string()),
  /** Vị trí các ô bị che với người đang xem. */
  masked: z.array(z.number().int()),
});
export type AntenatalRegisterRow = z.infer<typeof antenatalRegisterRowSchema>;

export const antenatalRegisterResponseSchema = z.object({
  columns: z.array(z.string()),
  firstPart: z.number().int(),
  rows: z.array(antenatalRegisterRowSchema),
  /** Còn lượt khám thai ngoài số dòng trả về. */
  truncated: z.boolean(),
});
export type AntenatalRegisterResponse = z.infer<typeof antenatalRegisterResponseSchema>;
