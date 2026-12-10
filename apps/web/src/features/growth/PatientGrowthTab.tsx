import { useState } from 'react';
import { ChartLineUp, ClockCounterClockwise, PencilSimple } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/EmptyState';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SectionCard } from '../../shared/ui/SectionCard';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useAuthStore } from '../auth/auth.store';
import { showBranchInfo } from '../branch/branch-visibility';
import type { GrowthBand, GrowthIndicator, GrowthTone } from '@nexamed/shared';
import { GrowthChartPanel, GrowthLegend } from './GrowthChartPanel';
import { GrowthIndicatorChips } from './GrowthIndicatorChips';
import { GrowthPrintAction } from './GrowthPrintAction';
import { usePatientGrowthQuery } from './growth.queries';
import { formatZ } from './growth-format';
import {
  BAND_INDICATORS,
  BAND_LABELS,
  GROWTH_FOOTER_NOTE,
  SEX_LABEL,
  TONE_BADGE,
  buildCards,
  buildChartPlan,
  buildTableRows,
  cardSummary,
  defaultBand,
  indicatorNames,
  itemsInBand,
} from './growth-model';

const Z_TEXT: Record<GrowthTone, string> = { normal: 'text-slate-700', warning: 'text-amber-600', danger: 'text-rose-600' };

/**
 * Tab "Tăng trưởng" của hồ sơ bệnh nhân (gói Nhi N2, docs/DECISIONS.md #333): thẻ Z-score của lần đo mới nhất, biểu đồ WHO, bảng các lần đo. Dữ liệu theo BỆNH NHÂN (chung cả công ty),
 * mỗi lần đo ghi chi nhánh nơi đo; công ty một chi nhánh thì ẩn cột Chi nhánh. Máy chủ tính Z và đường chuẩn, web chỉ hiển thị.
 */
