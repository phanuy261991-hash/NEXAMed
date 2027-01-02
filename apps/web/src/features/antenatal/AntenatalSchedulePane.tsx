import { useState, type ReactNode } from 'react';
import { CalendarCheck, ListChecks, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import type { AntenatalMilestoneDef, AntenatalSchedule, AntenatalScheduleResponse, AntenatalVisitDef, PostpartumMilestoneDef } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { makeDraftId } from '../../shared/make-draft-id';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Textarea } from '../../shared/ui/Textarea';
import { useHasPermission } from '../auth/usePermission';
import { CheckField, InputField } from '../obgyn-history/fields';
import { useTechnicalServicesQuery } from '../paraclinical/paraclinical.queries';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useAntenatalScheduleQuery, useSaveAntenatalScheduleMutation } from './antenatal.queries';
import { POSTPARTUM_BUILTIN_KEYS, parseWindow, postpartumMilestoneErrors, weekEndText, weekInput, weekRangeText, weekStartText } from './milestone-view';

const TABS = [
  { id: 'milestones', label: 'Mốc sàng lọc' },
  { id: 'visits', label: 'Lịch khám' },
  { id: 'danger', label: 'Dấu hiệu nguy hiểm' },
  { id: 'postpartum', label: 'Sau sinh' },
] as const;
type TabId = (typeof TABS)[number]['id'];
type Editing = { type: 'milestone'; index: number | null } | { type: 'visit'; index: number | null } | { type: 'postpartum'; index: number | null };
type Save = (schedule: AntenatalSchedule) => Promise<void>;

/** Danh mục "Mốc khám thai" (Danh mục Chuyên môn, gói Sản phụ khoa S3, docs/DECISIONS.md #362): mốc và dịch vụ gắn với mốc, lịch khám, dấu hiệu nguy hiểm. Chung cả công ty. */
export function AntenatalSchedulePane() {
  const canManage = useHasPermission('reference_catalog', 'manage');
  const query = useAntenatalScheduleQuery();
  const mutation = useSaveAntenatalScheduleMutation();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [tab, setTab] = useState<TabId>('milestones');
  const [editing, setEditing] = useState<Editing | null>(null);

  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được danh mục mốc khám thai." onRetry={() => void query.refetch()} />;
  if (!query.data) return <Skeleton className="h-80 w-full rounded-lg" />;
  const { schedule, version } = query.data;
  const save: Save = async (next) => {
    await mutation.mutateAsync({ schedule: next, version });
    triggerFlash();
  };
  const edit = (type: Editing['type'], index: number | null) => setEditing({ type, index });

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedToggle items={TABS} value={tab} onChange={setTab} ariaLabel="Nhóm danh mục khám thai" />
        {canManage && tab !== 'danger' && (
          <Button type="button" onClick={() => edit(tab === 'milestones' ? 'milestone' : tab === 'postpartum' ? 'postpartum' : 'visit', null)}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            {tab === 'visits' ? 'Thêm lần khám' : 'Thêm mốc'}
          </Button>
        )}
      </div>
      <SaveFlashBanner visible={flashVisible} message="Đã lưu mốc khám thai." />
      {tab === 'milestones' && (
        <>
          <MilestoneTable data={query.data} canManage={canManage} onEdit={(i) => edit('milestone', i)} />
          <p className="text-[13px] text-slate-600">Mốc chưa gắn dịch vụ thì không có nút Thêm chỉ định và phải đánh dấu tay.</p>
        </>
      )}
      {tab === 'visits' && <VisitTable visits={schedule.visits} canManage={canManage} onEdit={(i) => edit('visit', i)} />}
      {tab === 'danger' && <DangerSignsForm key={version} schedule={schedule} canManage={canManage} saving={mutation.isPending} onSave={save} />}
      {tab === 'postpartum' && (
        <>
          <PostpartumTable milestones={schedule.postpartum} canManage={canManage} onEdit={(i) => edit('postpartum', i)} />
          <p className="text-[13px] text-slate-600">Số ngày tính từ ngày sinh.</p>
        </>
      )}
      {editing?.type === 'postpartum' && <PostpartumMilestoneDialog schedule={schedule} index={editing.index} onSave={save} onReload={() => query.refetch()} onClose={() => setEditing(null)} />}
      {editing?.type === 'milestone' && <MilestoneDialog data={query.data} index={editing.index} onSave={save} onReload={() => query.refetch()} onClose={() => setEditing(null)} />}
      {editing?.type === 'visit' && <VisitDialog schedule={schedule} index={editing.index} onSave={save} onReload={() => query.refetch()} onClose={() => setEditing(null)} />}
    </div>
  );
}

