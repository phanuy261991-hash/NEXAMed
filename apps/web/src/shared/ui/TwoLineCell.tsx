import type { ReactNode } from 'react';

/** Ô hai dòng của bảng (ui-guidelines 9f): dòng chính đậm, dòng phụ 13px; chữ dài cắt bằng dấu ba chấm, rê chuột xem đủ. */
export function TwoLineCell({ main, sub, truncate = true, strong = true }: { main: ReactNode; sub?: ReactNode; truncate?: boolean; strong?: boolean }) {
  const cut = truncate ? 'truncate' : '';
  return (
    <div className="min-w-0">
      <div className={`${strong ? 'font-semibold text-slate-900' : 'text-slate-800'} ${cut}`} title={truncate && typeof main === 'string' ? main : undefined}>
        {main}
      </div>
      {sub && (
        <div className={`text-[13px] text-slate-600 ${cut}`} title={truncate && typeof sub === 'string' ? sub : undefined}>
          {sub}
        </div>
      )}
    </div>
  );
}
