/**
 * Mục danh mục do HỆ THỐNG tự dùng khi lập chứng từ, không phải dữ liệu để phòng khám tự chọn.
 * Hiện chỉ có "Loại thu chi" của phiếu ví tạm ứng / công nợ NCC: code tự gắn mã + chiều thu/chi tại chỗ lập phiếu,
 * nên dòng danh mục KHÔNG có chiều (`direction = null`) để không lọt vào form lập phiếu tay.
 * Tên hiển thị và thứ tự vẫn đổi được; không ẩn, không đổi mã, không gán chiều (`ReferenceCatalogSystemItemError`).
 */
export const SYSTEM_INCOME_EXPENSE_TYPE_CODES: readonly string[] = ['PATIENT_ADVANCE', 'SUPPLIER_DEBT_PAYMENT', 'SUPPLIER_REFUND'];

/**
 * Loại tiếp nhận mà Báo cáo ngày và Tổng quan lễ tân đếm. Danh mục khởi tạo dùng lại đúng hai mã này;
 * trước đây báo cáo tự khai mã riêng, lệch danh mục nên luôn ra 0.
 */
export const RECEPTION_TYPE_NEW_CODE = 'KHAM_MOI';
export const RECEPTION_TYPE_RETURN_CODE = 'TAI_KHAM';

export function isSystemReferenceCatalogItem(category: string, code: string): boolean {
  return category === 'INCOME_EXPENSE_TYPE' && SYSTEM_INCOME_EXPENSE_TYPE_CODES.includes(code);
}
