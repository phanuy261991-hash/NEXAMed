import { useState, type ReactNode } from 'react';
import { Heartbeat } from '@phosphor-icons/react';
import type { UrineProtein, VitalSignResponse } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { ageInYears } from '../../shared/format/age';
import { Button } from '../../shared/ui/Button';
import { capabilitiesOf, showsHeadCircumference } from '../branch/specialty-capabilities';
import { GrowthPreviewSummary, GrowthZHint } from '../growth/GrowthPreview';
import { useGrowthPreview, useInvalidatePatientGrowth } from '../growth/growth.queries';
import { URINE_PROTEIN_LABELS, ANTENATAL_LIMITS, decimalText, parseMeasure } from '../antenatal/antenatal-view';
import { useAntenatalExamQuery, useInvalidateAntenatal } from '../antenatal/antenatal.queries';
import { optionsOf } from '../obgyn-history/fields';
import { useHasPermission } from '../auth/usePermission';
import { EpdsDialog, type EpdsPatient } from '../postpartum/EpdsDialog';
import { MoodQuestions } from '../postpartum/MoodQuestions';
import { postpartumAgeText } from '../postpartum/postpartum-draft';
import { usePostpartumExamQuery, useReloadPostpartumExam, useSavePostpartumScreeningMutation } from '../postpartum/postpartum.queries';
import { moodOf, screeningBody, type Mood } from '../postpartum/screening-draft';
import { Combobox } from '../../shared/ui/Combobox';
import { useRecordVitalSignsMutation } from './encounter.queries';

interface FieldState {
  pulse: string;
  temperatureC: string;
  bpSystolic: string;
  bpDiastolic: string;
  respiratoryRate: string;
  spo2: string;
  weightKg: string;
  heightCm: string;
  headCm: string;
  urineProtein: string;
  fundalCm: string;
  girthCm: string;
}

function toFieldState(vitals: VitalSignResponse | null): FieldState {
  return {
    pulse: vitals?.pulse != null ? String(vitals.pulse) : '',
    temperatureC: vitals?.temperatureC != null ? String(vitals.temperatureC) : '',
    bpSystolic: vitals?.bpSystolic != null ? String(vitals.bpSystolic) : '',
    bpDiastolic: vitals?.bpDiastolic != null ? String(vitals.bpDiastolic) : '',
    respiratoryRate: vitals?.respiratoryRate != null ? String(vitals.respiratoryRate) : '',
    spo2: vitals?.spo2 != null ? String(vitals.spo2) : '',
    weightKg: vitals?.weightGram != null ? String(vitals.weightGram / 1000) : '',
    heightCm: vitals?.heightMm != null ? String(vitals.heightMm / 10) : '',
    headCm: vitals?.headCircumferenceMm != null ? String(vitals.headCircumferenceMm / 10) : '',
    urineProtein: vitals?.urineProtein ?? '',
    fundalCm: vitals?.fundalHeightMm != null ? String(vitals.fundalHeightMm / 10) : '',
    girthCm: vitals?.abdominalGirthMm != null ? String(vitals.abdominalGirthMm / 10) : '',
  };
}

/** Đổi số gõ sang đơn vị lưu; ngoài khoảng máy chủ nhận thì bỏ (chưa tính Z thay vì gọi lỗi). */
function toUnit(raw: string, factor: number, max: number): number | undefined {
  const n = toNumber(raw);
  if (n === undefined) return undefined;
  const value = Math.round(n * factor);
  return value >= 1 && value <= max ? value : undefined;
}

function toMillimetre(raw: string): number | undefined {
  const cm = toNumber(raw);
  return cm === undefined ? undefined : Math.round(cm * 10);
}

function toNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Bổ sung/đo lại sinh hiệu ngay trong màn khám — dùng khi lễ tân chưa nhập lúc tiếp nhận hoặc bác
 * sĩ cần ghi nhận lần đo mới (REC-02/03, `POST /reception/encounters/:id/vital-signs` — hạ tầng có
 * sẵn từ Sprint 3, lần đầu có UI web gọi tới). Cùng khuôn overlay/card `RoomSessionDialog.tsx` —
 * không có `Dialog` primitive dùng chung trong dự án.
 */
