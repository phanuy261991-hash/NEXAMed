import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { CareEpisode, CareEpisodeInfant, PostpartumExamResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Textarea } from '../../shared/ui/Textarea';
import { FieldError, ToneStrip } from '../abortion-record/step-parts';
import type { FollowUpBinding } from '../antenatal/AntenatalExamDialog';
import { useHasPermission } from '../auth/usePermission';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { RegisterInfantDialog } from '../care-episode/RegisterInfantDialog';
import { useCareEpisodesQuery } from '../care-episode/care-episode.queries';
import { VitalsStrip } from '../encounter/VitalsStrip';
import { ContraceptionDialog } from '../gyn-care/ContraceptionDialog';
import { toGynPatient } from '../gyn-care/GynCareBlocks';
import { GynDialog } from '../gyn-care/GynDialog';
import { useGynCareQuery } from '../gyn-care/gyn-care.queries';
import { Field, InputField } from '../obgyn-history/fields';
import { RestrictedInfoDialog, RestrictedNotice } from '../obgyn-history/RestrictedInfo';
import { ChoiceField, radioOptions } from './ChoiceField';
import { EpdsAnswersDialog, EpdsDialog } from './EpdsDialog';
import { MoodDialog } from './MoodQuestions';
import {
  BREAST_LABELS,
  CONTRACEPTION_COUNSELING_LABELS,
  CORD_LABELS,
  EPDS_LEVEL_LABELS,
  EXCRETION_LABELS,
  INFANT_FEEDING_LABELS,
  INVOLUTION_LABELS,
  JAUNDICE_LABELS,
  LOCHIA_LABELS,
  POSTPARTUM_ACTION_LABELS,
  POSTPARTUM_LIMITS,
  SUCKLING_LABELS,
  WOUND_LABELS,
  woundName,
} from './postpartum-model';
import { alertLine, contentFromPostpartumDraft, draftAlerts, infantSigns, infantWeightError, livingInfants, postpartumAgeText, postpartumDraft, vitalsItems, type InfantDraft, type PostpartumDraft } from './postpartum-draft';
import { useReloadPostpartumExam, useSavePostpartumExamMutation } from './postpartum.queries';
import { EPDS_LEVEL_TONES, moodOf, screeningSummary, type Mood } from './screening-draft';

const SMALL = 'px-3 py-1.5 text-[13px]';
/** Phần thông tin người bệnh có sẵn ở màn khám. */
export interface ExamPatient {
  id: string;
  fullName: string;
  patientCode: string;
  dob: string;
  gender: string;
  phone: string;
}
type Open = { type: 'mood' } | { type: 'epds'; mood: Mood } | { type: 'answers' } | { type: 'unlock' } | { type: 'contraception' } | { type: 'infant'; episode: CareEpisode; infant: CareEpisodeInfant };

