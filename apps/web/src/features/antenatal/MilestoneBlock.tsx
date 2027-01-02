import { useState } from 'react';
import { ListChecks } from '@phosphor-icons/react';
import type { AntenatalMilestone, ClinicalOrderDetail } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { ActionMenu } from '../../shared/ui/ActionMenu';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Textarea } from '../../shared/ui/Textarea';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { RadioField } from '../care-episode/EpisodeDialog';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { getClinicalOrder } from '../clinical-order/clinical-order.api';
import { withAddedService } from '../clinical-order/clinical-order-draft';
import { useClinicalOrderQuery, useSaveClinicalOrderMutation } from '../clinical-order/clinical-order.queries';
import { Field, InputField } from '../obgyn-history/fields';
import { useAntenatalMilestonesQuery, useMarkMilestoneMutation } from './antenatal.queries';
import { MILESTONE_BADGES, currentMilestones, milestoneDetail, milestoneOutcome, orderableServices, orderedItem, weekRangeText } from './milestone-view';

interface MilestonePatient {
  id: string;
  fullName: string;
  patientCode: string;
}
interface Context {
  patient: MilestonePatient;
  careEpisodeId: string;
  gestationalDays: number | null;
  /** Vắng khi mở từ hồ sơ bệnh nhân: chỉ đánh dấu, không chỉ định. */
  encounterId?: string;
  canOrder: boolean;
}

/** Khối "Mốc khám và sàng lọc" ở màn khám: việc cần làm ở tuổi thai này, thêm chỉ định ngay và tự đánh dấu khi có kết quả. */
export function MilestoneBlock({ patient, careEpisodeId, encounterId, editable }: { patient: MilestonePatient; careEpisodeId: string; encounterId: string; editable: boolean }) {
  const query = useAntenatalMilestonesQuery(patient.id, careEpisodeId);
  const canOrder = useHasPermission('clinical_order', 'create') && editable;
  const [showAll, setShowAll] = useState(false);
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được mốc khám và sàng lọc." onRetry={() => void query.refetch()} />;
  if (!query.data) return null;
  const { items, gestationalDays } = query.data;
  const context: Context = { patient, careEpisodeId, gestationalDays, encounterId, canOrder };
  const current = currentMilestones(items);
  const passedCount = items.filter((m) => m.status === 'PASSED').length;
  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">Mốc khám và sàng lọc</h3>
        <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setShowAll(true)}>
          Xem tất cả
        </Button>
      </div>
      <div className="rounded-lg border border-slate-200 px-3.5">
        {current.length === 0 && passedCount === 0 && <p className="py-3 text-[13px] text-slate-600">{gestationalDays === null ? 'Chưa có ngày dự sinh nên chưa xếp được mốc.' : 'Không còn mốc nào cần làm.'}</p>}
        {current.map((m) => (
          <div key={m.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 py-2.5 last:border-b-0">
            <div className="min-w-[220px] flex-1">
              <p className="text-sm font-semibold text-slate-900">{m.name}</p>
              <p className="text-[13px] text-slate-600">{milestoneDetail(m, gestationalDays)}</p>
            </div>
            <MilestoneActions milestone={m} context={context} withBadge />
          </div>
        ))}
        {passedCount > 0 && (
          <button type="button" className="block w-full py-2.5 text-left text-[13px] font-semibold text-orange-800 hover:underline" onClick={() => setShowAll(true)}>
            {passedCount} mốc đã qua chưa có kết quả
          </button>
        )}
      </div>
      {showAll && <MilestonesDialog items={items} context={context} onClose={() => setShowAll(false)} />}
    </section>
  );
}

const ORDERED_BADGE = { tone: 'warning', label: 'Đã chỉ định' } as const;

function useEncounterOrder(encounterId: string | undefined): ClinicalOrderDetail | null | undefined {
  const canSee = useHasPermission('clinical_order', 'read');
  return useClinicalOrderQuery(encounterId ?? '', canSee && encounterId !== undefined).data?.order;
}

