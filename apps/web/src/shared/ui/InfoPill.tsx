import type { ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';

/**
 * Pill thông tin có nhãn: nền trắng, viền mảnh 1px, nhãn nhạt + giá trị đậm (docs/DECISIONS.md #320, mockup đã chốt 01/12/2026). Dùng cho dòng thông tin bệnh nhân (Mã BN, giới, tuổi/ngày sinh, SĐT...)
 * ở hồ sơ bệnh nhân và màn khám cho cùng một kiểu. `accent` = viền + giá trị xanh (dùng cho Mã BN). Giá trị dài (địa chỉ) tự cắt `…` trong khung của hàng chứa nó, tên đầy đủ ở `title`.
 */
export function InfoPill({
  icon: IconComponent,
  label,
  children,
  accent = false,
  title,
}: {
  icon?: Icon;
  label: string;
  children: ReactNode;
  accent?: boolean;
  title?: string;
}) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1.5 rounded-full border bg-white px-2.5 py-0.5 text-xs ${accent ? 'border-blue-600' : 'border-slate-300'}`}>
      {IconComponent && <IconComponent size={12} weight="bold" className="flex-none text-slate-500" aria-hidden="true" />}
      <span className="flex-none whitespace-nowrap font-normal text-slate-500">{label}</span>
      <span className={`min-w-0 truncate font-semibold ${accent ? 'text-blue-700' : 'text-slate-900'}`}>{children}</span>
    </span>
  );
}
