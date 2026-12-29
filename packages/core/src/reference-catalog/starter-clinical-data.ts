/**
 * Danh mục chuyên môn BAN ĐẦU cho công ty MỚI: chỉ số và dịch vụ xét nghiệm thường dùng, dịch vụ hình ảnh kèm mẫu kết quả, mẫu lời dặn.
 * Chỉ nạp lúc tạo công ty (như `starter-seed-data.ts`), phòng khám sửa hoặc ẩn được mọi dòng.
 *
 * - Không có giá: phòng khám tự khai trước khi thu tiền.
 * - Không có khoảng tham chiếu: ngưỡng tuỳ máy và hoá chất của từng nơi, phòng khám khai theo máy của mình.
 * - Mẫu kết quả mô tả trường hợp bình thường, không tự điền vào phiếu; bác sĩ phải chọn mẫu và đọc lại.
 */

export interface StarterLabIndicator {
  name: string;
  abbreviation: string;
  /** Tên đơn vị có trong danh mục "Đơn vị kết quả xét nghiệm"; trống với chỉ số không đơn vị. */
  unit?: string;
  /** Số lẻ thập phân, chỉ với chỉ số dạng số. */
  decimals?: number;
  /** Có danh sách này thì là chỉ số dạng chọn. */
  choices?: readonly string[];
}

const NEG_POS = ['Âm tính', 'Dương tính'] as const;
const DIPSTICK = ['Âm tính', 'Vết', '1+', '2+', '3+', '4+'] as const;

export const STARTER_LAB_INDICATORS: readonly StarterLabIndicator[] = [
  { name: 'Số lượng bạch cầu', abbreviation: 'WBC', unit: '10^9/L', decimals: 2 },
  { name: 'Số lượng hồng cầu', abbreviation: 'RBC', unit: '10^12/L', decimals: 2 },
  { name: 'Huyết sắc tố', abbreviation: 'HGB', unit: 'g/L', decimals: 0 },
  { name: 'Hematocrit', abbreviation: 'HCT', unit: '%', decimals: 1 },
  { name: 'Thể tích trung bình hồng cầu', abbreviation: 'MCV', unit: 'fL', decimals: 1 },
  { name: 'Lượng huyết sắc tố trung bình hồng cầu', abbreviation: 'MCH', unit: 'pg', decimals: 1 },
  { name: 'Nồng độ huyết sắc tố trung bình hồng cầu', abbreviation: 'MCHC', unit: 'g/L', decimals: 0 },
  { name: 'Số lượng tiểu cầu', abbreviation: 'PLT', unit: '10^9/L', decimals: 0 },
  { name: 'Tỷ lệ bạch cầu trung tính', abbreviation: 'NEUT%', unit: '%', decimals: 1 },
  { name: 'Tỷ lệ bạch cầu lympho', abbreviation: 'LYM%', unit: '%', decimals: 1 },
  { name: 'Glucose máu', abbreviation: 'GLU', unit: 'mmol/L', decimals: 1 },
  { name: 'HbA1c', abbreviation: 'HbA1c', unit: '%', decimals: 1 },
  { name: 'Cholesterol toàn phần', abbreviation: 'CHOL', unit: 'mmol/L', decimals: 2 },
  { name: 'Triglycerid', abbreviation: 'TG', unit: 'mmol/L', decimals: 2 },
  { name: 'HDL-Cholesterol', abbreviation: 'HDL-C', unit: 'mmol/L', decimals: 2 },
  { name: 'LDL-Cholesterol', abbreviation: 'LDL-C', unit: 'mmol/L', decimals: 2 },
  { name: 'AST (GOT)', abbreviation: 'AST', unit: 'U/L', decimals: 0 },
  { name: 'ALT (GPT)', abbreviation: 'ALT', unit: 'U/L', decimals: 0 },
  { name: 'GGT', abbreviation: 'GGT', unit: 'U/L', decimals: 0 },
  { name: 'Ure máu', abbreviation: 'URE', unit: 'mmol/L', decimals: 1 },
  { name: 'Creatinin máu', abbreviation: 'CRE', unit: 'µmol/L', decimals: 0 },
  { name: 'Acid uric máu', abbreviation: 'UA', unit: 'µmol/L', decimals: 0 },
  { name: 'CRP', abbreviation: 'CRP', unit: 'mg/L', decimals: 1 },
  { name: 'HBsAg', abbreviation: 'HBsAg', choices: NEG_POS },
  { name: 'Anti-HCV', abbreviation: 'HCV', choices: NEG_POS },
  { name: 'Kháng nguyên NS1 Dengue', abbreviation: 'NS1', choices: NEG_POS },
  { name: 'Tỷ trọng nước tiểu', abbreviation: 'SG', decimals: 3 },
  { name: 'pH nước tiểu', abbreviation: 'pH', decimals: 1 },
  { name: 'Bạch cầu nước tiểu', abbreviation: 'LEU', choices: DIPSTICK },
  { name: 'Nitrit nước tiểu', abbreviation: 'NIT', choices: NEG_POS },
  { name: 'Protein nước tiểu', abbreviation: 'PRO', choices: DIPSTICK },
  { name: 'Glucose nước tiểu', abbreviation: 'U-GLU', choices: DIPSTICK },
  { name: 'Ceton nước tiểu', abbreviation: 'KET', choices: DIPSTICK },
  { name: 'Hồng cầu nước tiểu', abbreviation: 'BLD', choices: DIPSTICK },
  { name: 'Bilirubin nước tiểu', abbreviation: 'BIL', choices: DIPSTICK },
  { name: 'Urobilinogen nước tiểu', abbreviation: 'URO', choices: DIPSTICK },
];

