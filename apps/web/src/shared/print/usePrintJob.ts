import { useCallback, useEffect, useState } from 'react';

export interface PrintJob<T> {
  data: T;
  /** ISO — "In ngày …" trên tờ in. */
  at: string;
  /** Đổi mỗi lần in để tờ in dựng lại (`key`). */
  key: number;
}

/**
 * Tờ in dựng ẩn rồi mới mở hộp in: `print(data)` đặt tờ in, chờ ngắn để đầu trang phòng khám kịp tải rồi gọi `window.print()` — cùng cách các màn in hiện có
 * (Bán gói tiêm, hồ sơ). Dùng cho màn mới thay vì tự viết lại `useEffect` + `setTimeout`.
 */
export function usePrintJob<T>(delayMs = 300): { job: PrintJob<T> | null; print: (data: T) => void } {
  const [job, setJob] = useState<PrintJob<T> | null>(null);
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(() => window.print(), delayMs);
    return () => clearTimeout(timer);
  }, [job, delayMs]);
  const print = useCallback((data: T) => setJob((cur) => ({ data, at: new Date().toISOString(), key: (cur?.key ?? 0) + 1 })), []);
  return { job, print };
}
