import { useEffect, type ReactNode } from 'react';

/** Vỏ hộp thoại lớn của Kế hoạch vắc-xin: tiêu đề và hàng nút đứng yên, phần giữa cuộn; Esc để đóng. */
export function PlanDialogShell({ title, onClose, footer, children, width = 'max-w-[1024px]' }: { title: string; onClose: () => void; footer: ReactNode; children: ReactNode; width?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`flex max-h-full w-full flex-col overflow-hidden rounded-xl bg-white shadow-xl ${width}`}>
        <h2 className="flex-none border-b border-slate-200 px-5 py-4 text-[17px] font-semibold text-slate-900">{title}</h2>
        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        <div className="flex flex-none justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}
