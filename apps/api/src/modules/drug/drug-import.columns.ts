import { DRUG_IMPORT_EXAMPLE_CODE_PREFIX } from '@nexamed/shared';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';

export type { ImportRecord };

/**
 * Định nghĩa cột + dữ liệu ví dụ của file Excel "Thuốc & Vật tư" (docs/DECISIONS.md #210) — MỘT
 * nguồn dùng chung cho file mẫu, file xuất và bộ đọc (kiểm tiêu đề cột) nên 3 nơi không lệch nhau.
 *
 * Tiêu đề cột = nhãn + dấu hiệu: ` *` bắt buộc, ` *(thuốc)` bắt buộc khi Loại = Thuốc, ` *(vật tư)` bắt buộc khi
 * Loại = Vật tư, ` *(trừ nội bộ)` bắt buộc trừ mặt hàng "Chỉ dùng nội bộ", ` (thuốc)`/` (vật tư)` chỉ áp cho
 * một loại (tuỳ chọn), không dấu = tuỳ chọn. Nhãn KHÔNG được chứa `*` hay `(` — bộ đọc cắt từ ký tự đó trở
 * đi để lấy lại nhãn.
 */
export type ImportColumnRequirement = 'required' | 'priceRequired' | 'medicineRequired' | 'supplyRequired' | 'medicineOnly' | 'supplyOnly' | 'optional';

export interface ImportColumn extends ImportColumnBase {
  requirement: ImportColumnRequirement;
}

export const SHEET_ITEMS = 'Thuốc & Vật tư';
export const SHEET_INGREDIENTS = 'Hoạt chất';
export const SHEET_UNITS = 'Quy đổi đơn vị';
export const SHEET_DOSE_PRESETS = 'Liều mẫu';
export const SHEET_DOSE_RULES = 'Quy tắc liều';
export const SHEET_GUIDE = 'Hướng dẫn';
export const SHEET_CATALOG = 'Danh mục hiện có';

const REQUIREMENT_MARK: Record<ImportColumnRequirement, string> = {
  required: ' *',
  priceRequired: ' *(trừ nội bộ)',
  medicineRequired: ' *(thuốc)',
  supplyRequired: ' *(vật tư)',
  medicineOnly: ' (thuốc)',
  supplyOnly: ' (vật tư)',
  optional: '',
};

export function columnHeaderText(column: ImportColumn): string {
  return column.label + REQUIREMENT_MARK[column.requirement];
}

