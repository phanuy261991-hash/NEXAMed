import type { KeyboardEvent, ReactNode } from 'react';
import { Warning } from '@phosphor-icons/react';
import type { UltrasoundContext } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { TABLE_BODY_ROW_CLASS } from '../../shared/ui/table-style';
import { formatDay } from '../care-episode/pregnancy-view';
import { Field, InputField, optionsOf } from '../obgyn-history/fields';
import type { FetusDraft, FetusNumber, MassDraft, ScanDraft, SharedCode, SharedNumber } from './ultrasound-form';
import {
  ADNEXA_LABELS,
  AMNIOTIC_LABELS,
  BIOMETRY_KEYS,
  BIOMETRY_LABELS,
  ENDOMETRIUM_LABELS,
  FREE_FLUID_LABELS,
  MASS_KIND_LABELS,
  NASAL_BONE_LABELS,
  PLACENTA_LABELS,
  PRESENTATION_LABELS,
  SAC_LOCATION_LABELS,
  SURVEY_LABELS,
  SURVEY_PARTS,
  SURVEY_STATUS_LABELS,
  ULTRASOUND_LIST_LIMITS,
  UTERUS_POSITION_LABELS,
  biometryText,
  biometryValue,
  cycleDay,
  decimal,
  equivalentDays,
  outOfRange,
  outOfRangeText,
  percentileOf,
  weeksText,
  weightDiscordancePercent,
  type BiometryKey,
  type UltrasoundMeasurements,
} from './ultrasound-model';

export interface ScanFieldsProps {
  /** Tiền tố id của các ô, để hai dịch vụ cùng màn không trùng id. */
  id: string;
  draft: ScanDraft;
  /** Số đo đọc từ `draft`, đã có tuổi thai và cân nặng ước tính. */
  m: UltrasoundMeasurements;
  errors: Record<string, string>;
  /** Hiện cả lỗi của ô còn trống (đã bấm lưu hoặc duyệt). */
  showErrors: boolean;
  disabled: boolean;
  context: UltrasoundContext | null;
  /** Ngày siêu âm. */
  on: string;
  onChange: (patch: Partial<ScanDraft>) => void;
}

const SHARED_CODE_LABELS: Record<SharedCode, [label: string, options: Record<string, string>]> = {
  sacLocation: ['Vị trí túi thai', SAC_LOCATION_LABELS],
  adnexa: ['Phần phụ', ADNEXA_LABELS],
  placenta: ['Bánh nhau', PLACENTA_LABELS],
  amniotic: ['Nước ối', AMNIOTIC_LABELS],
  uterusPosition: ['Tư thế', UTERUS_POSITION_LABELS],
  freeFluid: ['Dịch cùng đồ', FREE_FLUID_LABELS],
  endometriumPattern: ['Dạng nội mạc', ENDOMETRIUM_LABELS],
};
const BIOMETRY_FIELD: Record<Exclude<BiometryKey, 'EFW'>, FetusNumber> = { BPD: 'bpd', HC: 'hc', AC: 'ac', FL: 'fl' };
const cellInputClassName = 'w-28 rounded-md border px-2.5 py-1.5 text-[15px] font-normal tabular-nums text-slate-900 focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-800';

function SharedNumberField({ field, label, suffix = 'mm', className, ...p }: ScanFieldsProps & { field: SharedNumber; label: string; suffix?: string; className?: string }) {
  return <InputField id={`${p.id}-${field}`} label={label} suffix={suffix} numeric disabled={p.disabled} className={className} value={p.draft[field]} error={p.errors[field]} onChange={(v) => p.onChange({ [field]: v })} />;
}
function SharedCodeField({ field, className, ...p }: ScanFieldsProps & { field: SharedCode; className?: string }) {
  const [label, options] = SHARED_CODE_LABELS[field];
  return (
    <Field id={`${p.id}-${field}`} label={label} className={className}>
      <Combobox id={`${p.id}-${field}`} floating disabled={p.disabled} value={p.draft[field]} options={optionsOf(options, 'Chưa ghi')} onChange={(v) => p.onChange({ [field]: v })} />
    </Field>
  );
}
const patchFetus = (p: ScanFieldsProps, index: number, patch: Partial<FetusDraft>) => p.onChange({ fetuses: p.draft.fetuses.map((f, i) => (i === index ? { ...f, ...patch } : f)) });

