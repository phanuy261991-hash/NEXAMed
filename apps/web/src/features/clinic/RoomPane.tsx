import { useMemo, useRef, useState } from 'react';
import { EMPTY_LIST } from '../../shared/empty-list';
import { Buildings, ChairIcon, MagnifyingGlass, PencilSimple, Plus } from '@phosphor-icons/react';
import type { FloorSummary, RoomKind, RoomSummary } from '@nexamed/shared';
import { ROOM_KIND_LABELS } from '../vaccination-queue/vaccination-labels';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useHasPermission } from '../auth/usePermission';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { listFloors, listRooms } from './clinic.api';
import { ExamStationDialog } from './ExamStationDialog';
import {
  useCreateFloorMutation,
  useCreateRoomMutation,
  useFloorsQuery,
  useRoomsQuery,
  useUpdateFloorMutation,
  useUpdateRoomMutation,
} from './clinic.queries';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

const NO_FLOOR_VALUE = '';

/**
 * Pane "Phòng khám" (Quản trị, docs/DECISIONS.md #054/#055) — bố cục master-detail (cột "Tầng"
 * lọc cột "Phòng", theo mẫu tham khảo chủ dự án gửi) TÍCH HỢP CHUNG một màn hình, không tách
 * pill/mục riêng cho từng cấp — đúng yêu cầu "tích hợp giao diện UI tầng/phòng/bàn vào chung giao
 * diện quản trị phòng khám hiện có". Adapt CẤU TRÚC 2 cột của ảnh tham khảo (không copy màu/font
 * của app khác — vẫn theo `.claude/docs/ui-guidelines.md`/token sẵn có của dự án).
 *
 * "Tầng" TÙY CHỌN (docs/DECISIONS.md #055) — 0 tầng thì cột trái tự ẩn hoàn toàn, "Phòng" hiện
 * flat list y hệt bản trước #055 (không thêm thao tác nào cho phòng khám nhỏ). "Bàn khám/Ghế" —
 * cấp con BẮT BUỘC của 1 phòng, quản lý qua `ExamStationDialog.tsx` mở từ badge trên mỗi dòng
 * Phòng (không phải cột riêng — 3 cột song song sẽ chật, đúng cấu trúc 2 cột của ảnh tham khảo).
 */
