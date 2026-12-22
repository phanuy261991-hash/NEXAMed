/** Khung vàng báo thiếu vắc-xin: câu chính đậm, phần sau chữ thường. */
export function StockWarningBox({ strong, text }: { strong: string; text?: string }) {
  return (
    <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <span className="font-semibold">{strong}</span>
      {text && ` ${text}`}
    </p>
  );
}