export function PatientGrowthTab({
  patientId,
  patientName,
  patientCode,
  canEditProfile,
  onEditProfile,
  onShowHistory,
}: {
  patientId: string;
  patientName: string;
  patientCode: string;
  canEditProfile: boolean;
  onEditProfile: () => void;
  onShowHistory: () => void;
}) {
  const [useCorrected, setUseCorrected] = useState(true);
  const [chosenBand, setChosenBand] = useState<GrowthBand | null>(null);
  const [chosenIndicator, setChosenIndicator] = useState<GrowthIndicator | null>(null);
  const query = usePatientGrowthQuery(patientId, useCorrected);
  const data = query.data;
  const compareChronological = usePatientGrowthQuery(patientId, false, data !== undefined && data.correctionApplicable && useCorrected);
  const user = useAuthStore((s) => s.user);
  const multiBranch = showBranchInfo(user);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-[380px] w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (query.isError || !data) {
    return <RecordLoadError error={query.error} fallbackMessage="Không tải được dữ liệu tăng trưởng." onRetry={() => void query.refetch()} fallbackTo="/patients" fallbackLabel="Về danh sách bệnh nhân" />;
  }

  if (data.sex === null) {
    return (
      <EmptyState
        icon={ChartLineUp}
        title="Chưa tính được biểu đồ tăng trưởng"
        description="Chuẩn WHO tính riêng cho bé trai và bé gái. Hồ sơ cần ghi giới tính nam hoặc nữ."
        action={
          canEditProfile ? (
            <Button type="button" onClick={onEditProfile}>
              <PencilSimple size={16} weight="bold" aria-hidden="true" />
              Sửa thông tin hành chính
            </Button>
          ) : undefined
        }
      />
    );
  }
  if (data.items.length === 0) {
    return (
      <EmptyState
        icon={ChartLineUp}
        title="Chưa có số đo cân nặng, chiều cao hay vòng đầu"
        description="Số đo ghi ở phần sinh hiệu của mỗi lượt khám sẽ hiện ở đây."
        action={
          <Button type="button" variant="secondary" onClick={onShowHistory}>
            <ClockCounterClockwise size={16} weight="bold" aria-hidden="true" />
            Xem lịch sử khám
          </Button>
        }
      />
    );
  }

  const sex = data.sex;
  const band = chosenBand ?? defaultBand(data.items, data.ageYears);
  const bandItems = itemsInBand(data.items, band);
  const indicators = BAND_INDICATORS[band];
  const indicator = chosenIndicator && indicators.includes(chosenIndicator) ? chosenIndicator : indicators[0]!;
  const latest = bandItems[0] ?? null;
  const chronologicalLatest = latest ? (compareChronological.data?.items.find((m) => m.vitalSignId === latest.vitalSignId) ?? null) : null;
  const cards = buildCards(latest, band, chronologicalLatest);
  const plan = buildChartPlan({ indicator, band, sex, items: bandItems, corrected: useCorrected && data.correctionApplicable, dob: data.dob });
  const rows = buildTableRows(bandItems, band, data.dob);
  const showHead = band === '0-5';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedToggle
            ariaLabel="Dải tuổi"
            value={band}
            onChange={(next) => {
              setChosenBand(next);
              setChosenIndicator(null);
            }}
            items={(['0-5', '5-19'] as const).map((id) => ({ id, label: BAND_LABELS[id], count: itemsInBand(data.items, id).length }))}
          />
          <span className="text-sm text-slate-600">
            {SEX_LABEL[sex]} · chuẩn WHO {band === '0-5' ? '2006' : '2007'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
        {data.correctionApplicable && (
          <>
            <span className="text-sm text-slate-600">
              Sinh non{data.gestationalAgeWeeks !== null ? ` ${data.gestationalAgeWeeks} tuần` : ''}: chọn cách tính tuổi
            </span>
            <SegmentedToggle ariaLabel="Cách tính tuổi" value={useCorrected ? 'corrected' : 'actual'} onChange={(next) => setUseCorrected(next === 'corrected')} items={[{ id: 'corrected', label: 'Tuổi hiệu chỉnh' }, { id: 'actual', label: 'Tuổi thực' }]} />
          </>
        )}
        <GrowthPrintAction patientId={patientId} patientName={patientName} patientCode={patientCode} data={data} band={band} corrected={useCorrected && data.correctionApplicable} disabled={bandItems.length === 0} />
        </div>
      </div>

      {bandItems.length === 0 ? (
        <EmptyState icon={ChartLineUp} title={`Chưa có số đo trong dải ${BAND_LABELS[band]}`} description="Chọn dải tuổi còn lại để xem các lần đo đã có." />
      ) : (
        <>
          <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 shadow-sm ${cards.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-3'}`}>
            {cards.map((card) => (
              <div key={card.indicator} className="flex flex-col gap-1 bg-white px-4 py-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">{card.names.name}</span>
                {card.result ? (
                  <>
                    <span className={`text-xl font-semibold tabular-nums ${Z_TEXT[card.result.tone]}`}>{formatZ(card.result.z)}</span>
                    <span className="text-xs text-slate-500">{cardSummary(card, band)}</span>
                    <span>
                      <StatusBadge tone={TONE_BADGE[card.result.tone]}>{card.result.label}</StatusBadge>
                    </span>
                    {card.chronologicalZ !== null && <span className="text-xs text-slate-500">Theo tuổi thực: {formatZ(card.chronologicalZ)}</span>}
                    {card.result.implausible && <span className="text-xs text-amber-700">Số đo bất thường, nên kiểm tra lại</span>}
                  </>
                ) : (
                  <>
                    <span className="text-xl font-semibold text-slate-400">{card.notApplicable ? 'Không áp dụng' : '—'}</span>
                    <span className="text-xs text-slate-500">{card.missingReason}</span>
                  </>
                )}
              </div>
            ))}
          </div>

          <SectionCard title={plan.title} hint={plan.subtitle} bodyClassName="flex flex-col gap-3 p-4">
            <GrowthIndicatorChips indicators={indicators} band={band} value={indicator} onChange={setChosenIndicator} />
            <GrowthChartPanel plan={plan} />
            <GrowthLegend />
          </SectionCard>

          <SectionCard title="Các lần đo" hint={`${bandItems.length} lần`} bodyClassName="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                  <th className="px-4 py-2.5">Ngày đo</th>
                  <th className="px-3 py-2.5">Tuổi</th>
                  {multiBranch && <th className="px-3 py-2.5">Chi nhánh</th>}
                  <th className="px-3 py-2.5 text-right">Cân nặng (kg)</th>
                  <th className="px-3 py-2.5 text-right">{band === '0-5' ? 'Chiều dài (cm)' : 'Chiều cao (cm)'}</th>
                  {showHead && <th className="px-3 py-2.5 text-right">Vòng đầu (cm)</th>}
                  <th className="px-3 py-2.5 text-right">BMI</th>
                  {indicators.map((id) => (
                    <th key={id} className="px-3 py-2.5 text-right">
                      Z {indicatorNames(id, band).short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-2.5 text-slate-700">{row.date}</td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.age}
                      {row.ageNote && <div className="text-xs text-slate-500">{row.ageNote}</div>}
                    </td>
                    {multiBranch && <td className="px-3 py-2.5 text-slate-600">{row.branchName}</td>}
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{row.weight}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{row.length}</td>
                    {showHead && <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{row.head}</td>}
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{row.bmi}</td>
                    {indicators.map((id) => {
                      const cell = row.zs.find((z) => z.indicator === id);
                      return (
                        <td key={id} className={`px-3 py-2.5 text-right font-semibold tabular-nums ${cell?.tone ? Z_TEXT[cell.tone] : 'text-slate-400'}`}>
                          {cell?.text ?? '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </SectionCard>
        </>
      )}
      <p className="text-xs text-slate-500">{GROWTH_FOOTER_NOTE}</p>
    </div>
  );
}
