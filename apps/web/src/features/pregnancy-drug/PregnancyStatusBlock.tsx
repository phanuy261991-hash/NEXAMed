import { useState } from 'react';
import type { PrescriptionPregnancyCheck, SavePregnancyStatusRequest } from '@nexamed/shared';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { useSavePregnancyStatusMutation } from '../encounter/encounter.queries';
import { questionOf, subjectDetail, subjectTitle, type AnswerOption } from './pregnancy-drug-view';
import { PregnantDialog } from './PregnantDialog';

const SMALL = 'shrink-0 px-3 py-1 text-xs';

/** Người bệnh đang mang thai, cho con bú hay chưa rõ, ở đầu tab Kê đơn (docs/DECISIONS.md #364). Chưa rõ thì hỏi; chưa trả lời vẫn ký được đơn. */
export function PregnancyStatusBlock({
  encounterId,
  patient,
  check,
  canAnswer,
}: {
  encounterId: string;
  patient: { id: string; fullName: string; patientCode: string | null };
  check: PrescriptionPregnancyCheck;
  canAnswer: boolean;
}) {
  const mutation = useSavePregnancyStatusMutation(encounterId);
  const { saveError, run } = useSaveAttempt();
  const canViewEpisode = useHasPermission('care_episode', 'read');
  const canViewRules = useHasPermission('drug_interaction', 'read');
  const [changing, setChanging] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { subject } = check;
  const asking = canAnswer && (check.question !== null || (changing && subject?.source === 'ANSWER'));
  const question = asking ? questionOf(check.question?.previous ?? null) : null;

  async function save(body: SavePregnancyStatusRequest) {
    await mutation.mutateAsync(body);
    setChanging(false);
  }

  function answer(option: AnswerOption) {
    if (option.status === 'PREGNANT' && !option.keep) setDialogOpen(true);
    else void run(() => save(option.status === 'PREGNANT' ? { status: 'PREGNANT', keepPrevious: true } : { status: option.status as 'NONE' | 'BREASTFEEDING' }));
  }

  // Thẻ mới: không mất phiếu khám đang nhập dở.
  const openTab = (path: string) => window.open(path, '_blank', 'noopener');

  return (
    <div className="flex flex-col gap-1.5">
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {question && (
        <section aria-label="Mang thai, cho con bú" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{question.title}</p>
            <p className="text-[13px] text-slate-600">{question.detail}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {question.options.map((o) => (
              <Button key={o.label} type="button" variant={o.keep ? 'primary' : 'secondary'} disabled={mutation.isPending} onClick={() => answer(o)}>
                {o.label}
              </Button>
            ))}
            {changing && (
              <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => setChanging(false)}>
                Huỷ
              </Button>
            )}
          </div>
        </section>
      )}
      {!question && subject && (
        <section aria-label="Mang thai, cho con bú" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{subjectTitle(subject)}</p>
            <p className="text-[13px] tabular-nums text-slate-600">{subjectDetail(subject, getVietnamTodayDateString())}</p>
          </div>
          {subject.source === 'EPISODE' && canViewEpisode && (
            <Button type="button" variant="secondary" className={SMALL} onClick={() => openTab(`/patients/${patient.id}?tab=record`)}>
              Xem hồ sơ thai kỳ
            </Button>
          )}
          {subject.source === 'ANSWER' && canAnswer && (
            <Button type="button" variant="secondary" className={SMALL} onClick={() => setChanging(true)}>
              Đổi
            </Button>
          )}
        </section>
      )}
      {check.defaultRulesPending && (
        <AmberNote
          action={
            canViewRules && (
              <Button type="button" variant="secondary" className={SMALL} onClick={() => openTab('/admin/catalog-clinical?pill=pregnancy-drug')}>
                Xem danh mục
              </Button>
            )
          }
        >
          Phòng khám chưa duyệt bộ quy tắc mặc định, nên đơn này chưa được kiểm cho thai phụ. Nhờ quản trị duyệt.
        </AmberNote>
      )}
      {dialogOpen && <PregnantDialog subtitle={[patient.fullName, patient.patientCode].filter(Boolean).join(' · ')} onSave={save} onClose={() => setDialogOpen(false)} />}
    </div>
  );
}

/** Thuốc chưa kiểm được cho thai phụ: chưa có quy tắc, hoặc chưa có hoạt chất. */
export function PregnancyUncheckedNote({ check }: { check: PrescriptionPregnancyCheck }) {
  const breastfeeding = check.subject?.status === 'BREASTFEEDING';
  if (check.noRuleDrugNames.length === 0 && check.unverifiedDrugNames.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[13px] text-slate-600">
      {check.noRuleDrugNames.length > 0 && (
        <p>
          Chưa có quy tắc: <b className="font-semibold">{check.noRuleDrugNames.join(', ')}</b>. Không có cảnh báo không có nghĩa là an toàn cho {breastfeeding ? 'người cho con bú' : 'thai phụ'}.
        </p>
      )}
      {check.unverifiedDrugNames.length > 0 && (
        <p>
          Chưa kiểm được: <b className="font-semibold">{check.unverifiedDrugNames.join(', ')}</b> (thuốc kê tự do, chưa có hoạt chất).
        </p>
      )}
    </div>
  );
}