/** Phiếu khám sau sinh: Mẹ, từng Bé, Tâm lý, Hướng xử trí khi có dấu hiệu nguy hiểm, Kết luận. Sinh hiệu lấy từ hộp Sinh hiệu. `amend` = lượt đã hoàn tất, bắt buộc lý do. */
export function PostpartumExamDialog({
  encounterId,
  doctorId,
  patient,
  data,
  amend,
  followUp,
  onEditVitals,
  onPrintTransfer,
  onClose,
}: {
  encounterId: string;
  doctorId: string | null;
  patient: ExamPatient;
  /** Bản đang xem ở màn khám; sinh hiệu và sàng lọc trong đó tự cập nhật khi vừa sửa. */
  data: PostpartumExamResponse;
  amend: boolean;
  followUp: FollowUpBinding;
  onEditVitals: () => void;
  onPrintTransfer: (saved: PostpartumExamResponse) => void;
  onClose: () => void;
}) {
  const birth = data.birth!;
  const mutation = useSavePostpartumExamMutation(encounterId);
  const reloadExam = useReloadPostpartumExam(encounterId);
  const { saveError, run, clear } = useSaveAttempt();
  const [draft, setDraft] = useState<PostpartumDraft>(() => postpartumDraft(data));
  const [version, setVersion] = useState(data.item?.version);
  const [nextOn, setNextOn] = useState(followUp.date ?? '');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const gynCare = useGynCareQuery(patient.id, encounterId);
  const episode = useCareEpisodesQuery(patient).data?.items.find((e) => e.id === birth.careEpisodeId);
  const canReceive = useHasPermission('encounter', 'create');
  const canManageEpisode = useHasPermission('care_episode', 'manage');
  const canScreen = useHasPermission('postpartum_screening', 'record') && !amend;

  const patch = (p: Partial<PostpartumDraft>) => setDraft((d) => ({ ...d, ...p }));
  const patchInfant = (index: number, p: Partial<InfantDraft>) => setDraft((d) => ({ ...d, infants: d.infants.map((b, i) => (i === index ? { ...b, ...p } : b)) }));

  const content = contentFromPostpartumDraft(draft);
  const alerts = draftAlerts(data, content);
  const showAction = alerts.length > 0 || draft.action !== '';
  const found = {
    weight: draft.infants.some((b) => infantWeightError(b.weight) !== undefined),
    conclusion: content.conclusion === '' ? 'Nhập kết luận.' : undefined,
    action: amend && alerts.length > 0 && content.action === null ? 'Chọn hướng xử trí.' : undefined,
    actionNote: content.action !== null && content.actionNote === '' ? 'Nhập nội dung xử trí.' : undefined,
    next: amend || nextOn === '' ? undefined : (followUp.validate(nextOn) ?? undefined),
    reason: amend && reason.trim() === '' ? 'Nhập lý do đính chính.' : undefined,
  };
  const blocked = Object.values(found).some(Boolean);
  const subtitle = [patient.fullName, patient.patientCode, postpartumAgeText(birth.days)].join(' · ');
  const living = livingInfants(birth);

  /** Trả về phiếu vừa lưu, `null` khi còn ô sai hoặc lưu lỗi. */
  async function save(): Promise<PostpartumExamResponse | null> {
    setChecked(true);
    if (blocked || mutation.isPending) return null;
    let saved: PostpartumExamResponse | null = null;
    const ok = await run(async () => (saved = await mutation.mutateAsync({ ...content, ...(version !== undefined ? { version } : {}), ...(amend ? { amendmentReason: reason.trim() } : {}) })));
    if (!ok) return null;
    if (!amend && nextOn !== (followUp.date ?? '')) followUp.onChange(nextOn || null);
    return saved;
  }

  async function reload() {
    setReloading(true);
    try {
      const fresh = await reloadExam();
      setDraft(postpartumDraft(fresh));
      setVersion(fresh.item?.version);
      clear();
    } catch {
      // Tải lại cũng lỗi: giữ nguyên khung lỗi lưu hiện tại để người dùng thử lại.
    } finally {
      setReloading(false);
    }
  }

  function infantButton(index: number, name: string) {
    const infant = living[index]!;
    // Thẻ mới: không mất phiếu đang nhập dở.
    if (infant.patientId !== null)
      return canReceive ? (
        <Button type="button" variant="secondary" className={SMALL} onClick={() => window.open(`/reception/new?patient=${infant.patientId}`, '_blank', 'noopener')}>
          Mở lượt khám cho {name.toLocaleLowerCase('vi-VN') === 'bé' ? 'bé' : name}
        </Button>
      ) : null;
    const row = episode?.infants.find((b) => b.id === infant.id);
    return canManageEpisode && episode && row ? (
      <Button type="button" variant="secondary" className={SMALL} onClick={() => setOpen({ type: 'infant', episode, infant: row })}>
        Tạo hồ sơ cho {name.toLocaleLowerCase('vi-VN') === 'bé' ? 'bé' : name}
      </Button>
    ) : null;
  }

  const close = () => setOpen(null);
  const { screening } = data;
  return (
    <>
      <GynDialog
        width="xl"
        icon={Baby}
        title={amend ? 'Đính chính phiếu khám sau sinh' : 'Phiếu khám sau sinh'}
        subtitle={subtitle}
        pending={mutation.isPending}
        onSubmit={() => void save().then((saved) => saved && onClose())}
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            {draft.action === 'TRANSFER' && (
              <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => void save().then((saved) => saved && (setVersion(saved.item?.version), onPrintTransfer(saved), onClose()))}>
                Lưu và in giấy chuyển tuyến
              </Button>
            )}
            <Button type="submit" loading={mutation.isPending}>
              {amend ? 'Lưu đính chính' : 'Lưu phiếu'}
            </Button>
          </>
        }
      >
        {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} reloading={reloading} />}
        {checked && blocked && !saveError && <SaveErrorBanner message="Sửa các ô báo đỏ rồi lưu lại." />}
        {alerts.length > 0 && <ToneStrip tone="danger">{alertLine(alerts)}</ToneStrip>}
        <div className="flex flex-col gap-7 pt-3">
          <BoxedSection badge="Mẹ">
            <div className="flex flex-col gap-4">
              <VitalsStrip items={vitalsItems(data.vitals, alerts)} measured={data.vitals} onEdit={amend ? undefined : onEditVitals} />
              <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
                <ChoiceField name="pp-involution" label="Co hồi tử cung" options={radioOptions(INVOLUTION_LABELS)} value={draft.involution} onChange={(involution) => patch({ involution })} />
                <ChoiceField name="pp-lochia" label="Sản dịch" options={radioOptions(LOCHIA_LABELS)} value={draft.lochia} onChange={(lochia) => patch({ lochia })} />
                <ChoiceField name="pp-wound" label={woundName(birth.cesarean)} options={radioOptions(WOUND_LABELS)} value={draft.wound} onChange={(wound) => patch({ wound })} />
                <ChoiceField name="pp-breast" label="Vú và sữa" options={radioOptions(BREAST_LABELS)} value={draft.breast} onChange={(breast) => patch({ breast })} />
                <ChoiceField name="pp-excretion" label="Tiểu tiện, đại tiện" options={radioOptions(EXCRETION_LABELS)} value={draft.excretion} onChange={(excretion) => patch({ excretion })} />
                <ChoiceField name="pp-feeding" label="Nuôi con" options={radioOptions(INFANT_FEEDING_LABELS)} value={draft.feeding} onChange={(feeding) => patch({ feeding })} />
              </div>
            </div>
          </BoxedSection>

          {draft.infants.map((b, i) => {
            const signs = infantSigns(b);
            const button = infantButton(i, b.name);
            return (
              <div key={b.infantId} className="flex flex-col gap-3">
                <BoxedSection badge={b.name}>
                  <div className="flex flex-col gap-4">
                    <div className="grid gap-x-5 gap-y-4 md:grid-cols-[180px_auto_minmax(0,1fr)]">
                      <InputField id={`pp-weight-${i}`} label="Cân nặng" suffix="g" numeric value={b.weight} onChange={(weight) => patchInfant(i, { weight })} error={infantWeightError(b.weight)} />
                      <ChoiceField name={`pp-suckling-${i}`} label="Bú" options={radioOptions(SUCKLING_LABELS)} value={b.suckling} onChange={(suckling) => patchInfant(i, { suckling })} />
                      <ChoiceField name={`pp-cord-${i}`} label="Rốn" options={radioOptions(CORD_LABELS)} value={b.cord} onChange={(cord) => patchInfant(i, { cord })} />
                    </div>
                    <ChoiceField name={`pp-jaundice-${i}`} label="Vàng da" options={radioOptions(JAUNDICE_LABELS)} value={b.jaundice} onChange={(jaundice) => patchInfant(i, { jaundice })} />
                    {!signs && button && <div>{button}</div>}
                  </div>
                </BoxedSection>
                {signs && (
                  <AmberNote action={button}>
                    {b.name} {signs}. Khám bé kỹ thì mở lượt khám riêng.
                  </AmberNote>
                )}
              </div>
            );
          })}

          <BoxedSection badge="Tâm lý">
            <ScreeningBox screening={screening} canScreen={canScreen} onOpen={setOpen} />
          </BoxedSection>

          {showAction && (
            <BoxedSection badge="Hướng xử trí">
              <div className="flex flex-col gap-4">
                <ChoiceField name="pp-action" label="Hướng xử trí" required={alerts.length > 0} options={radioOptions(POSTPARTUM_ACTION_LABELS)} value={draft.action} onChange={(action) => patch({ action })} error={checked ? found.action : undefined} />
                <div>
                  <Textarea id="pp-action-note" label="Nội dung" required rows={2} maxLength={POSTPARTUM_LIMITS.text} value={draft.actionNote} onChange={(e) => patch({ actionNote: e.target.value })} />
                  <FieldError>{checked ? found.actionNote : undefined}</FieldError>
                </div>
                {alerts.length > 0 && content.action === null && !amend && <p className="text-[13px] text-slate-600">Chưa ghi hướng xử trí thì chưa hoàn tất khám được.</p>}
              </div>
            </BoxedSection>
          )}

          <BoxedSection badge="Kết luận">
            <div className="flex flex-col gap-4">
              <div>
                <Textarea id="pp-conclusion" label="Kết luận" required rows={2} maxLength={POSTPARTUM_LIMITS.text} value={draft.conclusion} onChange={(e) => patch({ conclusion: e.target.value })} />
                <FieldError>{checked ? found.conclusion : undefined}</FieldError>
              </div>
              <div className="grid items-start gap-x-5 gap-y-4 md:grid-cols-2">
                <ChoiceField name="pp-contraception" label="Tư vấn tránh thai" options={radioOptions(CONTRACEPTION_COUNSELING_LABELS)} value={draft.contraception} onChange={(contraception) => patch({ contraception })} />
                {!amend && (
                  <Field id="pp-next" label="Hẹn khám lại" error={found.next}>
                    <DateInput id="pp-next" value={nextOn} onChange={setNextOn} />
                  </Field>
                )}
              </div>
              {gynCare.data && (gynCare.data.canUpdate || gynCare.data.canSupport) && (
                <div>
                  <Button type="button" variant="secondary" className={SMALL} onClick={() => setOpen({ type: 'contraception' })}>
                    Ghi biện pháp tránh thai
                  </Button>
                </div>
              )}
              {amend && (
                <div>
                  <Textarea id="pp-amend-reason" label="Lý do đính chính" required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <FieldError>{checked ? found.reason : undefined}</FieldError>
                </div>
              )}
            </div>
          </BoxedSection>
        </div>
      </GynDialog>
      {open?.type === 'mood' && <MoodDialog encounterId={encounterId} subtitle={subtitle} screening={screening} onEpds={(mood) => setOpen({ type: 'epds', mood })} onClose={close} />}
      {open?.type === 'epds' && <EpdsDialog encounterId={encounterId} patient={patient} subtitle={subtitle} doctorId={doctorId} screening={screening} mood={open.mood} onClose={close} />}
      {open?.type === 'answers' && screening.item?.epds && <EpdsAnswersDialog subtitle={subtitle} epds={screening.item.epds} thresholds={screening.thresholds} onClose={close} />}
      {open?.type === 'unlock' && <RestrictedInfoDialog patientId={patient.id} patientName={patient.fullName} onGranted={close} onClose={close} />}
      {open?.type === 'contraception' && gynCare.data && <ContraceptionDialog patient={toGynPatient(patient)} care={gynCare.data} encounterId={encounterId} onReload={gynCare.refetch} onClose={close} />}
      {open?.type === 'infant' && <RegisterInfantDialog patient={patient} episode={open.episode} infant={open.infant} onSaved={close} onClose={close} />}
    </>
  );
}

