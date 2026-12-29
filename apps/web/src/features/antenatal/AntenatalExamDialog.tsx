import { useEffect, useState, type ReactNode } from 'react';
import { Baby, Warning } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import type { AntenatalExamContent, AntenatalExamResponse, AntenatalMilestoneListResponse, AntenatalVitals } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { useHasPermission } from '../auth/usePermission';
import { RadioField, type EpisodePatient } from '../care-episode/EpisodeDialog';
import { PregnancyRiskDialog } from '../care-episode/PregnancyRiskDialog';
import { useCareEpisodesQuery } from '../care-episode/care-episode.queries';
import { formatGestationalAge } from '../care-episode/pregnancy-view';
import { CheckField, Field, InputField, optionsOf } from '../obgyn-history/fields';
import { ScanFindings } from '../ultrasound/ScanFindings';
import { fillFromScan, scanOfEncounter, usesScan } from '../ultrasound/scan-summary';
import { usePregnancyUltrasoundsQuery } from '../ultrasound/ultrasound.queries';
import {
  ANEMIA_LABELS,
  ANTENATAL_LIMITS,
  BIRTH_PROGNOSIS_LABELS,
  COUNSELING_LABELS,
  EDEMA_LABELS,
  FETAL_MOVEMENT_LABELS,
  FETAL_PRESENTATION_LABELS,
  PELVIS_LABELS,
  URINE_PROTEIN_LABELS,
  alertSentence,
  antenatalAlerts,
  antenatalDraft,
  bloodPressureText,
  contentFromDraft,
  decimalText,
  gainAdvice,
  hasAntenatalErrors,
  isEmptyAntenatalExam,
  measuresOf,
  parseMeasure,
  validateAntenatal,
  type AntenatalDraft,
} from './antenatal-view';
import { getAntenatalExam } from './antenatal.api';
import { weekRangeText } from './milestone-view';
import { useSaveAntenatalExamMutation } from './antenatal.queries';

/** Ngày hẹn dùng chung với "Hẹn tái khám" ở tab Điều trị của màn khám, không lưu ở phiếu khám thai. */
export interface FollowUpBinding {
  date: string | null;
  /** Câu lỗi khi ngày không hợp lệ, `null` khi được. */
  validate: (date: string) => string | null;
  onChange: (date: string | null) => void;
}

const radioOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Hộp phiếu khám thai: Mẹ bên trái, Thai và Kết luận bên phải. Cân nặng, huyết áp lấy từ sinh hiệu. Chỉ số bất thường hiện đỏ, vẫn lưu được. `amend` = lượt đã hoàn tất, bắt buộc lý do. */
export function AntenatalExamDialog({
  encounterId,
  patient,
  data,
  amend,
  followUp,
  suggestion,
  onEditVitals,
  onClose,
}: {
  encounterId: string;
  patient: EpisodePatient & { gender: string };
  /** Bản đang xem ở màn khám; sinh hiệu trong đó tự cập nhật khi vừa sửa. */
  data: AntenatalExamResponse;
  amend: boolean;
  followUp: FollowUpBinding;
  /** Lần khám kế tiếp theo lịch khám của công ty; phiếu mới điền sẵn, sửa được. */
  suggestion: AntenatalMilestoneListResponse['nextVisit'];
  onEditVitals: () => void;
  onClose: () => void;
}) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const mutation = useSaveAntenatalExamMutation(encounterId);
  // Đã có ngày hẹn thì là ý của bác sĩ, không điền đè.
  const prefill = !amend && data.item === null && followUp.date === null ? suggestion : null;
  const [draft, setDraft] = useState<AntenatalDraft>(() => ({ ...antenatalDraft(data), ...(prefill ? { nextVisitNote: prefill.content } : {}) }));
  const [version, setVersion] = useState(data.item?.version);
  const [nextOn, setNextOn] = useState(followUp.date ?? prefill?.on ?? '');
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [reloading, setReloading] = useState(false);
  const { saveError, run, clear } = useSaveAttempt();
  const canManageEpisode = useHasPermission('care_episode', 'manage');
  const episode = useCareEpisodesQuery(patient).data?.items.find((e) => e.id === data.pregnancy!.careEpisodeId && e.closedOn === null);
  const [riskOpen, setRiskOpen] = useState(false);
  const { vitals, heightMm } = data;
  const pregnancy = data.pregnancy!;

  // Vừa sửa sinh hiệu từ trong hộp này: điền các ô còn trống, không đè số bác sĩ đã gõ.
  const measuredAt = vitals?.measuredAt;
  useEffect(() => {
    setDraft((d) => {
      const fresh = antenatalDraft({ item: null, vitals, pregnancy });
      return {
        ...d,
        urineProtein: d.urineProtein || fresh.urineProtein,
        fundalHeight: d.fundalHeight || fresh.fundalHeight,
        abdominalGirth: d.abdominalGirth || fresh.abdominalGirth,
        prePregnancyWeight: d.prePregnancyWeight || fresh.prePregnancyWeight,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measuredAt, pregnancy.prePregnancyWeightGram]);

  // Siêu âm của chính lượt này đã duyệt: điền tim thai, ngôi thai còn trống, không đè số bác sĩ đã gõ.
  const scan = scanOfEncounter(usePregnancyUltrasoundsQuery(patient.id, pregnancy.careEpisodeId).data, encounterId);
  const scanAt = scan?.resultedAt;
  useEffect(() => {
    if (scan && !amend) setDraft((d) => ({ ...d, fetuses: fillFromScan(d.fetuses, scan.measurements!) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi có kết quả siêu âm mới.
  }, [scanAt]);

  const patch = (p: Partial<AntenatalDraft>) => setDraft((d) => ({ ...d, ...p }));
  const patchFetus = (index: number, p: Partial<AntenatalDraft['fetuses'][number]>) => setDraft((d) => ({ ...d, fetuses: d.fetuses.map((f, i) => (i === index ? { ...f, ...p } : f)) }));

  const content = contentFromDraft(draft);
  const errors = validateAntenatal(draft);
  const invalid = hasAntenatalErrors(errors);
  const before = errors.prePregnancyWeight ? null : parseMeasure(draft.prePregnancyWeight, 1000);
  const alerts = antenatalAlerts(measuresOf(content, vitals, { gestationalDays: pregnancy.gestationalDays, fetusCount: pregnancy.fetusCount, prePregnancyWeightGram: before, heightMm }));
  const hint = (field: (typeof alerts)[number]['field']) => alerts.find((a) => a.field === field)?.hint;
  const nextError = amend || nextOn === '' ? null : followUp.validate(nextOn);
  const missingReason = amend && reason.trim() === '';
  const blocked = invalid || nextError ? 'Sửa các ô báo đỏ rồi lưu lại.' : isEmptyAntenatalExam(content) ? 'Nhập ít nhất một kết quả khám.' : missingReason ? 'Nhập lý do đính chính.' : null;
  const title = amend ? 'Đính chính phiếu khám thai' : 'Khám thai';
  const gain = before !== null && vitals?.weightGram != null ? decimalText(Math.round((vitals.weightGram - before) / 100), 10) : '';
  const advice = gainAdvice(before, heightMm, pregnancy.fetusCount);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (blocked || mutation.isPending) return;
    const body = { ...content, prePregnancyWeightGram: before, ...(version !== undefined ? { version } : {}), ...(amend ? { amendmentReason: reason.trim() } : {}) };
    if (!(await run(() => mutation.mutateAsync(body)))) return;
    if (!amend && nextOn !== (followUp.date ?? '')) followUp.onChange(nextOn || null);
    onClose();
  }

  async function reload() {
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: queryKey(tenantId, 'encounter', 'antenatal-exam', encounterId), queryFn: () => getAntenatalExam(encounterId), staleTime: 0 });
      setDraft(antenatalDraft(fresh));
      setVersion(fresh.item?.version);
      clear();
    } catch {
      // Tải lại cũng lỗi: giữ nguyên khung lỗi lưu hiện tại để người dùng thử lại.
    } finally {
      setReloading(false);
    }
  }

  const single = draft.fetuses.length === 1;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form noValidate className="flex max-h-[94vh] w-full max-w-[1240px] flex-col rounded-lg bg-white shadow-xl" onSubmit={handleSubmit}>
        <div className="px-6 pt-6">
          <ModalHeader
            icon={Baby}
            title={title}
            subtitle={[patient.fullName, patient.patientCode, pregnancy.gestationalDays !== null && `Thai ${formatGestationalAge(pregnancy.gestationalDays)}`, !single && `${draft.fetuses.length} thai`].filter(Boolean).join(' · ')}
            onClose={onClose}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} reloading={reloading} />}
          {showErrors && blocked && !saveError && <SaveErrorBanner message={blocked} />}
          {alerts.length > 0 && (
            <div role="status" className="mb-3 flex items-center gap-2.5 rounded-md border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800">
              <Warning size={16} weight="fill" className="flex-none text-rose-600" aria-hidden="true" />
              <span className="min-w-0 flex-1">{alertSentence(alerts)}</span>
              {canManageEpisode && episode && (
                <Button type="button" variant="secondary" className="flex-none px-3 py-1.5 text-[13px]" onClick={() => setRiskOpen(true)}>
                  Nguy cơ
                </Button>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 items-start gap-x-5 gap-y-7 pt-3 lg:grid-cols-2">
            <div className="flex flex-col gap-7">
              <BoxedSection badge="Mẹ">
                <div className="flex flex-col gap-4">
                  <VitalsStrip vitals={vitals} heightMm={heightMm} bpHint={hint('bloodPressure')} onEdit={amend ? undefined : onEditVitals} />
                  <div>
                    <div className="grid grid-cols-2 gap-3">
                      <InputField id="an-before" label="Cân nặng trước mang thai" suffix="kg" numeric value={draft.prePregnancyWeight} onChange={(v) => patch({ prePregnancyWeight: v })} error={errors.prePregnancyWeight} />
                      <Field id="an-gain" label="Tăng cân">
                        <p id="an-gain" className={`flex h-[41px] items-center text-[15px] font-semibold tabular-nums ${hint('weightGain') ? 'text-rose-700' : 'text-slate-900'}`}>
                          {gain ? `${gain} kg` : <span className="font-normal text-slate-500">Chưa tính được</span>}
                        </p>
                        <AlertHint text={hint('weightGain')} />
                      </Field>
                    </div>
                    {advice && <p className="mt-1.5 text-[13px] text-slate-600">{advice}</p>}
                  </div>
                  <RadioField name="an-edema" label="Phù" options={radioOptions(EDEMA_LABELS)} value={draft.edema} onChange={(edema) => patch({ edema })} />
                  <RadioField name="an-anemia" label="Thiếu máu" options={radioOptions(ANEMIA_LABELS)} value={draft.anemia} onChange={(anemia) => patch({ anemia })} />
                  <div className="grid grid-cols-3 gap-3">
                    <Field id="an-protein" label="Protein niệu">
                      <Combobox id="an-protein" floating value={draft.urineProtein} options={optionsOf(URINE_PROTEIN_LABELS, 'Chưa thử')} onChange={(urineProtein) => patch({ urineProtein })} />
                      <AlertHint text={hint('urineProtein')} />
                    </Field>
                    <InputField id="an-hb" label="Huyết sắc tố" suffix="g/dL" numeric value={draft.hemoglobin} onChange={(hemoglobin) => patch({ hemoglobin })} error={errors.hemoglobin} />
                    <Field id="an-pelvis" label="Khung chậu">
                      <Combobox id="an-pelvis" floating value={draft.pelvis} options={optionsOf(PELVIS_LABELS, 'Chưa ghi')} onChange={(pelvis) => patch({ pelvis })} />
                    </Field>
                  </div>
                </div>
              </BoxedSection>
              <BoxedSection badge="Tư vấn, dặn dò">
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {(Object.keys(COUNSELING_LABELS) as AntenatalExamContent['counseling']).map((code) => (
                      <CheckField
                        key={code}
                        id={`an-counsel-${code}`}
                        label={COUNSELING_LABELS[code]}
                        checked={draft.counseling.includes(code)}
                        onChange={(on) => patch({ counseling: on ? [...draft.counseling, code] : draft.counseling.filter((c) => c !== code) })}
                      />
                    ))}
                  </div>
                  <InputField id="an-counsel-note" label="Ghi chú" maxLength={ANTENATAL_LIMITS.text} value={draft.counselingNote} onChange={(counselingNote) => patch({ counselingNote })} />
                </div>
              </BoxedSection>
            </div>
            <div className="flex flex-col gap-7">
              <BoxedSection badge="Thai">
                <div className="flex flex-col gap-4">
                  <div className={`grid gap-3 ${single ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    <div>
                      <InputField id="an-fundal" label="Bề cao tử cung" suffix="cm" numeric value={draft.fundalHeight} onChange={(fundalHeight) => patch({ fundalHeight })} error={errors.fundalHeight} />
                      <AlertHint text={hint('fundalHeight')} />
                    </div>
                    <InputField id="an-girth" label="Vòng bụng mẹ" suffix="cm" numeric value={draft.abdominalGirth} onChange={(abdominalGirth) => patch({ abdominalGirth })} error={errors.abdominalGirth} />
                    {single && (
                      <div>
                        <InputField id="an-heart-0" label="Tim thai" suffix="l/p" numeric value={draft.fetuses[0]!.heartRate} onChange={(heartRate) => patchFetus(0, { heartRate })} error={errors.heartRates[0]} />
                        <AlertHint text={hint('fetalHeartRate')} />
                      </div>
                    )}
                  </div>
                  {single ? (
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="an-presentation-0" label="Ngôi thai">
                        <PresentationSelect index={0} value={draft.fetuses[0]!.presentation} onChange={(presentation) => patchFetus(0, { presentation })} />
                      </Field>
                      <Field id="an-movement-0" label="Cử động thai">
                        <MovementSelect index={0} value={draft.fetuses[0]!.movement} onChange={(movement) => patchFetus(0, { movement })} />
                      </Field>
                    </div>
                  ) : (
                    <>
                      <FetusTable draft={draft} errors={errors.heartRates} onChange={patchFetus} />
                      <AlertHint text={hint('fetalHeartRate')} />
                    </>
                  )}
                  {scan && <ScanFindings scan={scan} prefilled={usesScan(draft.fetuses, scan.measurements!)} />}
                </div>
              </BoxedSection>
              <BoxedSection badge="Kết luận">
                <div className="flex flex-col gap-4">
                  <Textarea id="an-conclusion" label="Kết luận" rows={2} maxLength={ANTENATAL_LIMITS.text} value={draft.conclusion} onChange={(e) => patch({ conclusion: e.target.value })} />
                  <RadioField name="an-prognosis" label="Tiên lượng đẻ" options={radioOptions(BIRTH_PROGNOSIS_LABELS)} value={draft.birthPrognosis} onChange={(birthPrognosis) => patch({ birthPrognosis })} />
                  <div className={`grid gap-3 ${amend ? '' : 'grid-cols-[170px_minmax(0,1fr)]'}`}>
                    {!amend && (
                      <Field id="an-next" label="Hẹn khám lần sau" error={nextError ?? undefined}>
                        <DateInput id="an-next" value={nextOn} onChange={setNextOn} />
                      </Field>
                    )}
                    <InputField id="an-next-note" label="Nội dung hẹn" maxLength={ANTENATAL_LIMITS.text} value={draft.nextVisitNote} onChange={(nextVisitNote) => patch({ nextVisitNote })} />
                  </div>
                  {!amend && suggestion && <p className="-mt-2.5 text-[13px] text-slate-600">Gợi ý theo lịch khám: {weekRangeText(suggestion)}.</p>}
                  {amend && <Textarea id="an-amend-reason" label="Lý do đính chính" required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
                </div>
              </BoxedSection>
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
      {riskOpen && episode && <PregnancyRiskDialog patient={patient} episode={episode} onClose={() => setRiskOpen(false)} />}
    </div>
  );
}

function AlertHint({ text }: { text?: string }) {
  return text ? <p className="mt-1 text-xs font-semibold text-rose-700">{text}</p> : null;
}

const PresentationSelect = ({ index, value, onChange }: { index: number; value: string; onChange: (v: string) => void }) => (
  <Combobox id={`an-presentation-${index}`} floating value={value} options={optionsOf(FETAL_PRESENTATION_LABELS, 'Chưa ghi')} onChange={onChange} />
);
const MovementSelect = ({ index, value, onChange }: { index: number; value: string; onChange: (v: string) => void }) => (
  <Combobox id={`an-movement-${index}`} floating value={value} options={optionsOf(FETAL_MOVEMENT_LABELS, 'Chưa ghi')} onChange={onChange} />
);

/** Đa thai: mỗi thai một dòng. */
function FetusTable({ draft, errors, onChange }: { draft: AntenatalDraft; errors: (string | undefined)[]; onChange: (index: number, p: Partial<AntenatalDraft['fetuses'][number]>) => void }) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-sm">
      <thead className="bg-slate-100 text-slate-700">
        <tr>
          <th scope="col" className="w-20 px-2 py-2 font-semibold">Thai</th>
          <th scope="col" className="w-32 px-2 py-2 font-semibold">Tim thai</th>
          <th scope="col" className="px-2 py-2 font-semibold">Ngôi thai</th>
          <th scope="col" className="px-2 py-2 font-semibold">Cử động thai</th>
        </tr>
      </thead>
      <tbody>
        {draft.fetuses.map((f, i) => (
          <tr key={i} className="border-t border-slate-200 align-top">
            <th scope="row" className="px-2 py-3 font-semibold text-slate-900 [overflow-wrap:anywhere]">{f.name}</th>
            <td className="px-2 py-1.5">
              <InputField id={`an-heart-${i}`} label={<span className="sr-only">Tim thai {f.name}</span>} suffix="l/p" numeric value={f.heartRate} onChange={(heartRate) => onChange(i, { heartRate })} error={errors[i]} />
            </td>
            <td className="px-2 pb-1.5 pt-3"><PresentationSelect index={i} value={f.presentation} onChange={(presentation) => onChange(i, { presentation })} /></td>
            <td className="px-2 pb-1.5 pt-3"><MovementSelect index={i} value={f.movement} onChange={(movement) => onChange(i, { movement })} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Số đo lấy từ sinh hiệu của lượt khám, sửa ở hộp Sinh hiệu chứ không gõ lại tại đây. */
function VitalsStrip({ vitals, heightMm, bpHint, onEdit }: { vitals: AntenatalVitals | null; heightMm: number | null; bpHint?: string; onEdit?: () => void }) {
  const time = vitals && new Date(vitals.measuredAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  const item = (label: string, value: string, note?: ReactNode) => (
    <div className="min-w-0">
      <dt className="text-[13px] text-slate-600">{label}</dt>
      <dd className={`whitespace-nowrap text-[17px] font-semibold tabular-nums ${note ? 'text-rose-700' : 'text-slate-900'}`}>{value || <span className="text-sm font-normal text-slate-500">Chưa đo</span>}</dd>
      {note}
    </div>
  );
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
      <div className="flex items-start gap-3">
        <dl className="flex min-w-0 flex-1 flex-wrap gap-x-6 gap-y-2">
          {item('Cân nặng', vitals?.weightGram == null ? '' : `${decimalText(vitals.weightGram, 1000)} kg`)}
          {item('Huyết áp', bloodPressureText(vitals), bpHint && <AlertHint text={bpHint} />)}
          {item('Mạch', vitals?.pulse == null ? '' : String(vitals.pulse))}
          {item('Chiều cao', heightMm === null ? '' : `${decimalText(heightMm, 10)} cm`)}
        </dl>
        {onEdit && (
          <Button type="button" variant="secondary" className="flex-none whitespace-nowrap px-3 py-1.5 text-[13px]" onClick={onEdit}>
            {vitals ? 'Sửa sinh hiệu' : 'Ghi sinh hiệu'}
          </Button>
        )}
      </div>
      {vitals && <p className="mt-1 text-[13px] text-slate-600">{[vitals.byName, `ghi lúc ${time}`].filter(Boolean).join(' ')}</p>}
    </div>
  );
}
