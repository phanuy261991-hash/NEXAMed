/**
 * Công tắc bật/tắt (checkbox ẩn + nền trượt) — kiểu đã dùng rải rác ở các màn cấu hình (`ExamConfigPane.tsx`...), viết thành component dùng chung từ màn "Tương tác thuốc" trở đi.
 * Nơi gọi tự bọc nhãn/mô tả; `label` ở đây chỉ để screen reader đọc.
 */
export function ToggleSwitch({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className="relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
      <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
    </label>
  );
}
