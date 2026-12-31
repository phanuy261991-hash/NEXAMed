import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { CareEpisode } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ToneStrip } from '../abortion-record/step-parts';
import { EpisodeDialog, Facts, type EpisodePatient } from '../care-episode/EpisodeDialog';
import { FetusCountField } from '../care-episode/PregnancyUpdateDialog';
import { PREGNANCY_EPISODE_LIMITS, formatDay, resizeInfants, validateInfants, type InfantFormValues } from '../care-episode/pregnancy-view';
import { useDeliveryMethodOptions } from '../care-episode/use-delivery-methods';
import { GynDialog } from '../gyn-care/GynDialog';
import { Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { POSTPARTUM_MAX_DAYS } from './postpartum-model';
import { postpartumDays } from './postpartum-draft';
import { usePostpartumVisitsQuery } from './postpartum.queries';

const LIVING_OPTIONS = [
  { value: '1', label: 'Còn sống' },
  { value: '0', label: 'Đã mất' },
];
const WEEKS = { min: 20, max: 45 };
const patientText = (p: EpisodePatient) => `${p.fullName} · ${p.patientCode}`;

/** Người sinh nơi khác, chưa có hồ sơ: hỏi nhanh rồi tạo hồ sơ thai kỳ đã sinh, gắn luôn lượt khám này. */
export function BirthElsewhereDialog({ patient, encounterId, visitOn, onSaved, onClose }: { patient: EpisodePatient; encounterId: string; visitOn: string; onSaved: () => void; onClose: () => void }) {
  const [deliveredOn, setDeliveredOn] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState('');
  const [weeks, setWeeks] = useState('');
  const [birthPlace, setBirthPlace] = useState('Bệnh viện khác');
  const [infants, setInfants] = useState<InfantFormValues[]>([{ weight: '', living: '1' }]);
  const [checked, setChecked] = useState(false);
  const deliveryOptions = useDeliveryMethodOptions(deliveryMethod).filter((o) => o.value !== '');
  const gestationalWeeks = parseWhole(weeks);
  const infantErrors = validateInfants(infants);
  const found = {
    deliveredOn: deliveredOn === '' ? 'Nhập ngày sinh.' : deliveredOn >= visitOn ? 'Phải trước ngày khám.' : postpartumDays(deliveredOn, visitOn) > POSTPARTUM_MAX_DAYS ? 'Đã sinh quá 12 tuần. Ghi khám hôm nay ở phiếu khám phụ khoa.' : undefined,
    delivery: deliveryMethod === '' ? 'Chọn cách sinh.' : undefined,
    weeks: gestationalWeeks === null || !(gestationalWeeks >= WEEKS.min && gestationalWeeks <= WEEKS.max) ? `Từ ${WEEKS.min} đến ${WEEKS.max} tuần.` : undefined,
    place: birthPlace.trim() === '' ? 'Nhập nơi sinh.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};
  const invalid = Object.values(found).some(Boolean) || infantErrors.some((e) => e.weight || e.living);
  const setInfant = (index: number, p: Partial<InfantFormValues>) => setInfants((rows) => rows.map((r, i) => (i === index ? { ...r, ...p } : r)));

  return (
    <EpisodeDialog
      patientId={patient.id}
      icon={Baby}
      title="Thông tin lần sinh"
      subtitle={patientText(patient)}
      submitLabel="Tạo hồ sơ và ghi phiếu"
      cancelLabel="Đóng"
      wide
      buildAction={() => {
        setChecked(true);
        if (invalid) return null;
        return {
          type: 'birth',
          body: { encounterId, deliveredOn, deliveryMethod, gestationalWeeks: gestationalWeeks!, birthPlace: birthPlace.trim(), infants: infants.map((b) => ({ weightGram: parseWhole(b.weight), living: b.living === '1' })) },
        };
      }}
      onSaved={onSaved}
      onClose={onClose}
    >
      <ToneStrip tone="neutral">Người bệnh chưa có hồ sơ thai kỳ của lần sinh này.</ToneStrip>
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field id="birth-on" label="Ngày sinh" required error={errors.deliveredOn}>
          <DateInput id="birth-on" value={deliveredOn} onChange={setDeliveredOn} />
        </Field>
        <Field id="birth-delivery" label="Cách sinh" required error={errors.delivery}>
          <Combobox id="birth-delivery" value={deliveryMethod} onChange={setDeliveryMethod} options={deliveryOptions} placeholder="Chọn" />
        </Field>
        <InputField id="birth-weeks" label="Tuổi thai lúc sinh" required numeric suffix="tuần" value={weeks} onChange={setWeeks} error={errors.weeks} />
        <InputField id="birth-place" label="Nơi sinh" required maxLength={PREGNANCY_EPISODE_LIMITS.shortText} value={birthPlace} onChange={setBirthPlace} error={errors.place} />
      </div>
      {infants.map((b, i) => (
        <div key={i} className="flex flex-wrap items-start gap-3">
          {i === 0 ? <FetusCountField id="birth-count" label="Số bé" value={infants.length} onChange={(count) => setInfants((rows) => resizeInfants(rows, count).map((r) => ({ ...r, living: r.living || '1' })))} /> : <div className="hidden w-28 flex-none sm:block" />}
          <InputField id={`birth-weight-${i}`} label={infants.length > 1 ? `Cân nặng Bé ${String.fromCharCode(65 + i)}` : 'Cân nặng bé'} numeric suffix="g" className="min-w-[150px] flex-1" value={b.weight} onChange={(weight) => setInfant(i, { weight })} error={checked ? infantErrors[i]?.weight : undefined} />
          <Field id={`birth-living-${i}`} label="Tình trạng" required className="min-w-[150px] flex-1" error={checked ? infantErrors[i]?.living : undefined}>
            <Combobox id={`birth-living-${i}`} value={b.living} onChange={(living) => setInfant(i, { living })} options={LIVING_OPTIONS} />
          </Field>
        </div>
      ))}
      <p className="text-[13px] text-slate-600">Lần sinh này cũng được ghi vào tiền sử sản khoa.</p>
    </EpisodeDialog>
  );
}

/** Đã sinh quá 12 tuần: báo và chuyển sang phiếu phụ khoa. */
export function PostpartumExpiredDialog({ patient, episode, visitOn, onGynExam, onClose }: { patient: EpisodePatient; episode: CareEpisode; visitOn: string; onGynExam: () => void; onClose: () => void }) {
  const visits = usePostpartumVisitsQuery(patient.id, episode.id);
  const items = visits.data?.items.filter((v) => v.visitOn < visitOn);
  const deliveredOn = episode.closedOn!;
  return (
    <GynDialog
      icon={Baby}
      title="Khám sau sinh"
      subtitle={patientText(patient)}
      onSubmit={onGynExam}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit">Ghi phiếu phụ khoa</Button>
        </>
      }
    >
      <ToneStrip tone="neutral">Đã sinh {Math.floor(postpartumDays(deliveredOn, visitOn) / 7)} tuần. Phiếu khám sau sinh chỉ dùng đến hết 12 tuần.</ToneStrip>
      <Facts
        rows={[
          ['Lần sinh', [formatDay(deliveredOn), episode.deliveryMethodName?.toLocaleLowerCase('vi-VN')].filter(Boolean).join(', ')],
          ...(items ? ([['Đã khám sau sinh', items.length === 0 ? 'Chưa lần nào' : `${items.length} lần, gần nhất ${formatDay(items[0]!.visitOn)}`]] as [string, string][]) : []),
        ]}
      />
      <p className="text-sm text-slate-700">Ghi khám hôm nay ở phiếu khám phụ khoa.</p>
    </GynDialog>
  );
}
