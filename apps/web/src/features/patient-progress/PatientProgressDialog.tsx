import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChartLineUp, LockSimple } from '@phosphor-icons/react';
import { ApiError } from '../../shared/api/client';
import { formatPrintDateTime } from '../../shared/format/print-date';
import { PrintButton } from '../../shared/print/PrintButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useAuthStore } from '../auth/auth.store';
import { EncounterHistoryDetailDialog } from '../encounter/EncounterHistoryDetailDialog';
import { toVietnamDateString } from '../encounter/follow-up-date';
import { ParaclinicalResultViewDialog } from '../paraclinical-result/ParaclinicalResultViewDialog';
import { usePatientIndicatorsQuery } from '../paraclinical-result/patient-paraclinical.queries';
import { indicatorKeyOf, PatientIndicatorTrend } from '../patient/PatientIndicatorTrend';
import { labPrintCharts, vitalPrintCharts } from './progress-print-model';
import { PROGRESS_RANGE_ITEMS, PROGRESS_RANGE_LABEL, type ProgressRange } from './progress-range';
import { ProgressPrintView } from './ProgressPrintView';
import { usePatientIndicatorTrendsQueries, usePatientVitalTrendQuery, useRecordProgressPrintMutation } from './progress.queries';
import { VitalProgressTab } from './VitalProgressTab';
import { VITAL_METRICS, summarizeVitalMetric } from './vital-trend-model';

export type ProgressTab = 'lab' | 'vitals';

const GENDER_TEXT: Record<string, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };

function LockedNotice({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-12 text-center text-slate-500">
      <LockSimple size={26} weight="light" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-700">{text}</p>
      <p className="text-xs">Nhờ quản trị viên cấp quyền.</p>
    </div>
  );
}

/**
 * Hộp "Diễn biến" ở màn khám (docs/DECISIONS.md #317, mockup đã duyệt 01/12/2026): bác sĩ đang khám xem diễn biến chỉ số xét nghiệm và sinh hiệu của bệnh nhân (mọi lượt khám, mọi chi nhánh) rồi in biểu đồ.
 * Hai tab; mặc định 12 tháng gần nhất, đổi 3 tháng / 12 tháng / Tất cả (chỉ lọc điểm hiển thị). Tab xét nghiệm có ô tích để chọn chỉ số in chung (mặc định chỉ số nhiều lần đo nhất); tab sinh hiệu in cả sáu biểu đồ.
 * Bấm điểm/nút mắt mở kết quả hoặc lượt khám đó đè lên hộp. Tab thiếu quyền hiện thông báo thay vì dữ liệu. Nhận dữ liệu bệnh nhân qua props, dùng được ở màn khác.
 */
