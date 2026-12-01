import { useMemo, useState } from 'react';
import { Eye, Heartbeat } from '@phosphor-icons/react';
import type { PatientVitalTrendResponse } from '@nexamed/shared';
import { EmptyState } from '../../shared/ui/EmptyState';
import { FlagArrow } from '../../shared/ui/FlagArrow';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TrendChart } from '../../shared/ui/TrendChart';
import { classifyBmi } from '../encounter/clinical-display';
import { formatDateStringVi, toVietnamDateString } from '../encounter/follow-up-date';
import { inProgressRange, PROGRESS_RANGE_LABEL, type ProgressRange } from './progress-range';
import { buildVitalChart, formatVitalValue, summarizeVitalMetric, vitalSamples, VITAL_METRICS, type VitalFlag, type VitalMetricKey, type VitalSample } from './vital-trend-model';

const FLAG_TEXT_CLASS: Record<VitalFlag, string> = { HIGH: 'text-rose-600', LOW: 'text-amber-600', NORMAL: 'text-slate-900' };

/** Ô "Đánh giá": Cao/Thấp/Bình thường theo dải; BMI dùng phân loại tên gọi đang hiện ở dải sinh hiệu đầu màn khám. Không có dải (trẻ em, cân nặng) thì gạch ngang. */
export function VitalFlagCell({ metric, sample, flag }: { metric: VitalMetricKey; sample: VitalSample; flag: VitalFlag | null }) {
  if (flag === null) return <span className="text-slate-400">—</span>;
  if (metric === 'bmi') {
    const c = classifyBmi(sample.value);
    return <StatusBadge tone={c.tier === 'danger' ? 'danger' : c.tier === 'caution' ? 'warning' : 'success'}>{c.label}</StatusBadge>;
  }
  if (flag === 'HIGH') return <StatusBadge tone="danger">Cao <FlagArrow direction="up" /></StatusBadge>;
  if (flag === 'LOW') return <StatusBadge tone="warning">Thấp <FlagArrow direction="down" /></StatusBadge>;
  return <StatusBadge tone="success">Bình thường</StatusBadge>;
}

/**
 * Tab "Sinh hiệu" của hộp "Diễn biến" (docs/DECISIONS.md #317, mockup đã duyệt 01/12/2026): bên trái sáu đại lượng (mạch, huyết áp, nhiệt độ, SpO2, cân nặng, BMI) kèm lần đo gần nhất, bên phải biểu đồ qua các lượt khám
 * và bảng từng lần đo. Huyết áp vẽ hai đường (tâm thu, tâm trương). `range` chỉ lọc điểm hiển thị; dải bình thường do máy chủ trả (`ranges`, `null` với trẻ em → không đánh giá). Nhận dữ liệu qua props.
 */
