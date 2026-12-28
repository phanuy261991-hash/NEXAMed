import { useState } from 'react';
import { CheckCircle, FirstAidKit } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import type { ExamDiagram as Diagram, ExamOrgan, GynecologicalExamResponse } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { ExamDiagram } from './ExamDiagram';
import {
  DISCHARGE_LABELS,
  DISCHARGE_OPTIONS,
  EXAM_FINDING_STATUSES,
  EXAM_FINDING_STATUS_LABELS,
  EXAM_LIMITS,
  EXAM_MARK_KINDS,
  EXAM_MARK_KIND_LABELS,
  EXAM_ORGANS,
  EXAM_ORGAN_LABELS,
  emptyExam,
  examFromDraft,
  examMarkPosition,
  fillNormal,
  isEmptyExam,
  type ExamDraft,
  type ExamMarkDraft,
} from './exam-view';
import { getGynecologicalExam } from './gynecological-exam.api';
import { useSaveGynecologicalExamMutation } from './gynecological-exam.queries';

type Item = GynecologicalExamResponse['item'];
type Discharge = ExamDraft['discharge'];

const MARK_KIND_OPTIONS = EXAM_MARK_KINDS.map((k) => ({ value: k, label: EXAM_MARK_KIND_LABELS[k] }));
const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

function toDraft(item: Item): ExamDraft {
  return item ? { findings: item.findings, discharge: item.discharge, marks: item.marks, note: item.note } : emptyExam();
}

function OrganField({ organ, value, onChange }: { organ: ExamOrgan; value: ExamDraft['findings'][ExamOrgan]; onChange: (v: ExamDraft['findings'][ExamOrgan]) => void }) {
  const [noteOpen, setNoteOpen] = useState(value.note !== '');
  const label = EXAM_ORGAN_LABELS[organ];
  const showNote = value.status === 'ABNORMAL' || (value.status !== 'NOT_EXAMINED' && (noteOpen || value.note !== ''));
  return (
    <fieldset className="border-b border-slate-200 py-2.5">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="w-28 flex-none text-sm font-semibold text-slate-800" aria-hidden="true">
          {label}
        </span>
        {EXAM_FINDING_STATUSES.map((s) => (
          <label key={s} className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-sm text-slate-900">
            <input
              type="radio"
              name={`exam-${organ}`}
              checked={value.status === s}
              onChange={() => onChange({ status: s, note: s === 'NOT_EXAMINED' ? '' : value.note })}
              className="h-4 w-4 accent-blue-600"
            />
            {EXAM_FINDING_STATUS_LABELS[s]}
          </label>
        ))}
        {value.status === 'NORMAL' && !showNote && (
          <button type="button" onClick={() => setNoteOpen(true)} className="ml-auto text-xs font-semibold text-blue-600 hover:text-blue-700">
            Thêm mô tả
          </button>
        )}
      </div>
      {showNote && (
        <input aria-label={`Mô tả ${label}`} autoComplete="off" maxLength={EXAM_LIMITS.note} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} className={`mt-2 ${inputClassName}`} />
      )}
    </fieldset>
  );
}

