import { useEffect, useRef, useState } from 'react';
import { CaretDown, ChartLineUp, PencilSimple, Plus, Warning } from '@phosphor-icons/react';
import type { PatientAllergenItem } from '@nexamed/shared';
import { useFrameCollapse } from './frame-collapse';

/**
 * Chip 1 dị ứng — dùng chung cho phần hiện sẵn (`onBar`: nền trắng trên thanh đỏ) lẫn danh sách đầy đủ trong dropdown "xem thêm" (nền đỏ đặc chữ trắng trên nền trắng của dropdown).
 */
function AllergenChip({ allergen, onBar = false }: { allergen: PatientAllergenItem; onBar?: boolean }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${onBar ? 'bg-white text-rose-700' : 'bg-rose-600 text-white'}`}>
      {allergen.name} <span className={`font-medium ${onBar ? 'text-rose-600' : 'text-white/90'}`}>({allergen.allergenGroupName})</span>
    </span>
  );
}

/**
 * Banner "CẢNH BÁO DỊ ỨNG" — thanh nền đỏ đặc, chữ trắng, chip trắng (phẳng, không viền, docs/DECISIONS.md #320) — chỉ hiện tối đa 2 chip đầu tiên (theo yêu cầu chủ dự án, tránh chiếm
 * quá nhiều chỗ ở dòng định danh chính); còn lại gộp vào nút "+N", rê chuột hoặc bấm vào mở dropdown
 * liệt kê ĐẦY ĐỦ dị nguyên. **Chưa có "mức độ nghiêm trọng"** — hệ thống hiện không lưu trường này
 * cho dị nguyên (`patient_allergen`/`allergen_catalog` chỉ có tên + nhóm), nên dropdown chỉ hiện tên
 * + nhóm như banner chính, không bịa số liệu mức độ.
 *
 * Trích xuất từ `EncounterConsultationPage.tsx` (2026-09-08, lần dùng thứ 2 là trang "Hồ sơ bệnh
 * nhân") — đúng nguyên tắc CLAUDE.md "trùng lặp lần 2 → trích xuất ra dùng chung".
 */
export function AllergyBanner({ allergens }: { allergens: PatientAllergenItem[] }) {
  // Danh sách mở khi rê chuột HOẶC khi bấm "+N" (ghim). Tách hai trạng thái để rê chuột rồi bấm không đóng ngay danh sách vừa mở.
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || pinned;
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pinned) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setPinned(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [pinned]);

  const VISIBLE_LIMIT = 2;
  const visible = allergens.slice(0, VISIBLE_LIMIT);
  const hiddenCount = allergens.length - visible.length;

  return (
    <span
      ref={containerRef}
      className="relative flex flex-wrap items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1.5"
      onMouseEnter={() => hiddenCount > 0 && setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-white">
        <Warning size={13} weight="fill" aria-hidden="true" />
        CẢNH BÁO DỊ ỨNG:
      </span>
      {visible.map((a) => (
        <AllergenChip key={a.id} allergen={a} onBar />
      ))}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setPinned((v) => !v)}
          aria-expanded={open}
          aria-label={`Xem thêm ${hiddenCount} dị ứng khác`}
          className="whitespace-nowrap rounded-full bg-rose-800 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-rose-900"
        >
          +{hiddenCount}
        </button>
      )}
      {open && hiddenCount > 0 && (
        <div className="scroll-hover absolute left-0 top-full z-20 mt-1.5 max-h-64 w-72 overflow-y-auto rounded-lg border border-rose-600 bg-white p-3 shadow-md">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-rose-700">Toàn bộ dị ứng ({allergens.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {allergens.map((a) => (
              <AllergenChip key={a.id} allergen={a} />
            ))}
          </div>
        </div>
      )}
    </span>
  );
}

/**
 * Khung "Tiền sử dị ứng"/"Tiền sử bản thân"/"Tiền sử gia đình" — tiêu đề + nút "+ Thêm" (mở
 * `PatientHistoryDialog`, dùng chung cho cả 3 khung vì đó là dialog sửa cả 3 mục cùng lúc) trên
 * cùng 1 khung viền. Trích xuất cùng đợt với `AllergyBanner` (dùng lần 2 ở trang "Hồ sơ bệnh nhân").
 */
export function HistoryBoxCard({
  title,
  onAdd,
  actionLabel = 'Thêm',
  frameKey,
  children,
}: {
  title: string;
  /** Không truyền thì không có nút (khung chỉ đọc). */
  onAdd?: () => void;
  /** "Thêm" (mặc định, có dấu +) hoặc "Sửa" (có bút chì) — khung đã có dữ liệu dùng "Sửa" (gói Nhi N1, Tiền sử sinh). */
  actionLabel?: 'Thêm' | 'Sửa' | 'Diễn biến';
  /** Có khoá + đang ở màn khám (có `FrameCollapseContext`) thì tiêu đề bấm được để thu gọn/xổ khung; lựa chọn được nhớ theo từng người. */
  frameKey?: string;
  children: React.ReactNode;
}) {
  const frames = useFrameCollapse();
  const collapsible = frameKey !== undefined && frames !== null;
  const collapsed = collapsible && frames.isCollapsed(frameKey);
  const ActionIcon = { Thêm: Plus, Sửa: PencilSimple, 'Diễn biến': ChartLineUp }[actionLabel];
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm">
      <div className={`${collapsed ? '' : 'mb-2 '}flex items-center justify-between gap-2`}>
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
          {collapsible ? (
            <button type="button" onClick={() => frames.toggle(frameKey)} aria-expanded={!collapsed} className="flex items-center gap-1 uppercase tracking-wide hover:text-blue-600">
              <CaretDown size={11} weight="bold" className={collapsed ? '-rotate-90' : ''} aria-hidden="true" />
              {title}
            </button>
          ) : (
            title
          )}
        </h3>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="flex flex-shrink-0 items-center gap-1 rounded-full border border-dashed border-blue-400 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-100"
          >
            <ActionIcon size={11} weight="bold" aria-hidden="true" />
            {actionLabel}
          </button>
        )}
      </div>
      {!collapsed && children}
    </div>
  );
}
