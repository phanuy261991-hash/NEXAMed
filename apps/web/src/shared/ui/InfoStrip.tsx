import type { ReactNode } from 'react';

/** Dải thông tin nền xanh nhạt một dòng, có thể kèm nút ở cuối. */
export function InfoStrip({ children, action, className = '' }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 ${className}`}>
      <p className="min-w-0 flex-1 text-sm font-semibold text-blue-900">{children}</p>
      {action}
    </div>
  );
}
