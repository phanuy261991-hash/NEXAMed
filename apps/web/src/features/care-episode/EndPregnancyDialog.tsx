import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { CareEpisode, CareEpisodeInfant, CloseCareEpisodeRequest, EpisodeOutcome, ObgynHistoryResponse } from '@nexamed/shared';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { Textarea } from '../../shared/ui/Textarea';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { CheckField, Field, InputField, optionsOf } from '../obgyn-history/fields';
import { ABORTION_METHOD_LABELS, formatPara, parseWhole, pregnancySummary, resolvePara } from '../obgyn-history/obgyn-history-view';
import { useObgynHistoryQuery } from '../obgyn-history/obgyn-history.queries';
import { RestrictedTag } from '../obgyn-history/RestrictedInfo';
import { usePatientMaternityPackQuery } from '../maternity-pack/maternity-pack.queries';
import { remainingOf } from '../maternity-pack/maternity-pack-view';
import { AmberNote, EpisodeDialog, type EpisodePatient } from './EpisodeDialog';
import {
  EPISODE_OUTCOME_LABELS,
  PREGNANCY_EPISODE_LIMITS,
  birthTermHint,
  defaultFetusNames,
  episodeGestation,
  formatGestationalAge,
  isEpisodeBirth,
  isKnownOutcome,
  resizeInfants,
  toPregnancyRecord,
  validateInfants,
  type InfantFormValues,
} from './pregnancy-view';
import { FetusCountField } from './PregnancyUpdateDialog';
import { RegisterInfantDialog } from './RegisterInfantDialog';
import { useDeliveryMethodOptions } from './use-delivery-methods';

const OUTCOME_OPTIONS = optionsOf(EPISODE_OUTCOME_LABELS).slice(1);
const LIVING_OPTIONS = [
  { value: '1', label: 'Còn sống' },
  { value: '0', label: 'Đã mất' },
];

