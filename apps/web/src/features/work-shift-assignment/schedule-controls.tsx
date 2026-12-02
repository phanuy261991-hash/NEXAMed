import type { ReactNode } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';

/**
 * Thành phần giao diện dùng chung cho hai trang Lịch làm việc (mockup "Lưới đăng ký ca" bản gộp, 01/12/2026): nút chuyển chế độ dạng ray xám,
 * điều hướng ngày, dải chỉ số phẳng và thanh áp dụng khi chọn nhiều ngày.
 */

/** Nút chuyển chế độ (Tuần | Tháng, Theo nhân viên | Theo ca): ray xám nhạt, mục đang chọn là chip trắng viền mảnh. */
export function ScheduleViewToggle<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-[3px]">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={`rounded-md px-3.5 py-1 text-[13px] font-medium ${value === opt.value ? 'bg-white text-slate-900 ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-700'}`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Điều hướng kỳ: nút lùi, nhãn kỳ, nút tiến, nút "Tuần này"/"Tháng này" dạng chữ. */
export function ScheduleNav({
  label,
  onPrev,
  onNext,
  onToday,
  todayLabel,
  prevLabel,
  nextLabel,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  todayLabel: string;
  prevLabel: string;
  nextLabel: string;
}) {
  const iconButton =
    'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900';
  return (
    <>
      <button type="button" onClick={onPrev} aria-label={prevLabel} className={iconButton}>
        <CaretLeft size={15} weight="bold" />
      </button>
      <span className="min-w-[150px] px-1.5 text-center text-base font-medium tabular-nums text-slate-900">{label}</span>
      <button type="button" onClick={onNext} aria-label={nextLabel} className={iconButton}>
        <CaretRight size={15} weight="bold" />
      </button>
      <button type="button" onClick={onToday} className="rounded-md px-2 py-1.5 text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">
        {todayLabel}
      </button>
    </>
  );
}

/** Dải chỉ số phẳng một dòng: nhãn, số ca, số giờ, thanh tiến độ mảnh, phần trăm (thay thẻ có vòng tiến độ cũ). */
export function ScheduleKpiLine({
  label,
  registeredText,
  hoursText,
  percent,
  percentSuffix,
}: {
  label: string;
  registeredText: string;
  hoursText: string;
  percent: number;
  percentSuffix?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="flex flex-shrink-0 flex-wrap items-center gap-3.5 px-1 text-[13px] text-slate-500">
      <span>{label}</span>
      <b className="text-[15px] font-medium tabular-nums text-slate-900">{registeredText}</b>
      <span className="tabular-nums">{hoursText}</span>
      <div className="h-[5px] w-[220px] overflow-hidden rounded-[3px] bg-slate-200" role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-brand-teal" style={{ width: `${clamped}%` }} />
      </div>
      <span className="tabular-nums">
        {clamped}%{percentSuffix ? ` ${percentSuffix}` : ''}
      </span>
    </div>
  );
}

/** Thanh áp dụng ở đáy khi đang chọn nhiều ngày: nền tối, đếm số ngày, nút áp dụng + bỏ chọn. */
export function BulkApplyBar({
  count,
  message,
  actionLabel,
  onApply,
  onClear,
  extra,
}: {
  count: number;
  message: string;
  actionLabel: string;
  onApply: () => void;
  onClear: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-shrink-0 items-center gap-3 rounded-[10px] bg-slate-900 px-3.5 py-2.5 text-[13px] text-white">
      <b className="font-medium">Đã chọn {count} ngày</b>
      <span className="flex-1 text-slate-300">{message}</span>
      {extra}
      <Button type="button" className="px-3 py-1 text-[13px]" disabled={count === 0} onClick={onApply}>
        {actionLabel}
      </Button>
      <Button type="button" variant="onDark" className="px-3 py-1 text-[13px]" onClick={onClear}>
        Bỏ chọn
      </Button>
    </div>
  );
}

/** Công tắc bật/tắt (đăng ký ca ở ngăn bên): ray xám, bật = màu chọn của hệ thống (teal). */
export function ScheduleSwitch({ checked, disabled, onChange, ariaLabel, title }: { checked: boolean; disabled?: boolean; onChange: () => void; ariaLabel: string; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-[22px] w-[38px] flex-none rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${checked ? 'bg-brand-teal' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}