export function VitalSignsDialog({
  encounterId,
  patient,
  doctorId,
  current,
  specialty,
  patientDob,
  inPregnancy = false,
  onClose,
}: {
  encounterId: string;
  /** Bệnh nhân của lượt khám — để tính thử Z-score WHO khi nhập cân nặng/chiều cao/vòng đầu (gói Nhi N2). */
  patient: EpdsPatient;
  /** Bác sĩ của lượt khám, chọn sẵn khi sàng lọc sau sinh cần báo bác sĩ. */
  doctorId: string | null;
  current: VitalSignResponse | null;
  /** Chuyên khoa đã đóng dấu vào lượt khám (`encounter.specialty`) — quyết định ô Vòng đầu và độ mịn cân nặng (gói Nhi N1, #330). */
  specialty: string;
  patientDob: string;
  /** Lượt khám đang gắn hồ sơ thai kỳ: có thêm nhóm ô Khám thai (#362). */
  inPregnancy?: boolean;
  onClose: () => void;
}) {
  const patientId = patient.id;
  const caps = capabilitiesOf([specialty]);
  const showHead = showsHeadCircumference(caps, ageInYears(patientDob));
  const weightStep = String(caps.weightStepGram / 1000);
  const [fields, setFields] = useState<FieldState>(() => toFieldState(current));
  const [error, setError] = useState<string | null>(null);
  const mutation = useRecordVitalSignsMutation(encounterId);
  const invalidateGrowth = useInvalidatePatientGrowth(patientId);
  const postpartum = usePostpartumExamQuery(encounterId, caps.pregnancyEpisode && inPregnancy);
  const isPostpartum = postpartum.data?.applicable === true;
  const canScreen = useHasPermission('postpartum_screening', 'record') && isPostpartum && postpartum.data?.screening.state !== 'HIDDEN';
  const screening = postpartum.data?.screening;
  const screeningMutation = useSavePostpartumScreeningMutation(encounterId);
  const reloadPostpartum = useReloadPostpartumExam(encounterId);
  /** `null` = chưa sửa, hiện câu trả lời đang lưu. */
  const [moodEdit, setMoodEdit] = useState<Mood | null>(null);
  const mood = moodEdit ?? moodOf(screening?.item ?? null);
  const [epdsOpen, setEpdsOpen] = useState(false);
  const showAntenatal = caps.pregnancyEpisode && inPregnancy && !isPostpartum && !postpartum.isLoading;
  const antenatal = useAntenatalExamQuery(encounterId, showAntenatal);
  const invalidateAntenatal = useInvalidateAntenatal();
  /** `null` = chưa sửa, hiện số đang lưu ở hồ sơ thai kỳ. */
  const [beforeKg, setBeforeKg] = useState<string | null>(null);
  const savedBefore = antenatal.data?.pregnancy?.prePregnancyWeightGram;
  const growthOn = caps.growthChart && (ageInYears(patientDob) ?? 99) <= 19;
  const preview = useGrowthPreview(
    patientId,
    { weightGram: toUnit(fields.weightKg, 1000, 300_000), heightMm: toUnit(fields.heightCm, 10, 2_500), headCircumferenceMm: showHead ? toUnit(fields.headCm, 10, 800) : undefined },
    growthOn,
  );
  const results = preview.data?.evaluation?.results;

  function set<K extends keyof FieldState>(key: K, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit() {
    setError(null);
    const weightKg = toNumber(fields.weightKg);
    const heightCm = toNumber(fields.heightCm);
    const headCm = showHead ? toNumber(fields.headCm) : undefined;
    const body = {
      pulse: toNumber(fields.pulse),
      temperatureC: toNumber(fields.temperatureC),
      bpSystolic: toNumber(fields.bpSystolic),
      bpDiastolic: toNumber(fields.bpDiastolic),
      respiratoryRate: toNumber(fields.respiratoryRate),
      spo2: toNumber(fields.spo2),
      weightGram: weightKg !== undefined ? Math.round(weightKg * 1000) : undefined,
      heightMm: heightCm !== undefined ? Math.round(heightCm * 10) : undefined,
      headCircumferenceMm: headCm !== undefined ? Math.round(headCm * 10) : undefined,
      ...(showAntenatal ? { urineProtein: (fields.urineProtein || undefined) as UrineProtein | undefined, fundalHeightMm: toMillimetre(fields.fundalCm), abdominalGirthMm: toMillimetre(fields.girthCm) } : {}),
    };
    const beforeGram = beforeKg === null ? null : parseMeasure(beforeKg, 1000);
    const { min, max } = ANTENATAL_LIMITS.prePregnancyWeightGram;
    if (beforeGram !== null && !(beforeGram >= min && beforeGram <= max)) {
      setError(`Cân nặng trước mang thai từ ${min / 1000} đến ${max / 1000} kg.`);
      return;
    }
    const noVitals = Object.values(body).every((v) => v === undefined);
    const newMood = canScreen && screening && moodEdit !== null && (moodEdit.lowMood !== null || moodEdit.lowInterest !== null) ? moodEdit : null;
    if (noVitals && !newMood) {
      setError('Phải nhập ít nhất một chỉ số sinh hiệu.');
      return;
    }
    try {
      if (newMood) {
        await screeningMutation.mutateAsync(screeningBody(screening!.item, newMood));
        // Sinh hiệu lưu lỗi rồi bấm lại thì không ghi sàng lọc lần hai.
        setMoodEdit(null);
      }
      if (!noVitals) await mutation.mutateAsync({ ...body, ...(beforeGram !== null ? { prePregnancyWeightGram: beforeGram } : {}) });
      if (isPostpartum) void reloadPostpartum().catch(() => undefined);
      if (showAntenatal) void invalidateAntenatal();
      void invalidateGrowth();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được sinh hiệu, vui lòng thử lại.');
    }
  }

  return (
    <>
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" aria-labelledby="vital-signs-title">
      <form
        className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 pt-6">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 ring-8 ring-blue-100/60">
            <Heartbeat size={22} weight="fill" className="text-blue-600" />
          </div>
          <h2 id="vital-signs-title" className="text-[16px] font-semibold text-slate-900">
            {isPostpartum ? 'Chuẩn bị khám sau sinh' : current ? 'Cập nhật sinh hiệu' : 'Bổ sung sinh hiệu'}
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
            {current ? 'Ghi lại lần đo mới — thay thế giá trị hiển thị hiện tại.' : 'Lễ tân chưa nhập sinh hiệu lúc tiếp nhận — bác sĩ có thể bổ sung ở đây.'}
          </p>

          <div className={`mt-4 grid grid-cols-2 gap-3 ${showHead ? 'sm:grid-cols-3' : 'sm:grid-cols-4'}`}>
            <VitalInput id="vs-pulse" label="Mạch (l/p)" value={fields.pulse} onChange={(v) => set('pulse', v)} />
            <VitalInput id="vs-temp" label="Nhiệt độ (°C)" value={fields.temperatureC} onChange={(v) => set('temperatureC', v)} step="0.1" />
            <VitalInput id="vs-spo2" label="SpO2 (%)" value={fields.spo2} onChange={(v) => set('spo2', v)} />
            <VitalInput id="vs-rr" label="Nhịp thở (l/p)" value={fields.respiratoryRate} onChange={(v) => set('respiratoryRate', v)} />
            <VitalInput id="vs-bps" label="HA tâm thu" value={fields.bpSystolic} onChange={(v) => set('bpSystolic', v)} />
            <VitalInput id="vs-bpd" label="HA tâm trương" value={fields.bpDiastolic} onChange={(v) => set('bpDiastolic', v)} />
            <VitalInput id="vs-weight" label="Cân nặng (kg)" value={fields.weightKg} onChange={(v) => set('weightKg', v)} step={weightStep} hint={growthOn ? <GrowthZHint result={results?.WEIGHT_FOR_AGE} /> : undefined} />
            <VitalInput id="vs-height" label="Chiều cao (cm)" value={fields.heightCm} onChange={(v) => set('heightCm', v)} step="0.1" hint={growthOn ? <GrowthZHint result={results?.LENGTH_HEIGHT_FOR_AGE} /> : undefined} />
            {showHead && <VitalInput id="vs-head" label="Vòng đầu (cm)" value={fields.headCm} onChange={(v) => set('headCm', v)} step="0.1" hint={growthOn ? <GrowthZHint result={results?.HEAD_CIRCUMFERENCE_FOR_AGE} /> : undefined} />}
          </div>
          {showAntenatal && (
            <fieldset className="mt-4 border-t border-slate-200 pt-3">
              <legend className="sr-only">Khám thai</legend>
              <p className="mb-2 text-sm font-semibold text-blue-700" aria-hidden="true">
                Khám thai
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="vs-protein" className="mb-1 block text-sm font-semibold text-slate-800">
                    Protein niệu
                  </label>
                  <Combobox id="vs-protein" floating value={fields.urineProtein} options={optionsOf(URINE_PROTEIN_LABELS, 'Chưa thử')} onChange={(v) => set('urineProtein', v)} />
                </div>
                <VitalInput id="vs-fundal" label="Bề cao TC (cm)" value={fields.fundalCm} onChange={(v) => set('fundalCm', v)} step="0.1" />
                <VitalInput id="vs-girth" label="Vòng bụng mẹ (cm)" value={fields.girthCm} onChange={(v) => set('girthCm', v)} step="0.1" />
                <VitalInput id="vs-before" label="Cân trước thai (kg)" value={beforeKg ?? decimalText(savedBefore, 1000).replace(',', '.')} onChange={setBeforeKg} step="0.1" />
              </div>
            </fieldset>
          )}
          {canScreen && (
            <div className="mt-7 flex flex-col gap-4">
              <MoodQuestions value={mood} onChange={setMoodEdit} hasEpds={screening?.item?.epds != null} onEpds={() => setEpdsOpen(true)} />
            </div>
          )}
          {growthOn && <GrowthPreviewSummary evaluation={preview.data?.evaluation} />}

          {error && <p className="mt-3 text-xs font-medium text-rose-600">{error}</p>}
        </div>

        <div className="flex justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending || screeningMutation.isPending}>
            {isPostpartum ? 'Lưu' : 'Lưu sinh hiệu'}
          </Button>
        </div>
      </form>
    </div>
    {epdsOpen && screening && postpartum.data?.birth && (
      <EpdsDialog
        encounterId={encounterId}
        patient={patient}
        subtitle={[patient.fullName, patient.patientCode, postpartumAgeText(postpartum.data.birth.days)].join(' · ')}
        doctorId={doctorId}
        screening={screening}
        mood={mood}
        onClose={() => {
          setMoodEdit(null);
          setEpdsOpen(false);
        }}
      />
    )}
    </>
  );
}

function VitalInput({
  id,
  label,
  value,
  onChange,
  step,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  step?: string;
  hint?: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-800">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step ?? '1'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
      {hint}
    </div>
  );
}