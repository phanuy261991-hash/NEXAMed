import type { ReactNode } from 'react';

/** Khung hộp thoại xem thông tin (không phải form): nền mờ, thẻ trắng cuộn được. Tiêu đề dùng `ModalHeader`. */
export function DialogShell({ label, wide = false, children }: { label: string; /** Hộp có bảng nhiều cột. */ wide?: boolean; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={label}>
      <div className={`max-h-[90vh] w-full overflow-y-auto rounded-lg bg-white p-6 shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>{children}</div>
    </div>
  );
}

/** Một dòng nhãn, giá trị trong `<dl>`. */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] border-b border-slate-100 py-2 text-sm last:border-b-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-slate-900">{children}</dd>
    </div>
  );
}