/** Nút của một mốc: đã chỉ định thì mở màn nhập kết quả, chưa thì thêm chỉ định; mốc chưa có kết quả thì đánh dấu tay được. */
function MilestoneActions({ milestone, context, withBadge = false }: { milestone: AntenatalMilestone; context: Context; withBadge?: boolean }) {
  const canMark = useHasPermission('antenatal_exam', 'update');
  const order = useEncounterOrder(context.encounterId);
  const [marking, setMarking] = useState(false);
  const ordered = orderedItem(milestone, order);
  const badge = ordered ? ORDERED_BADGE : milestone.status && MILESTONE_BADGES[milestone.status];
  return (
    <div className={`flex flex-none items-center justify-end gap-2 ${withBadge ? 'flex-wrap' : ''}`}>
      {withBadge && (badge && <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>)}
      {ordered ? <EnterResultButton item={ordered} /> : context.canOrder && context.encounterId !== undefined && <OrderButton milestone={milestone} encounterId={context.encounterId} gestationalDays={context.gestationalDays} />}
      {canMark && milestone.status !== 'DONE' && !ordered && (
        <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setMarking(true)}>
          Đánh dấu
        </Button>
      )}
      {marking && <MarkMilestoneDialog milestone={milestone} context={context} onClose={() => setMarking(false)} />}
    </div>
  );
}

function OrderButton({ milestone, encounterId, gestationalDays }: { milestone: AntenatalMilestone; encounterId: string; gestationalDays: number | null }) {
  const mutation = useSaveClinicalOrderMutation(encounterId);
  const { saveError, run } = useSaveAttempt();
  const options = orderableServices(milestone, gestationalDays);
  if (options.length === 0) return null;
  // Lấy phiếu mới nhất rồi mới thêm: lưu phiếu là gửi lại cả danh sách, thiếu dòng nào dòng đó bị gỡ.
  const add = (service: (typeof options)[number]) => void run(async () => mutation.mutateAsync(withAddedService((await getClinicalOrder(encounterId)).order, service)));
  return (
    <>
      {saveError && <p role="alert" className="max-w-[320px] text-[13px] font-medium text-rose-600">{saveError.message}</p>}
      {options.length === 1 ? (
        <Button type="button" variant={milestone.status === 'DUE' ? 'info' : 'secondary'} className="px-3 py-1.5 text-[13px]" loading={mutation.isPending} onClick={() => add(options[0]!)}>
          Thêm chỉ định
        </Button>
      ) : (
        <ActionMenu label="Thêm chỉ định" portal items={options.map((s) => ({ key: s.technicalServiceId, label: s.name, onClick: () => add(s) }))} />
      )}
    </>
  );
}

/** Mở thẳng màn nhập kết quả ở thẻ mới, không mất phiếu khám đang nhập dở. */
function EnterResultButton({ item }: { item: ClinicalOrderDetail['items'][number] }) {
  const group = item.serviceKind === 'LAB' ? 'lab' : 'imaging';
  const canEnter = useHasPermission(`${group}_result`, 'enter');
  if (!canEnter || item.performance !== 'IN_HOUSE' || item.serviceKind === null) return null;
  return (
    <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => window.open(`/paraclinical/${group}/items/${item.id}`, '_blank', 'noopener')}>
      Nhập kết quả
    </Button>
  );
}