function FetusNumberField({ index = 0, field, label, suffix = 'mm', className, ...p }: ScanFieldsProps & { index?: number; field: FetusNumber; label: string; suffix?: string; className?: string }) {
  const name = p.draft.fetuses.length > 1 ? p.draft.fetuses[index]!.name : null;
  return (
    <InputField
      id={`${p.id}-${field}-${index}`}
      label={name ? `${label}, ${name}` : label}
      suffix={suffix}
      numeric
      disabled={p.disabled}
      className={className}
      value={p.draft.fetuses[index]![field]}
      error={p.errors[`fetus.${index}.${field}`]}
      onChange={(v) => patchFetus(p, index, { [field]: v })}
    />
  );
}
function FetusCodeField({ index = 0, field, label, options, className, ...p }: ScanFieldsProps & { index?: number; field: 'presentation' | 'nasalBone'; label: string; options: Record<string, string>; className?: string }) {
  const name = p.draft.fetuses.length > 1 ? p.draft.fetuses[index]!.name : null;
  return (
    <Field id={`${p.id}-${field}-${index}`} label={name ? `${label}, ${name}` : label} className={className}>
      <Combobox id={`${p.id}-${field}-${index}`} floating disabled={p.disabled} value={p.draft.fetuses[index]![field]} options={optionsOf(options, 'Chưa ghi')} onChange={(v) => patchFetus(p, index, { [field]: v })} />
    </Field>
  );
}
const eachFetus = (p: ScanFieldsProps, render: (index: number) => ReactNode) => p.draft.fetuses.map((_, i) => render(i));

const Th = ({ children }: { children?: ReactNode }) => (
  <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left text-[13px] font-semibold text-slate-700">
    {children}
  </th>
);
const rowClass = TABLE_BODY_ROW_CLASS;

