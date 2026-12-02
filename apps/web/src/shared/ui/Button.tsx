import type { ButtonHTMLAttributes } from 'react';
import { CircleNotch } from '@phosphor-icons/react';

/**
 * Nút dùng chung — theo .claude/docs/ui-guidelines.md mục 2.1. `variant` thay vì override
 * `className` thô: nối className bằng template literal không giải quyết được xung đột giữa
 * class nền/màu chữ mặc định (`bg-blue-600`/`text-white`) và class override (`bg-white`/
 * `text-slate-700`) — thứ tự thắng trong CSS phụ thuộc thứ tự trong stylesheet đã build, không
 * phải thứ tự trong chuỗi class ở HTML, nên override qua `className` bị chữ trắng trên nền
 * trắng (phát hiện thật khi kiểm bằng trình duyệt ở S2-08, nút "Huỷ" vô hình).
 */
type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'add' | 'amber' | 'amberSolid' | 'info' | 'success' | 'dangerGhost' | 'onDark';

const VARIANT_CLASSNAME: Record<ButtonVariant, string> = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800',
  secondary: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 active:bg-slate-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800',
  // "Thêm dòng vào danh sách" (khác "Lưu"/"Huỷ" — không phải hành động chính của form) — viền đứt
  // nét, đúng khuôn đã dùng ở `ExamTypeFormModal.tsx`/`ReceptionIntakeForm.tsx` trước khi trích
  // xuất vào đây (docs/DECISIONS.md #080).
  add: 'border border-dashed border-blue-400 bg-blue-50 text-blue-600 hover:bg-blue-100',
  // Hành động phụ gắn với trạng thái "đang diễn ra" (khớp màu amber đã dùng cho badge/viền trạng
  // thái "Đang khám" — ví dụ "Tiếp tục khám" ở `ReceptionDoctorQueuePage.tsx`).
  amber: 'bg-white text-amber-700 ring-1 ring-inset ring-amber-300 hover:bg-amber-50 active:bg-amber-100',
  // Nền đặc — hành động CẦN CHÚ Ý ngay (khác `amber` viền nhạt ở trên, cùng token `bg-amber-500`
  // đã dùng cho khối "Còn chờ thu" — chủ dự án phản hồi trực tiếp nút "Chốt ca" viền nhạt "không
  // nổi bật", 2026-09-03, `InvoiceListPage.tsx`).
  amberSolid: 'bg-amber-500 text-white hover:bg-amber-600 active:bg-amber-700',
  // Hành động phụ trung tính-thông tin (ví dụ "Đổi bác sĩ" ở Trung tâm Điều phối Tiếp nhận) —
  // cùng khuôn ghost-tint đã dùng cho `amber`, đổi màu xanh dương thương hiệu chính để tránh lẫn
  // với tín hiệu "đang diễn ra"/cảnh báo của amber.
  info: 'bg-white text-blue-600 ring-1 ring-inset ring-blue-300 hover:bg-blue-50 active:bg-blue-100',
  // Hành động tích cực gắn với dòng tiền vào (ví dụ "Nạp tạm ứng") — tách khỏi `primary` (xanh
  // dương thương hiệu chung) để đồng bộ với tông xanh lá của khối "Ví tạm ứng" (đúng mockup Artifact
  // "Ví tạm ứng NEXAMed", nút `.btn-ok`).
  success: 'bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900',
  // "Hoàn tiền & khoá ví" — khác `danger` (nền đỏ đặc, dùng cho hành động phá huỷ như "Hủy lượt
  // khám") vì đây là thao tác quản lý ít khẩn cấp hơn — viền/chữ đỏ, nền trắng, đúng mockup `.btn-danger`.
  dangerGhost: 'bg-white text-rose-700 ring-1 ring-inset ring-rose-300 hover:bg-rose-50 active:bg-rose-100',
  // Nút phụ trên thanh nền tối (thanh áp dụng khi chọn nhiều ngày, Lịch làm việc) — viền xám, chữ sáng.
  onDark: 'bg-transparent text-slate-200 ring-1 ring-inset ring-slate-600 hover:bg-white/10 active:bg-white/15',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  variant?: ButtonVariant;
}

export function Button({ loading = false, disabled, children, className = '', variant = 'primary', ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_CLASSNAME[variant]} ${className}`}
    >
      {loading && <CircleNotch size={16} weight="bold" className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
