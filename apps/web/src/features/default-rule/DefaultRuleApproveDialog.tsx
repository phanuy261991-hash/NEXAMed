import { useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react';
import type { ApproveDefaultRulesRequest, RuleReviewersResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { Field, InputField } from '../obgyn-history/fields';
import type { CatalogRule } from './default-rule-view';

/** Duyệt quy tắc mặc định đang chờ: chọn sẵn tất cả, bỏ chọn dòng chưa đồng ý. */
export function DefaultRuleApproveDialog<T extends CatalogRule>({
  catalogName,
  rules,
  columns,
  nameOf,
  reviewers,
  mutation,
  onClose,
}: {
  /** Tên danh mục ở dòng phụ của tiêu đề. */
  catalogName: string;
  rules: T[];
  /** Các cột nội dung giữa ô chọn và cột Nguồn. */
  columns: DataTableColumn<T>[];
  nameOf: (rule: T) => string;
  reviewers: { data?: RuleReviewersResponse; isError: boolean; error: unknown; refetch: () => unknown };
  mutation: { mutateAsync: (body: ApproveDefaultRulesRequest) => Promise<unknown>; isPending: boolean };
  onClose: () => void;
}) {
  const { saveError, run } = useSaveAttempt();
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [reviewerId, setReviewerId] = useState('');
  const [note, setNote] = useState('');

  const ids = rules.filter((r) => !excluded.has(r.id)).map((r) => r.id);
  const versions = [...new Set(rules.flatMap((r) => r.sourceVersion ?? []))].join('; ');
  const canSubmit = ids.length > 0 && reviewerId !== '';

  function toggle(id: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (canSubmit && (await run(() => mutation.mutateAsync({ ids, reviewerId, note: note.trim() || null })))) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Duyệt bộ quy tắc mặc định">
      <form className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={ShieldCheck} title="Duyệt bộ quy tắc mặc định" subtitle={[catalogName, versions, `${rules.length} quy tắc`].filter(Boolean).join(' · ')} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        <AmberNote>Kích hoạt rồi thì không sửa, không tắt được. Bỏ chọn dòng phòng khám chưa đồng ý, dòng đó chưa áp dụng.</AmberNote>
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <DataTable
            fill
            minWidth={960}
            ariaLabel="Quy tắc chờ duyệt"
            rows={rules}
            getRowKey={(r) => r.id}
            columns={[
              {
                key: 'select',
                header: <SelectionCheckbox checked={ids.length === rules.length} indeterminate={ids.length > 0 && ids.length < rules.length} onChange={() => setExcluded(ids.length === rules.length ? new Set(rules.map((r) => r.id)) : new Set())} ariaLabel="Chọn tất cả" />,
                widthClassName: 'w-12',
                cell: (r) => <SelectionCheckbox checked={!excluded.has(r.id)} onChange={() => toggle(r.id)} ariaLabel={`Chọn ${nameOf(r)}`} />,
              },
              ...columns,
              { key: 'source', header: 'Nguồn', cell: (r) => r.source },
            ]}
          />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field id="approve-reviewer" label="Người duyệt chuyên môn" required>
            <Combobox id="approve-reviewer" floating value={reviewerId} onChange={setReviewerId} options={(reviewers.data?.items ?? []).map((r) => ({ value: r.id, label: r.fullName }))} placeholder="Chọn bác sĩ" />
          </Field>
          <InputField id="approve-note" label="Ghi chú" maxLength={500} value={note} onChange={setNote} className="sm:col-span-2" />
        </div>
        {reviewers.isError && (
          <div className="mt-3">
            <ErrorBanner error={reviewers.error} message="Không tải được danh sách bác sĩ." onRetry={() => void reviewers.refetch()} />
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Để sau
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!canSubmit}>
            Duyệt và kích hoạt {ids.length} quy tắc
          </Button>
        </div>
      </form>
    </div>
  );
}
