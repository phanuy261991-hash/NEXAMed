/**
 * Lịch tiêm chủng mở rộng của Bộ Y tế — dữ liệu nạp sẵn cho danh mục vắc-xin (docs/DECISIONS.md #341, N4 lát 2d).
 *
 * NGUỒN DUY NHẤT: Điều 1 khoản 1 Thông tư 10/2024/TT-BYT ngày 13/06/2024 (hiệu lực 01/08/2024, thay Thông tư 38/2017/TT-BYT),
 * bản gốc ký số trên vanban.chinhphu.vn (docid=210413). Mỗi dòng bên dưới chép đúng một dòng "Vắc xin / Đối tượng / Lịch tiêm" của bảng,
 * KHÔNG suy diễn thêm số mũi hay mốc tuổi. Chỉ có lịch TRẺ EM; lịch uốn ván cho phụ nữ có thai (4 trường hợp theo tiền sử) KHÔNG nạp
 * vì một vắc-xin chỉ có một lịch mũi — bác sĩ tự nhập nếu cần. Vắc-xin dịch vụ ngoài chương trình (HPV, phế cầu, cúm...) không thuộc văn bản này.
 * Chú thích (*) của văn bản: "khoảng cách giữa các lần tiêm chủng mỗi 01 tháng được tính ít nhất là 28 ngày".
 * Bác sĩ phải đối chiếu lại với văn bản hiện hành trước khi dùng (banner trên màn hình danh mục nhắc việc này).
 *
 * Thuần dữ liệu, không phụ thuộc framework; người nạp (`seed-byt-vaccines.ts` ở API) chỉ "tạo nếu thiếu theo `sourceRef`".
 */
export type BytAgeUnit = 'DAY' | 'MONTH' | 'YEAR';
export type BytIntervalUnit = 'DAY' | 'WEEK' | 'MONTH';

export interface BytVaccineDose {
  isBooster: boolean;
  /** Tuổi tối thiểu được tiêm mũi này ("khi trẻ đủ …"). */
  minAge: { value: number; unit: BytAgeUnit };
  /** Khoảng cách tối thiểu so với MŨI TRƯỚC ("ít nhất … sau lần trước"). */
  minInterval?: { value: number; unit: BytIntervalUnit };
  /** Câu chữ của văn bản khi mô hình mũi/tuổi/khoảng cách không diễn đạt hết. */
  note?: string;
}

export interface BytVaccineSchedule {
  /** Tên hiển thị trong danh mục. */
  name: string;
  /** Bệnh phòng ngừa, đúng tên cột "Các bệnh truyền nhiễm" của văn bản. */
  disease: string;
  /** Khoá ổn định để "tạo nếu thiếu" (lưu vào `vaccine.source_ref`) — KHÔNG đổi sau khi đã phát hành. */
  sourceRef: string;
  doses: readonly BytVaccineDose[];
}

const SOURCE = 'Thông tư 10/2024/TT-BYT, Điều 1 khoản 1';
const MONTH_NOTE = 'Khoảng cách 01 tháng tính ít nhất 28 ngày.';

