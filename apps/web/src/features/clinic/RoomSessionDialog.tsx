import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Door, MagnifyingGlass, MapPinLine, Warning } from '@phosphor-icons/react';
import type { RoomOption } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { useRoomOptionsQuery, useSetRoomSessionMutation } from './clinic.queries';
import { filterRooms, roomMetaText, shouldShowRoomSearch } from './room-picker-model';

/**
 * "Chọn phòng làm việc hôm nay" (docs/DECISIONS.md #054, nới lỏng theo phản hồi chủ dự án 2026-08-21; thiết kế lại 01/12/2026 theo mockup đã duyệt) — hiện khi bác sĩ đăng nhập ở tenant có ≥2 phòng
 * active và chưa chọn phòng cho ngày hôm nay (`RoomSessionGate.tsx`), hoặc bấm lại "Đổi phòng"/bị bắt chọn lại khi vào "Hàng đợi khám" (`ReceptionDoctorQueuePage.tsx`).
 * `dismissible=false` CHỈ còn dùng khi bị bắt chọn lại ngay tại "Hàng đợi khám" (đăng nhập để khám bệnh thì bắt buộc có phòng) — lúc đăng nhập ban đầu LUÔN cho "Bỏ qua" vì bác sĩ có thể đăng nhập
 * để làm việc khác (xem hồ sơ, đổi lịch...) chứ chưa chắc vào khám ngay. Mỗi phòng là một thẻ (tên + tầng + bác sĩ khác đang dùng hôm nay, chỉ để tham khảo); từ 8 phòng có ô tìm.
 * Dùng `<form>` để Enter xác nhận; bấm đúp một thẻ cũng xác nhận ngay.
 */
export function RoomSessionDialog({
  options,
  currentRoomId,
  dismissible,
  onClose,
}: {
  options: RoomOption[];
  currentRoomId?: string | null;
  dismissible: boolean;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(currentRoomId ?? null);
  const [search, setSearch] = useState('');
  const mutation = useSetRoomSessionMutation();
  const { refetch: refetchOptions } = useRoomOptionsQuery();

  // Danh sách phòng được giữ trong bộ nhớ đệm khá lâu; "bác sĩ đang dùng" thay đổi trong ngày nên làm mới mỗi lần mở hộp.
  useEffect(() => {
    void refetchOptions();
  }, [refetchOptions]);

  useEffect(() => {
    if (!dismissible) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !mutation.isPending) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismissible, mutation.isPending, onClose]);

  const showSearch = shouldShowRoomSearch(options.length);
  const visible = useMemo(() => (showSearch ? filterRooms(options, search) : options), [options, search, showSearch]);
  const selectedRoom = options.find((room) => room.id === selected) ?? null;

  function confirm(roomId: string) {
    if (mutation.isPending) return;
    mutation.mutate({ roomId }, { onSuccess: onClose });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (selected) confirm(selected);
  }

  const hint = selectedRoom ? (
    <>
      Phòng đã chọn: <span className="font-semibold text-slate-900">{selectedRoom.name}</span>
    </>
  ) : dismissible ? (
    'Đổi lại được bất cứ lúc nào trong ngày.'
  ) : (
    'Cần chọn phòng để bắt đầu khám.'
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" aria-label="Chọn phòng làm việc hôm nay">
      <form onSubmit={handleSubmit} className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="px-6 pt-5">
          <ModalHeader
            icon={MapPinLine}
            title="Chọn phòng làm việc hôm nay"
            description="Lễ tân thấy phòng này khi tiếp nhận và đặt lịch cho bạn."
            onClose={dismissible && !mutation.isPending ? onClose : undefined}
          />

          {showSearch && (
            <div className="relative mb-3">
              <MagnifyingGlass size={16} weight="regular" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm phòng hoặc tầng"
                aria-label="Tìm phòng"
                disabled={mutation.isPending}
                className="h-9 w-full rounded-md border border-slate-300 pl-9 pr-3 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          )}

          {visible.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Không có phòng nào khớp “{search.trim()}”.</p>
          ) : (
            <div role="radiogroup" aria-label="Phòng làm việc" className="scroll-hover grid max-h-[292px] grid-cols-1 gap-2.5 overflow-y-auto p-px sm:grid-cols-2">
              {visible.map((room) => {
                const active = selected === room.id;
                const meta = roomMetaText(room);
                return (
                  <button
                    key={room.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={mutation.isPending}
                    onClick={() => setSelected(room.id)}
                    onKeyDown={(e) => {
                      // Enter trên một thẻ = chọn và xác nhận luôn (phím Space chỉ chọn); nút kiểu "button" mặc định không gửi biểu mẫu.
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        setSelected(room.id);
                        confirm(room.id);
                      }
                    }}
                    onDoubleClick={() => {
                      setSelected(room.id);
                      confirm(room.id);
                    }}
                    className={`flex min-h-[58px] items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-default ${
                      active ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-900 hover:border-blue-400 hover:bg-brand-teal-tint'
                    }`}
                  >
                    <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-md ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      <Door size={18} weight="regular" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug">{room.name}</span>
                      {meta && <span className={`mt-0.5 block text-xs leading-snug ${active ? 'text-white/90' : 'text-slate-500'}`}>{meta}</span>}
                      {room.id === currentRoomId && <span className={`mt-0.5 block text-[11.5px] ${active ? 'text-white/90' : 'text-slate-500'}`}>Phòng đang dùng của bạn</span>}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 flex-none items-center justify-center rounded-full border-[1.5px] ${active ? 'border-white bg-white text-brand-teal' : 'border-slate-300 text-transparent'}`}
                    >
                      <Check size={12} weight="bold" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {mutation.isError && (
            <div role="alert" className="mt-3 flex items-start gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[13px] font-medium leading-snug text-rose-700">
              <Warning size={16} weight="fill" className="mt-px flex-none" aria-hidden="true" />
              <span>Không lưu được lựa chọn. Kiểm tra kết nối rồi bấm Xác nhận lại. Phòng bạn chọn vẫn được giữ.</span>
            </div>
          )}
          <div className="h-[18px]" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-3.5">
          <p className="min-w-0 text-[12.5px] leading-snug text-slate-500">{hint}</p>
          <div className="flex flex-none gap-2.5">
            {dismissible && (
              <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={onClose}>
                Bỏ qua
              </Button>
            )}
            <Button type="submit" loading={mutation.isPending} disabled={!selected}>
              Xác nhận
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