export function RoomPane() {
  const canManage = useHasPermission('clinic_config', 'update');

  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
  const [floorSearch, setFloorSearch] = useState('');
  const [floorModal, setFloorModal] = useState<{ mode: 'create' | 'edit'; floor?: FloorSummary } | null>(null);
  const [roomModal, setRoomModal] = useState<{ mode: 'create' | 'edit'; room?: RoomSummary } | null>(null);
  const [stationsRoom, setStationsRoom] = useState<RoomSummary | null>(null);

  const floorsQuery = useFloorsQuery();
  const roomsQuery = useRoomsQuery();
  const createFloorMutation = useCreateFloorMutation();
  const updateFloorMutation = useUpdateFloorMutation();
  const createRoomMutation = useCreateRoomMutation();
  const updateRoomMutation = useUpdateRoomMutation();

  const floors = floorsQuery.data?.items ?? EMPTY_LIST;
  const hasFloors = floors.length > 0;

  // Phát hiện người khác vừa sửa Tầng/Phòng đang mở form Sửa (mẫu `useEditedRecordGuard`; danh sách nhỏ nên tải lại danh sách).
  const floorGuard = useEditedRecordGuard({
    editing: floorModal?.mode === 'edit' ? floorModal.floor : undefined,
    watchKey: 'floor',
    fetchLatest: (id) => fetchOneFromList(listFloors, id),
    onFresh: (fresh) => setFloorModal(fresh ? { mode: 'edit', floor: fresh } : null),
    onReloaded: () => void floorsQuery.refetch(),
  });
  const roomGuard = useEditedRecordGuard({
    editing: roomModal?.mode === 'edit' ? roomModal.room : undefined,
    watchKey: 'room',
    fetchLatest: (id) => fetchOneFromList(listRooms, id),
    onFresh: (fresh) => setRoomModal(fresh ? { mode: 'edit', room: fresh } : null),
    onReloaded: () => void roomsQuery.refetch(),
  });

  const visibleFloors = useMemo(() => {
    const q = floorSearch.trim().toLowerCase();
    if (q === '') return floors;
    return floors.filter((f) => f.name.toLowerCase().includes(q));
  }, [floors, floorSearch]);

  const rooms = useMemo(() => {
    const all = roomsQuery.data?.items ?? [];
    if (!hasFloors || selectedFloorId === null) return all;
    return all.filter((r) => r.floorId === selectedFloorId);
  }, [roomsQuery.data, hasFloors, selectedFloorId]);

  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms]);
  const rowSelection = useRowSelection(roomIds);

  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-xs text-slate-500">
        Từ 2 phòng đang hoạt động trở lên, bác sĩ sẽ được hỏi chọn phòng làm việc lúc đăng nhập mỗi ngày. Tầng/Bàn khám chỉ
        để tổ chức không gian, không ảnh hưởng luồng khám.
      </p>

      {roomsQuery.isError && <ErrorBanner message="Không tải được danh sách phòng." onRetry={() => roomsQuery.refetch()} />}

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Thẻ "Tầng" LUÔN hiện (kể cả 0 tầng) — đây là lối vào duy nhất để tạo tầng đầu tiên,
            không giấu sau bất kỳ thao tác nào khác. Chỉ phần danh sách bên trong mới tuỳ theo
            hasFloors (0 tầng → dòng gợi ý thay vì "Tất cả"/danh sách). */}
        <div className="flex w-56 flex-shrink-0 flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tầng</span>
            {canManage && (
              <button
                type="button"
                title="Thêm tầng"
                onClick={() => setFloorModal({ mode: 'create' })}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700"
              >
                <Plus size={14} weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>
          {hasFloors ? (
            <>
              <div className="relative border-b border-slate-100 px-2.5 py-2">
                <MagnifyingGlass
                  size={13}
                  weight="regular"
                  className="pointer-events-none absolute left-4.5 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={floorSearch}
                  onChange={(e) => setFloorSearch(e.target.value)}
                  placeholder="Tìm tầng..."
                  className="w-full rounded-md border border-slate-200 py-1.5 pl-7 pr-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <ul className="flex-1 overflow-y-auto scroll-hover py-1">
                <li>
                  <button
                    type="button"
                    onClick={() => setSelectedFloorId(null)}
                    className={`flex w-full items-center px-3 py-2 text-left text-sm font-medium ${
                      selectedFloorId === null ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Tất cả
                  </button>
                </li>
                {visibleFloors.length === 0 && <li className="px-3 py-3 text-xs text-slate-400">Không tìm thấy tầng nào.</li>}
                {visibleFloors.map((floor) => {
                  const selected = selectedFloorId === floor.id;
                  return (
                    <li key={floor.id} className="group flex items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedFloorId(floor.id)}
                        className={`flex-1 truncate px-3 py-2 text-left text-sm font-medium ${
                          selected ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                        } ${floor.isActive ? '' : 'opacity-50'}`}
                      >
                        {floor.name}
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          title="Sửa"
                          onClick={() => setFloorModal({ mode: 'edit', floor })}
                          className="mr-1.5 inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-slate-100 hover:text-slate-600 group-hover:text-slate-400"
                        >
                          <PencilSimple size={13} weight="regular" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="px-3 py-3 text-xs text-slate-400">Chưa có tầng nào. Bấm + để thêm.</p>
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="mb-3 flex flex-shrink-0 items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Phòng</span>
            {canManage && (
              <Button type="button" onClick={() => setRoomModal({ mode: 'create' })}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                Thêm phòng
              </Button>
            )}
          </div>

          {roomsQuery.isLoading && (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
            </div>
          )}

          {roomsQuery.isSuccess && rooms.length === 0 && (
            <EmptyState
              icon={ChairIcon}
              title="Chưa có phòng khám nào"
              description="Phòng khám 1-3 bác sĩ không bắt buộc tạo phòng. Chỉ thêm khi cần điều phối nhiều bác sĩ vào nhiều phòng vật lý."
            />
          )}

          {/* Danh sách có thể dài — bọc riêng vùng cuộn dọc (min-h-0 + overflow-y-auto), tiêu đề
              cột dính (sticky) để vẫn thấy khi cuộn sâu — cùng mẫu `AllergenPane.tsx`
              (.claude/docs/ui-guidelines.md mục 9g). */}
          {roomsQuery.isSuccess && rooms.length > 0 && (
            <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="scroll-hover h-full overflow-y-auto">
                <table className="w-full border-collapse text-sm">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                      <th className="w-10 px-4 py-2.5 text-center">
                        <SelectionCheckbox
                          checked={rowSelection.allLoadedSelected}
                          indeterminate={rowSelection.someLoadedSelected}
                          onChange={rowSelection.toggleAll}
                          ariaLabel="Chọn tất cả"
                        />
                      </th>
                      <th className="px-4 py-2.5 text-left">Tên phòng</th>
                      {hasFloors && <th className="w-36 px-4 py-2.5 text-center">Tầng</th>}
                      <th className="w-32 px-4 py-2.5 text-center">Bàn khám</th>
                      <th className="w-36 px-4 py-2.5 text-center">Trạng thái</th>
                      {canManage && <th className="w-20 px-4 py-2.5 text-center">Sửa</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((room) => (
                      <tr key={room.id} className={`border-b border-slate-200 last:border-0 ${room.isActive ? '' : 'opacity-50'}`}>
                        <td className="px-4 py-2 text-center">
                          <SelectionCheckbox
                            checked={rowSelection.isSelected(room.id)}
                            onChange={() => rowSelection.toggle(room.id)}
                            ariaLabel={`Chọn ${room.name}`}
                          />
                        </td>
                        <td className="px-4 py-2 text-left font-medium text-slate-900">
                          {room.name}
                          {room.roomKind === 'VACCINATION' && (
                            <span className="ml-2">
                              <StatusBadge tone="teal">{ROOM_KIND_LABELS.VACCINATION}</StatusBadge>
                            </span>
                          )}
                        </td>
                        {hasFloors && <td className="px-4 py-2 text-center text-slate-600">{room.floorName ?? '—'}</td>}
                        <td className="px-4 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setStationsRoom(room)}
                            className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600 hover:border-blue-400 hover:text-blue-600"
                          >
                            {room.examStationCount}
                          </button>
                        </td>
                        <td className="px-4 py-2 text-center">
                          <StatusBadge tone={room.isActive ? 'success' : 'neutral'}>{room.isActive ? 'Đang hoạt động' : 'Ngưng dùng'}</StatusBadge>
                        </td>
                        {canManage && (
                          <td className="px-4 py-2 text-center">
                            <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setRoomModal({ mode: 'edit', room })} />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {floorModal && (
        <FloorFormModal
          key={floorModal.floor ? `${floorModal.floor.id}:${floorModal.floor.version}` : 'new'}
          stale={floorGuard.stale}
          onReload={floorGuard.reload}
          mode={floorModal.mode}
          floor={floorModal.floor}
          submitting={createFloorMutation.isPending || updateFloorMutation.isPending}
          onCancel={() => setFloorModal(null)}
          onSubmit={async (dto) => {
            // "Lưu và nhập tiếp" (.claude/docs/ui-guidelines.md mục 4.7) — đóng modal hay giữ để
            // nhập tiếp thuộc về form con (nó await Promise này), nơi này chỉ lo gửi request.
            if (floorModal.mode === 'create') {
              await createFloorMutation.mutateAsync({ name: dto.name });
            } else if (floorModal.floor) {
              await updateFloorMutation.mutateAsync({ id: floorModal.floor.id, body: { name: dto.name, isActive: dto.isActive, version: floorModal.floor.version } });
            }
          }}
        />
      )}

      {roomModal && (
        <RoomFormModal
          key={roomModal.room ? `${roomModal.room.id}:${roomModal.room.version}` : 'new'}
          stale={roomGuard.stale}
          onReload={roomGuard.reload}
          mode={roomModal.mode}
          room={roomModal.room}
          floors={floors}
          submitting={createRoomMutation.isPending || updateRoomMutation.isPending}
          onCancel={() => setRoomModal(null)}
          onSubmit={async (dto) => {
            if (roomModal.mode === 'create') {
              await createRoomMutation.mutateAsync({ name: dto.name, floorId: dto.floorId, roomKind: dto.roomKind });
            } else if (roomModal.room) {
              await updateRoomMutation.mutateAsync({
                id: roomModal.room.id,
                body: { name: dto.name, floorId: dto.floorId, isActive: dto.isActive, roomKind: dto.roomKind, version: roomModal.room.version },
              });
            }
          }}
        />
      )}

      {stationsRoom && <ExamStationDialog room={stationsRoom} onClose={() => setStationsRoom(null)} />}
    </div>
  );
}

function FloorFormModal({
  mode,
  floor,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  floor?: FloorSummary;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của bản ghi này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  /** Trả `Promise` — `handleSubmit`/`handleSaveAndContinue` await để biết lưu xong mới đóng modal
   * hoặc làm trống form (`.claude/docs/ui-guidelines.md` mục 4.7). */
  onSubmit: (dto: { name: string; isActive: boolean }) => Promise<void>;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(floor?.name ?? '');
  const [isActive, setIsActive] = useState(floor?.isActive ?? true);
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();
  const isInvalid = name.trim() === '' || stale;

  async function handleSubmit(e: React.FormEvent) {
    // Bọc `<form>` để Enter trong ô nhập tự submit — bắt buộc cho mọi form Thêm/Sửa (`.claude/docs/
    // ui-guidelines.md` mục 4.4).
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit({ name: name.trim(), isActive }))) onCancel();
  }

  // "Lưu và nhập tiếp" (mục 4.7) — nút `type="button"` riêng, không đụng nút submit mặc định.
  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit({ name: name.trim(), isActive })))) return;
    setName('');
    nameInputRef.current?.focus();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Buildings} title={mode === 'create' ? 'Thêm tầng' : 'Sửa tầng'} onClose={onCancel} />

        <SaveFlashBanner visible={flashVisible} />

        {/* Bố cục lưới ngang bắt buộc cho mọi form (.claude/docs/ui-guidelines.md mục 4.1). */}
        <div className="mb-4 mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="floor-name" className="text-sm font-semibold text-slate-800">
              Tên tầng
            </label>
            <input id="floor-name" ref={nameInputRef} placeholder="Ví dụ: Tầng 1" value={name} onChange={(e) => setName(e.target.value)} className={inputClassName} />
          </div>

          {mode === 'edit' && (
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Đang hoạt động
            </label>
          )}
        </div>

        <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}