function ScreeningBox({ screening, canScreen, onOpen }: { screening: PostpartumExamResponse['screening']; canScreen: boolean; onOpen: (open: Open) => void }) {
  const { state, item } = screening;
  if (state === 'HIDDEN') return <RestrictedNotice onView={() => onOpen({ type: 'unlock' })} />;
  const editable = canScreen && item?.signed !== true;
  if (!item)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-slate-700">Chưa hỏi.</p>
        {editable && (
          <>
            <Button type="button" variant="secondary" className={SMALL} onClick={() => onOpen({ type: 'mood' })}>
              Hỏi hai câu nhanh
            </Button>
            <Button type="button" variant="secondary" className={SMALL} onClick={() => onOpen({ type: 'epds', mood: moodOf(null) })}>
              Làm thang EPDS
            </Button>
          </>
        )}
      </div>
    );
  const { main, sub } = screeningSummary(item);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-[220px] flex-1">
        <p className="text-sm font-semibold text-slate-900">{main}</p>
        <p className="text-[13px] text-slate-600">{sub}</p>
      </div>
      {item.epds && <StatusBadge tone={EPDS_LEVEL_TONES[item.epds.level]}>{EPDS_LEVEL_LABELS[item.epds.level]}</StatusBadge>}
      {item.epds && (
        <Button type="button" variant="secondary" className={SMALL} onClick={() => onOpen({ type: 'answers' })}>
          Xem câu trả lời
        </Button>
      )}
      {editable && (
        <Button type="button" variant="secondary" className={SMALL} onClick={() => onOpen({ type: 'epds', mood: moodOf(item) })}>
          {item.epds ? 'Sửa' : 'Làm thang EPDS'}
        </Button>
      )}
    </div>
  );
}