export function PatientProgressDialog({
  patientId,
  patientName,
  patientCode,
  gender,
  ageYears,
  initialTab,
  canSeeLab,
  canSeeVitals,
  onClose,
}: {
  patientId: string;
  patientName: string;
  patientCode: string;
  gender: string | null;
  ageYears: number | null;
  initialTab: ProgressTab;
  /** Xem kết quả xét nghiệm (quyền Nhập hoặc Duyệt kết quả xét nghiệm). */
  canSeeLab: boolean;
  /** Xem dữ liệu lâm sàng (sinh hiệu). */
  canSeeVitals: boolean;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<ProgressTab>(initialTab);
  const [range, setRange] = useState<ProgressRange>('12m');
  // Chỉ số đã tích để in; `null` = chưa chọn gì → mặc định chỉ số nhiều lần đo nhất (cùng cách chọn mặc định của biểu đồ).
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [viewingItem, setViewingItem] = useState<string | null>(null);
  const [viewingEncounter, setViewingEncounter] = useState<{ id: string; doctorName: string | null } | null>(null);
  const [printedAt, setPrintedAt] = useState<string>(() => new Date().toISOString());
  const today = useMemo(() => toVietnamDateString(new Date().toISOString()), []);

  const indicatorsQuery = usePatientIndicatorsQuery(patientId, canSeeLab);
  const vitalsQuery = usePatientVitalTrendQuery(patientId, canSeeVitals);
  const record = useRecordProgressPrintMutation(patientId);

  const indicators = useMemo(() => indicatorsQuery.data?.items ?? [], [indicatorsQuery.data]);
  const defaultKey = useMemo(() => {
    const best = indicators.reduce<(typeof indicators)[number] | null>((acc, i) => (acc === null || i.measureCount > acc.measureCount ? i : acc), null);
    return best ? indicatorKeyOf(best) : null;
  }, [indicators]);
  const selectedKeys = useMemo<ReadonlySet<string>>(() => picked ?? new Set(defaultKey ? [defaultKey] : []), [picked, defaultKey]);
  const toPrint = indicators.filter((i) => selectedKeys.has(indicatorKeyOf(i)));
  const trends = usePatientIndicatorTrendsQueries(patientId, tab === 'lab' ? toPrint : []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !viewingItem && !viewingEncounter) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, viewingItem, viewingEncounter]);

  const vitalCount = vitalsQuery.data ? VITAL_METRICS.filter((m) => summarizeVitalMetric(m.key, vitalsQuery.data!.items, vitalsQuery.data!.ranges).count > 0).length : undefined;

  const labCharts = useMemo(() => labPrintCharts(trends.map((t) => t.data), range, today), [trends, range, today]);
  const vitalCharts = useMemo(() => (vitalsQuery.data ? vitalPrintCharts(vitalsQuery.data, range, today) : []), [vitalsQuery.data, range, today]);
  const charts = tab === 'lab' ? labCharts : vitalCharts;
  const loadingPrint = tab === 'lab' ? trends.some((t) => t.isPending) : vitalsQuery.isPending;
  const printTitle = tab === 'lab' ? 'DIỄN BIẾN CHỈ SỐ XÉT NGHIỆM' : 'DIỄN BIẾN SINH HIỆU';
  const patientLine = `${patientName} · ${gender ? (GENDER_TEXT[gender] ?? '') : ''}${ageYears !== null ? ` · ${ageYears} tuổi` : ''} · Mã BN: ${patientCode}`.replace(/ · +·/g, ' ·');

  function print() {
    setPrintedAt(new Date().toISOString());
    record.mutate({ kind: tab === 'lab' ? 'LAB' : 'VITALS', count: Math.min(50, Math.max(1, charts.length)) });
    // Chờ React vẽ lại dòng "In lúc …" rồi mới mở hộp in.
    setTimeout(() => window.print(), 100);
  }

  const printLabel = tab === 'lab' ? `In biểu đồ (${toPrint.length})` : 'In biểu đồ';
  const lockedTab = tab === 'lab' ? !canSeeLab : !canSeeVitals;

  const tabButton = (id: ProgressTab, label: string, count: number | undefined) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-semibold transition-colors ${tab === id ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
    >
      {label}
      {count !== undefined && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tab === id ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-700'}`}>{count}</span>}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Diễn biến của bệnh nhân">
      <div className="my-4 w-full max-w-6xl rounded-lg bg-white p-5 shadow-xl">
        <ModalHeader icon={ChartLineUp} title={`Diễn biến · ${patientName}`} subtitle={[patientCode, gender ? GENDER_TEXT[gender] : null, ageYears !== null ? `${ageYears} tuổi` : null].filter(Boolean).join(' · ')} onClose={onClose} />

        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-b border-slate-200">
          <div className="flex gap-1" role="tablist">
            {tabButton('lab', 'Chỉ số xét nghiệm', canSeeLab ? indicatorsQuery.data?.items.length : undefined)}
            {tabButton('vitals', 'Sinh hiệu', canSeeVitals ? vitalCount : undefined)}
          </div>
          <div className="flex items-center gap-2 pb-1.5">
            <SegmentedToggle<ProgressRange> items={PROGRESS_RANGE_ITEMS} value={range} onChange={setRange} ariaLabel="Khoảng thời gian" />
            <PrintButton documentType="REPORT" onPrint={print} disabled={lockedTab || loadingPrint || charts.length === 0}>
              {printLabel}
            </PrintButton>
          </div>
        </div>

        {tab === 'lab' &&
          (!canSeeLab ? (
            <LockedNotice text="Tài khoản của bạn không có quyền xem kết quả xét nghiệm." />
          ) : indicatorsQuery.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Đang tải diễn biến">
              <Skeleton className="h-8 w-1/2" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : indicatorsQuery.isError ? (
            <ErrorBanner message={indicatorsQuery.error instanceof ApiError ? indicatorsQuery.error.message : 'Không tải được diễn biến. Thử lại sau.'} onRetry={() => void indicatorsQuery.refetch()} />
          ) : (
            <PatientIndicatorTrend
              patientId={patientId}
              indicators={indicators}
              onOpenResult={setViewingItem}
              range={range}
              selection={{
                selectedKeys,
                onToggle: (key) =>
                  setPicked((prev) => {
                    const next = new Set(prev ?? selectedKeys);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  }),
              }}
            />
          ))}

        {tab === 'vitals' &&
          (!canSeeVitals ? (
            <LockedNotice text="Tài khoản của bạn không có quyền xem dữ liệu lâm sàng (sinh hiệu)." />
          ) : vitalsQuery.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Đang tải diễn biến">
              <Skeleton className="h-8 w-1/2" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : vitalsQuery.isError ? (
            <ErrorBanner message={vitalsQuery.error instanceof ApiError ? vitalsQuery.error.message : 'Không tải được diễn biến. Thử lại sau.'} onRetry={() => void vitalsQuery.refetch()} />
          ) : (
            <VitalProgressTab data={vitalsQuery.data} range={range} onOpenEncounter={(id, doctorName) => setViewingEncounter({ id, doctorName })} />
          ))}
      </div>

      {/* Bản in vẽ ra `document.body` (không nằm trong lớp phủ cuộn của hộp thoại) để hộp in của trình duyệt lấy đủ trang. */}
      {!lockedTab &&
        charts.length > 0 &&
        createPortal(
          <ProgressPrintView
            title={printTitle}
            rangeLine={PROGRESS_RANGE_LABEL[range]}
            patientLine={patientLine}
            printedLine={`In lúc ${formatPrintDateTime(printedAt)} bởi ${user?.displayName ?? user?.fullName ?? '—'}`}
            charts={charts}
          />,
          document.body,
        )}

      {viewingItem && <ParaclinicalResultViewDialog group="lab" itemId={viewingItem} patientId={patientId} onClose={() => setViewingItem(null)} />}
      {viewingEncounter && <EncounterHistoryDetailDialog encounterId={viewingEncounter.id} doctorName={viewingEncounter.doctorName} onClose={() => setViewingEncounter(null)} />}
    </div>
  );
}