export function VitalProgressTab({
  data,
  range,
  onOpenEncounter,
}: {
  data: PatientVitalTrendResponse;
  range: ProgressRange;
  /** Mở lượt khám có sinh hiệu đó (xem lịch sử). */
  onOpenEncounter: (encounterId: string, doctorName: string | null) => void;
}) {
  const today = useMemo(() => toVietnamDateString(new Date().toISOString()), []);
  const summaries = useMemo(() => VITAL_METRICS.map((m) => ({ def: m, ...summarizeVitalMetric(m.key, data.items, data.ranges) })), [data]);
  const [chosen, setChosen] = useState<VitalMetricKey | null>(null);
  const defaultKey = summaries.some((s) => s.def.key === 'bp' && s.count > 0) ? 'bp' : (summaries.reduce((best, s) => (s.count > best.count ? s : best), summaries[0]!).def.key);
  const selectedKey: VitalMetricKey = chosen ?? defaultKey;
  const selected = summaries.find((s) => s.def.key === selectedKey)!;

  const visible = useMemo(() => vitalSamples(selectedKey, data.items).filter((s) => inProgressRange(s.date, range, today)), [selectedKey, data.items, range, today]);
  const chart = useMemo(() => buildVitalChart(selectedKey, visible, data.ranges), [selectedKey, visible, data.ranges]);
  const bySampleId = useMemo(() => new Map(visible.map((s) => [s.id, s])), [visible]);

  if (summaries.every((s) => s.count === 0)) {
    return <EmptyState icon={Heartbeat} title="Chưa có sinh hiệu nào để theo dõi diễn biến" description="Sinh hiệu đo ở các lượt khám của bệnh nhân sẽ hiện ở đây." />;
  }

  const def = selected.def;
  const isBp = selectedKey === 'bp';
  const gridCols = isBp ? '96px 90px 90px 120px minmax(120px,1fr) 56px' : '96px 100px 130px minmax(120px,1fr) 56px';
  const heads = isBp ? ['Ngày khám', 'Tâm thu', 'Tâm trương', 'Đánh giá', 'Bác sĩ', ''] : ['Ngày khám', 'Giá trị', 'Đánh giá', 'Bác sĩ', ''];
  const bandText =
    selectedKey === 'bp' && data.ranges
      ? `Bình thường: tâm thu ${data.ranges.bpSystolic.low} – ${data.ranges.bpSystolic.high}, tâm trương ${data.ranges.bpDiastolic.low} – ${data.ranges.bpDiastolic.high}`
      : chart.low !== null || chart.high !== null
        ? `Bình thường ${chart.low !== null ? String(chart.low).replace('.', ',') : '…'} – ${chart.high !== null ? String(chart.high).replace('.', ',') : '…'}${chart.high === null ? ' trở lên' : ''}`
        : null;

  return (
    <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {summaries.map((s) => {
          const active = s.def.key === selectedKey;
          return (
            <button
              key={s.def.key}
              type="button"
              aria-pressed={active}
              onClick={() => setChosen(s.def.key)}
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 border-b border-l-[3px] border-b-slate-100 px-3 py-2 text-left ${active ? 'border-l-brand-teal bg-blue-50' : 'border-l-transparent hover:bg-slate-50'}`}
            >
              <span className="text-[13.5px] font-semibold text-slate-900">{s.def.label}</span>
              <span className={`text-right text-[13.5px] font-semibold tabular-nums ${s.flag ? FLAG_TEXT_CLASS[s.flag] : 'text-slate-900'}`}>
                {s.latest ? formatVitalValue(s.def.key, s.latest) : '—'} {s.latest && <span className="text-[11.5px] font-medium text-slate-500">{s.def.unit}</span>}
              </span>
              <span className="col-span-2 text-xs font-medium text-slate-500">
                {s.count === 0 ? 'Chưa có lần đo' : `${s.count} lần đo · gần nhất ${formatDateStringVi(s.latest!.date)}`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-200 px-4 py-3">
          <h3 className="text-[15px] font-semibold text-slate-900">
            {def.label} <span className="font-medium text-slate-500">({def.unit})</span>
          </h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-500">
            {bandText ? (
              <span className="flex items-center gap-1.5">
                <i className="inline-block h-2 w-3 rounded-sm border border-emerald-500 bg-emerald-500/20" />
                {bandText}
              </span>
            ) : (
              <span>{data.ranges === null ? 'Chưa đánh giá Cao/Thấp cho bệnh nhân dưới 13 tuổi' : 'Không có dải bình thường'}</span>
            )}
            {isBp && (
              <>
                <span className="flex items-center gap-1.5">
                  <i className="inline-block h-2 w-3 rounded-sm bg-brand-teal" />
                  Tâm thu
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="inline-block h-2 w-3 rounded-sm bg-blue-600" />
                  Tâm trương
                </span>
              </>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            <p className="font-semibold text-slate-700">{selected.count === 0 ? `Chưa có lần đo ${def.label.toLowerCase()} nào.` : `Không có lần đo nào trong ${PROGRESS_RANGE_LABEL[range].toLowerCase()}.`}</p>
            {selected.count > 0 && <p className="mt-1">Chọn “12 tháng” hoặc “Tất cả” để xem các lần đo cũ hơn.</p>}
          </div>
        ) : (
          <>
            {visible.length === 1 && (
              <p className="border-b border-slate-100 px-4 py-2.5 text-[13.5px] text-slate-600">
                Mới có 1 lần đo: <b className="font-semibold text-slate-900">{formatVitalValue(selectedKey, visible[0]!)} {def.unit}</b> ngày {formatDateStringVi(visible[0]!.date)}. Cần ít nhất 2 lần đo để vẽ diễn biến.
              </p>
            )}
            <div className="px-2 pt-2">
              <TrendChart
                points={chart.points}
                low={chart.low}
                high={chart.high}
                second={chart.second}
                onSelect={(id) => {
                  const s = bySampleId.get(id);
                  if (s) onOpenEncounter(s.encounterId, s.doctorName);
                }}
                ariaLabel={`Biểu đồ diễn biến ${def.label} qua ${visible.length} lần đo`}
              />
            </div>
            <div className="scroll-hover max-h-[260px] overflow-auto border-t border-slate-200">
              <div role="table" aria-label={`Các lần đo ${def.label}`} style={{ minWidth: 560 }}>
                <div role="row" className="sticky top-0 z-10 grid items-center gap-x-2 border-b-2 border-blue-600 bg-slate-100 px-3.5 text-xs font-semibold uppercase tracking-wide text-slate-800" style={{ gridTemplateColumns: gridCols, minHeight: 36 }}>
                  {heads.map((h, i) => (
                    <div key={i} role="columnheader" className={i === 0 || h === 'Bác sĩ' ? 'text-left' : 'text-center'}>
                      {h}
                    </div>
                  ))}
                </div>
                {chart.rows.map(({ sample, flag, flagMain, flag2 }) => (
                  <div key={sample.id} role="row" className="grid items-center gap-x-2 border-b border-slate-100 px-3.5 text-sm hover:bg-slate-50" style={{ gridTemplateColumns: gridCols, minHeight: 42 }}>
                    <div className="font-semibold tabular-nums text-brand-teal">{formatDateStringVi(sample.date)}</div>
                    {isBp ? (
                      <>
                        <div className={`text-center font-semibold tabular-nums ${flagMain === 'HIGH' || flagMain === 'LOW' ? 'text-rose-600' : 'text-slate-900'}`}>{sample.value}</div>
                        <div className={`text-center font-semibold tabular-nums ${flag2 === 'HIGH' || flag2 === 'LOW' ? 'text-rose-600' : 'text-slate-900'}`}>{sample.value2}</div>
                      </>
                    ) : (
                      <div className={`text-center font-semibold tabular-nums ${flag ? FLAG_TEXT_CLASS[flag] : 'text-slate-900'}`}>
                        {formatVitalValue(selectedKey, sample)} <span className="font-medium text-slate-500">{def.unit}</span>
                      </div>
                    )}
                    <div className="text-center">
                      <VitalFlagCell metric={selectedKey} sample={sample} flag={flag} />
                    </div>
                    <div className="min-w-0 truncate text-slate-700" title={sample.doctorName ?? undefined}>
                      {sample.doctorName ?? '—'}
                    </div>
                    <div className="flex justify-center">
                      <RowActionButton icon={Eye} label="Xem lượt khám" tone="primary" onClick={() => onOpenEncounter(sample.encounterId, sample.doctorName)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
