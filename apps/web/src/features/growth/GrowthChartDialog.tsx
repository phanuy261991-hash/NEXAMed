import { useEffect, useState } from 'react';
import { ChartLineUp } from '@phosphor-icons/react';
import type { GrowthBand, GrowthIndicator } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { GrowthChartPanel, GrowthLegend } from './GrowthChartPanel';
import { GrowthIndicatorChips } from './GrowthIndicatorChips';
import { GrowthPrintAction } from './GrowthPrintAction';
import { usePatientGrowthQuery } from './growth.queries';
import { BAND_INDICATORS, BAND_LABELS, GROWTH_FOOTER_NOTE, SEX_LABEL, buildChartPlan, defaultBand, itemsInBand } from './growth-model';

/**
 * Hộp "Biểu đồ tăng trưởng" mở từ khung Tăng trưởng ở màn khám (gói Nhi N2, mockup đã duyệt): chọn chỉ số + dải tuổi, biểu đồ WHO, chú giải, In. Dùng chung dữ liệu với tab ở hồ sơ bệnh nhân
 * (cùng truy vấn nên mở là có ngay). Esc/Đóng để thoát.
 */
export function GrowthChartDialog({ patientId, patientName, patientCode, onClose }: { patientId: string; patientName: string; patientCode: string; onClose: () => void }) {
  const query = usePatientGrowthQuery(patientId, true);
  const [chosenBand, setChosenBand] = useState<GrowthBand | null>(null);
  const [chosenIndicator, setChosenIndicator] = useState<GrowthIndicator | null>(null);
  const data = query.data;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const sex = data?.sex ?? null;
  const band = data ? (chosenBand ?? defaultBand(data.items, data.ageYears)) : '0-5';
  const bandItems = data ? itemsInBand(data.items, band) : [];
  const indicators = BAND_INDICATORS[band];
  const indicator = chosenIndicator && indicators.includes(chosenIndicator) ? chosenIndicator : indicators[0]!;
  const corrected = data?.correctionApplicable === true;
  const plan = data && sex ? buildChartPlan({ indicator, band, sex, items: bandItems, corrected, dob: data.dob }) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Biểu đồ tăng trưởng">
      <div className="my-4 w-full max-w-4xl rounded-lg bg-white p-5 shadow-xl">
        <ModalHeader icon={ChartLineUp} title={`Biểu đồ tăng trưởng · ${patientName}`} subtitle={sex ? `${SEX_LABEL[sex]} · chuẩn WHO ${band === '0-5' ? '2006' : '2007'}` : patientCode} onClose={onClose} />

        {query.isPending && (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tải biểu đồ">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-[340px] w-full" />
          </div>
        )}
        {query.isError && <RecordLoadError error={query.error} fallbackMessage="Không tải được dữ liệu tăng trưởng." onRetry={() => void query.refetch()} />}

        {data && !sex && <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">Hồ sơ chưa có giới tính nam hoặc nữ nên chưa tính được biểu đồ WHO.</p>}
        {data && sex && data.items.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">Chưa có số đo cân nặng, chiều cao hay vòng đầu.</p>}

        {data && sex && data.items.length > 0 && plan && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedToggle
                ariaLabel="Dải tuổi"
                value={band}
                onChange={(next) => {
                  setChosenBand(next);
                  setChosenIndicator(null);
                }}
                items={(['0-5', '5-19'] as const).map((id) => ({ id, label: BAND_LABELS[id], count: itemsInBand(data.items, id).length }))}
              />
              <GrowthIndicatorChips indicators={indicators} band={band} value={indicator} onChange={setChosenIndicator} />
            </div>
            {bandItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-600">Chưa có số đo trong dải {BAND_LABELS[band]}. Chọn dải tuổi còn lại.</p>
            ) : (
              <>
                <GrowthChartPanel plan={plan} />
                <GrowthLegend />
              </>
            )}
            <p className="text-xs text-slate-500">{GROWTH_FOOTER_NOTE} Dưới 24 tháng đo chiều dài nằm, từ 24 tháng đo chiều cao đứng.</p>
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
          {data && <GrowthPrintAction patientId={patientId} patientName={patientName} patientCode={patientCode} data={data} band={band} corrected={corrected} disabled={bandItems.length === 0} />}
          <Button type="button" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>
  );
}