function RoomFormModal({
  mode,
  room,
  floors,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  room?: RoomSummary;
  floors: FloorSummary[];
  submitting: boolean;
  /** Người khác vừa lưu bản mới của bản ghi này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  /** Trả `Promise` — `handleSubmit`/`handleSaveAndContinue` await để biết lưu xong mới đóng modal
   * hoặc làm trống form (`.claude/docs/ui-guidelines.md` mục 4.7). */
  onSubmit: (dto: { name: string; floorId: string | null; isActive: boolean; roomKind: RoomKind }) => Promise<void>;
}) {
  // "Loại phòng" chỉ hiện khi bật gói Tiêm chủng (#341 lát 4b); tắt gói thì phòng giữ nguyên loại đã lưu.
  const vaccinationEnabled = useModulePackEnabled('vaccination').enabled;
  const [roomKind, setRoomKind] = useState<RoomKind>(room?.roomKind ?? 'EXAM');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(room?.name ?? '');
  const [floorId, setFloorId] = useState(room?.floorId ?? NO_FLOOR_VALUE);
  const [isActive, setIsActive] = useState(room?.isActive ?? true);
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  const floorOptions = [{ value: NO_FLOOR_VALUE, label: 'Không thuộc tầng nào' }, ...floors.map((f) => ({ value: f.id, label: f.name }))];
  const isInvalid = name.trim() === '' || stale;

  function buildDto() {
    return { name: name.trim(), floorId: floorId === NO_FLOOR_VALUE ? null : floorId, isActive, roomKind };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildDto()))) onCancel();
  }

  // "Lưu và nhập tiếp" (mục 4.7) — nút `type="button"` riêng, không đụng nút submit mặc định.
  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildDto())))) return;
    setName('');
    nameInputRef.current?.focus();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={ChairIcon} title={mode === 'create' ? 'Thêm phòng khám' : 'Sửa phòng khám'} onClose={onCancel} />

        <SaveFlashBanner visible={flashVisible} />

        {/* Bố cục lưới ngang bắt buộc cho mọi form (.claude/docs/ui-guidelines.md mục 4.1). */}
        <div className="mb-4 mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="room-name" className="text-sm font-semibold text-slate-800">
              Tên phòng
            </label>
            <input
              id="room-name"
              ref={nameInputRef}
              placeholder="Ví dụ: Phòng Nội 1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClassName}
            />
          </div>

          {floors.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="room-floor" className="text-sm font-semibold text-slate-800">
                Tầng
              </label>
              <Combobox id="room-floor" value={floorId} onChange={setFloorId} options={floorOptions} />
            </div>
          )}

          {vaccinationEnabled && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="room-kind" className="text-sm font-semibold text-slate-800">
                Loại phòng
              </label>
              <Combobox
                id="room-kind"
                value={roomKind}
                onChange={(v) => setRoomKind(v === 'VACCINATION' ? 'VACCINATION' : 'EXAM')}
                options={(['EXAM', 'VACCINATION'] as const).map((k) => ({ value: k, label: ROOM_KIND_LABELS[k] }))}
              />
            </div>
          )}

          {mode === 'edit' && (
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Đang hoạt động
            </label>
          )}
        </div>

        <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
