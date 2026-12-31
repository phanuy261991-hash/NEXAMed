/**
 * Dữ liệu mẫu BAN ĐẦU cho công ty MỚI (chủ dự án chốt 03/12/2026): danh mục nhỏ hiện sẵn ngay sau khi cài lần đầu, người dùng thêm/sửa/ẩn theo ý.
 * CHỈ nạp lúc tạo công ty (script pilot/dev, Khu quản trị SaaS) — `db:seed` KHÔNG nạp cho công ty đang chạy. Không có mặt hàng có giá.
 *
 * Nguồn: 4 danh sách do chủ dự án cung cấp (Lý do ưu tiên, Hình thức khám, Nguồn khách hàng, Hãng sản xuất — giữ nguyên văn, kể cả phần
 * trong ngoặc) + các danh mục còn lại theo thông lệ phòng khám đã được chủ dự án duyệt. Hình thức điều trị theo tài
 * liệu của cổng Đơn thuốc quốc gia (#372).
 */

import { RECEPTION_TYPE_NEW_CODE, RECEPTION_TYPE_RETURN_CODE } from './system-codes';

/** Mã cố định (chữ không dấu, hoa) — nhóm không có bộ đếm mã tự sinh. */
export interface StarterFixedCodeItem {
  code: string;
  name: string;
}

/** Nguồn khách hàng — 13 dòng. */
export const STARTER_PATIENT_SOURCE_ITEMS: readonly StarterFixedCodeItem[] = [
  { code: 'KHACH_VANG_LAI', name: 'Khách vãng lai (Tự đến)' },
  { code: 'KHACH_CU_TAI_KHAM', name: 'Khách hàng cũ tái khám' },
  { code: 'NGUOI_THAN_BAN_BE', name: 'Người thân / Bạn bè giới thiệu' },
  { code: 'BAC_SI_NVYT_GIOI_THIEU', name: 'Bác sĩ / Nhân viên y tế giới thiệu' },
  { code: 'CO_SO_KHAC_CHUYEN', name: 'Bệnh viện / Phòng khám khác chuyển tuyến' },
  { code: 'FACEBOOK', name: 'Facebook (Fanpage / Quảng cáo)' },
  { code: 'GOOGLE', name: 'Google (Tìm kiếm / Google Maps)' },
  { code: 'WEBSITE', name: 'Website phòng khám' },
  { code: 'TIKTOK', name: 'TikTok' },
  { code: 'YOUTUBE', name: 'YouTube' },
  { code: 'ZALO', name: 'Zalo (Zalo OA / Nhóm Zalo)' },
  { code: 'INSTAGRAM', name: 'Instagram' },
  { code: 'HOTLINE', name: 'Hotline / Tổng đài tư vấn' },
];

/** Loại tiếp nhận — 4 dòng (mã trùng quy ước KHAM_MOI/THEO_HEN/TAI_KHAM của dữ liệu mẫu demo). */
export const STARTER_RECEPTION_TYPE_ITEMS: readonly StarterFixedCodeItem[] = [
  { code: RECEPTION_TYPE_NEW_CODE, name: 'Khám mới' },
  { code: RECEPTION_TYPE_RETURN_CODE, name: 'Tái khám' },
  { code: 'THEO_HEN', name: 'Khám theo hẹn' },
  { code: 'KHAM_SUC_KHOE', name: 'Khám sức khoẻ' },
];

/** Hình thức điều trị (`hinh_thuc_dieu_tri` của cổng Đơn thuốc quốc gia): hai mã theo tài liệu hướng dẫn của cổng, Phụ lục 6 mục 1.12 và 1.30 (#372). */
export const STARTER_TREATMENT_FORM_ITEMS: readonly StarterFixedCodeItem[] = [
  { code: '1', name: 'Nội trú' },
  { code: '2', name: 'Ngoại trú' },
];

/** Hình thức khám — 15 dòng. Hai dòng bảo hiểm chỉ là nhãn phân loại, không đổi tiền thu (v1 không tính chi trả BHYT). */
export const STARTER_EXAM_FORM_ITEMS: readonly StarterFixedCodeItem[] = [
  { code: 'KHAM_MOI', name: 'Khám mới (Khám lần đầu)' },
  { code: 'TAI_KHAM', name: 'Tái khám (Khám lại)' },
  { code: 'THEO_HEN', name: 'Khám theo hẹn (Đặt lịch trước)' },
  { code: 'CAP_CUU_UU_TIEN', name: 'Khám cấp cứu / Ưu tiên' },
  { code: 'SUC_KHOE_DINH_KY', name: 'Khám sức khỏe định kỳ' },
  { code: 'SUC_KHOE_TONG_QUAT', name: 'Khám sức khỏe tổng quát' },
  { code: 'SUC_KHOE_TIEN_HON_NHAN', name: 'Khám sức khỏe tiền hôn nhân' },
  { code: 'SUC_KHOE_XIN_VIEC_LAI_XE', name: 'Khám sức khỏe xin việc / Lái xe' },
  { code: 'KHAM_DOAN', name: 'Khám đoàn (Khám doanh nghiệp / Trường học)' },
  { code: 'CHUYEN_KHOA', name: 'Khám chuyên khoa' },
  { code: 'DICH_VU_THEO_YEU_CAU', name: 'Khám dịch vụ / Theo yêu cầu (Chọn bác sĩ)' },
  { code: 'BHYT', name: 'Khám Bảo hiểm y tế (BHYT)' },
  { code: 'BAO_LANH_VIEN_PHI', name: 'Khám Bảo lãnh viện phí (Bảo hiểm tư nhân)' },
  { code: 'TU_XA', name: 'Khám từ xa (Telemedicine / Tư vấn online)' },
  { code: 'TAI_NHA', name: 'Khám tại nhà' },
];

