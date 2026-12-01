import { buildGridColumns } from '../../shared/ui/grid-columns';

/** Khuôn cột + độ rộng tối thiểu của hai bảng Tồn kho, dựng từ MỘT danh sách (xem `buildGridColumns`). `gapPx`/`paddingXPx` khớp class của hàng: gap-x-2.5 = 10px, gap-x-3 = 12px, px-4 = 16px. */
export const BALANCE_GRID = buildGridColumns([108, { min: 150, fr: 1.6 }, 84, { min: 80, fr: 1 }, 76, 104, 104, 104, 76], { gapPx: 10, paddingXPx: 16 });
export const EXPIRY_GRID = buildGridColumns([130, { min: 180, fr: 1.6 }, 130, 110, { min: 110, fr: 1 }, 100, 140], { gapPx: 12, paddingXPx: 16 });
