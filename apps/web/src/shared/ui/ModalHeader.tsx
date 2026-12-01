import type { Icon } from '@phosphor-icons/react';
import { X } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

/**
 * Tiêu đề modal Thêm/Sửa DÙNG CHUNG (chốt 2026-09-05, chủ dự án phản hồi trực tiếp "nhìn phẳng,
 * không nổi bật") — badge icon tròn màu thương hiệu + tiêu đề đậm + phụ đề dạng pill (thay dòng
 * chữ xám nhạt cũ). Áp dụng cho MỌI modal Thêm/Sửa trong `apps/web` — không viết header tay riêng
 * từng nơi nữa (`.claude/docs/ui-guidelines.md` mục 4.1g).
 */
export function ModalHeader({
  icon: IconComponent,
  title,
  subtitle,
  description,
  right,
  onClose,
  tone = 'primary',
}: {
  icon: Icon;
  title: string;
  /** `danger` = biểu tượng đỏ cho hành động huỷ/xoá/ngưng (`ConfirmDialog`); `success` = biểu tượng xanh lá cho màn kết quả "đã xong"; mặc định xanh thương hiệu. */
  tone?: 'primary' | 'danger' | 'success';
  /** Ví dụ "Danh mục: Dân tộc" — hiện dạng pill xám thay vì dòng chữ nhạt cũ. */
  subtitle?: string;
  /** Một câu mô tả ngắn dưới tiêu đề (chữ xám) — dùng khi hộp cần nói rõ việc sắp làm, không phải nhãn phân loại như `subtitle`. */
  description?: string;
  /** Nội dung phụ bên phải (ví dụ badge "Mã: CA00001" — mã tự sinh, chỉ đọc) — đặt trước nút đóng. */
  right?: ReactNode;
  /** Nút X đóng modal ở góc phải — tuỳ chọn, dùng khi modal không có nút "Huỷ" ở vị trí quen thuộc. */
  onClose?: () => void;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-lg text-white ${tone === 'danger' ? 'bg-rose-600' : tone === 'success' ? 'bg-emerald-600' : 'bg-blue-600'}`}>
          <IconComponent size={20} weight="fill" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold text-slate-900">{title}</h2>
          {subtitle && (
            <span className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">{subtitle}</span>
          )}
          {description && <p className="mt-1 text-[13px] leading-snug text-slate-500">{description}</p>}
        </div>
      </div>
      <div className="flex flex-none items-center gap-2">
        {right}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 flex-none items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