/** 3 mũi cơ bản lúc đủ 02 tháng, mỗi mũi cách mũi trước ít nhất 01 tháng. */
const primaryThree = (note = MONTH_NOTE): BytVaccineDose[] => [
  { isBooster: false, minAge: { value: 2, unit: 'MONTH' } },
  { isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' }, note },
  { isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
];

const boosterAt18Months: BytVaccineDose = { isBooster: true, minAge: { value: 18, unit: 'MONTH' }, note: 'Tiêm nhắc lại khi trẻ đủ 18 tháng tuổi.' };

export const BYT_VACCINE_SCHEDULES: readonly BytVaccineSchedule[] = [
  {
    name: 'Viêm gan B đơn giá (trẻ sơ sinh)',
    disease: 'Bệnh viêm gan vi rút B',
    sourceRef: `${SOURCE}, mục 1, vắc xin viêm gan B đơn giá`,
    doses: [{ isBooster: false, minAge: { value: 0, unit: 'DAY' }, note: 'Liều sơ sinh: tiêm trong vòng 24 giờ sau khi sinh.' }],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần viêm gan B',
    disease: 'Bệnh viêm gan vi rút B',
    sourceRef: `${SOURCE}, mục 1, vắc xin phối hợp có chứa thành phần viêm gan B`,
    doses: primaryThree(),
  },
  {
    name: 'Vắc-xin lao (BCG)',
    disease: 'Bệnh lao',
    sourceRef: `${SOURCE}, mục 2, vắc xin lao`,
    doses: [{ isBooster: false, minAge: { value: 0, unit: 'DAY' }, note: 'Tiêm một lần cho trẻ trong vòng 01 tháng sau khi sinh.' }],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần bạch hầu',
    disease: 'Bệnh bạch hầu',
    sourceRef: `${SOURCE}, mục 3, vắc xin phối hợp có chứa thành phần bạch hầu`,
    doses: [...primaryThree(), boosterAt18Months],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần bạch hầu giảm liều',
    disease: 'Bệnh bạch hầu',
    sourceRef: `${SOURCE}, mục 3, vắc xin phối hợp có chứa thành phần bạch hầu giảm liều`,
    doses: [{ isBooster: true, minAge: { value: 7, unit: 'YEAR' }, note: 'Tiêm nhắc lại khi trẻ đủ 7 tuổi.' }],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần ho gà',
    disease: 'Bệnh ho gà',
    sourceRef: `${SOURCE}, mục 4, vắc xin phối hợp có chứa thành phần ho gà`,
    doses: [...primaryThree(), boosterAt18Months],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần uốn ván (trẻ em)',
    disease: 'Bệnh uốn ván',
    sourceRef: `${SOURCE}, mục 5, vắc xin phối hợp có chứa thành phần uốn ván (nhắc lại lúc 18 tháng)`,
    doses: [...primaryThree(), boosterAt18Months],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần uốn ván (nhắc lại lúc 7 tuổi)',
    disease: 'Bệnh uốn ván',
    sourceRef: `${SOURCE}, mục 5, vắc xin phối hợp có chứa thành phần uốn ván (nhắc lại lúc 7 tuổi)`,
    doses: [{ isBooster: true, minAge: { value: 7, unit: 'YEAR' }, note: 'Tiêm nhắc lại khi trẻ đủ 7 tuổi.' }],
  },
  {
    name: 'Vắc-xin bại liệt uống',
    disease: 'Bệnh bại liệt',
    sourceRef: `${SOURCE}, mục 6, vắc xin bại liệt uống`,
    doses: primaryThree(),
  },
  {
    name: 'Vắc-xin bại liệt tiêm',
    disease: 'Bệnh bại liệt',
    sourceRef: `${SOURCE}, mục 6, vắc xin bại liệt tiêm`,
    doses: [
      { isBooster: false, minAge: { value: 5, unit: 'MONTH' } },
      { isBooster: false, minAge: { value: 9, unit: 'MONTH' } },
    ],
  },
  {
    name: 'Vắc-xin Haemophilus influenzae típ b (đơn giá hoặc phối hợp)',
    disease: 'Bệnh do Haemophilus influenzae típ b',
    sourceRef: `${SOURCE}, mục 7, vắc xin Haemophilus influenzae típ b`,
    doses: primaryThree(),
  },
  {
    name: 'Vắc-xin có thành phần sởi',
    disease: 'Bệnh sởi',
    sourceRef: `${SOURCE}, mục 8, vắc xin có chứa thành phần sởi`,
    doses: [{ isBooster: false, minAge: { value: 9, unit: 'MONTH' }, note: 'Tiêm khi trẻ đủ 9 tháng tuổi.' }],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần sởi',
    disease: 'Bệnh sởi',
    sourceRef: `${SOURCE}, mục 8, vắc xin phối hợp có chứa thành phần sởi`,
    doses: [{ isBooster: false, minAge: { value: 18, unit: 'MONTH' }, note: 'Tiêm khi trẻ đủ 18 tháng tuổi.' }],
  },
  {
    name: 'Vắc-xin viêm não Nhật Bản B',
    disease: 'Bệnh viêm não Nhật Bản B',
    sourceRef: `${SOURCE}, mục 9, vắc xin viêm não Nhật Bản B`,
    doses: [
      { isBooster: false, minAge: { value: 1, unit: 'YEAR' } },
      { isBooster: false, minAge: { value: 1, unit: 'YEAR' }, minInterval: { value: 1, unit: 'WEEK' }, note: 'Tiêm lần 2: 1 – 2 tuần sau lần 1.' },
      { isBooster: false, minAge: { value: 1, unit: 'YEAR' }, note: 'Tiêm lần 3: 1 năm sau lần 1 (tính từ mũi 1, không phải mũi 2).' },
    ],
  },
  {
    name: 'Vắc-xin phối hợp có thành phần rubella',
    disease: 'Bệnh rubella',
    sourceRef: `${SOURCE}, mục 10, vắc xin phối hợp có chứa thành phần rubella`,
    doses: [{ isBooster: false, minAge: { value: 18, unit: 'MONTH' }, note: 'Tiêm khi trẻ đủ 18 tháng tuổi.' }],
  },
  {
    name: 'Vắc-xin Rota (uống)',
    disease: 'Bệnh tiêu chảy do vi rút Rota',
    sourceRef: `${SOURCE}, mục 11, vắc xin Rota`,
    doses: [
      { isBooster: false, minAge: { value: 2, unit: 'MONTH' } },
      { isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' }, note: MONTH_NOTE },
    ],
  },
];
