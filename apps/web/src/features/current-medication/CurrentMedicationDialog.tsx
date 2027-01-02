import { useEffect, useState } from 'react';
import { MagnifyingGlass, Pill, Plus } from '@phosphor-icons/react';
import type { ExternalMedication, ExternalMedicationOption } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useHasPermission } from '../auth/usePermission';
import { useCreateExternalMedicationMutation, useCurrentMedicationsQuery, useExternalMedicationOptionsQuery, useStopExternalMedicationMutation } from './current-medication.queries';

const DURATION_OPTIONS = [
  { value: 'long', label: 'Dùng lâu dài' },
  { value: 'until', label: 'Đến hết ngày…' },
];

/** `yyyy-mm-dd` → `dd/mm/yyyy` ("" nếu sai dạng). */
function isoToDisplay(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}

function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-slate-800">{children}</h3>
      {action}
    </div>
  );
}

/** Ô tìm thuốc/hoạt chất theo máy chủ (tìm không dấu, khớp cả tên khác) — chọn xong hiện dòng đã chọn kèm "Đổi". */
function MedicationPicker({ patientId, picked, onPick }: { patientId: string; picked: ExternalMedicationOption | null; onPick: (option: ExternalMedicationOption | null) => void }) {
  const [text, setText] = useState('');
  const term = useDebouncedValue(text, 250);
  const query = useExternalMedicationOptionsQuery(patientId, term);
  const items = query.data?.items ?? [];

  if (picked) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-300 bg-slate-50 px-3 py-2">
        <span className="min-w-0 text-sm text-slate-900">
          <span className="font-semibold">{picked.name}</span>
          {picked.detail && <span className="text-slate-500"> · {picked.detail}</span>}
        </span>
        <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-1 text-xs" onClick={() => onPick(null)}>
          Đổi
        </Button>
      </div>
    );
  }
  return (
    <div>
      <div className="relative">
        <MagnifyingGlass size={15} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id="external-medication-search"
          type="text"
          autoFocus
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          // Enter ở ô tìm chỉ để chọn kết quả đầu tiên, không được gửi cả form khi chưa chọn thuốc.
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (items[0]) onPick(items[0]);
          }}
          placeholder="Gõ tên thuốc hoặc hoạt chất…"
          className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
      </div>
      <p className="mt-1 text-xs text-slate-500">Tìm trong danh mục thuốc hoặc hoạt chất (khớp cả tên khác).</p>
      {query.isError && (
        <div className="mt-2">
          <ErrorBanner error={query.error} message="Không tìm được thuốc. Kiểm tra mạng rồi thử lại." onRetry={() => void query.refetch()} />
        </div>
      )}
      {term.trim().length >= 2 && query.isSuccess && items.length === 0 && <p className="mt-2 text-sm text-slate-500">Không có thuốc hoặc hoạt chất nào khớp.</p>}
      {items.length > 0 && (
        <ul className="scroll-hover mt-2 max-h-48 overflow-y-auto rounded-md border border-slate-200" role="listbox" aria-label="Kết quả tìm thuốc">
          {items.map((o) => (
            <li key={`${o.kind}:${o.value}`} role="option" aria-selected={false}>
              <button type="button" onClick={() => onPick(o)} className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-blue-50">
                <span className="font-semibold text-slate-900">{o.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{o.kind === 'ingredient' ? 'Hoạt chất' : 'Thuốc'}{o.detail ? ` · ${o.detail}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddExternalForm({ patientId, onChanged, onDone }: { patientId: string; onChanged?: () => void; onDone: () => void }) {
  const mutation = useCreateExternalMedicationMutation(patientId, onChanged);
  const [picked, setPicked] = useState<ExternalMedicationOption | null>(null);
  const [duration, setDuration] = useState<'long' | 'until'>('long');
  const [untilDate, setUntilDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!picked) {
      setError('Chọn một thuốc hoặc hoạt chất trong danh sách gợi ý.');
      return;
    }
    if (duration === 'until' && untilDate === '') {
      setError('Nhập ngày kết thúc, hoặc chọn "Dùng lâu dài".');
      return;
    }
    setError(null);
    try {
      await mutation.mutateAsync({
        ...(picked.kind === 'drug' ? { drugId: picked.value } : { activeIngredientCode: picked.value }),
        untilDate: duration === 'until' ? untilDate : null,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onDone();
    } catch (err) {
      // Giữ nguyên dữ liệu đang nhập để sửa lại, chỉ báo lỗi.
      setError(describeSaveError(err));
    }
  }

  return (
    <form
      className="mb-3 space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3"
      aria-label="Thêm thuốc đang dùng ngoài phòng khám"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm font-semibold text-slate-800">Thêm thuốc đang dùng ngoài phòng khám</p>
      <div>
        <label htmlFor="external-medication-search" className="mb-1 block text-sm font-semibold text-slate-800">
          Thuốc hoặc hoạt chất <span className="text-rose-500">*</span>
        </label>
        <MedicationPicker patientId={patientId} picked={picked} onPick={setPicked} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="external-medication-duration" className="mb-1 block text-sm font-semibold text-slate-800">
            Thời gian dùng
          </label>
          <Combobox id="external-medication-duration" value={duration} options={DURATION_OPTIONS} onChange={(v) => setDuration(v === 'until' ? 'until' : 'long')} placeholder="Chọn…" />
        </div>
        {duration === 'until' && (
          <div>
            <label htmlFor="external-medication-until" className="mb-1 block text-sm font-semibold text-slate-800">
              Đến hết ngày <span className="text-rose-500">*</span>
            </label>
            <DateInput id="external-medication-until" value={untilDate} onChange={setUntilDate} />
          </div>
        )}
      </div>
      <div>
        <label htmlFor="external-medication-note" className="mb-1 block text-sm font-semibold text-slate-800">
          Ghi chú
        </label>
        <input
          id="external-medication-note"
          type="text"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Liều, nơi kê…"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
      </div>
      {error && <ErrorBanner message={error} />}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Huỷ
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Lưu
        </Button>
      </div>
    </form>
  );
}

function ExternalRow({ item, canManage, patientId, onChanged }: { item: ExternalMedication; canManage: boolean; patientId: string; onChanged?: () => void }) {
  const stop = useStopExternalMedicationMutation(patientId, onChanged);
  const [error, setError] = useState<string | null>(null);
  const enteredOn = new Date(item.enteredAt).toLocaleDateString('vi-VN');
  return (
    <li className="border-b border-slate-100 py-2.5 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{item.displayName}</p>
          <p className="text-xs text-slate-500">
            {item.untilDate ? `Đến hết ${isoToDisplay(item.untilDate)}` : 'Dùng lâu dài'} · {item.enteredByName ? `${item.enteredByName} nhập ${enteredOn}` : `Nhập ${enteredOn}`}
            {item.note ? ` · ${item.note}` : ''}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            disabled={stop.isPending}
            onClick={() => {
              setError(null);
              stop.mutate({ id: item.id, version: item.version }, { onError: (err) => setError(describeSaveError(err)) });
            }}
            className="shrink-0 text-sm font-semibold text-rose-600 hover:underline disabled:opacity-60"
            aria-label={`Ngừng dùng ${item.displayName}`}
          >
            Ngừng dùng
          </button>
        )}
      </div>
      {error && (
        <div className="mt-1.5">
          <ErrorBanner message={error} />
        </div>
      )}
    </li>
  );
}

/**
 * Hộp "Thuốc đang dùng · {tên bệnh nhân}" (#338, mockup đã duyệt) — hai nhóm: thuốc trong đơn đã ký của phòng khám còn trong số ngày dùng (tự động, chỉ đọc) và thuốc bệnh nhân dùng ngoài phòng khám
 * (nhập tay, Thêm/Ngừng dùng). Cả hai được gộp vào lần kiểm tương tác khi kê đơn (khi công tắc ở "Tương tác thuốc" bật). Người chỉ có quyền xem không thấy nút Thêm/Ngừng dùng.
 */
export function CurrentMedicationDialog({ patientId, patientName, onChanged, onClose }: { patientId: string; patientName: string; onChanged?: () => void; onClose: () => void }) {
  const query = useCurrentMedicationsQuery(patientId);
  const canManageByRole = useHasPermission('patient_external_medication', 'manage');
  const [adding, setAdding] = useState(false);
  const canManage = canManageByRole && (query.data?.canManage ?? false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (adding) setAdding(false);
      else onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adding, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={`Thuốc đang dùng · ${patientName}`}>
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-lg bg-white p-5 shadow-xl">
        <ModalHeader icon={Pill} title={`Thuốc đang dùng · ${patientName}`} description="Dùng để kiểm tương tác khi kê đơn." onClose={onClose} />
        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto">
          {query.isPending && <Skeleton className="h-24 w-full rounded-md" />}
          {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách thuốc đang dùng." onRetry={() => void query.refetch()} />}
          {query.isSuccess && (
            <>
              <SectionTitle>Từ đơn của phòng khám (tự động)</SectionTitle>
              {query.data.fromPrescriptions.length === 0 ? (
                <p className="mb-4 text-sm text-slate-500">Không có thuốc nào trong đơn đã ký còn trong số ngày dùng.</p>
              ) : (
                <ul className="mb-4">
                  {query.data.fromPrescriptions.map((m, i) => (
                    <li key={`${m.prescriptionNo}:${m.drugName}:${i}`} className="border-b border-slate-100 py-2.5 last:border-b-0">
                      <p className="text-sm font-semibold text-slate-900">{m.drugName}</p>
                      <p className="text-xs text-slate-500">
                        Đơn {m.prescriptionNo} · ký {isoToDisplay(m.signedDate)} · còn {m.remainingDays} ngày
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <SectionTitle
                action={
                  canManage && !adding ? (
                    <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setAdding(true)}>
                      <Plus size={13} weight="bold" aria-hidden="true" />
                      Thêm
                    </Button>
                  ) : undefined
                }
              >
                Ngoài phòng khám (nhập tay)
              </SectionTitle>
              {adding && <AddExternalForm patientId={patientId} onChanged={onChanged} onDone={() => setAdding(false)} />}
              {query.data.external.length === 0 ? (
                !adding && <p className="text-sm text-slate-500">Chưa có thuốc nào bệnh nhân dùng ngoài phòng khám.</p>
              ) : (
                <ul>
                  {query.data.external.map((m) => (
                    <ExternalRow key={m.id} item={m} canManage={canManage} patientId={patientId} onChanged={onChanged} />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
          <Button type="button" onClick={onClose}>
            Xong
          </Button>
        </div>
      </div>
    </div>
  );
}
