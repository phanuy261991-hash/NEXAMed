import { useState } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { CreateInjectionRequest, GynCareResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { fromDateTimeDraft, nowDraft, pastTimeError, radioOptions } from '../abortion-record/abortion-view';
import { StepSection, ToneStrip } from '../abortion-record/step-parts';
import { useAuthStore } from '../auth/auth.store';
import { CheckField, Field } from '../obgyn-history/fields';
import { usePostpartumReason } from '../postpartum/PostpartumReason';
import { GynDialog, patientLine, type GynPatient } from './GynDialog';
import { EMPTY_SUPPLY, useSupplyFields } from './SupplyFields';
import { CONTRACEPTION_LIMITS, INJECTION_BACKUP_DAYS, INJECTION_OBSERVE_MINUTES, INJECTION_SITES, PREGNANCY_EXCLUSION_LABELS, contraceptiveExpiresOn, injectionTiming } from './contraception-model';
import { injectionStrip, typeOptions } from './gyn-care-view';
import { useGynCareMutation } from './gyn-care.queries';

const SITE_OPTIONS = INJECTION_SITES.map((value) => ({ value, label: value }));
const EXCLUSION_OPTIONS = radioOptions(PREGNANCY_EXCLUSION_LABELS);

/** Ghi một mũi tiêm tránh thai; điều dưỡng và bác sĩ cùng dùng. Mũi tiếp theo tự tính từ ngày tiêm, sửa được. */
export function InjectionDialog({ patient, care, encounterId, onClose }: { patient: GynPatient; care: GynCareResponse; encounterId: string | null; onClose: () => void }) {
  const mutation = useGynCareMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const { current } = care.contraception;
  const previous = current?.group === 'INJECTION' ? current : null;
  const options = typeOptions(care.types, ['INJECTION']);
  const [typeCode, setTypeCode] = useState(previous && options.some((o) => o.value === previous.typeCode) ? previous.typeCode : '');
  const [supply, setSupply] = useState(EMPTY_SUPPLY);
  const [site, setSite] = useState('');
  const [at, setAt] = useState(nowDraft);
  const [injectorId, setInjectorId] = useState(care.staff.some((s) => s.id === userId) ? userId : '');
  const [nextEdit, setNextEdit] = useState<string | null>(null);
  const [observed, setObserved] = useState(false);
  const [exclusion, setExclusion] = useState('');
  const [counseled, setCounseled] = useState(false);
  const [pregnancyReason, setPregnancyReason] = useState('');
  const [checked, setChecked] = useState(false);
  const fields = useSupplyFields({ id: 'inj', value: supply, onChange: setSupply });

  const type = care.types.find((t) => t.code === typeCode);
  const nextOn = nextEdit ?? (type && at.date !== '' ? contraceptiveExpiresOn(type, at.date) : '');
  const dueOn = previous?.expiresOn ?? null;
  const timing = injectionTiming(dueOn, previous?.lateDays ?? null, at.date || nowDraft().date);
  const strip = injectionStrip(timing, previous?.startedOn ?? null, dueOn, previous?.typeName ?? '', previous?.lateDays ?? null);
  const tooLate = timing.status === 'TOO_LATE';
  const injectedAt = fromDateTimeDraft(at);
  const found = {
    type: typeCode === '' ? 'Chọn loại.' : undefined,
    at: pastTimeError(at),
    injector: injectorId === '' ? 'Chọn người tiêm.' : undefined,
    next: nextOn === '' ? 'Nhập mũi tiếp theo.' : nextOn <= at.date ? 'Phải sau ngày tiêm.' : undefined,
    exclusion: tooLate && exclusion === '' ? 'Chọn căn cứ.' : undefined,
    pregnancy: care.pregnant && pregnancyReason.trim() === '' ? 'Ghi lý do vẫn tiêm.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};
  const postpartum = usePostpartumReason({ id: 'inj-postpartum', birth: care.postpartum, typeCode, group: type?.group ?? null, on: at.date, showError: checked });

  async function handleSubmit() {
    setChecked(true);
    if (Object.values(found).some(Boolean) || postpartum.missing || injectedAt === null) return;
    const body: CreateInjectionRequest = {
      encounterId,
      typeCode,
      supply,
      site,
      injectedAt,
      injectorId,
      nextOn,
      observed,
      exclusion: tooLate ? (exclusion as CreateInjectionRequest['exclusion']) : null,
      counseled: tooLate && counseled,
      pregnancyReason: care.pregnant ? pregnancyReason.trim() : '',
      postpartumReason: postpartum.reason,
    };
    if (await run(() => mutation.mutateAsync({ type: 'injection', body }))) onClose();
  }

  return (
    <GynDialog
      nested
      icon={Syringe}
      title="Mũi tiêm tránh thai"
      subtitle={patientLine(patient)}
      pending={mutation.isPending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {strip && <ToneStrip tone={strip.tone}>{strip.text}</ToneStrip>}
      {tooLate && (
        <StepSection title="Cách loại trừ thai">
          <Field id="inj-exclusion" label="Căn cứ" required error={errors.exclusion}>
            <Combobox id="inj-exclusion" value={exclusion} options={EXCLUSION_OPTIONS} onChange={setExclusion} placeholder="Chọn căn cứ" />
          </Field>
          <p className="-mt-1.5 text-[13px] text-slate-600">Dặn dùng thêm biện pháp hỗ trợ trong {INJECTION_BACKUP_DAYS} ngày và thử thai trước mũi sau.</p>
          <CheckField id="inj-counseled" label="Đã dặn người bệnh" checked={counseled} onChange={setCounseled} />
        </StepSection>
      )}
      {care.pregnant && (
        <>
          <ToneStrip tone="danger">Người bệnh đang có hồ sơ thai kỳ mở.</ToneStrip>
          <div>
            <Textarea id="inj-pregnancy" label="Lý do vẫn tiêm" required rows={2} maxLength={CONTRACEPTION_LIMITS.text} value={pregnancyReason} onChange={(e) => setPregnancyReason(e.target.value)} />
            {errors.pregnancy && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                {errors.pregnancy}
              </p>
            )}
          </div>
        </>
      )}
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field id="inj-type" label="Loại" required error={errors.type}>
          <Combobox id="inj-type" value={typeCode} options={options} onChange={setTypeCode} placeholder="Chọn loại" />
        </Field>
        {fields.drug}
        {fields.lot}
        <Field id="inj-site" label="Vị trí tiêm">
          <Combobox id="inj-site" value={site} options={SITE_OPTIONS} onChange={setSite} placeholder="Chọn vị trí" />
        </Field>
        <Field id="inj-at" label="Tiêm lúc" required error={errors.at}>
          <DateTimeInput id="inj-at" label="Tiêm lúc" value={at} onChange={setAt} />
        </Field>
        <Field id="inj-by" label="Người tiêm" required error={errors.injector}>
          <Combobox id="inj-by" value={injectorId} options={care.staff.map((s) => ({ value: s.id, label: s.name }))} onChange={setInjectorId} placeholder="Chọn người tiêm" />
        </Field>
        <Field id="inj-next" label="Mũi tiếp theo" required error={errors.next}>
          <DateInput id="inj-next" value={nextOn} onChange={setNextEdit} />
        </Field>
      </div>
      {postpartum.field}
      <CheckField id="inj-observed" label={`Đã theo dõi đủ ${INJECTION_OBSERVE_MINUTES} phút, không phản ứng`} checked={observed} onChange={setObserved} />
    </GynDialog>
  );
}
