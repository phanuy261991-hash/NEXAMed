import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Bề ngang hiện tại (px) của một phần tử, tự cập nhật khi khung đổi cỡ. Dùng cho biểu đồ SVG để chữ giữ nguyên cỡ ở mọi màn hình thay vì phóng to/thu nhỏ theo `viewBox`. */
export function useElementWidth<T extends HTMLElement>(initial: number): [RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      // Khung đang ẩn đo ra 0: giữ bề ngang cũ.
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
