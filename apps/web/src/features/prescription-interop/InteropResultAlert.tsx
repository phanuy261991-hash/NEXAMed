import { CheckCircle, Warning, WarningCircle } from '@phosphor-icons/react';
import type { InteropActionResult } from '@nexamed/shared';

/** Kết quả một thao tác gọi cổng: xanh (thành công), đỏ (cổng từ chối, kèm nguyên văn lỗi), hổ phách (không kết nối được/thiếu cấu hình). Dùng chung liên thông đơn thuốc và tiêm chủng. */
export function InteropResultAlert({ result }: { result: InteropActionResult }) {
  const tone =
    result.outcome === 'OK'
      ? { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle }
      : result.outcome === 'REJECTED'
        ? { box: 'border-rose-300 bg-rose-50 text-rose-700', Icon: WarningCircle }
        : { box: 'border-amber-300 bg-amber-50 text-amber-800', Icon: Warning };
  return (
    <div role="alert" className={`mt-3 flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${tone.box}`}>
      <tone.Icon size={18} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
      <div className="min-w-0">
        <p className={result.outcome === 'OK' ? 'font-semibold' : ''}>{result.message}</p>
        {result.errors.length > 0 && (
          <ul className="mt-1 list-disc pl-5 text-xs">
            {result.errors.map((e, i) => (
              <li key={i} className="break-words">
                {e}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
