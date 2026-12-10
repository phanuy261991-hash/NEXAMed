import { createContext, useCallback, useContext, useMemo, useState } from 'react';

/**
 * Thu gọn/xổ các khung ở cột trái màn khám (Tiền sử sinh, Tăng trưởng, dị ứng...). Mặc định mọi khung XỔ RA; lựa chọn của từng người được nhớ trên máy họ (`localStorage`, khoá theo
 * tài khoản). Đọc/ghi luôn bọc try/catch: truy cập bằng HTTP qua IP LAN, cửa sổ ẩn danh hay trình duyệt chặn lưu trữ vẫn chạy bình thường, chỉ mất ghi nhớ giữa các lần mở.
 */
export interface FrameCollapse {
  isCollapsed: (frameKey: string) => boolean;
  toggle: (frameKey: string) => void;
}

export const FrameCollapseContext = createContext<FrameCollapse | null>(null);

/** Khung ngoài màn khám (không có nhà cung cấp) thì không thu gọn được. */
export function useFrameCollapse(): FrameCollapse | null {
  return useContext(FrameCollapseContext);
}

function readCollapsed(storageKey: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export function useFrameCollapseStore(storageKey: string): FrameCollapse {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => readCollapsed(storageKey));
  const toggle = useCallback(
    (frameKey: string) => {
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(frameKey)) next.delete(frameKey);
        else next.add(frameKey);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify([...next]));
        } catch {
          /* không lưu được thì chỉ mất ghi nhớ giữa các lần mở */
        }
        return next;
      });
    },
    [storageKey],
  );
  return useMemo(() => ({ isCollapsed: (frameKey: string) => collapsed.has(frameKey), toggle }), [collapsed, toggle]);
}