/** Bảng số đo tăng trưởng: một thai có thêm cột Tương ứng và Lần trước; đa thai mỗi thai hai cột. */
export function BiometryTable(p: ScanFieldsProps) {
  const { draft, m, context } = p;
  const many = draft.fetuses.length > 1;
  const previous = context?.previous?.measurements.fetuses;
  const inputCell = (index: number, field: FetusNumber, label: string, unit: string) => {
    const message = p.errors[`fetus.${index}.${field}`];
    return (
      <td className="px-3 py-1.5">
        <div className="flex items-center gap-2">
          <input
            id={`${p.id}-${field}-${index}`}
            aria-label={many ? `${label}, ${draft.fetuses[index]!.name}` : label}
            aria-invalid={message ? true : undefined}
            inputMode="decimal"
            autoComplete="off"
            disabled={p.disabled}
            value={draft.fetuses[index]![field]}
            onChange={(e) => patchFetus(p, index, { [field]: e.target.value })}
            className={`${cellInputClassName} ${message ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20'}`}
          />
          <span className="text-sm text-slate-700">{unit}</span>
        </div>
        {message && <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{message}</p>}
      </td>
    );
  };
  const percentileCell = (index: number, key: BiometryKey) => {
    const reading = percentileOf(key, m.gestationalDays, biometryValue(m.fetuses[index]!, key));
    return <td className={`px-3 py-1.5 tabular-nums ${reading && reading.side !== 'NORMAL' ? 'font-semibold text-rose-700' : 'text-slate-900'}`}>{reading?.text}</td>;
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm text-slate-900" aria-label="Số đo thai">
        <thead className="bg-slate-100">
          <tr>
            <Th>Số đo</Th>
            {many ? (
              draft.fetuses.flatMap((f, i) => [<Th key={`n${i}`}>{f.name}</Th>, <Th key={`p${i}`}>Bách phân vị</Th>])
            ) : (
              <>
                <Th>Kết quả</Th>
                <Th>Bách phân vị</Th>
                <Th>Tương ứng</Th>
                <Th>Lần trước</Th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {BIOMETRY_KEYS.map((key) => (
            <tr key={key} className={`${rowClass} h-[52px]`}>
              <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left font-semibold">{BIOMETRY_LABELS[key]}</th>
              {m.fetuses.map((f, i) => [
                key === 'EFW' ? (
                  <td key={`v${i}`} className="px-3 py-1.5 font-semibold tabular-nums">{biometryText('EFW', f.efwGram)}</td>
                ) : (
                  <FragmentCell key={`v${i}`}>{inputCell(i, BIOMETRY_FIELD[key], BIOMETRY_LABELS[key], 'mm')}</FragmentCell>
                ),
                <FragmentCell key={`p${i}`}>{percentileCell(i, key)}</FragmentCell>,
              ])}
              {!many && (
                <>
                  <td className="px-3 py-1.5 tabular-nums">{weeksText(equivalentDays(key, biometryValue(m.fetuses[0]!, key)))}</td>
                  <td className="px-3 py-1.5 tabular-nums">{previous?.length === 1 ? biometryText(key, biometryValue(previous[0]!, key)) : ''}</td>
                </>
              )}
            </tr>
          ))}
          {many && (
            <>
              <tr className={`${rowClass} h-[52px]`}>
                <th scope="row" className="px-3 py-1.5 text-left font-semibold">Tim thai</th>
                {draft.fetuses.map((f, i) => [<FragmentCell key={`h${f.name}`}>{inputCell(i, 'heartRate', 'Tim thai', 'lần/phút')}</FragmentCell>, <td key={`x${f.name}`} />])}
              </tr>
              <tr className={`${rowClass} h-[52px]`}>
                <th scope="row" className="px-3 py-1.5 text-left font-semibold">Ngôi thai</th>
                {draft.fetuses.map((f, i) => (
                  <td key={f.name} colSpan={2} className="px-3 py-1.5">
                    <label htmlFor={`${p.id}-presentation-${i}`} className="sr-only">{`Ngôi thai, ${f.name}`}</label>
                    <Combobox id={`${p.id}-presentation-${i}`} floating className="max-w-52" disabled={p.disabled} value={f.presentation} options={optionsOf(PRESENTATION_LABELS, 'Chưa ghi')} onChange={(presentation) => patchFetus(p, i, { presentation })} />
                  </td>
                ))}
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}
const FragmentCell = ({ children }: { children: ReactNode }) => <>{children}</>;

export function RangeNote({ m, onOpenChart }: { m: UltrasoundMeasurements; onOpenChart?: () => void }) {
  const warning = outOfRangeText(outOfRange(m.fetuses, m.gestationalDays));
  const gap = weightDiscordancePercent(m.fetuses);
  if (!warning && gap === null && !onOpenChart) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {warning && (
          <p role="status" className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-900">
            <Warning size={16} weight="fill" className="flex-none text-amber-600" aria-hidden="true" />
            {warning}
          </p>
        )}
        {onOpenChart && (
          <Button type="button" variant="secondary" className="px-3.5 py-1.5" onClick={onOpenChart}>
            Xem biểu đồ
          </Button>
        )}
      </div>
      {gap !== null && <p className="text-[13px] text-slate-600">{`Cân nặng ước tính ${m.fetuses.length === 2 ? 'hai thai' : 'giữa các thai'} chênh ${gap}%.`}</p>}
    </div>
  );
}

export function GrowthFields(p: ScanFieldsProps & { onOpenChart?: () => void }) {
  const single = p.draft.fetuses.length === 1;
  return (
    <>
      <BiometryTable {...p} />
      <RangeNote m={p.m} onOpenChart={p.onOpenChart} />
      <div className={`grid grid-cols-2 gap-3 ${single ? 'xl:grid-cols-[1fr_1fr_1.6fr_1fr_1fr]' : 'xl:grid-cols-3'}`}>
        {single && <FetusCodeField {...p} field="presentation" label="Ngôi thai" options={PRESENTATION_LABELS} />}
        {single && <FetusNumberField {...p} field="heartRate" label="Tim thai" suffix="lần/phút" />}
        <SharedCodeField {...p} field="placenta" />
        <SharedCodeField {...p} field="amniotic" />
        <SharedNumberField {...p} field="afiCm" label="Chỉ số ối (AFI)" suffix="cm" />
      </div>
    </>
  );
}

export function EarlyFields(p: ScanFieldsProps) {
  const nuchal = p.draft.kind === 'NUCHAL';
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {eachFetus(p, (i) => (
        <FragmentCell key={i}>
          <FetusNumberField {...p} index={i} field="crl" label="Chiều dài đầu mông (CRL)" />
          {nuchal && <FetusNumberField {...p} index={i} field="nt" label="Độ mờ da gáy (NT)" />}
          {nuchal && <FetusNumberField {...p} index={i} field="bpd" label="Đường kính lưỡng đỉnh" />}
          <FetusNumberField {...p} index={i} field="heartRate" label="Tim thai" suffix="lần/phút" />
          {nuchal && <FetusCodeField {...p} index={i} field="nasalBone" label="Xương mũi" options={NASAL_BONE_LABELS} />}
        </FragmentCell>
      ))}
      {!nuchal && <SharedNumberField {...p} field="sac" label="Đường kính túi thai" />}
      <SharedCodeField {...p} field="sacLocation" />
      {nuchal && <SharedCodeField {...p} field="placenta" />}
      <SharedCodeField {...p} field="adnexa" />
    </div>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-lg border border-slate-200 p-4">
    <h3 className="mb-2.5 text-sm font-semibold text-slate-900">{title}</h3>
    {children}
  </section>
);

export function SurveyTable(p: ScanFieldsProps) {
  const many = p.draft.fetuses.length > 1;
  return eachFetus(p, (i) => {
    const fetus = p.draft.fetuses[i]!;
    const setPart = (part: (typeof SURVEY_PARTS)[number], patch: Partial<{ status: string; note: string }>) => patchFetus(p, i, { survey: { ...fetus.survey, [part]: { ...fetus.survey[part], ...patch } } });
    return (
      <div key={i} className="flex flex-col gap-3">
        {many && <h3 className="text-sm font-semibold text-slate-900">{fetus.name}</h3>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-sm text-slate-900" aria-label={many ? `Khảo sát hình thái, ${fetus.name}` : 'Khảo sát hình thái'}>
            <thead className="bg-slate-100">
              <tr>
                <Th>Khảo sát</Th>
                <Th>Kết quả</Th>
                <Th>Ghi chú</Th>
              </tr>
            </thead>
            <tbody>
              {SURVEY_PARTS.map((part) => {
                const error = p.errors[`fetus.${i}.survey.${part}`];
                return (
                  <tr key={part} className={rowClass}>
                    <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left font-semibold">{SURVEY_LABELS[part]}</th>
                    <td className="w-52 px-3 py-1.5">
                      <label htmlFor={`${p.id}-survey-${i}-${part}`} className="sr-only">{`Kết quả ${SURVEY_LABELS[part]}`}</label>
                      <Combobox id={`${p.id}-survey-${i}-${part}`} floating disabled={p.disabled} value={fetus.survey[part].status} options={optionsOf(SURVEY_STATUS_LABELS, 'Chưa ghi')} onChange={(status) => setPart(part, { status })} />
                      {error && <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{error}</p>}
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        aria-label={`Ghi chú ${SURVEY_LABELS[part]}`}
                        maxLength={ULTRASOUND_LIST_LIMITS.note}
                        disabled={p.disabled}
                        value={fetus.survey[part].note}
                        onChange={(e) => setPart(part, { note: e.target.value })}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!p.disabled && (
          <div>
            <Button type="button" variant="secondary" className="px-3.5 py-1.5" onClick={() => patchFetus(p, i, { survey: Object.fromEntries(SURVEY_PARTS.map((part) => [part, { status: 'NORMAL', note: '' }])) as FetusDraft['survey'] })}>
              Tất cả bình thường
            </Button>
          </div>
        )}
      </div>
    );
  });
}

/** Cột phải của mẫu hình thái: số đo và các mục khác. */
export function MorphologyMeasures(p: ScanFieldsProps & { onOpenChart?: () => void }) {
  return (
    <>
      <Group title="Số đo">
        {eachFetus(p, (i) => (
          <div key={i} className="mb-3 last:mb-0">
            <div className="grid grid-cols-2 gap-3">
              <FetusNumberField {...p} index={i} field="bpd" label="Lưỡng đỉnh" />
              <FetusNumberField {...p} index={i} field="hc" label="Chu vi đầu" />
              <FetusNumberField {...p} index={i} field="ac" label="Chu vi bụng thai" />
              <FetusNumberField {...p} index={i} field="fl" label="Xương đùi" />
            </div>
            {p.m.fetuses[i]!.efwGram !== null && <p className="mt-2 text-[13px] text-slate-600">{`Cân nặng ước tính ${biometryText('EFW', p.m.fetuses[i]!.efwGram)}`}</p>}
          </div>
        ))}
        <RangeNote m={p.m} onOpenChart={p.onOpenChart} />
      </Group>
      <Group title="Khác">
        <div className="grid grid-cols-2 gap-3">
          <SharedCodeField {...p} field="placenta" />
          <SharedCodeField {...p} field="amniotic" />
          <SharedNumberField {...p} field="cervix" label="Dài cổ tử cung" />
          {eachFetus(p, (i) => (
            <FetusNumberField key={i} {...p} index={i} field="heartRate" label="Tim thai" suffix="lần/phút" />
          ))}
        </div>
      </Group>
    </>
  );
}

export function GynecologyFields(p: ScanFieldsProps) {
  const patchMass = (index: number, patch: Partial<MassDraft>) => p.onChange({ masses: p.draft.masses.map((x, i) => (i === index ? { ...x, ...patch } : x)) });
  const ovary = (side: 'rightOvary' | 'leftOvary', label: string) => (
    <InputField id={`${p.id}-${side}`} label={label} suffix="mm" disabled={p.disabled} value={p.draft[side]} error={p.errors[side]} onChange={(v) => p.onChange({ [side]: v })} />
  );
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Group title="Tử cung">
          <div className="grid grid-cols-6 gap-3">
            <SharedCodeField {...p} field="uterusPosition" className="col-span-3" />
            <SharedNumberField {...p} field="endometrium" label="Nội mạc" className="col-span-3" />
            <SharedNumberField {...p} field="uterusLength" label="Dài" className="col-span-2" />
            <SharedNumberField {...p} field="uterusWidth" label="Rộng" className="col-span-2" />
            <SharedNumberField {...p} field="uterusDepth" label="Dày" className="col-span-2" />
          </div>
        </Group>
        <Group title="Buồng trứng">
          <div className="grid grid-cols-2 gap-3">
            {ovary('rightOvary', 'Phải')}
            {ovary('leftOvary', 'Trái')}
            <SharedCodeField {...p} field="freeFluid" className="col-span-2" />
          </div>
        </Group>
      </div>
      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Khối bất thường</h3>
          {!p.disabled && p.draft.masses.length < ULTRASOUND_LIST_LIMITS.masses && (
            <Button type="button" variant="info" className="px-2.5 py-1 text-[13px]" onClick={() => p.onChange({ masses: [...p.draft.masses, { location: '', kind: '', size: '', note: '' }] })}>
              Thêm khối
            </Button>
          )}
        </div>
        {p.draft.masses.length === 0 ? (
          <p className="text-[13px] text-slate-600">Chưa ghi khối nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-sm" aria-label="Khối bất thường">
              <thead className="bg-slate-100">
                <tr>
                  <Th>Vị trí</Th>
                  <Th>Loại</Th>
                  <Th>Kích thước</Th>
                  <Th>Ghi chú</Th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {p.draft.masses.map((x, i) => (
                  <tr key={i} className={`${rowClass} align-top`}>
                    <td className="px-3 py-1.5">
                      <InputField id={`${p.id}-mass-loc-${i}`} label={<span className="sr-only">Vị trí khối {i + 1}</span>} disabled={p.disabled} maxLength={ULTRASOUND_LIST_LIMITS.note} value={x.location} onChange={(location) => patchMass(i, { location })} />
                    </td>
                    <td className="px-3 py-1.5">
                      <Field id={`${p.id}-mass-kind-${i}`} label={<span className="sr-only">Loại khối {i + 1}</span>} error={p.showErrors ? p.errors[`mass.${i}.kind`] : undefined}>
                        <Combobox id={`${p.id}-mass-kind-${i}`} floating disabled={p.disabled} value={x.kind} options={optionsOf(MASS_KIND_LABELS, 'Chọn loại')} onChange={(kind) => patchMass(i, { kind })} />
                      </Field>
                    </td>
                    <td className="px-3 py-1.5">
                      <InputField id={`${p.id}-mass-size-${i}`} label={<span className="sr-only">Kích thước khối {i + 1}</span>} suffix="mm" disabled={p.disabled} value={x.size} error={p.showErrors || x.size !== '' ? p.errors[`mass.${i}.size`] : undefined} onChange={(size) => patchMass(i, { size })} />
                    </td>
                    <td className="px-3 py-1.5">
                      <InputField id={`${p.id}-mass-note-${i}`} label={<span className="sr-only">Ghi chú khối {i + 1}</span>} disabled={p.disabled} maxLength={ULTRASOUND_LIST_LIMITS.note} value={x.note} onChange={(note) => patchMass(i, { note })} />
                    </td>
                    <td className="px-3 pb-1.5 pt-3.5 text-right">
                      {!p.disabled && (
                        <Button type="button" variant="secondary" className="px-2.5 py-1 text-[13px]" aria-label={`Gỡ khối ${i + 1}`} onClick={() => p.onChange({ masses: p.draft.masses.filter((_, j) => j !== i) })}>
                          Gỡ
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function FollicleSizes({ sizes }: { sizes: readonly number[] }) {
  if (sizes.length === 0) return null;
  const biggest = sizes.indexOf(Math.max(...sizes));
  return (
    <>
      {sizes.map((n, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <span className={i === biggest ? 'font-semibold' : ''}>{decimal(n)}</span>
        </span>
      ))}{' '}
      mm
    </>
  );
}

export function FollicleFields(p: ScanFieldsProps) {
  const { m, on } = p;
  const day = cycleDay(m.cycleStartOn, on);
  const earlier = (p.context?.follicleScans ?? []).filter((s) => m.cycleStartOn !== null && s.measurements.cycleStartOn === m.cycleStartOn && s.on <= on);
  const rows = [{ key: 'now', on, m }, ...earlier.map((s) => ({ key: s.itemId, on: s.on, m: s.measurements }))];
  const cycleError = p.showErrors && p.draft.cycleStartOn === '' ? 'Nhập ngày đầu kinh.' : p.draft.cycleStartOn !== '' && day === null ? 'Không được sau ngày siêu âm.' : undefined;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Field id={`${p.id}-cycleStartOn`} label="Ngày đầu kinh" required error={cycleError}>
          <DateInput id={`${p.id}-cycleStartOn`} disabled={p.disabled} value={p.draft.cycleStartOn} onChange={(cycleStartOn) => p.onChange({ cycleStartOn })} />
        </Field>
        <Field id={`${p.id}-cycle-day`} label="Ngày của chu kỳ">
          <output id={`${p.id}-cycle-day`} className="flex h-[41px] items-center text-[15px] font-semibold tabular-nums text-slate-900">
            {day ?? <span className="font-normal text-slate-500">Chưa tính được</span>}
          </output>
        </Field>
        <SharedNumberField {...p} field="endometrium" label="Nội mạc" />
        <SharedCodeField {...p} field="endometriumPattern" />
        <InputField id={`${p.id}-rightFollicles`} label="Nang bên phải (mm)" className="xl:col-span-2" disabled={p.disabled} value={p.draft.rightFollicles} error={p.errors.rightFollicles} onChange={(rightFollicles) => p.onChange({ rightFollicles })} />
        <InputField id={`${p.id}-leftFollicles`} label="Nang bên trái (mm)" className="xl:col-span-2" disabled={p.disabled} value={p.draft.leftFollicles} error={p.errors.leftFollicles} onChange={(leftFollicles) => p.onChange({ leftFollicles })} />
      </div>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Các lần trong chu kỳ</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm text-slate-900" aria-label="Các lần trong chu kỳ">
            <thead className="bg-slate-100">
              <tr>
                <Th>Ngày</Th>
                <Th>Ngày chu kỳ</Th>
                <Th>Buồng trứng phải</Th>
                <Th>Buồng trứng trái</Th>
                <Th>Nội mạc</Th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r, i) => (
                <tr key={r.key} className={rowClass}>
                  <td className={`px-3 py-2.5 ${i === 0 ? 'font-semibold' : ''}`}>{formatDay(r.on)}</td>
                  <td className="px-3 py-2.5">{cycleDay(r.m.cycleStartOn, r.on)}</td>
                  <td className="px-3 py-2.5"><FollicleSizes sizes={r.m.rightFollicles} /></td>
                  <td className="px-3 py-2.5"><FollicleSizes sizes={r.m.leftFollicles} /></td>
                  <td className="px-3 py-2.5">
                    {[r.m.endometrium !== null && `${decimal(r.m.endometrium)} mm`, r.m.endometriumPattern && ENDOMETRIUM_LABELS[r.m.endometriumPattern].toLocaleLowerCase('vi-VN')].filter(Boolean).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/** Enter trong ô số nhảy sang ô kế tiếp, ô cuối sang Kết luận; không để Enter ký nhầm kết quả. */
export function focusNextField(e: KeyboardEvent<HTMLElement>) {
  const target = e.target as HTMLElement;
  if (e.key !== 'Enter' || e.defaultPrevented || !(target instanceof HTMLInputElement) || target.type === 'checkbox' || target.type === 'file') return;
  e.preventDefault();
  const fields = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not(:disabled):not([type=checkbox]):not([type=file]):not([role=combobox]):not([tabindex="-1"]), textarea:not(:disabled)'));
  fields[fields.indexOf(target) + 1]?.focus();
}