export const ITEM_COLUMNS: ImportColumn[] = [
  { key: 'code', label: 'Mã', requirement: 'required', width: 16, text: true, guide: `Mã mặt hàng, DUY NHẤT trong phòng khám. Mã đã có trong hệ thống sẽ bị bỏ qua (không ghi đè). KHÔNG đặt mã bắt đầu bằng "${DRUG_IMPORT_EXAMPLE_CODE_PREFIX}" — dòng đó được coi là dòng ví dụ và bị bỏ qua.` },
  { key: 'name', label: 'Tên', requirement: 'required', width: 30, guide: 'Tên mặt hàng, ví dụ "Paracetamol 500mg".' },
  { key: 'itemType', label: 'Loại', requirement: 'required', width: 10, guide: 'Chọn Thuốc hoặc Vật tư.' },
  { key: 'baseUnit', label: 'Đơn vị cơ sở', requirement: 'required', width: 14, guide: 'Đơn vị NHỎ NHẤT dùng để kê đơn/xuất kho (Viên, Ống, Cái...). Gõ TÊN đơn vị; chưa có trong danh mục thì tự tạo mới.' },
  { key: 'price', label: 'Giá bán', requirement: 'priceRequired', width: 12, guide: 'Giá bán trên 1 đơn vị cơ sở, số nguyên, đơn vị đồng (VNĐ), ví dụ 1500. Để trống được khi cột "Chỉ dùng nội bộ" = Có.' },
  { key: 'manufacturer', label: 'Hãng sản xuất', requirement: 'required', width: 26, guide: 'Hãng/nhà sản xuất. Gõ TÊN; chưa có trong danh mục thì tự tạo mới.' },
  { key: 'isBatchManaged', label: 'Quản lý theo lô', requirement: 'optional', width: 14, guide: 'Có = quản lý lô và hạn dùng (mặc định khi để trống); Không = không theo lô.' },
  { key: 'internalUseOnly', label: 'Chỉ dùng nội bộ', requirement: 'optional', width: 14, guide: 'Có = chỉ dùng nội bộ, không bán: không cần Giá bán, không hiện ở màn bán/phát/kê đơn. Không hoặc để trống = bán bình thường.' },
  { key: 'drugGroup', label: 'Nhóm thuốc', requirement: 'medicineRequired', width: 22, guide: 'Nhóm thuốc/nhóm tác dụng dược lý (Kháng sinh, Giảm đau - hạ sốt...). Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'supplyGroup', label: 'Phân nhóm VTYT', requirement: 'supplyRequired', width: 20, guide: 'Phân nhóm vật tư y tế (Vật tư tiêu hao, Vật tư thay thế, Dụng cụ phẫu thuật...). Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'supplyUsageNature', label: 'Tính chất sử dụng', requirement: 'supplyOnly', width: 16, guide: 'Dùng 1 lần hoặc Tái sử dụng; để trống nếu chưa phân loại. Chỉ là nhãn, không đổi cách tính giá.' },
  { key: 'route', label: 'Đường dùng', requirement: 'medicineRequired', width: 14, guide: 'Đường dùng (Uống, Tiêm, Bôi ngoài da...). Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'registrationNumber', label: 'Số đăng ký', requirement: 'required', width: 16, text: true, guide: 'Số đăng ký lưu hành ghi trên bao bì thuốc; với vật tư là số đăng ký lưu hành hoặc số giấy phép nhập khẩu.' },
  { key: 'dosageForm', label: 'Dạng bào chế', requirement: 'medicineRequired', width: 18, guide: 'Dạng bào chế (Viên nén, Viên nang, Dung dịch tiêm...). Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'country', label: 'Nước sản xuất', requirement: 'medicineRequired', width: 16, guide: 'Nước sản xuất (Việt Nam, Pháp...). Gõ TÊN; chưa có thì tự tạo mới. Vật tư: tuỳ chọn.' },
  { key: 'controlType', label: 'Phân loại kiểm soát', requirement: 'medicineOnly', width: 18, guide: 'Thường (mặc định khi để trống) / Độc / Gây nghiện / Hướng thần / Tiền chất.' },
  { key: 'isPrescriptionOnly', label: 'Chỉ bán theo đơn', requirement: 'medicineOnly', width: 16, guide: 'Có = thuốc kê đơn (mặc định khi để trống); Không = thuốc không kê đơn (OTC).' },
  { key: 'isTraditional', label: 'Đông y', requirement: 'medicineOnly', width: 12, guide: 'Có = thuốc y học cổ truyền (đơn có thuốc này được cấp mã loại Y); Không hoặc để trống = không phải.' },
  { key: 'isSplittable', label: 'Cho phép chia nhỏ', requirement: 'medicineOnly', width: 16, guide: 'Có = bác sĩ được kê liều lẻ (½, ¼ viên...); mặc định khi để trống. Không = thuốc không bẻ/chia được (viên nang, bao tan trong ruột, giải phóng kéo dài).' },
  { key: 'doseMode', label: 'Cách kê liều', requirement: 'medicineOnly', width: 16, guide: 'Theo buổi (mặc định khi để trống): Sáng/Trưa/Chiều/Tối nhân số ngày, số lượng tự tính. Khi cần: liều mỗi lần, bác sĩ nhập thẳng số lượng và câu dặn. Các nhóm "Liều mẫu" khai ở sheet "Liều mẫu".' },
  { key: 'doseUnit', label: 'Đơn vị liều', requirement: 'medicineOnly', width: 14, guide: 'Chỉ điền khi liều tính bằng đơn vị KHÁC đơn vị cơ sở (ví dụ ml cho siro bán nguyên Hộp). Gõ TÊN; chưa có trong danh mục thì tự tạo mới. Phải điền cùng cột "Mỗi đơn vị cơ sở chứa".' },
  { key: 'dosePerBaseUnit', label: 'Mỗi đơn vị cơ sở chứa', requirement: 'medicineOnly', width: 18, guide: 'Dung tích theo đơn vị liều (ví dụ 60 cho "mỗi Hộp chứa 60 ml"), bội của ¼ (2,5 hoặc 60). Phải điền cùng cột "Đơn vị liều".' },
  { key: 'nationalCode', label: 'Mã BYT', requirement: 'optional', width: 14, text: true, guide: 'Mã thuốc quốc gia/mã Bộ Y tế (vật tư: Mã VTYT BYT), nếu có.' },
  { key: 'barcode', label: 'Mã vạch', requirement: 'optional', width: 16, text: true, guide: 'Mã vạch in trên bao bì.' },
  { key: 'shortcutCode', label: 'Gõ tắt', requirement: 'optional', width: 10, text: true, guide: 'Mã gõ tắt để bác sĩ tìm nhanh lúc kê đơn (ví dụ "ptm"), tối đa 20 ký tự, không trùng mặt hàng khác.' },
  { key: 'packagingSpec', label: 'Quy cách đóng gói', requirement: 'optional', width: 26, guide: 'Ghi chú quy cách đóng gói, ví dụ "Hộp 10 vỉ x 10 viên".' },
  { key: 'storageCondition', label: 'Điều kiện bảo quản', requirement: 'optional', width: 22, guide: 'Điều kiện bảo quản. Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'storageLocation', label: 'Vị trí bảo quản', requirement: 'optional', width: 18, guide: 'Vị trí cất giữ trong kho (kệ/tủ). Gõ TÊN; chưa có thì tự tạo mới.' },
  { key: 'defaultDosage', label: 'Liều dùng mặc định', requirement: 'medicineOnly', width: 22, guide: 'Liều dùng gợi ý, ví dụ "1-2 viên/lần".' },
  { key: 'usageInstruction', label: 'Cách dùng', requirement: 'medicineOnly', width: 28, guide: 'Hướng dẫn cách dùng, ví dụ "Uống sau ăn".' },
  { key: 'contraindications', label: 'Chống chỉ định', requirement: 'medicineOnly', width: 24, guide: 'Chống chỉ định chính (văn bản tự do).' },
  { key: 'minStockAlert', label: 'Tồn tối thiểu', requirement: 'optional', width: 13, guide: 'Ngưỡng cảnh báo tồn thấp (theo đơn vị cơ sở), số nguyên.' },
  { key: 'maxStockAlert', label: 'Tồn tối đa', requirement: 'optional', width: 12, guide: 'Ngưỡng cảnh báo tồn cao (theo đơn vị cơ sở), số nguyên.' },
  { key: 'doseStrengthMg', label: 'Hàm lượng tính liều mg', requirement: 'medicineOnly', width: 18, guide: 'Số mg của thuốc trong mỗi N đơn vị liều (N ở cột kế bên), ví dụ 500 cho "500 mg mỗi 1 viên". Chỉ cần khi có quy tắc liều theo mg. Hệ thống KHÔNG nạp sẵn quy tắc nào. Thuốc đã có sẵn: ô trống = giữ nguyên.' },
  { key: 'doseStrengthPer', label: 'Hàm lượng trong mỗi', requirement: 'medicineOnly', width: 16, guide: 'Số đơn vị liều chứa lượng mg ở cột bên trái: 1 (mỗi viên), 5 (mỗi 5 ml)... Phải điền cùng cột "Hàm lượng tính liều mg".' },
  { key: 'doseStep', label: 'Bước liều', requirement: 'medicineOnly', width: 11, guide: 'Nấc nhỏ nhất ở các ô liều khi kê đơn: ¼ (mặc định khi để trống), ½ hoặc 0,1 (thuốc nước tính theo mL). Thuốc đã có sẵn: ô trống = giữ nguyên.' },
];

export const INGREDIENT_COLUMNS: ImportColumn[] = [
  { key: 'code', label: 'Mã thuốc', requirement: 'required', width: 16, text: true, guide: 'Mã của thuốc ở sheet "Thuốc & Vật tư". 1 thuốc có nhiều hoạt chất thì ghi nhiều dòng cùng mã.' },
  { key: 'ingredient', label: 'Hoạt chất', requirement: 'required', width: 26, guide: 'Tên hoạt chất. Chưa có trong danh mục thì tự tạo mới.' },
  { key: 'strength', label: 'Hàm lượng', requirement: 'required', width: 12, guide: 'Số, dùng dấu phẩy hoặc chấm làm dấu thập phân (tối đa 3 chữ số lẻ), ví dụ 500 hoặc 62,5.' },
  { key: 'strengthUnit', label: 'Đơn vị hàm lượng', requirement: 'required', width: 16, guide: 'Đơn vị của hàm lượng (mg, g, ml, IU...). Chưa có trong danh mục thì tự tạo mới.' },
];

export const UNIT_COLUMNS: ImportColumn[] = [
  { key: 'code', label: 'Mã thuốc', requirement: 'required', width: 16, text: true, guide: 'Mã của mặt hàng ở sheet "Thuốc & Vật tư". Mặt hàng không đổi đơn vị thì không cần dòng nào ở sheet này.' },
  { key: 'unit', label: 'Đơn vị lớn hơn', requirement: 'required', width: 16, guide: 'Một đơn vị lớn hơn đơn vị cơ sở (Vỉ, Hộp, Thùng...). Xếp các dòng của cùng 1 mã từ NHỎ đến LỚN: dòng 1 là bậc ngay trên đơn vị cơ sở.' },
  { key: 'factor', label: 'Quy đổi ra đơn vị ngay bên dưới', requirement: 'required', width: 20, guide: '1 đơn vị ở cột bên trái = BAO NHIÊU đơn vị ngay bên dưới nó (dòng 1: bao nhiêu đơn vị cơ sở). Số nguyên dương.' },
  { key: 'price', label: 'Giá bán', requirement: 'optional', width: 12, guide: 'Giá bán riêng của đơn vị này (đồng). Điền cho TẤT CẢ các bậc của cùng 1 mã thì hệ thống tự bật "Giá theo từng đơn vị"; để trống hết thì giá suy theo tỷ lệ quy đổi.' },
];

export const DOSE_RULE_COLUMNS: ImportColumn[] = [
  { key: 'code', label: 'Mã thuốc', requirement: 'required', width: 16, text: true, guide: 'Mã của THUỐC ở sheet "Thuốc & Vật tư" (vật tư không có quy tắc liều). Mỗi thuốc tối đa 12 dòng. Thuốc ĐÃ CÓ trong hệ thống: các dòng ở đây thay CẢ BỘ quy tắc cũ của thuốc; thuốc không có dòng nào thì giữ nguyên quy tắc hiện có.' },
  { key: 'label', label: 'Tên nhóm', requirement: 'optional', width: 22, guide: 'Tên nhóm đối tượng (Trẻ nhỏ, Người lớn...), tối đa 60 ký tự.' },
  { key: 'ageFrom', label: 'Tuổi từ', requirement: 'optional', width: 9, guide: 'Số nguyên 0..1200, tính từ mốc này (bao gồm). Để trống = không giới hạn dưới. Điền cùng cột "Đơn vị tuổi từ".' },
  { key: 'ageFromUnit', label: 'Đơn vị tuổi từ', requirement: 'optional', width: 12, guide: 'ngày / tháng / tuổi.' },
  { key: 'ageTo', label: 'Tuổi đến', requirement: 'optional', width: 9, guide: 'Mốc tuổi KHÔNG TÍNH (khoảng nửa mở: 12 tuổi nghĩa là đến 11 tuổi 11 tháng). Phải lớn hơn "Tuổi từ". Để trống = không giới hạn trên.' },
  { key: 'ageToUnit', label: 'Đơn vị tuổi đến', requirement: 'optional', width: 12, guide: 'ngày / tháng / tuổi.' },
  { key: 'weightFrom', label: 'Cân nặng từ kg', requirement: 'optional', width: 12, guide: 'Cân nặng tối thiểu, kg (tối đa 3 chữ số thập phân). Để trống = không giới hạn.' },
  { key: 'weightTo', label: 'Cân nặng đến kg', requirement: 'optional', width: 12, guide: 'Cân nặng KHÔNG TÍNH, kg; phải lớn hơn "Cân nặng từ kg". Để trống = không giới hạn.' },
  { key: 'kind', label: 'Kiểu liều', requirement: 'required', width: 18, guide: 'mg/kg/ngày (tổng liều cả ngày theo cân nặng) · mg/kg/lần · Cố định mỗi lần (mg) · Không dùng (chống chỉ định theo tuổi — cần khoảng tuổi, bỏ qua mọi cột liều).' },
  { key: 'doseLow', label: 'Liều thấp', requirement: 'optional', width: 10, guide: 'Bắt buộc trừ kiểu "Không dùng". Đơn vị theo kiểu liều: mg/kg/ngày, mg/kg/lần hoặc mg/lần. Số dương, tối đa 3 chữ số thập phân.' },
  { key: 'doseHigh', label: 'Liều cao', requirement: 'optional', width: 10, guide: 'Bắt buộc trừ kiểu "Không dùng"; không nhỏ hơn "Liều thấp".' },
  { key: 'dosesPerDayMin', label: 'Số lần ngày tối thiểu', requirement: 'optional', width: 14, guide: 'Số lần dùng mỗi ngày ít nhất (1..24), tuỳ chọn.' },
  { key: 'dosesPerDayMax', label: 'Số lần ngày tối đa', requirement: 'optional', width: 14, guide: 'Số lần dùng mỗi ngày nhiều nhất (1..24), không nhỏ hơn mức tối thiểu; tuỳ chọn.' },
  { key: 'minIntervalHours', label: 'Cách nhau tối thiểu giờ', requirement: 'optional', width: 14, guide: 'Khoảng cách tối thiểu giữa hai lần dùng, giờ (1..72), tuỳ chọn.' },
  { key: 'maxPerDoseMg', label: 'Trần mỗi lần mg', requirement: 'optional', width: 13, guide: 'Trần liều một lần, mg, tuỳ chọn.' },
  { key: 'maxPerDay', label: 'Trần mỗi ngày', requirement: 'optional', width: 13, guide: 'Trần cả ngày, tuỳ chọn: mg/kg với hai kiểu theo cân nặng, mg với kiểu cố định.' },
];

export const DOSE_PRESET_COLUMNS: ImportColumn[] = [
  { key: 'code', label: 'Mã thuốc', requirement: 'required', width: 16, text: true, guide: 'Mã của THUỐC ở sheet "Thuốc & Vật tư" (vật tư không có liều mẫu). Mỗi thuốc tối đa 8 nhóm liều, mỗi nhóm một dòng.' },
  { key: 'name', label: 'Tên nhóm', requirement: 'required', width: 22, guide: 'Tên nhóm liều bác sĩ bấm chọn ở màn kê đơn (Người lớn, Trẻ 2–6 tuổi...), không trùng nhau trong cùng một thuốc, tối đa 60 ký tự.' },
  { key: 'morning', label: 'Sáng', requirement: 'optional', width: 9, guide: 'Liều buổi sáng theo ĐƠN VỊ LIỀU của thuốc (không có thì theo đơn vị cơ sở), bội của ¼: 0,25 / 0,5 / 1 / 1,5... Để trống = 0.' },
  { key: 'noon', label: 'Trưa', requirement: 'optional', width: 9, guide: 'Liều buổi trưa, cùng quy tắc cột Sáng.' },
  { key: 'afternoon', label: 'Chiều', requirement: 'optional', width: 9, guide: 'Liều buổi chiều, cùng quy tắc cột Sáng.' },
  { key: 'evening', label: 'Tối', requirement: 'optional', width: 9, guide: 'Liều buổi tối, cùng quy tắc cột Sáng. Mỗi nhóm phải có ít nhất một buổi lớn hơn 0.' },
];

/**
 * Dữ liệu ví dụ trong file mẫu (3 mặt hàng) — mã bắt đầu bằng `VD-` nên bị bỏ qua khi nhập. Tên
 * Đơn vị/Hãng/Nhóm... là tên PHỔ BIẾN; tên chưa có trong danh mục của phòng khám chỉ có tác dụng minh hoạ.
 */
export const ITEM_EXAMPLES: ImportRecord[] = [
  {
    code: 'VD-THUOC-01', name: 'Paracetamol 500mg', itemType: 'Thuốc', baseUnit: 'Viên', price: 1500, manufacturer: 'Công ty CP Dược Hậu Giang',
    isBatchManaged: 'Có', internalUseOnly: 'Không', drugGroup: 'Giảm đau, hạ sốt', route: 'Uống', registrationNumber: 'VD-12345-20', dosageForm: 'Viên nén', country: 'Việt Nam',
    controlType: 'Thường', isPrescriptionOnly: 'Không', isTraditional: 'Không', nationalCode: '', barcode: '8934567890123', shortcutCode: 'ptm', packagingSpec: 'Hộp 10 vỉ x 10 viên',
    storageCondition: 'Nơi khô ráo, dưới 30°C', storageLocation: 'Tủ A - Ngăn 1', defaultDosage: '1-2 viên/lần', usageInstruction: 'Uống sau ăn, cách nhau 4-6 giờ',
    contraindications: 'Suy gan nặng', minStockAlert: 100, maxStockAlert: 2000, doseStrengthMg: 500, doseStrengthPer: 1, doseStep: '¼',
  },
  {
    code: 'VD-THUOC-02', name: 'Amoxicillin + Acid clavulanic 625mg', itemType: 'Thuốc', baseUnit: 'Viên', price: 18000, manufacturer: 'GlaxoSmithKline',
    isBatchManaged: 'Có', internalUseOnly: 'Không', drugGroup: 'Kháng sinh', route: 'Uống', registrationNumber: 'VN-12345-18', dosageForm: 'Viên bao phim', country: 'Anh',
    controlType: 'Thường', isPrescriptionOnly: 'Có', isTraditional: 'Không', nationalCode: '', barcode: '8935432109876', shortcutCode: 'aug', packagingSpec: 'Hộp 2 vỉ x 7 viên',
    storageCondition: 'Nơi khô ráo, dưới 25°C', storageLocation: 'Tủ B - Ngăn 2', defaultDosage: '1 viên/lần, 2 lần/ngày', usageInstruction: 'Uống đầu bữa ăn',
    contraindications: 'Tiền sử dị ứng nhóm penicillin', minStockAlert: 50, maxStockAlert: 500,
  },
  {
    code: 'VD-VATTU-01', name: 'Bơm tiêm nhựa 5ml', itemType: 'Vật tư', baseUnit: 'Cái', price: 1200, manufacturer: 'Công ty TNHH Vật tư Y tế ABC',
    isBatchManaged: 'Có', internalUseOnly: 'Không', supplyGroup: 'Vật tư tiêu hao', supplyUsageNature: 'Dùng 1 lần', registrationNumber: '123456/2020/ĐKLH-BYT', country: 'Việt Nam',
    barcode: '8936001234567', packagingSpec: 'Hộp 100 cái', storageCondition: 'Nơi khô ráo, dưới 30°C', storageLocation: 'Tủ C - Ngăn 1', minStockAlert: 200, maxStockAlert: 3000,
  },
];

export const INGREDIENT_EXAMPLES: ImportRecord[] = [
  { code: 'VD-THUOC-01', ingredient: 'Paracetamol', strength: 500, strengthUnit: 'mg' },
  { code: 'VD-THUOC-02', ingredient: 'Amoxicillin', strength: 500, strengthUnit: 'mg' },
  { code: 'VD-THUOC-02', ingredient: 'Acid clavulanic', strength: 125, strengthUnit: 'mg' },
];

export const DOSE_PRESET_EXAMPLES: ImportRecord[] = [
  { code: 'VD-THUOC-02', name: 'Người lớn', morning: 1, noon: '', afternoon: '', evening: 1 },
  { code: 'VD-THUOC-02', name: 'Trẻ em', morning: 0.5, noon: '', afternoon: '', evening: 0.5 },
];

/** Ví dụ chỉ minh hoạ CÁCH ĐIỀN — không phải khuyến cáo điều trị; phòng khám tự nhập quy tắc theo tờ hướng dẫn sử dụng. */
export const DOSE_RULE_EXAMPLES: ImportRecord[] = [
  { code: 'VD-THUOC-01', label: 'Trẻ nhỏ', ageFrom: 1, ageFromUnit: 'tháng', ageTo: 12, ageToUnit: 'tuổi', kind: 'mg/kg/lần', doseLow: 10, doseHigh: 15, minIntervalHours: 4, dosesPerDayMax: 4, maxPerDay: 60 },
  { code: 'VD-THUOC-01', label: 'Sơ sinh', ageTo: 1, ageToUnit: 'tháng', kind: 'Không dùng' },
];

export const UNIT_EXAMPLES: ImportRecord[] = [
  // Dòng 1 = bậc ngay trên đơn vị cơ sở (1 Vỉ = 7 Viên), dòng 2 = bậc kế tiếp (1 Hộp = 2 Vỉ) — xếp từ NHỎ đến LỚN.
  { code: 'VD-THUOC-02', unit: 'Vỉ', factor: 7, price: 126000 },
  { code: 'VD-THUOC-02', unit: 'Hộp', factor: 2, price: 252000 },
  // Vật tư: giá để trống → hệ thống suy giá bậc theo tỷ lệ quy đổi.
  { code: 'VD-VATTU-01', unit: 'Hộp', factor: 100, price: '' },
];