export interface StarterLabService {
  name: string;
  /** Tên trong danh mục Nhóm dịch vụ. */
  category: string;
  /** Tên trong `STARTER_SPECIMEN_TYPE_ITEMS`. */
  specimen: string;
  /** Viết tắt chỉ số, theo thứ tự in. */
  indicators: readonly string[];
}

export const STARTER_LAB_SERVICES: readonly StarterLabService[] = [
  { name: 'Tổng phân tích tế bào máu', category: 'Huyết học', specimen: 'Máu toàn phần', indicators: ['WBC', 'NEUT%', 'LYM%', 'RBC', 'HGB', 'HCT', 'MCV', 'MCH', 'MCHC', 'PLT'] },
  { name: 'Định lượng glucose máu', category: 'Sinh hoá', specimen: 'Mẫu đường huyết', indicators: ['GLU'] },
  { name: 'Định lượng HbA1c', category: 'Sinh hoá', specimen: 'Máu toàn phần', indicators: ['HbA1c'] },
  { name: 'Bộ mỡ máu', category: 'Sinh hoá', specimen: 'Huyết thanh', indicators: ['CHOL', 'TG', 'HDL-C', 'LDL-C'] },
  { name: 'Men gan (AST, ALT, GGT)', category: 'Sinh hoá', specimen: 'Huyết thanh', indicators: ['AST', 'ALT', 'GGT'] },
  { name: 'Chức năng thận (Ure, Creatinin)', category: 'Sinh hoá', specimen: 'Huyết thanh', indicators: ['URE', 'CRE'] },
  { name: 'Định lượng acid uric máu', category: 'Sinh hoá', specimen: 'Huyết thanh', indicators: ['UA'] },
  { name: 'Định lượng CRP', category: 'Sinh hoá', specimen: 'Huyết thanh', indicators: ['CRP'] },
  { name: 'HBsAg', category: 'Miễn dịch', specimen: 'Huyết thanh', indicators: ['HBsAg'] },
  { name: 'Anti-HCV', category: 'Miễn dịch', specimen: 'Huyết thanh', indicators: ['HCV'] },
  { name: 'Test nhanh Dengue NS1', category: 'Miễn dịch', specimen: 'Huyết thanh', indicators: ['NS1'] },
  { name: 'Tổng phân tích nước tiểu', category: 'Nước tiểu', specimen: 'Nước tiểu', indicators: ['SG', 'pH', 'LEU', 'NIT', 'PRO', 'U-GLU', 'KET', 'BLD', 'BIL', 'URO'] },
];

export interface StarterImagingService {
  name: string;
  category?: string;
  kind: 'IMAGING' | 'FUNCTIONAL';
  template: { name: string; description: string; conclusion: string };
}

