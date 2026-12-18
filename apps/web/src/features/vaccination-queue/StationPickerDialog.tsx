import { useState, type FormEvent } from 'react';
import { DoorOpen } from '@phosphor-icons/react';
import type { GetVaccinationStationsResponse } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { useStartVaccinationSessionMutation } from './vaccination-queue.queries';

/**
 * "Chọn phòng tiêm làm việc hôm nay" (docs/DECISIONS.md #341 lát 4b, mockup B). Chọn sẵn bàn đang trực / lựa chọn lần trước; bàn đã có người khác trực thì khoá.
 * "Để sau" = chỉ xem hàng đợi, chưa tiêm được. Lỗi (bàn vừa có người nhận) giữ nguyên lựa chọn.
 */
export function StationPickerDialog({ data, onClose, onDone }: { data: GetVaccinationStationsResponse; onClose: () => void; onDone: () => void }) {
  const initial = data.session ?? data.lastChoice;
  const [roomId, setRoomId] = useState(initial?.roomId ?? data.rooms[0]?.id ?? '');
  const [stationId, setStationId] = useState(initial?.stationId ?? '');
  const mutation = useStartVaccinationSessionMutation();
  const { saveError, run } = useSaveAttempt();
  const room = data.rooms.find((r) => r.id === roomId);
  const station = room?.stations.find((s) => s.id === stationId && !s.occupiedByName);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!room || !station) return;
    if (await run(() => mutation.mutateAsync({ roomId: room.id, stationId: station.id }))) onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-14" role="dialog" aria-modal="true" aria-label="Chọn phòng tiêm làm việc hôm nay">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-[640px] rounded-xl bg-white p-6 shadow-xl">
        <ModalHeader
          icon={DoorOpen}
          title="Chọn phòng tiêm làm việc hôm nay"
          description={`${data.userName} · ${data.branchName} · ${formatDobDisplay(data.workDate)}. Hệ thống nhớ lựa chọn lần trước, đổi được bất cứ lúc nào ở góc phải màn hình.`}
          onClose={onClose}
        />

        {data.rooms.length === 0 ? (
          <EmptyState icon={DoorOpen} title="Chi nhánh chưa có phòng tiêm" description='Quản trị tạo phòng loại "Phòng tiêm" và bàn tiêm ở Cấu hình phòng khám › Tầng phòng.' />
        ) : (
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 text-sm font-semibold text-slate-800">
                Phòng tiêm <span className="text-rose-500">*</span>
              </div>
              <div className="space-y-2" role="radiogroup" aria-label="Phòng tiêm">
                {data.rooms.map((r) => {
                  const selected = r.id === roomId;
                  const onDuty = r.stations.filter((s) => s.occupiedByName).map((s) => `${s.occupiedByName} (${s.name})`);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setRoomId(r.id);
                        if (!selected) setStationId('');
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left transition-colors ${
                        selected ? 'bg-blue-50 ring-2 ring-blue-600' : 'ring-1 ring-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span>
                        <span className="block font-semibold text-slate-900">{r.name}</span>
                        <span className="block text-[13px] text-slate-600">
                          {r.stations.length} bàn tiêm · {onDuty.length > 0 ? `đang trực: ${onDuty.join(', ')}` : 'chưa có ai trực'}
                        </span>
                      </span>
                      {selected && <span className="text-sm font-semibold text-blue-700">Đã chọn</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-sm font-semibold text-slate-800">
                Bàn tiêm <span className="text-rose-500">*</span>
              </div>
              {room && room.stations.length === 0 ? (
                <p className="text-[13px] text-amber-700">Phòng này chưa có bàn tiêm. Quản trị thêm bàn ở Cấu hình phòng khám › Tầng phòng.</p>
              ) : (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Bàn tiêm">
                  {room?.stations.map((s) => {
                    const taken = s.occupiedByName !== null;
                    const selected = s.id === stationId && !taken;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={taken}
                        onClick={() => setStationId(s.id)}
                        className={`rounded-md px-4 py-2 text-sm transition-colors ${
                          taken
                            ? 'cursor-not-allowed bg-white text-slate-400 ring-1 ring-slate-200'
                            : selected
                              ? 'bg-blue-600 font-semibold text-white'
                              : 'bg-white font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {taken ? `${s.name} · ${s.occupiedByName}` : s.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="mt-1.5 text-[13px] text-slate-500">Bàn đã có người thì không chọn được. Người thực hiện trên bản ghi mũi tiêm là điều dưỡng ở bàn này.</p>
            </div>
            <RecordFormNotice saveError={saveError} />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Để sau
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!station}>
            Bắt đầu trực
          </Button>
        </div>
      </form>
    </div>
  );
}
