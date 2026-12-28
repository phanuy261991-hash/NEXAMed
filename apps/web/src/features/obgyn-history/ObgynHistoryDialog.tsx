import { useState } from 'react';
import { ClipboardText, Plus } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import type { ObgynHistoryResponse } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { CheckField, Field, InputField, optionsOf } from './fields';
import { getObgynHistory } from './obgyn-history.api';
import { useSaveObgynHistoryMutation } from './obgyn-history.queries';
import {
  CONTRACEPTION_LABELS,
  DYSMENORRHEA_LABELS,
  MENSTRUAL_FLOW_LABELS,
  OBGYN_HISTORY_LIMITS,
  PREGNANCY_OUTCOME_LABELS,
  RESTRICTED_INFO_NOTICE,
  computePara,
  formatPara,
  hasAnyObgynHistoryInput,
  manualParaOf,
  obgynHistoryToFormValues,
  obgynHistoryToRequest,
  pregnancyDetail,
  sortPregnancies,
  toPregnancyDrafts,
  validateObgynHistory,
  type ObgynHistoryFormValues,
  type PregnancyDraft,
} from './obgyn-history-view';
import { PregnancyDialog } from './PregnancyDialog';
import { RestrictedTag } from './RestrictedInfo';

const MIN_PREGNANCY_AGE_YEARS = 10;
const TEXT_MAX = OBGYN_HISTORY_LIMITS.text;
const PARA_FIELDS = [
  { key: 'paraTerm', from: 'term', label: 'Đủ tháng' },
  { key: 'paraPreterm', from: 'preterm', label: 'Non tháng' },
  { key: 'paraAbortion', from: 'abortion', label: 'Sẩy, phá, ngoài tử cung' },
  { key: 'paraLiving', from: 'living', label: 'Con hiện sống' },
] as const;

