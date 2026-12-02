/** Số kết quả tối đa mỗi lần tìm mặt hàng ở các ô chọn thuốc/vật tư (kho nghìn mặt hàng không tải cả danh sách, #325). */
export const DRUG_SEARCH_RESULT_LIMIT = 50;

/**
 * Dòng báo kết quả tìm bị cắt ở `DRUG_SEARCH_RESULT_LIMIT`: "Đang hiện 50 / 1.234 kết quả đầu tiên. Gõ thêm để thu hẹp."
 * Không hiện khi chưa có tổng (truy vấn không phân trang) hoặc đã hiện đủ. `shown` là số dòng máy chủ trả về (chưa trừ mặt hàng đã có trong phiếu).
 */
export function DrugResultLimitHint({ shown, total, className = 'px-1 py-1 text-xs text-slate-400' }: { shown: number; total: number | undefined; className?: string }) {
  if (total === undefined || total <= shown) return null;
  return (
    <p className={className}>
      Đang hiện {shown.toLocaleString('vi-VN')} / {total.toLocaleString('vi-VN')} kết quả đầu tiên. Gõ thêm để thu hẹp.
    </p>
  );
}
