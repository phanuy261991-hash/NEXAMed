import { useState } from 'react';
import { formatDoseAmountPreview, formatDoseDecimalPreview, parseDoseInput } from './prescription-dose-preview';

/**
 * Các ô nhập liều dùng theo buổi có hỗ trợ liều LẺ (#241, mockup đã duyệt) — dùng chung cho màn kê đơn,
 * hộp "Sửa đơn" và trang "Đơn thuốc mẫu". Nhận/trả giá trị dạng CHUỖI SỐ THẬP PHÂN chuẩn ('' | '0.5' | '1') để
 * khớp `DraftLine` sẵn có; hiển thị dạng ½, 1½.
 */

function formatDoseText(value: string, decimal = false): string {
  if (value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  // Đơn vị liều không phải viên (ml...): hiện số thập phân 2,5 thay vì 2½ (#267).
  return decimal ? formatDoseDecimalPreview(n) : formatDoseAmountPreview(n);
}

/** Ô liều một buổi: gõ `0,5` / `1/2` / `1 1/2` hoặc dán ½; Enter hoặc rời ô thì chốt, giá trị sai quay về giá trị cũ. */
export function DoseInput({
  id,
  label,
  value,
  onCommit,
  onFocus,
  disabled,
  decimal = false,
  step,
}: {
  id?: string;
  label: string;
  /** Chuỗi số thập phân chuẩn: '' (trống) | '0' | '0.5' | '1'... */
  value: string;
  onCommit: (next: string) => void;
  onFocus?: () => void;
  disabled?: boolean;
  /** Hiện kiểu thập phân (2,5) thay vì ký hiệu ½ ¼ — cho liều tính bằng ml. */
  decimal?: boolean;
  /** Bước liều của thuốc (#334): 0,1 thì ô nhận thêm 0,1/2,3...; bỏ trống = lưới ¼. */
  step?: number;
}) {
  // `null` = đang hiển thị giá trị đã chốt; chuỗi = người dùng đang gõ dở.
  const [editingText, setEditingText] = useState<string | null>(null);
  const shown = editingText ?? formatDoseText(value, decimal);
  // Giá trị đổi từ NGOÀI (nút chọn nhanh, pill liều, nạp mẫu) trong lúc ô đang mở sửa thì hiện giá trị mới, không giữ chữ gõ dở cũ.
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    if (editingText !== null) setEditingText(formatDoseText(value, decimal));
  }

  function commit() {
    if (editingText === null) return;
    const parsed = parseDoseInput(editingText, step);
    setEditingText(null);
    if (parsed === null) return;
    const next = parsed === '' ? '' : String(parsed);
    if (next !== value) onCommit(next);
  }

  return (
    <label className="flex flex-col gap-0.5 text-center text-xs font-semibold text-slate-600">
      {label}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={shown}
        disabled={disabled}
        onFocus={(e) => {
          setEditingText(shown);
          e.currentTarget.select();
          onFocus?.();
        }}
        onChange={(e) => setEditingText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        className="w-full border-0 border-b-2 border-slate-300 bg-transparent px-0 py-1 text-center text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none disabled:text-slate-400"
      />
    </label>
  );
}

export const INPUT_BOX =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-400';

/** Ô có hậu tố đơn vị bên phải ("gói", "lần / 24 tiếng") — đúng mockup màn 3; dùng chung cho dải nhập nhanh và "Khi cần". */
export function SuffixField({
  id,
  label,
  value,
  suffix,
  suffixWidthClass,
  disabled,
  inputMode = 'decimal',
  onChange,
  onBlur,
  onFocus,
  onKeyDown,
  required = false,
  error,
}: {
  id: string;
  label: string;
  value: string;
  suffix: string;
  suffixWidthClass: string;
  disabled?: boolean;
  inputMode?: 'decimal' | 'numeric';
  onChange: (v: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** Dấu sao bên nhãn; việc kiểm do nơi gọi làm. */
  required?: boolean;
  /** Câu lỗi dưới ô, kèm viền đỏ. */
  error?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-slate-800">
        {label}
        {required && <span className="text-rose-600"> *</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onFocus={(e) => {
            e.currentTarget.select();
            onFocus?.();
          }}
          onKeyDown={onKeyDown}
          aria-invalid={error !== undefined}
          aria-describedby={error !== undefined ? `${id}-error` : undefined}
          className={`${INPUT_BOX} ${suffixWidthClass} ${error !== undefined ? 'border-rose-500!' : ''}`}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-600">{suffix}</span>
      </div>
      {error !== undefined && (
        <p id={`${id}-error`} className="mt-1 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

const QUICK_CHIPS: readonly { label: string; value: number }[] = [
  { label: '¼', value: 0.25 },
  { label: '½', value: 0.5 },
  { label: '1', value: 1 },
  { label: '2', value: 2 },
];

/** Hàng nút chọn nhanh ¼ · ½ · 1 · 2 cho một ô liều (`onPick(null)` = xoá ô). */
export function DoseQuickChips({ label = 'Điền nhanh', onPick }: { label?: string; onPick: (value: number | null) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      {QUICK_CHIPS.map((c) => (
        <button
          key={c.label}
          type="button"
          // Giữ focus ở ô liều đang nhập để chọn nhanh nhiều ô liên tiếp.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(c.value)}
          className="min-w-10 rounded-md border border-slate-300 bg-white px-2.5 py-0.5 text-[13px] font-semibold text-slate-800 transition-colors hover:border-blue-400 hover:bg-brand-teal-tint"
        >
          {c.label}
        </button>
      ))}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPick(null)}
        className="rounded-md border border-slate-300 bg-white px-2.5 py-0.5 text-[13px] font-semibold text-slate-600 transition-colors hover:border-rose-300 hover:text-rose-600"
      >
        Xoá
      </button>
    </div>
  );
}