function DischargeFields({ value, onChange }: { value: Discharge; onChange: (v: Discharge) => void }) {
  const none = value.amount === 'Không có';
  return (
    <div className="border-b border-slate-200 py-2.5">
      <p className="mb-2 text-sm font-semibold text-slate-800">Khí hư</p>
      <div className="grid grid-cols-2 gap-3">
        {(Object.keys(DISCHARGE_OPTIONS) as (keyof Discharge)[]).map((key) => (
          <div key={key} className="min-w-0">
            <label htmlFor={`exam-discharge-${key}`} className="mb-1 block text-sm font-semibold text-slate-800">
              {DISCHARGE_LABELS[key]}
            </label>
            <Combobox
              id={`exam-discharge-${key}`}
              value={value[key] ?? ''}
              disabled={none && key !== 'amount'}
              options={[{ value: '', label: 'Chưa ghi' }, ...DISCHARGE_OPTIONS[key].map((o) => ({ value: o, label: o }))]}
              onChange={(v) => onChange(v === 'Không có' ? { amount: v, color: null, texture: null, odor: null } : ({ ...value, [key]: v === '' ? null : v } as Discharge))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function MarksTable({ marks, showErrors, onChange }: { marks: ExamMarkDraft[]; showErrors: boolean; onChange: (marks: ExamMarkDraft[]) => void }) {
  const patch = (index: number, p: Partial<ExamMarkDraft>) => onChange(marks.map((m, i) => (i === index ? { ...m, ...p } : m)));
  if (marks.length === 0) return null;
  return (
    <table className="mt-3 w-full border-collapse text-left text-sm">
      <thead>
        <tr className="bg-slate-100 text-slate-700">
          <th className="w-10 px-2 py-2 font-semibold">Số</th>
          <th className="px-2 py-2 font-semibold">Vị trí</th>
          <th className="w-36 px-2 py-2 font-semibold">Loại</th>
          <th className="w-32 px-2 py-2 font-semibold">Ghi chú</th>
          <th className="w-14 px-2 py-2">
            <span className="sr-only">Thao tác</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {marks.map((m, i) => (
          <tr key={i} className="border-t border-slate-200 align-top text-slate-900">
            <td className="px-2 py-2.5 font-semibold tabular-nums">{i + 1}</td>
            <td className="px-2 py-2.5">{examMarkPosition(m)}</td>
            <td className="px-2 py-1.5">
              <Combobox id={`exam-mark-kind-${i}`} dense floating value={m.kind} options={MARK_KIND_OPTIONS} placeholder="Chọn loại" onChange={(v) => patch(i, { kind: v as ExamMarkDraft['kind'] })} />
              {showErrors && m.kind === '' && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  Chọn loại.
                </p>
              )}
            </td>
            <td className="px-2 py-1.5">
              <input
                aria-label={`Ghi chú vị trí ${i + 1}`}
                autoComplete="off"
                maxLength={EXAM_LIMITS.markNote}
                value={m.note}
                onChange={(e) => patch(i, { note: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-[13px] text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </td>
            <td className="px-1 py-1.5">
              <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" aria-label={`Xoá vị trí ${i + 1}`} onClick={() => onChange(marks.filter((_, j) => j !== i))}>
                Xoá
              </Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Hộp phiếu khám phụ khoa: kết quả từng bộ phận bên trái, sơ đồ bấm để đánh dấu bên phải. `amend` = lượt đã hoàn tất, bắt buộc lý do. */
export function GynecologicalExamDialog({ encounterId, encounterNo, patientName, item, amend, onClose }: { encounterId: string; encounterNo: string; patientName: string; item: Item; amend: boolean; onClose: () => void }) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const mutation = useSaveGynecologicalExamMutation(encounterId);
  const [draft, setDraft] = useState<ExamDraft>(() => toDraft(item));
  const [version, setVersion] = useState(item?.version);
  // Đổi khoá để các ô mô tả dựng lại từ dữ liệu mới sau khi tải lại.
  const [revision, setRevision] = useState(0);
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [reloading, setReloading] = useState(false);
  const { saveError, run, clear } = useSaveAttempt();

  const content = examFromDraft(draft);
  const empty = content !== null && isEmptyExam(content);
  const missingReason = amend && reason.trim() === '';
  const patch = (p: Partial<ExamDraft>) => setDraft((d) => ({ ...d, ...p }));
  const title = amend ? 'Đính chính phiếu khám phụ khoa' : 'Khám phụ khoa';
  const blocked = empty ? 'Nhập ít nhất một kết quả khám.' : content === null ? 'Chọn loại cho các vị trí đã đánh dấu.' : missingReason ? 'Nhập lý do đính chính.' : null;

  function pick(diagram: Diagram, x: number, y: number) {
    if (draft.marks.length < EXAM_LIMITS.marks) patch({ marks: [...draft.marks, { diagram, x, y, kind: '', note: '' }] });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (blocked || content === null || mutation.isPending) return;
    const body = { ...content, ...(version !== undefined ? { version } : {}), ...(amend ? { amendmentReason: reason.trim() } : {}) };
    if (await run(() => mutation.mutateAsync(body))) onClose();
  }

  async function reload() {
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: queryKey(tenantId, 'encounter', 'gynecological-exam', encounterId), queryFn: () => getGynecologicalExam(encounterId), staleTime: 0 });
      setDraft(toDraft(fresh.item));
      setVersion(fresh.item?.version);
      setRevision((r) => r + 1);
      clear();
    } catch {
      // Tải lại cũng lỗi: giữ nguyên khung lỗi lưu hiện tại để người dùng thử lại.
    } finally {
      setReloading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form noValidate className="flex max-h-[94vh] w-full max-w-[1240px] flex-col rounded-lg bg-white shadow-xl" onSubmit={handleSubmit}>
        <div className="px-6 pt-6">
          <ModalHeader icon={FirstAidKit} title={title} subtitle={`${patientName} · ${encounterNo}`} onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} reloading={reloading} />}
          {showErrors && blocked && !saveError && <SaveErrorBanner message={blocked} />}
          <div className="grid grid-cols-1 items-start gap-x-7 gap-y-5 lg:grid-cols-[minmax(0,1fr)_540px]">
            <div key={revision}>
              <Button type="button" variant="info" onClick={() => patch({ findings: fillNormal(draft.findings) })}>
                <CheckCircle size={16} weight="bold" aria-hidden="true" />
                Tất cả bình thường
              </Button>
              {EXAM_ORGANS.map((organ) => (
                <div key={organ}>
                  <OrganField organ={organ} value={draft.findings[organ]} onChange={(v) => patch({ findings: { ...draft.findings, [organ]: v } })} />
                  {organ === 'vagina' && <DischargeFields value={draft.discharge} onChange={(discharge) => patch({ discharge })} />}
                </div>
              ))}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">Hình vẽ</p>
              <p className="text-[13px] text-slate-600">Bấm lên hình để đánh dấu vị trí.</p>
              <div className="mt-2.5 flex items-center justify-center gap-3.5">
                <ExamDiagram diagram="CERVIX" marks={draft.marks} onPick={(x, y) => pick('CERVIX', x, y)} className="w-[38%]" />
                <ExamDiagram diagram="UTERUS" marks={draft.marks} onPick={(x, y) => pick('UTERUS', x, y)} className="w-[56%]" />
              </div>
              <MarksTable marks={draft.marks} showErrors={showErrors} onChange={(marks) => patch({ marks })} />
              <div className="mt-4 flex flex-col gap-4">
                <Textarea id="exam-note" label="Ghi chú thêm" rows={2} maxLength={EXAM_LIMITS.note} value={draft.note} onChange={(e) => patch({ note: e.target.value })} />
                {amend && <Textarea id="exam-amend-reason" label="Lý do đính chính" required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
              </div>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2.5 px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            {amend ? 'Lưu đính chính' : 'Lưu'}
          </Button>
        </div>
      </form>
    </div>
  );
}