function MilestonesDialog({ items, context, onClose }: { items: AntenatalMilestone[]; context: Context; onClose: () => void }) {
  const { patient, gestationalDays } = context;
  const order = useEncounterOrder(context.encounterId);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Mốc khám và sàng lọc">
      <div className="flex max-h-[94vh] w-full max-w-[1240px] flex-col rounded-lg bg-white shadow-xl">
        <div className="px-6 pt-6">
          <ModalHeader
            icon={ListChecks}
            title="Mốc khám và sàng lọc"
            subtitle={[patient.fullName, patient.patientCode, gestationalDays !== null && `Thai ${formatGestationalAge(gestationalDays)}`].filter(Boolean).join(' · ')}
            onClose={onClose}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 pb-2">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                {['Mốc', 'Tuần thai', 'Trạng thái', 'Kết quả, ghi chú'].map((h) => (
                  <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>
                ))}
                <th scope="col" className="px-3 py-2"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => {
                const badge = orderedItem(m, order) ? ORDERED_BADGE : m.status && MILESTONE_BADGES[m.status];
                return (
                  <tr key={m.key} className="border-t border-slate-200 text-slate-900">
                    <th scope="row" className="min-w-[200px] px-3 py-2.5 text-left font-semibold">{m.name}</th>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      {weekRangeText(m)}
                      {m.fromOn && m.toOn && <div className="text-[13px] text-slate-600">{m.fromDay === 0 ? `Trước ${formatDay(m.toOn)}` : `${formatDay(m.fromOn)} đến ${formatDay(m.toOn)}`}</div>}
                    </td>
                    <td className="px-3 py-2.5">{badge && <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}</td>
                    <td className="min-w-[200px] px-3 py-2.5 [overflow-wrap:anywhere]">{milestoneOutcome(m, gestationalDays)}</td>
                    <td className="px-3 py-2"><MilestoneActions milestone={m} context={context} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </div>
  );
}

const MARK_OPTIONS = [
  { value: 'ELSEWHERE', label: 'Làm nơi khác' },
  { value: 'DECLINED', label: 'Người bệnh từ chối' },
  { value: '', label: 'Chưa làm' },
] as const;

function MarkMilestoneDialog({ milestone: m, context, onClose }: { milestone: AntenatalMilestone; context: Context; onClose: () => void }) {
  const { patient, careEpisodeId } = context;
  const mutation = useMarkMilestoneMutation(patient.id, careEpisodeId);
  const { saveError, run } = useSaveAttempt();
  const marked = m.status === 'ELSEWHERE' || m.status === 'DECLINED';
  const [status, setStatus] = useState<string>(marked ? m.status! : 'ELSEWHERE');
  const [doneOn, setDoneOn] = useState(marked ? (m.doneOn ?? '') : '');
  const [place, setPlace] = useState(m.place ?? '');
  const [note, setNote] = useState(m.note ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const elsewhere = status === 'ELSEWHERE';
  const dateError = status === '' ? undefined : elsewhere && doneOn === '' ? 'Nhập ngày làm.' : doneOn > getVietnamTodayDateString() ? 'Không được sau hôm nay.' : undefined;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setShowErrors(true);
    if (dateError || mutation.isPending) return;
    const body = status === '' ? { status: null, doneOn: null, place: null, note: null } : { status: status as 'ELSEWHERE' | 'DECLINED', doneOn: doneOn || null, place: elsewhere ? place.trim() || null : null, note: note.trim() || null };
    if (await run(() => mutation.mutateAsync({ key: m.key, ...body }))) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 text-left" role="dialog" aria-modal="true" aria-label={m.name}>
      <form noValidate className="flex max-h-[92vh] w-full max-w-[660px] flex-col overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={ListChecks} title={m.name} subtitle={`${patient.fullName} · ${patient.patientCode} · ${weekRangeText(m)}`} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        <div className="flex flex-col gap-4">
          <RadioField name="milestone-status" label="Trạng thái" options={MARK_OPTIONS} value={status} onChange={setStatus} />
          {status !== '' && (
            <>
              <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                <Field id="milestone-on" label={elsewhere ? 'Ngày làm' : 'Ngày từ chối'} required={elsewhere} error={showErrors || doneOn !== '' ? dateError : undefined}>
                  <DateInput id="milestone-on" value={doneOn} onChange={setDoneOn} />
                </Field>
                {elsewhere && <InputField id="milestone-place" label="Nơi làm" maxLength={200} value={place} onChange={setPlace} />}
              </div>
              <Textarea id="milestone-note" label={elsewhere ? 'Kết quả, ghi chú' : 'Ghi chú'} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              {elsewhere && <p className="text-[13px] text-slate-600">Đính kèm giấy kết quả ở tab Hình ảnh &amp; Tài liệu.</p>}
            </>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>Huỷ</Button>
          <Button type="submit" loading={mutation.isPending}>Lưu</Button>
        </div>
      </form>
    </div>
  );
}
