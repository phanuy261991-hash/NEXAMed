import { PencilSimple } from '@phosphor-icons/react';
import type { GynecologicalExamContent } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { ExamDiagram } from './ExamDiagram';
import { EXAM_MARK_KIND_LABELS, examMarkPosition, examRows } from './exam-view';
import { GynecologicalExamDialog } from './GynecologicalExamDialog';
import { useGynecologicalExamQuery } from './gynecological-exam.queries';

/** Kết quả đã ghi và hình vẽ có đánh dấu, dùng chung màn khám và phiếu bệnh án. */
export function GynecologicalExamContentView({ content }: { content: GynecologicalExamContent }) {
  return (
    <div>
      <dl className="grid gap-y-1.5 text-[13.5px]">
        {examRows(content).map((r) => (
          <div key={r.label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-2.5">
            <dt className="text-slate-600">{r.label}</dt>
            <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{r.value}</dd>
          </div>
        ))}
      </dl>
      {content.marks.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-slate-200 pt-3">
          <ExamDiagram diagram="CERVIX" marks={content.marks} className="w-[170px]" />
          <ExamDiagram diagram="UTERUS" marks={content.marks} className="w-[250px]" />
          <ol className="min-w-[180px] flex-1 text-[13px] text-slate-900">
            {content.marks.map((m, i) => (
              <li key={i} className="flex gap-2 py-0.5">
                <span className="font-semibold tabular-nums text-rose-700">{i + 1}</span>
                <span>
                  {examMarkPosition(m)}: {EXAM_MARK_KIND_LABELS[m.kind].toLocaleLowerCase('vi-VN')}
                  {m.note ? `, ${m.note}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** Khối "Khám phụ khoa" ở tab Khám & Chẩn đoán, chỉ dựng khi lượt khám là loại Sản phụ khoa. `mode`: đang khám thì sửa, đã hoàn tất thì xem, bật chỉnh sửa thì đính chính. */
export function GynecologicalExamBlock({ encounterId, encounterNo, patientName, mode, open, onOpenChange }: { encounterId: string; encounterNo: string; patientName: string; mode: 'edit' | 'view' | 'amend'; open: boolean; onOpenChange: (open: boolean) => void }) {
  const canRead = useHasPermission('gynecological_exam', 'read');
  const canUpdate = useHasPermission('gynecological_exam', 'update');
  const query = useGynecologicalExamQuery(encounterId, true);

  if (!canRead) return null;
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được phiếu khám phụ khoa." onRetry={() => void query.refetch()} />;
  const data = query.data;
  const editable = canUpdate && data?.applicable === true && mode !== 'view';
  if (!data || (data.item === null && !editable)) return null;

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          Khám phụ khoa
          {data.item?.amendmentReason && <span className="ml-1.5 text-xs font-medium text-slate-600">(đã đính chính)</span>}
        </h3>
        {editable && mode === 'edit' && (
          <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => onOpenChange(true)}>
            {data.item ? 'Sửa phiếu khám' : 'Ghi phiếu khám'}
          </Button>
        )}
        {editable && mode === 'amend' && (
          <button type="button" onClick={() => onOpenChange(true)} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
            <PencilSimple size={13} weight="bold" aria-hidden="true" />
            Đính chính phiếu khám
          </button>
        )}
      </div>
      <div className="rounded-lg border border-slate-200 p-3.5">{data.item ? <GynecologicalExamContentView content={data.item} /> : <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>}</div>
      {open && editable && <GynecologicalExamDialog encounterId={encounterId} encounterNo={encounterNo} patientName={patientName} item={data.item} amend={mode === 'amend'} onClose={() => onOpenChange(false)} />}
    </section>
  );
}