/** Hộp Thêm/Sửa "Tiền sử sản phụ khoa". Lỗi lưu hiện trong hộp và giữ nguyên dữ liệu đang nhập; xung đột phiên bản thì nạp lại bản mới. */
export function ObgynHistoryDialog({ patient, data, onClose }: { patient: { id: string; fullName: string; dob: string }; data: ObgynHistoryResponse; onClose: () => void }) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const mutation = useSaveObgynHistoryMutation(patient.id);
  const [source, setSource] = useState(data);
  const [values, setValues] = useState<ObgynHistoryFormValues>(() => obgynHistoryToFormValues(data.item));
  const [pregnancies, setPregnancies] = useState<PregnancyDraft[]>(() => toPregnancyDrafts(data.item));
  const [editing, setEditing] = useState<PregnancyDraft | 'new' | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [reloading, setReloading] = useState(false);
  const { saveError, run, clear } = useSaveAttempt();

  const today = getVietnamTodayDateString();
  const hasHidden = source.item?.hasHidden ?? false;
  // Đã ghi từng lần mang thai thì PARA tự tính; có phần bị che thì không biết đủ để tính hay sửa.
  const manualPara = pregnancies.length === 0 && !hasHidden;
  const para = hasHidden ? null : pregnancies.length > 0 ? computePara(pregnancies) : manualParaOf(values);
  const found = validateObgynHistory(values, { today, manualPara });
  const errors = showErrors ? found : {};
  const empty = source.item === null && !hasAnyObgynHistoryInput(values, pregnancies);
  const patch = (p: Partial<ObgynHistoryFormValues>) => setValues((v) => ({ ...v, ...p }));
  const text = (key: 'menarcheAge' | 'cycleMinDays' | 'cycleMaxDays' | 'periodDays', label: string, suffix: string, autoFocus = false) => (
    <InputField id={`obgyn-${key}`} label={label} numeric suffix={suffix} value={values[key]} onChange={(v) => patch({ [key]: v })} error={errors[key]} autoFocus={autoFocus} />
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (Object.keys(found).length > 0 || empty || mutation.isPending) return;
    const body = obgynHistoryToRequest(values, pregnancies, { version: source.item?.version, sawRestricted: source.canViewRestricted, manualPara });
    if (await run(() => mutation.mutateAsync(body))) onClose();
  }

  async function reload() {
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: queryKey(tenantId, 'patient', 'obgyn-history', patient.id), queryFn: () => getObgynHistory(patient.id), staleTime: 0 });
      setSource(fresh);
      setValues(obgynHistoryToFormValues(fresh.item));
      setPregnancies(toPregnancyDrafts(fresh.item));
      clear();
    } catch {
      // Tải lại cũng lỗi: giữ nguyên khung lỗi lưu hiện tại để người dùng thử lại.
    } finally {
      setReloading(false);
    }
  }

  function savePregnancy(draft: PregnancyDraft) {
    setPregnancies((rows) => sortPregnancies(rows.some((r) => r.key === draft.key) ? rows.map((r) => (r.key === draft.key ? draft : r)) : [...rows, draft]));
    setEditing(null);
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Tiền sử sản phụ khoa">
        <form noValidate className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl" onSubmit={handleSubmit}>
          <div className="px-6 pt-6">
            <ModalHeader icon={ClipboardText} title="Tiền sử sản phụ khoa" subtitle={patient.fullName} onClose={onClose} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
            {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} reloading={reloading} />}
            {showErrors && empty && !saveError && <SaveErrorBanner message="Nhập ít nhất một thông tin." />}
            <div className="flex flex-col gap-7 pt-3">
              <BoxedSection badge="Kinh nguyệt">
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {text('menarcheAge', 'Tuổi có kinh', 'tuổi', true)}
                    {text('cycleMinDays', 'Chu kỳ ngắn nhất', 'ngày')}
                    {text('cycleMaxDays', 'Chu kỳ dài nhất', 'ngày')}
                    {text('periodDays', 'Số ngày hành kinh', 'ngày')}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field id="obgyn-flow" label="Lượng kinh">
                      <Combobox id="obgyn-flow" value={values.flow} onChange={(flow) => patch({ flow })} options={optionsOf(MENSTRUAL_FLOW_LABELS)} />
                    </Field>
                    <Field id="obgyn-pain" label="Đau bụng kinh">
                      <Combobox id="obgyn-pain" value={values.dysmenorrhea} onChange={(dysmenorrhea) => patch({ dysmenorrhea })} options={optionsOf(DYSMENORRHEA_LABELS)} />
                    </Field>
                    {values.menopausal ? (
                      <InputField id="obgyn-menopause-age" label="Tuổi mãn kinh" numeric suffix="tuổi" value={values.menopauseAge} onChange={(menopauseAge) => patch({ menopauseAge })} error={errors.menopauseAge} />
                    ) : (
                      <Field id="obgyn-last-period" label="Ngày kinh cuối" error={errors.lastPeriodOn}>
                        <DateInput id="obgyn-last-period" value={values.lastPeriodUnknown ? '' : values.lastPeriodOn} disabled={values.lastPeriodUnknown} onChange={(lastPeriodOn) => patch({ lastPeriodOn })} />
                      </Field>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-7 gap-y-2">
                    <CheckField id="obgyn-lmp-unknown" label="Không nhớ ngày kinh cuối" checked={values.lastPeriodUnknown && !values.menopausal} disabled={values.menopausal} onChange={(lastPeriodUnknown) => patch({ lastPeriodUnknown })} />
                    <CheckField id="obgyn-menopausal" label="Đã mãn kinh" checked={values.menopausal} onChange={(menopausal) => patch({ menopausal })} />
                  </div>
                </div>
              </BoxedSection>

              <BoxedSection badge="Sản khoa">
                <div className="flex flex-col gap-4">
                  {hasHidden ? (
                    <p className="text-sm font-semibold text-amber-900">PARA: {RESTRICTED_INFO_NOTICE.toLowerCase()}</p>
                  ) : (
                    <div className="flex flex-wrap items-start gap-3">
                      {PARA_FIELDS.map((f) => (
                        <InputField
                          key={f.key}
                          id={`obgyn-${f.key}`}
                          label={f.label}
                          numeric
                          className={f.key === 'paraAbortion' ? 'w-[190px]' : 'w-[120px]'}
                          disabled={!manualPara}
                          value={manualPara ? values[f.key] : String(para?.[f.from] ?? '')}
                          onChange={(v) => patch({ [f.key]: v })}
                          error={errors[f.key]}
                        />
                      ))}
                      <div className="ml-auto text-right">
                        <div className="mb-1.5 text-sm text-slate-500">PARA</div>
                        <div className="text-2xl font-semibold tabular-nums text-slate-900">{para ? formatPara(para) : '—'}</div>
                      </div>
                    </div>
                  )}
                  {pregnancies.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700">
                            <th className="px-3 py-2 font-semibold">Năm</th>
                            <th className="px-3 py-2 font-semibold">Kết quả</th>
                            <th className="px-3 py-2 font-semibold">Tuổi thai</th>
                            <th className="px-3 py-2 font-semibold">Chi tiết</th>
                            <th className="px-3 py-2">
                              <span className="sr-only">Thao tác</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pregnancies.map((p) => (
                            <tr key={p.key} className="border-t border-slate-200 align-top text-slate-900">
                              <td className="px-3 py-2.5 font-semibold tabular-nums">{p.year}</td>
                              <td className="px-3 py-2.5">
                                <div>{PREGNANCY_OUTCOME_LABELS[p.outcome]}</div>
                                {p.restricted && <RestrictedTag />}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{p.gestationalWeeks === null ? '—' : `${p.gestationalWeeks} tuần`}</td>
                              <td className="px-3 py-2.5">{pregnancyDetail(p) || '—'}</td>
                              <td className="px-3 py-2 text-right">
                                <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setEditing(p)}>
                                  Sửa
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {pregnancies.length < OBGYN_HISTORY_LIMITS.pregnancies && (
                    <div>
                      <Button type="button" variant="info" onClick={() => setEditing('new')}>
                        <Plus size={15} weight="bold" aria-hidden="true" />
                        Thêm lần mang thai
                      </Button>
                    </div>
                  )}
                </div>
              </BoxedSection>

              <BoxedSection badge="Phụ khoa">
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field id="obgyn-contraception" label="Tránh thai đang dùng">
                      <Combobox id="obgyn-contraception" value={values.contraceptionCurrent} onChange={(contraceptionCurrent) => patch({ contraceptionCurrent })} options={optionsOf(CONTRACEPTION_LABELS)} />
                    </Field>
                    <InputField id="obgyn-contraception-past" label="Tránh thai đã dùng" className="sm:col-span-2" maxLength={TEXT_MAX} value={values.contraceptionPast} onChange={(contraceptionPast) => patch({ contraceptionPast })} />
                  </div>
                  <InputField id="obgyn-surgeries" label="Phẫu thuật phụ khoa" maxLength={TEXT_MAX} value={values.surgeries} onChange={(surgeries) => patch({ surgeries })} />
                  <InputField id="obgyn-diseases" label="Bệnh phụ khoa đã mắc" maxLength={TEXT_MAX} value={values.gynecologicalDiseases} onChange={(gynecologicalDiseases) => patch({ gynecologicalDiseases })} />
                  <div>
                    <InputField
                      id="obgyn-restricted-note"
                      label={
                        <span className="inline-flex flex-wrap items-center gap-2">
                          Bệnh lây qua đường tình dục, HIV
                          <RestrictedTag />
                        </span>
                      }
                      maxLength={TEXT_MAX}
                      value={values.restrictedNote}
                      onChange={(restrictedNote) => patch({ restrictedNote })}
                    />
                    {!source.canViewRestricted && <p className="mt-1 text-xs text-slate-600">Ghi nối vào phần đã có, lưu xong không xem lại được.</p>}
                  </div>
                </div>
              </BoxedSection>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 px-6 py-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Lưu
            </Button>
          </div>
        </form>
      </div>
      {editing !== null && (
        <PregnancyDialog
          draft={editing === 'new' ? null : editing}
          patientName={patient.fullName}
          minYear={Number(patient.dob.slice(0, 4)) + MIN_PREGNANCY_AGE_YEARS}
          maxYear={Number(today.slice(0, 4))}
          onSave={savePregnancy}
          onRemove={
            editing === 'new'
              ? undefined
              : () => {
                  setPregnancies((rows) => rows.filter((r) => r.key !== editing.key));
                  setEditing(null);
                }
          }
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
