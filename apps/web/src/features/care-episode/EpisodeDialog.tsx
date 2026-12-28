import type { ReactNode } from 'react';
import { FolderOpen, Warning, type Icon } from '@phosphor-icons/react';
import type { CareEpisodeListResponse } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useCareEpisodeMutation, useReloadCareEpisodes, type CareEpisodeAction } from './care-episode.queries';

export interface EpisodePatient {
  id: string;
  fullName: string;
  patientCode: string;
  phone: string;
}

/** Khung chung của các hộp hồ sơ dài hạn: Enter để lưu, lỗi hiện trong hộp và giữ nguyên dữ liệu đang nhập, 409 thì cho tải lại bản mới. */
export function EpisodeDialog({
  patientId,
  icon = FolderOpen,
  title,
  subtitle,
  submitLabel,
  cancelLabel = 'Huỷ',
  canSubmit = true,
  buildAction,
  onSaved,
  onClose,
  children,
  wide = false,
}: {
  patientId: string;
  icon?: Icon;
  title: string;
  subtitle: string;
  submitLabel: string;
  cancelLabel?: string;
  canSubmit?: boolean;
  /** `null` = còn ô sai, nơi gọi tự hiện lỗi dưới ô. */
  buildAction: () => CareEpisodeAction | null;
  /** Vắng thì đóng hộp sau khi lưu. */
  onSaved?: (list: CareEpisodeListResponse) => void;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const mutation = useCareEpisodeMutation(patientId);
  const reload = useReloadCareEpisodes(patientId);
  const { saveError, run } = useSaveAttempt();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || mutation.isPending) return;
    const action = buildAction();
    if (!action) return;
    let saved: CareEpisodeListResponse | undefined;
    if (!(await run(async () => (saved = await mutation.mutateAsync(action))))) return;
    if (onSaved && saved) onSaved(saved);
    else onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form noValidate className={`flex max-h-[92vh] w-full flex-col rounded-lg bg-white shadow-xl ${wide ? 'max-w-3xl' : 'max-w-xl'}`} onSubmit={handleSubmit}>
        <div className="px-6 pt-6">
          <ModalHeader icon={icon} title={title} subtitle={subtitle} onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-1">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload().then(onClose) : undefined} />}
          <div className="flex flex-col gap-4">{children}</div>
        </div>
        <div className="flex justify-end gap-2.5 px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!canSubmit}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm">
          <dt className="text-slate-600">{label}</dt>
          <dd className="text-right font-semibold tabular-nums text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Dải nhắc hổ phách trong hộp và ở đầu màn khám. */
export function AmberNote({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
      <Warning size={16} weight="fill" className="flex-none text-amber-600" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm font-semibold text-amber-900">{children}</p>
      {action}
    </div>
  );
}

export function RadioField({ name, label, required, options, value, onChange, error }: { name: string; label: string; required?: boolean; options: readonly { value: string; label: string }[]; value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-900">
        <span className="font-semibold text-slate-800" aria-hidden="true">
          {label}
          {required && <span className="text-rose-500"> *</span>}
        </span>
        {options.map((o) => (
          <label key={o.value} className="inline-flex cursor-pointer items-center gap-2">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="size-4.5 accent-blue-600" />
            {o.label}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </fieldset>
  );
}