/** Lý do ưu tiên — 12 dòng. */
export const STARTER_PRIORITY_REASON_ITEMS: readonly StarterFixedCodeItem[] = [
  { code: 'CAP_CUU', name: 'Cấp cứu' },
  { code: 'TRE_EM_DUOI_6_TUOI', name: 'Trẻ em dưới 6 tuổi' },
  { code: 'NGUOI_CAO_TUOI', name: 'Người cao tuổi (từ 75 hoặc 80 tuổi trở lên)' },
  { code: 'PHU_NU_CO_THAI', name: 'Phụ nữ có thai' },
  { code: 'KHUYET_TAT_NANG', name: 'Người khuyết tật nặng / đặc biệt nặng' },
  { code: 'NGUOI_CO_CONG', name: 'Người có công với cách mạng' },
  { code: 'VIP_THE_THANH_VIEN', name: 'Khách hàng VIP / Thẻ thành viên ưu tiên' },
  { code: 'DAT_LICH_DUNG_GIO', name: 'Bệnh nhân đã đặt lịch hẹn trước đúng giờ' },
  { code: 'DI_TU_XA', name: 'Bệnh nhân đi từ xa / Vùng sâu vùng xa' },
  { code: 'DOC_KET_QUA_CLS', name: 'Bệnh nhân chỉ định làm cận lâm sàng (xét nghiệm, siêu âm...) quay lại đọc kết quả' },
  { code: 'NGUOI_THAN_NVYT', name: 'Người thân của cán bộ, nhân viên y tế' },
  { code: 'DOI_TAC_DOANH_NGHIEP', name: 'Đối tác / Khách hàng doanh nghiệp đặc biệt' },
];

/** Nhóm có mã ngắn tuần tự tự sinh (tiền tố ở `REFERENCE_CATALOG_SHORT_CODE_PREFIXES`) — nạp theo TÊN. */
export const STARTER_ACADEMIC_TITLE_NAMES: readonly string[] = [
  'Cử nhân', 'Thạc sĩ', 'Tiến sĩ', 'Phó giáo sư', 'Giáo sư', 'Bác sĩ nội trú', 'Bác sĩ chuyên khoa I', 'Bác sĩ chuyên khoa II', 'Dược sĩ đại học', 'Kỹ thuật viên',
];

export const STARTER_STAFF_POSITION_NAMES: readonly string[] = [
  'Giám đốc', 'Phó giám đốc', 'Trưởng khoa', 'Bác sĩ', 'Điều dưỡng', 'Kỹ thuật viên', 'Dược sĩ', 'Lễ tân', 'Thu ngân', 'Kế toán', 'Nhân viên kho',
];

/** Loại thu chi tay (có chiều thu/chi) — các mã hệ thống (Tạm ứng, Thanh toán công nợ NCC…) đã nạp riêng ở bản "hệ thống nhẹ". */
export const STARTER_INCOME_EXPENSE_TYPE_ITEMS: readonly { name: string; direction: 'EXPENSE' | 'INCOME' }[] = [
  { name: 'Tiền điện', direction: 'EXPENSE' },
  { name: 'Tiền nước', direction: 'EXPENSE' },
  { name: 'Internet / điện thoại', direction: 'EXPENSE' },
  { name: 'Văn phòng phẩm', direction: 'EXPENSE' },
  { name: 'Vệ sinh và rác thải y tế', direction: 'EXPENSE' },
  { name: 'Sửa chữa / bảo trì', direction: 'EXPENSE' },
  { name: 'Chi khác', direction: 'EXPENSE' },
  { name: 'Thu khác', direction: 'INCOME' },
];

/** Loại mẫu bệnh phẩm kèm màu nắp ống (mã màu theo `SPECIMEN_CAP_COLORS` ở packages/shared). */
export const STARTER_SPECIMEN_TYPE_ITEMS: readonly { name: string; capColor: 'RED' | 'YELLOW' | 'PURPLE' | 'BLUE' | 'GREEN' | 'GRAY' | 'BLACK' | 'URINE' }[] = [
  { name: 'Máu toàn phần', capColor: 'PURPLE' },
  { name: 'Huyết thanh', capColor: 'YELLOW' },
  { name: 'Huyết tương', capColor: 'GREEN' },
  { name: 'Mẫu đông máu', capColor: 'BLUE' },
  { name: 'Mẫu đường huyết', capColor: 'GRAY' },
  { name: 'Nước tiểu', capColor: 'URINE' },
  { name: 'Phân', capColor: 'URINE' },
  { name: 'Dịch tiết / phết', capColor: 'URINE' },
];