/** Kết thúc thai kỳ: ghi kết quả, từng bé, xem trước dòng sẽ ghi vào Tiền sử sản phụ khoa; lưu xong thì lần lượt mở hộp tạo hồ sơ cho từng bé nếu có chọn. */
export function EndPregnancyDialog({ patient, episode, onClose }: { patient: EpisodePatient; episode: CareEpisode; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const [outcome, setOutcome] = useState<EpisodeOutcome | ''>('');
  const [closedOn, setClosedOn] = useState(today);
  const [deliveryMethod, setDeliveryMethod] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [infants, setInfants] = useState<InfantFormValues[]>(() => resizeInfants([], episode.fetusCount));
  const [createProfiles, setCreateProfiles] = useState(true);
  const [abortionMethod, setAbortionMethod] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  /** Sau khi lưu: hồ sơ đã đóng và các bé còn chờ tạo hồ sơ. */
  const [queue, setQueue] = useState<{ episode: CareEpisode; infants: CareEpisodeInfant[] } | null>(null);
  const deliveryOptions = useDeliveryMethodOptions(deliveryMethod);
  const historyQuery = useObgynHistoryQuery(patient.id);
  const pack = usePatientMaternityPackQuery({ id: patient.id, gender: 'female' }).data?.pack;
  const packLeft = pack?.stage === 'ACTIVE' && pack.episode?.id === episode.id ? remainingOf(pack) : 0;

  if (queue) {
    const next = () => (queue.infants.length > 1 ? setQueue({ ...queue, infants: queue.infants.slice(1) }) : onClose());
    const infant = queue.infants[0]!;
    return <RegisterInfantDialog key={infant.id} patient={patient} episode={queue.episode} infant={infant} onSaved={next} onClose={next} />;
  }

  const birth = outcome !== '' && isEpisodeBirth(outcome);
  const gestation = episodeGestation(episode.dueDate, closedOn);
  const dateError = closedOn === '' ? 'Nhập ngày.' : closedOn > today ? 'Không được sau hôm nay.' : closedOn < episode.openedOn ? 'Không được trước ngày mở hồ sơ.' : undefined;
  const infantErrors = birth ? validateInfants(infants) : [];
  const infantNames = episode.fetusNames.length === infants.length ? episode.fetusNames : defaultFetusNames(infants.length);
  const hint = outcome === '' || dateError ? null : birthTermHint(outcome, gestation?.days ?? null);
  const body: Omit<CloseCareEpisodeRequest, 'version'> | null =
    outcome === '' || dateError || infantErrors.some((e) => e.weight || e.living)
      ? null
      : {
          outcome,
          closedOn,
          closeNote: note.trim() || null,
          ...(birth ? { deliveryMethod: deliveryMethod || null, birthPlace: birthPlace.trim() || null, infants: infants.map((b) => ({ weightGram: parseWhole(b.weight), living: b.living === '1' })) } : {}),
          ...(outcome === 'ABORTION' ? { abortionMethod: (abortionMethod || null) as CloseCareEpisodeRequest['abortionMethod'] } : {}),
          ...(outcome === 'TRANSFERRED' ? { transferTo: transferTo.trim() || null } : {}),
        };

  return (
    <EpisodeDialog
      patientId={patient.id}
      icon={Baby}
      title="Kết thúc thai kỳ"
      subtitle={`${patient.fullName} · ${patient.patientCode} · ${episode.title}`}
      submitLabel="Kết thúc thai kỳ"
      buildAction={() => {
        setShowErrors(true);
        return body && { type: 'close', id: episode.id, body: { ...body, version: episode.version } };
      }}
      onSaved={(list) => {
        const saved = list.items.find((e) => e.id === episode.id);
        const waiting = createProfiles ? (saved?.infants ?? []).filter((b) => b.living && b.patient === null) : [];
        if (saved && waiting.length > 0) setQueue({ episode: saved, infants: waiting });
        else onClose();
      }}
      onClose={onClose}
      wide
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id="end-outcome" label="Kết quả" required error={showErrors && outcome === '' ? 'Chọn kết quả.' : undefined}>
          <Combobox id="end-outcome" value={outcome} onChange={(v) => setOutcome(v as EpisodeOutcome | '')} options={OUTCOME_OPTIONS} placeholder="Chọn" />
        </Field>
        <Field id="end-on" label={birth ? 'Ngày sinh' : 'Ngày'} required error={dateError}>
          <DateInput id="end-on" value={closedOn} onChange={setClosedOn} />
        </Field>
        <InputField id="end-age" label="Tuổi thai" disabled value={gestation ? formatGestationalAge(gestation.days) : 'Chưa rõ'} onChange={() => undefined} />
        {birth && (
          <>
            <Field id="end-delivery" label="Cách sinh">
              <Combobox id="end-delivery" value={deliveryMethod} onChange={setDeliveryMethod} options={deliveryOptions} />
            </Field>
            <InputField id="end-place" label="Nơi sinh" className="sm:col-span-2" maxLength={PREGNANCY_EPISODE_LIMITS.shortText} value={birthPlace} onChange={setBirthPlace} />
          </>
        )}
        {outcome === 'ABORTION' && (
          <Field id="end-method" label="Phương pháp">
            <Combobox id="end-method" value={abortionMethod} onChange={setAbortionMethod} options={optionsOf(ABORTION_METHOD_LABELS)} />
          </Field>
        )}
        {outcome === 'TRANSFERRED' && <InputField id="end-transfer" label="Nơi chuyển đến" className="sm:col-span-3" maxLength={PREGNANCY_EPISODE_LIMITS.shortText} value={transferTo} onChange={setTransferTo} />}
      </div>
      {hint && <AmberNote>{hint}</AmberNote>}
      {outcome !== '' && !birth && packLeft > 0 && <AmberNote>Gói thai sản còn {packLeft} lượt. Sau khi lưu, gói chuyển sang danh sách cần hoàn tiền.</AmberNote>}
      {outcome === 'ABORTION' && (
        <div>
          <CheckField id="end-restricted" label="Hạn chế xem" checked disabled onChange={() => undefined} />
        </div>
      )}
      {birth && (
        <div className="pt-3">
          <BoxedSection badge="Bé">
            <div className="flex flex-col gap-4">
              {infants.map((b, i) => (
                <div key={i} className="flex flex-wrap items-start gap-3">
                  {i === 0 && <FetusCountField id="end-infant-count" label="Số con" value={infants.length} onChange={(count) => setInfants((rows) => resizeInfants(rows, count))} />}
                  {i > 0 && <div className="hidden w-28 flex-none sm:block" />}
                  <InputField
                    id={`end-weight-${i}`}
                    label={infants.length > 1 ? `Cân nặng ${infantNames[i]}` : 'Cân nặng'}
                    numeric
                    suffix="g"
                    className="min-w-[150px] flex-1"
                    value={b.weight}
                    onChange={(weight) => setInfants((rows) => rows.map((r, j) => (j === i ? { ...r, weight } : r)))}
                    error={showErrors ? infantErrors[i]?.weight : undefined}
                  />
                  <Field id={`end-living-${i}`} label="Tình trạng" required className="min-w-[150px] flex-1" error={showErrors ? infantErrors[i]?.living : undefined}>
                    <Combobox id={`end-living-${i}`} value={b.living} onChange={(living) => setInfants((rows) => rows.map((r, j) => (j === i ? { ...r, living } : r)))} options={LIVING_OPTIONS} placeholder="Chọn" />
                  </Field>
                </div>
              ))}
              <div>
                <CheckField id="end-create" label="Tạo hồ sơ bệnh nhân cho bé sau khi lưu" checked={createProfiles} onChange={setCreateProfiles} />
              </div>
            </div>
          </BoxedSection>
        </div>
      )}
      <Textarea id="end-note" label={birth ? 'Biến chứng, ghi chú' : 'Ghi chú'} rows={2} maxLength={PREGNANCY_EPISODE_LIMITS.text} value={note} onChange={(e) => setNote(e.target.value)} />
      {outcome !== '' && !isKnownOutcome(outcome) && <AmberNote>Chưa biết kết quả nên không ghi vào tiền sử.</AmberNote>}
      {body && isKnownOutcome(body.outcome) && (
        <HistoryPreview body={body} gestationalDays={gestation?.days ?? null} fetusNames={episode.fetusNames} deliveryName={deliveryOptions.find((o) => o.value !== '' && o.value === deliveryMethod)?.label ?? null} history={historyQuery.data} />
      )}
    </EpisodeDialog>
  );
}

function HistoryPreview({ body, gestationalDays, fetusNames, deliveryName, history }: { body: Omit<CloseCareEpisodeRequest, 'version'>; gestationalDays: number | null; fetusNames: readonly string[]; deliveryName: string | null; history: ObgynHistoryResponse | undefined }) {
  const record = toPregnancyRecord(body, gestationalDays, fetusNames);
  if (!record) return null;
  const line = pregnancySummary({ ...record, deliveryMethodName: record.deliveryMethod ? deliveryName : null, careEpisodeId: null });
  // Có phần bị che thì không biết đủ để tính PARA.
  const known = history !== undefined && history.item?.hasHidden !== true;
  const before = history?.item?.para ?? null;
  const after = known ? resolvePara([...(history.item?.pregnancies ?? []), { ...record, careEpisodeId: 'new' }], history.item?.manualPara ?? null) : null;
  return (
    <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-slate-900">
      <p className="font-semibold text-emerald-800">Ghi vào Tiền sử sản phụ khoa</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2">
        <span>
          {record.year}: {line.charAt(0).toLocaleLowerCase('vi-VN') + line.slice(1)}
        </span>
        {record.restricted && <RestrictedTag />}
      </p>
      {after && (
        <p className="tabular-nums">
          PARA {before ? `${formatPara(before)} thành ` : ''}
          <span className="font-semibold">{formatPara(after)}</span>
        </p>
      )}
    </div>
  );
}
