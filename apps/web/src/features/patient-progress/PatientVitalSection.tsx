import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PatientVitalSignHistoryItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatPrintDateTime } from '../../shared/format/print-date';
import { PrintButton } from '../../shared/print/PrintButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { EncounterHistoryDetailDialog } from '../encounter/EncounterHistoryDetailDialog';
import { toVietnamDateString } from '../encounter/follow-up-date';
import { PatientVitalHistoryTable } from '../patient/PatientVitalHistoryTable';
import { progressPatientLine, vitalPrintCharts } from './progress-print-model';
import { PROGRESS_RANGE_ITEMS, PROGRESS_RANGE_LABEL, type ProgressRange } from './progress-range';
import { ProgressPrintView } from './ProgressPrintView';
import { usePatientVitalTrendQuery, useRecordProgressPrintMutation } from './progress.queries';
import { VitalProgressTab } from './VitalProgressTab';

type VitalView = 'table' | 'chart';

const VIEW_ITEMS: ReadonlyArray<{ id: VitalView; label: string }> = [
  { id: 'table', label: 'Bảng' },
  { id: 'chart', label: 'Biểu đồ' },
];

/**
 * Thẻ "Sinh hiệu theo lượt khám" của hồ sơ bệnh nhân có thêm chế độ Biểu đồ (docs/DECISIONS.md #319, mockup đã duyệt 01/12/2026): nút chuyển Bảng / Biểu đồ ở đầu thẻ, mặc định mở Bảng
 * như cũ (chỉ tải dữ liệu biểu đồ khi bấm "Biểu đồ"). Biểu đồ dùng lại `VitalProgressTab` và bản in của hộp "Diễn biến" ở màn khám: sinh hiệu mọi lượt khám còn hiệu lực, mọi chi nhánh; khoảng
 * 3 tháng / 12 tháng / Tất cả chỉ lọc điểm hiển thị; "In biểu đồ" in cả sáu biểu đồ. Quyền giống màn khám (`encounter.read_clinical`); thiếu quyền thì chỉ thấy bảng, không có nút chuyển.
 */
export function PatientVitalSection({
  patientId,
  patientName,
  patientCode,
  gender,
  ageYears,
  vitalSigns,
}: {
  patientId: string;
  patientName: string;
  patientCode: string;
  gender: string | null;
  ageYears: number | null;
  vitalSigns: PatientVitalSignHistoryItem[];
}) {
  const user = useAuthStore((s) => s.user);
  const canChart = useHasPermission('encounter', 'read_clinical');
  const [view, setView] = useState<VitalView>('table');
  const [range, setRange] = useState<ProgressRange>('12m');
  const [viewingEncounter, setViewingEncounter] = useState<{ id: string; doctorName: string | null } | null>(null);
  const [printedAt, setPrintedAt] = useState<string>(() => new Date().toISOString());
  const today = useMemo(() => toVietnamDateString(new Date().toISOString()), []);

  const chartMode = canChart && view === 'chart';
  const trendQuery = usePatientVitalTrendQuery(patientId, chartMode);
  const record = useRecordProgressPrintMutation(patientId);

  const charts = useMemo(() => (trendQuery.data ? vitalPrintCharts(trendQuery.data, range, today) : []), [trendQuery.data, range, today]);
  const hasData = (trendQuery.data?.items.length ?? 0) > 0;

  function print() {
    setPrintedAt(new Date().toISOString());
    record.mutate({ kind: 'VITALS', count: Math.min(50, Math.max(1, charts.length)) });
    // Chờ React vẽ lại dòng "In lúc …" rồi mới mở hộp in.
    setTimeout(() => window.print(), 100);
  }

  const tools = canChart ? (
    <div className="flex flex-wrap items-center gap-2.5">
      {chartMode && hasData && (
        <>
          <SegmentedToggle<ProgressRange> items={PROGRESS_RANGE_ITEMS} value={range} onChange={setRange} ariaLabel="Khoảng thời gian" />
          <PrintButton documentType="REPORT" onPrint={print} disabled={charts.length === 0}>
            In biểu đồ
          </PrintButton>
        </>
      )}
      <SegmentedToggle<VitalView> items={VIEW_ITEMS} value={view} onChange={setView} ariaLabel="Cách xem sinh hiệu" />
    </div>
  ) : undefined;

  const chartView = chartMode ? (
    trendQuery.isPending ? (
      <div className="space-y-2 px-5 py-4" aria-busy="true" aria-label="Đang tải diễn biến">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    ) : trendQuery.isError ? (
      <div className="px-5 py-4">
        <ErrorBanner message={trendQuery.error instanceof ApiError ? trendQuery.error.message : 'Không tải được diễn biến. Thử lại sau.'} onRetry={() => void trendQuery.refetch()} />
      </div>
    ) : (
      <div className="px-5 pb-4 pt-3.5">
        <VitalProgressTab data={trendQuery.data} range={range} onOpenEncounter={(id, doctorName) => setViewingEncounter({ id, doctorName })} />
      </div>
    )
  ) : undefined;

  return (
    <>
      <PatientVitalHistoryTable vitalSigns={vitalSigns} tools={tools} chartView={chartView} />

      {/* Bản in vẽ ra `document.body` (như hộp "Diễn biến") để hộp in của trình duyệt lấy đủ trang. */}
      {chartMode &&
        charts.length > 0 &&
        createPortal(
          <ProgressPrintView
            title="DIỄN BIẾN SINH HIỆU"
            rangeLine={PROGRESS_RANGE_LABEL[range]}
            patientLine={progressPatientLine({ name: patientName, gender, ageYears, code: patientCode })}
            printedLine={`In lúc ${formatPrintDateTime(printedAt)} bởi ${user?.displayName ?? user?.fullName ?? '—'}`}
            charts={charts}
          />,
          document.body,
        )}

      {viewingEncounter && <EncounterHistoryDetailDialog encounterId={viewingEncounter.id} doctorName={viewingEncounter.doctorName} onClose={() => setViewingEncounter(null)} />}
    </>
  );
}