const editColumn = <T extends { index: number }>(label: (row: T) => string, onEdit: (index: number) => void): DataTableColumn<T> => ({
  key: 'actions',
  header: 'Thao tác',
  align: 'right',
  nowrap: true,
  widthClassName: 'w-24',
  cell: (row) => <RowActionButton icon={PencilSimple} label={label(row)} tone="primary" onClick={() => onEdit(row.index)} />,
});

function MilestoneTable({ data, canManage, onEdit }: { data: AntenatalScheduleResponse; canManage: boolean; onEdit: (index: number) => void }) {
  const names = new Map(data.services.map((s) => [s.id, s.isActive ? s.name : `${s.name} (ngừng dùng)`]));
  const rows = data.schedule.milestones.map((m, index) => ({ ...m, index }));
  type Row = (typeof rows)[number];
  const columns: DataTableColumn<Row>[] = [
    { key: 'name', header: 'Mốc', cell: (m) => <span className="font-semibold">{m.name}</span> },
    { key: 'from', header: 'Từ tuần', nowrap: true, cell: (m) => weekStartText(m.fromDay) },
    { key: 'to', header: 'Đến tuần', nowrap: true, cell: (m) => weekEndText(m.toDay) },
    {
      key: 'services',
      header: 'Dịch vụ gắn với mốc',
      cell: (m) => (m.services.length === 0 ? <span className="font-semibold text-amber-800">Chưa gắn dịch vụ</span> : m.services.map((s) => names.get(s.technicalServiceId) ?? 'Dịch vụ đã xoá').join('; ')),
    },
    { key: 'status', header: 'Trạng thái', nowrap: true, align: 'center', widthClassName: 'w-36', cell: (m) => <StatusBadge tone={m.isActive ? 'success' : 'neutral'}>{m.isActive ? 'Đang dùng' : 'Đã ẩn'}</StatusBadge> },
    ...(canManage ? [editColumn<Row>((m) => `Sửa ${m.name}`, onEdit)] : []),
  ];
  return <DataTable columns={columns} rows={rows} getRowKey={(m) => m.key} ariaLabel="Mốc sàng lọc" />;
}

function VisitTable({ visits, canManage, onEdit }: { visits: AntenatalVisitDef[]; canManage: boolean; onEdit: (index: number) => void }) {
  const rows = visits.map((v, index) => ({ ...v, index }));
  type Row = (typeof rows)[number];
  const columns: DataTableColumn<Row>[] = [
    { key: 'no', header: 'Lần', nowrap: true, widthClassName: 'w-20', cell: (v) => <span className="font-semibold">{v.index + 1}</span> },
    { key: 'week', header: 'Tuần thai', nowrap: true, cell: (v) => weekRangeText(v) },
    { key: 'content', header: 'Nội dung hẹn', cell: (v) => v.content },
    ...(canManage ? [editColumn<Row>((v) => `Sửa lần ${v.index + 1}`, onEdit)] : []),
  ];
  return <DataTable columns={columns} rows={rows} getRowKey={(v) => String(v.index)} ariaLabel="Lịch khám" />;
}

function PostpartumTable({ milestones, canManage, onEdit }: { milestones: PostpartumMilestoneDef[]; canManage: boolean; onEdit: (index: number) => void }) {
  const rows = milestones.map((m, index) => ({ ...m, index }));
  type Row = (typeof rows)[number];
  const columns: DataTableColumn<Row>[] = [
    { key: 'name', header: 'Mốc', cell: (m) => <TwoLineCell main={m.name} sub={POSTPARTUM_BUILTIN_KEYS.includes(m.key) ? 'Kèm phần mềm' : ''} /> },
    { key: 'from', header: 'Từ ngày', align: 'center', nowrap: true, cell: (m) => m.fromDay },
    { key: 'to', header: 'Đến ngày', align: 'center', nowrap: true, cell: (m) => m.toDay },
    { key: 'remind', header: 'Nhắc trước', align: 'center', nowrap: true, cell: (m) => `${m.remindDays} ngày` },
    { key: 'status', header: 'Trạng thái', nowrap: true, align: 'center', widthClassName: 'w-36', cell: (m) => <StatusBadge tone={m.isActive ? 'success' : 'neutral'}>{m.isActive ? 'Đang dùng' : 'Đã ẩn'}</StatusBadge> },
    ...(canManage ? [editColumn<Row>((m) => `Sửa ${m.name}`, onEdit)] : []),
  ];
  return <DataTable columns={columns} rows={rows} getRowKey={(m) => m.key} ariaLabel="Mốc sau sinh" />;
}

