import { ArrowDown, ArrowUp } from '@phosphor-icons/react';

/**
 * Mũi tên Cao/Thấp trong nhãn kết quả (ví dụ "Cao ↑"). Be Vietnam Pro không có ký tự ↑ ↓ nên chữ mũi tên rơi về font hệ thống (Segoe UI);
 * dùng icon vẽ sẵn để mọi máy hiện giống nhau (docs/DECISIONS.md #314). Chỉ trang trí: ý nghĩa đã có trong chữ "Cao"/"Thấp".
 */
export function FlagArrow({ direction, size = 11 }: { direction: 'up' | 'down'; size?: number }) {
  const Icon = direction === 'up' ? ArrowUp : ArrowDown;
  return <Icon size={size} weight="bold" aria-hidden="true" className="flex-none" />;
}