export const STARTER_STORAGE_LOCATION_NAMES: readonly string[] = ['Kệ thuốc', 'Kệ vật tư', 'Tủ lạnh', 'Tủ thuốc kiểm soát đặc biệt'];

export const STARTER_COUNTRY_OF_ORIGIN_NAMES: readonly string[] = [
  'Việt Nam', 'Hàn Quốc', 'Ấn Độ', 'Pháp', 'Đức', 'Mỹ', 'Nhật Bản', 'Thái Lan', 'Anh', 'Ý', 'Thụy Sĩ', 'Trung Quốc',
];

/** Hãng sản xuất dược phẩm — 120 dòng, đúng thứ tự file chủ dự án cung cấp (giữ cả dòng 27 trùng nghĩa dòng 1, chủ dự án chốt giữ nguyên). */
export const STARTER_MANUFACTURER_NAMES: readonly string[] = [
  'DHG Pharma (Công ty Cổ phần Dược Hậu Giang)', 'Traphaco', 'Imexpharm', 'Pymepharco', 'Domesco', 'Bidiphar (Dược - Trang thiết bị Y tế Bình Định)', 'Stellapharm',
  'OPC (Công ty Cổ phần Dược phẩm OPC)', 'Hataphar (Dược phẩm Hà Tây)', 'SaVipharm', 'Dược phẩm Hoa Linh', 'Dược phẩm Tâm Bình', 'Napharco (Dược phẩm Nam Hà)',
  'CPC1 Hà Nội', 'Mekophar', 'Agimexpharm', 'Danapha', 'Vidipha', 'Pharbaco (Dược phẩm Trung ương 1)', 'Codupha', 'Brawn Laboratories', 'Boston Pharma', 'Davipharm',
  'Hasan - Dermapharm', 'Medipharco', 'Dược phẩm Cửu Long', 'Dược phẩm Hậu Giang', 'Dược phẩm Quảng Bình', 'Dược phẩm Khánh Hòa', 'Dược phẩm Vĩnh Phúc (Vinphaco)',
  'Dược phẩm Trung ương 2 (Dopha)', 'Dược phẩm Trung ương 3 (Foripharm)', 'Dược phẩm Sao Thái Dương', 'Dược phẩm Nhất Nhất', 'Dược phẩm ECO', 'Dược phẩm Thái Minh',
  'Dược phẩm Ích Nhân', 'Dược phẩm Gia Nguyễn', 'Dược phẩm Hà Tĩnh (Hadiphar)', 'Dược phẩm Bến Tre (Bepharco)', 'Sanofi', 'GSK (GlaxoSmithKline)', 'Pfizer', 'AstraZeneca',
  'Novartis', 'Sandoz', 'Roche', 'Servier', 'Bayer', 'MSD (Merck Sharp & Dohme)', 'Merck', 'Abbott', 'Johnson & Johnson (Janssen)', 'Boehringer Ingelheim', 'Eli Lilly', 'Takeda',
  'Astellas Pharma', 'Daiichi Sankyo', 'Eisai', 'Otsuka Pharmaceutical', 'Taisho Pharmaceutical', 'Rohto-Mentholatum', 'Hisamitsu Pharmaceutical', 'Menarini', 'Recordati',
  'Pierre Fabre', 'Ipsen', 'Besins Healthcare', 'Biocodex', 'Ferring Pharmaceuticals', 'Novo Nordisk', 'Leo Pharma', 'Lundbeck', 'UCB', 'Chiesi Farmaceutici', 'Zambon', 'Alcon',
  'Allergan (AbbVie)', 'Bausch + Lomb', 'Santen Pharmaceutical', 'Galderma', 'Stiefel', 'Zuellig Pharma', 'Mega Lifesciences', 'Kalbe Farma', 'Dexa Medica',
  'Unilab (United Laboratories)', 'Daewoong Pharmaceutical', 'Yuhan Corporation', 'Chong Kun Dang', 'Hanmi Pharm', 'Boryung Pharmaceutical', 'Dong-A ST', 'JW Pharmaceutical',
  'CJ HealthCare (HK inno.N)', 'Cipla', 'Sun Pharmaceutical', "Dr. Reddy's Laboratories", 'Lupin', 'Aurobindo Pharma', 'Torrent Pharmaceuticals', 'Glenmark Pharmaceuticals',
  'Zydus Lifesciences', 'Biocon', 'Hetero Labs', 'Krka', 'Gedeon Richter', 'Egis Pharmaceuticals', 'Polpharma', 'Zentiva', 'STADA Arzneimittel', 'Denk Pharma', 'Berlin-Chemie',
  'B. Braun', 'Fresenius Kabi', 'Baxter', 'Aspen Pharmacare', 'Teva Pharmaceutical', 'Viatris (Mylan)', 'Mundipharma',
];
