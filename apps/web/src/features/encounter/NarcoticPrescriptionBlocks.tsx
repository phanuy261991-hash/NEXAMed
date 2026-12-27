import { useState, type FormEvent } from 'react';
import { CalendarBlank, CheckCircle, Warning } from '@phosphor-icons/react';
import type { Prescription, PrescriptionItem } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { courseQuantityText, narcoticItemCount, pickupText, type NarcoticCourse } from './narcotic-prescription';
import { InfoField } from './PrescriptionRequiredInfoDialog';

const SMALL_BUTTON = 'shrink-0 px-2.5 py-0.5 text-xs';
/** Khớp `NARCOTIC_START_MAX_DAYS_AHEAD` ở packages/core (web không import core); máy chủ mới là nơi kiểm. */
const START_MAX_DAYS_AHEAD = 5;

/** Bảng đợt điều trị của đơn “N”. */
export function NarcoticCourseTable({ courses, items }: { courses: readonly NarcoticCourse[]; items: readonly PrescriptionItem[] }) {
  const unitNameByCode = useUnitNameByCode();
  const count = narcoticItemCount(courses);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-slate-100 text-left text-[13px] text-slate-700">
          <tr>
            {['Đợt', 'Từ ngày', 'Đến hết ngày'].map((h) => (
              <th key={h} className="px-4 py-2 font-semibold">
                {h}
              </th>
            ))}
            <th className="px-4 py-2 text-right font-semibold">Số ngày</th>
            <th className="px-4 py-2 text-right font-semibold">Số lượng</th>
            <th className="px-4 py-2 font-semibold">Người bệnh được lĩnh</th>
          </tr>
        </thead>
        <tbody className="tabular-nums text-slate-900">
          {courses.map((c) => (
            <tr key={c.no} className="border-t border-slate-200">
              <td className="whitespace-nowrap px-4 py-2 font-semibold">Đợt {c.no}</td>
              <td className="whitespace-nowrap px-4 py-2">{formatDobDisplay(c.from)}</td>
              <td className="whitespace-nowrap px-4 py-2">{formatDobDisplay(c.to)}</td>
              <td className="px-4 py-2 text-right">{c.days}</td>
              <td className="px-4 py-2 text-right">{courseQuantityText(c, items, (code) => unitLabel(unitNameByCode, code), count)}</td>
              <td className="whitespace-nowrap px-4 py-2">{pickupText(c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Đặt lại ngày": chọn ngày bắt đầu đợt 1, từ hôm nay đến 5 ngày sau. */
export function NarcoticStartDateDialog({ current, onSave, onClose }: { current: string; onSave: (date: string | null) => Promise<unknown>; onClose: () => void }) {
  const today = toVnDateAndTime().date;
  const latest = addDays(today, START_MAX_DAYS_AHEAD);
  const [date, setDate] = useState(current);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalid = date < today || date > latest ? `Chọn từ ${formatDobDisplay(today)} đến ${formatDobDisplay(latest)}` : undefined;

  async function save(next: string | null) {
    setSaving(true);
    setError(null);
    try {
      await onSave(next);
      onClose();
    } catch (err) {
      setError(describeSaveError(err));
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (!saving && !invalid) void save(date);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Đặt lại ngày bắt đầu">
      <form onSubmit={handleSubmit} noValidate className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={CalendarBlank} title="Đặt lại ngày bắt đầu" onClose={onClose} />
        {error && <SaveErrorBanner message={error} />}
        <InfoField id="rx-narcotic-start" label="Đợt 1 bắt đầu từ ngày" required error={checked ? invalid : undefined}>
          <DateInput id="rx-narcotic-start" value={date} onChange={setDate} />
        </InfoField>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} className="mr-auto" onClick={() => void save(null)}>
            Theo ngày ký đơn
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={saving}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Dải trạng thái bản cam kết của đơn nháp. Chưa lập thì khung "Chưa ký được" đã nêu, không hiện dải này. */
export function CommitmentStrip({ commitment, printing, onOpen, onPrint }: { commitment: NonNullable<Prescription['narcoticCommitment']>; printing: boolean; onOpen: () => void; onPrint: () => void }) {
  const received = commitment.signedCopyReceived;
  const StateIcon = received ? CheckCircle : Warning;
  return (
    <div className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 ${received ? 'border-slate-200' : 'border-amber-300 bg-amber-50'}`}>
      <StateIcon size={18} weight="fill" className={`shrink-0 ${received ? 'text-emerald-600' : 'text-amber-600'}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">{received ? 'Đã có cam kết sử dụng thuốc gây nghiện' : 'Cam kết chưa có chữ ký của người cam kết'}</p>
        <p className="text-[13px] text-slate-600">
          {commitment.signerName} ({commitment.signerType === 'PATIENT' ? 'người bệnh' : 'người đại diện'}){received ? ` ký ngày ${formatDobDisplay(commitment.signedDate)}` : ''}
        </p>
      </div>
      <Button type="button" variant="secondary" className={SMALL_BUTTON} onClick={onOpen}>
        Xem
      </Button>
      <Button type="button" variant="secondary" className={SMALL_BUTTON} loading={printing} onClick={onPrint}>
        In lại
      </Button>
    </div>
  );
}