export const STARTER_IMAGING_SERVICES: readonly StarterImagingService[] = [
  {
    name: 'Siêu âm ổ bụng tổng quát',
    category: 'Siêu âm',
    kind: 'IMAGING',
    template: {
      name: 'Ổ bụng bình thường',
      description: [
        'Gan: kích thước không to, bờ đều, nhu mô đồng nhất, không thấy khối khu trú.',
        'Đường mật trong và ngoài gan không giãn. Túi mật thành mỏng, không thấy sỏi.',
        'Tuỵ, lách: kích thước và cấu trúc bình thường trong phần khảo sát được.',
        'Hai thận: kích thước bình thường, phân biệt vỏ tuỷ rõ, không ứ nước, không thấy sỏi.',
        'Bàng quang: thành đều, không thấy sỏi.',
        'Không thấy dịch tự do ổ bụng.',
      ].join('\n'),
      conclusion: 'Hiện tại chưa thấy bất thường trên siêu âm ổ bụng.',
    },
  },
  {
    name: 'Siêu âm tuyến giáp',
    category: 'Siêu âm',
    kind: 'IMAGING',
    template: {
      name: 'Tuyến giáp bình thường',
      description: 'Thuỳ phải, thuỳ trái và eo giáp: kích thước bình thường, bờ đều, nhu mô đồng nhất, không thấy nhân.\nKhông thấy hạch cổ bất thường.',
      conclusion: 'Hiện tại chưa thấy bất thường trên siêu âm tuyến giáp.',
    },
  },
  {
    name: 'X-quang ngực thẳng',
    category: 'X-quang',
    kind: 'IMAGING',
    template: {
      name: 'Ngực thẳng bình thường',
      description: 'Khung xương lồng ngực không thấy tổn thương.\nBóng tim không to, trung thất không giãn.\nHai phế trường không thấy tổn thương khu trú.\nGóc sườn hoành hai bên nhọn.',
      conclusion: 'Hiện tại chưa thấy bất thường trên phim X-quang ngực thẳng.',
    },
  },
  {
    name: 'Điện tâm đồ',
    kind: 'FUNCTIONAL',
    template: {
      name: 'Điện tâm đồ bình thường',
      description: 'Nhịp xoang đều.\nTrục điện tim trung gian.\nKhông thấy biến đổi ST-T.',
      conclusion: 'Điện tâm đồ trong giới hạn bình thường.',
    },
  },
];

/**
 * Lời dặn chung, không nêu tên thuốc hay liều. Dấu hiệu nguy hiểm ở trẻ: theo danh sách IMCI trong Quyết định 4487/QĐ-BYT (Sơ đồ 1), chỉ lấy các dấu hiệu
 * người nhà tự nhận ra được (bỏ mất nước nặng, thiếu máu nặng là đánh giá của nhân viên y tế).
 */
export const STARTER_ADVICE_TEMPLATES: readonly { name: string; content: string }[] = [
  { name: 'Dặn dò chung khi dùng thuốc', content: 'Dùng thuốc đúng liều, đúng giờ theo đơn. Không tự ý ngưng, đổi hoặc thêm thuốc. Có dấu hiệu bất thường sau khi dùng thuốc thì ngưng thuốc và liên hệ phòng khám hoặc đến cơ sở y tế gần nhất.' },
  { name: 'Hẹn tái khám', content: 'Tái khám đúng hẹn, mang theo đơn thuốc và kết quả xét nghiệm cũ. Khám lại sớm hơn nếu triệu chứng không đỡ hoặc nặng thêm.' },
  { name: 'Dấu hiệu cần đưa trẻ đi khám ngay', content: 'Đưa trẻ đến cơ sở y tế ngay khi có một trong các dấu hiệu: không uống được hoặc bỏ bú; nôn ra tất cả mọi thứ; co giật; li bì, khó đánh thức; thở rít; thở rút lõm lồng ngực.' },
  { name: 'Theo dõi huyết áp tại nhà', content: 'Đo huyết áp vào cùng giờ mỗi ngày, ngồi nghỉ ít nhất 5 phút trước khi đo, ghi lại kết quả và mang theo khi tái khám. Ăn giảm mặn, không hút thuốc.' },
  { name: 'Chuẩn bị lấy máu lúc đói', content: 'Nhịn ăn theo hướng dẫn của phòng khám trước khi lấy máu, vẫn uống nước lọc. Hỏi bác sĩ trước về các thuốc đang dùng hằng ngày.' },
];