/** Khung hộp sửa: Enter để lưu, lỗi giữ nguyên dữ liệu, người khác vừa sửa thì tải lại. */
function ScheduleDialog({
  icon,
  title,
  error,
  build,
  onSave,
  onReload,
  onClose,
  onRemove,
  children,
}: {
  icon: typeof ListChecks;
  title: string;
  error: string | null;
  build: () => AntenatalSchedule | null;
  onSave: Save;
  onReload: () => Promise<unknown>;
  onClose: () => void;
  /** Có thì hiện nút xoá ở góc trái. */
  onRemove?: () => AntenatalSchedule;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const { saveError, run } = useSaveAttempt();
  async function submit(next: AntenatalSchedule | null) {
    if (next === null || saving) return;
    setSaving(true);
    const saved = await run(() => onSave(next));
    setSaving(false);
    if (saved) onClose();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form
        noValidate
        className="flex max-h-[92vh] w-full max-w-[720px] flex-col rounded-lg bg-white shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(build());
        }}
      >
        <div className="px-6 pt-6">
          <ModalHeader icon={icon} title={title} subtitle="Mốc khám thai" onClose={onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-2">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void onReload().then(onClose) : undefined} />}
          {error && !saveError && <SaveErrorBanner message={error} />}
          {children}
        </div>
        <div className="flex gap-2.5 px-6 py-4">
          {onRemove && (
            <Button type="button" variant="secondary" disabled={saving} onClick={() => void submit(onRemove())}>
              Xoá lần khám
            </Button>
          )}
          <div className="ml-auto flex gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" loading={saving}>
              Lưu
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

const replaceAt = <T,>(items: T[], index: number | null, item: T): T[] => (index === null ? [...items, item] : items.map((x, i) => (i === index ? item : x)));
const windowDraft = (w?: { fromDay: number; toDay: number }) => ({ from: w && w.fromDay > 0 ? weekInput(w.fromDay) : '', to: w ? weekInput(w.toDay) : '' });
const windowError = (w: { from: string; to: string }): string | undefined => {
  const parsed = parseWindow(w.from, w.to);
  return typeof parsed === 'string' ? parsed : undefined;
};
const FIX_FIELDS = 'Sửa các ô báo đỏ rồi lưu lại.';

function WindowFields({ id, value, onChange, error }: { id: string; value: { from: string; to: string }; onChange: (value: { from: string; to: string }) => void; error?: string }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <InputField id={`${id}-from`} label="Từ tuần" value={value.from} onChange={(from) => onChange({ ...value, from })} />
        <InputField id={`${id}-to`} label="Đến tuần" required value={value.to} onChange={(to) => onChange({ ...value, to })} />
      </div>
      <p role={error ? 'alert' : undefined} className={`mt-1 text-[13px] ${error ? 'font-medium text-rose-600' : 'text-slate-600'}`}>
        {error ?? 'Ghi 13+6 cho 13 tuần 6 ngày. Bỏ trống "Từ tuần" nếu tính từ lần khám đầu.'}
      </p>
    </div>
  );
}

function MilestoneDialog({ data, index, onSave, onReload, onClose }: { data: AntenatalScheduleResponse; index: number | null; onSave: Save; onReload: () => Promise<unknown>; onClose: () => void }) {
  const current: AntenatalMilestoneDef | undefined = index === null ? undefined : data.schedule.milestones[index];
  const [name, setName] = useState(current?.name ?? '');
  const [range, setRange] = useState(() => windowDraft(current));
  const [services, setServices] = useState(() => (current?.services ?? []).map((s) => ({ id: s.technicalServiceId, ...windowDraft(s) })));
  const [isActive, setIsActive] = useState(current?.isActive ?? true);
  const [showErrors, setShowErrors] = useState(false);
  const catalog = useTechnicalServicesQuery({ includeInactive: false });
  const names = new Map([...data.services, ...(catalog.data?.items ?? [])].map((s) => [s.id, s.name]));
  const options = (catalog.data?.items ?? []).filter((s) => s.serviceKind !== 'PROCEDURE' && !services.some((x) => x.id === s.id)).map((s) => ({ value: s.id, label: s.name }));
  const rangeError = windowError(range);
  const invalid = name.trim() === '' || rangeError !== undefined || services.some((s) => windowError(s) !== undefined);

  function build(): AntenatalSchedule | null {
    setShowErrors(true);
    if (invalid) return null;
    const milestone: AntenatalMilestoneDef = {
      key: current?.key ?? makeDraftId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
      name: name.trim(),
      ...(parseWindow(range.from, range.to) as { fromDay: number; toDay: number }),
      services: services.map((s) => ({ technicalServiceId: s.id, ...(parseWindow(s.from, s.to) as { fromDay: number; toDay: number }) })),
      isActive,
    };
    return { ...data.schedule, milestones: replaceAt(data.schedule.milestones, index, milestone) };
  }

  const cell = 'w-full rounded-md border px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
  return (
    <ScheduleDialog icon={ListChecks} title={current ? 'Sửa mốc' : 'Thêm mốc'} error={showErrors && invalid ? FIX_FIELDS : null} build={build} onSave={onSave} onReload={onReload} onClose={onClose}>
      <InputField id="ms-name" label="Tên mốc" required maxLength={150} autoFocus={!current} value={name} onChange={setName} error={showErrors && name.trim() === '' ? 'Nhập tên mốc.' : undefined} />
      <WindowFields id="ms" value={range} onChange={setRange} error={showErrors || range.to !== '' ? rangeError : undefined} />
      <div>
        {services.length > 0 && (
          <table className="mb-3 w-full border-collapse text-left text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Dịch vụ</th>
                <th scope="col" className="w-28 px-2 py-2 font-semibold">Từ tuần</th>
                <th scope="col" className="w-28 px-2 py-2 font-semibold">Đến tuần</th>
                <th scope="col" className="w-12"><span className="sr-only">Gỡ</span></th>
              </tr>
            </thead>
            <tbody>
              {services.map((s) => {
                const label = names.get(s.id) ?? 'Dịch vụ đã xoá';
                const border = windowError(s) ? 'border-rose-400' : 'border-slate-300';
                const set = (patch: Partial<typeof s>) => setServices((list) => list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)));
                return (
                  <tr key={s.id} className="border-t border-slate-200">
                    <th scope="row" className="px-3 py-2 text-left font-semibold text-slate-900">{label}</th>
                    <td className="px-2 py-1.5"><input aria-label={`${label}, từ tuần`} value={s.from} onChange={(e) => set({ from: e.target.value })} className={`${cell} ${border}`} /></td>
                    <td className="px-2 py-1.5"><input aria-label={`${label}, đến tuần`} value={s.to} onChange={(e) => set({ to: e.target.value })} className={`${cell} ${border}`} /></td>
                    <td className="px-1"><RowActionButton icon={Trash} label={`Gỡ ${label}`} tone="danger" onClick={() => setServices((list) => list.filter((x) => x.id !== s.id))} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <label htmlFor="ms-service" className="mb-1.5 block text-sm font-semibold text-slate-800">Thêm dịch vụ</label>
        <SearchableCombobox id="ms-service" value="" options={options} placeholder={catalog.isPending ? 'Đang tải dịch vụ...' : 'Chọn dịch vụ'} onChange={(id) => id && setServices((list) => [...list, { id, ...range }])} />
        {catalog.isError && <div className="mt-2"><ErrorBanner error={catalog.error} message="Không tải được danh sách dịch vụ." onRetry={() => void catalog.refetch()} /></div>}
        <p className="mt-1.5 text-[13px] text-slate-600">Có kết quả của một dịch vụ là mốc tính đã làm.</p>
      </div>
      <CheckField id="ms-active" label="Đang dùng" checked={isActive} onChange={setIsActive} />
    </ScheduleDialog>
  );
}

function VisitDialog({ schedule, index, onSave, onReload, onClose }: { schedule: AntenatalSchedule; index: number | null; onSave: Save; onReload: () => Promise<unknown>; onClose: () => void }) {
  const current = index === null ? undefined : schedule.visits[index];
  const [range, setRange] = useState(() => windowDraft(current));
  const [content, setContent] = useState(current?.content ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const rangeError = windowError(range);
  const invalid = rangeError !== undefined || content.trim() === '';
  function build(): AntenatalSchedule | null {
    setShowErrors(true);
    if (invalid) return null;
    const visit = { ...(parseWindow(range.from, range.to) as { fromDay: number; toDay: number }), content: content.trim() };
    return { ...schedule, visits: replaceAt(schedule.visits, index, visit).sort((a, b) => a.fromDay - b.fromDay) };
  }
  return (
    <ScheduleDialog
      icon={CalendarCheck}
      title={index === null ? 'Thêm lần khám' : `Sửa lần khám ${index + 1}`}
      error={showErrors && invalid ? FIX_FIELDS : null}
      build={build}
      onSave={onSave}
      onReload={onReload}
      onClose={onClose}
      onRemove={index === null ? undefined : () => ({ ...schedule, visits: schedule.visits.filter((_, i) => i !== index) })}
    >
      <WindowFields id="visit" value={range} onChange={setRange} error={showErrors || range.to !== '' ? rangeError : undefined} />
      <InputField id="visit-content" label="Nội dung hẹn" required maxLength={200} value={content} onChange={setContent} error={showErrors && content.trim() === '' ? 'Nhập nội dung hẹn.' : undefined} />
    </ScheduleDialog>
  );
}

function PostpartumMilestoneDialog({ schedule, index, onSave, onReload, onClose }: { schedule: AntenatalSchedule; index: number | null; onSave: Save; onReload: () => Promise<unknown>; onClose: () => void }) {
  const current = index === null ? undefined : schedule.postpartum[index];
  const [draft, setDraft] = useState({ name: current?.name ?? '', from: current ? String(current.fromDay) : '', to: current ? String(current.toDay) : '', remind: current ? String(current.remindDays) : '' });
  const [isActive, setIsActive] = useState(current?.isActive ?? true);
  const [showErrors, setShowErrors] = useState(false);
  const found = postpartumMilestoneErrors(draft);
  const invalid = Object.values(found).some(Boolean);
  const errors: typeof found = showErrors ? found : {};
  const set = (key: keyof typeof draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  function build(): AntenatalSchedule | null {
    setShowErrors(true);
    if (invalid) return null;
    const milestone: PostpartumMilestoneDef = {
      key: current?.key ?? makeDraftId().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
      name: draft.name.trim(),
      fromDay: parseWhole(draft.from)!,
      toDay: parseWhole(draft.to)!,
      remindDays: parseWhole(draft.remind)!,
      isActive,
    };
    return { ...schedule, postpartum: replaceAt(schedule.postpartum, index, milestone).sort((a, b) => a.fromDay - b.fromDay) };
  }
  return (
    <ScheduleDialog icon={ListChecks} title={current ? 'Sửa mốc sau sinh' : 'Thêm mốc sau sinh'} error={showErrors && invalid ? FIX_FIELDS : null} build={build} onSave={onSave} onReload={onReload} onClose={onClose}>
      <InputField id="pp-name" label="Tên mốc" required maxLength={150} autoFocus={!current} value={draft.name} onChange={set('name')} error={errors.name} />
      <div className="grid gap-3 sm:grid-cols-3">
        <InputField id="pp-from" label="Từ ngày" required numeric maxLength={2} value={draft.from} onChange={set('from')} error={errors.from} />
        <InputField id="pp-to" label="Đến ngày" required numeric maxLength={2} value={draft.to} onChange={set('to')} error={errors.to} />
        <InputField id="pp-remind" label="Nhắc trước" required numeric suffix="ngày" maxLength={2} value={draft.remind} onChange={set('remind')} error={errors.remind} />
      </div>
      <p className="text-[13px] text-slate-600">Số ngày tính từ ngày sinh.</p>
      <CheckField id="pp-active" label="Đang dùng" checked={isActive} onChange={setIsActive} />
    </ScheduleDialog>
  );
}

const TRIMESTERS = ['3 tháng đầu', '3 tháng giữa', '3 tháng cuối'] as const;

function DangerSignsForm({ schedule, canManage, saving, onSave }: { schedule: AntenatalSchedule; canManage: boolean; saving: boolean; onSave: Save }) {
  const [texts, setTexts] = useState(schedule.dangerSigns);
  const { saveError, run } = useSaveAttempt();
  return (
    <form
      className="flex max-w-3xl flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) void run(() => onSave({ ...schedule, dangerSigns: texts }));
      }}
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {TRIMESTERS.map((label, i) => (
        <Textarea key={label} id={`danger-${i}`} label={label} rows={3} maxLength={500} readOnly={!canManage} value={texts[i]} onChange={(e) => setTexts((t) => t.map((x, j) => (j === i ? e.target.value : x)) as typeof t)} />
      ))}
      <p className="text-[13px] text-slate-600">Mỗi dấu hiệu một dòng, in trên phiếu khám thai theo tuổi thai.</p>
      {canManage && (
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Lưu
          </Button>
        </div>
      )}
    </form>
  );
}
