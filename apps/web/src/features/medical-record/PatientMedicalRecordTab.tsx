import { useMemo, useState, type ReactNode } from 'react';
import { CheckCircle, IdentificationCard, Printer } from '@phosphor-icons/react';
import type { CareEpisode, PatientDetail, PatientEncounterHistoryItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatDateTimeVn } from '../../shared/format/time';
import { useResolvedPrintTemplate } from '../../shared/print/print-template.queries';
import { useHasPermission } from '../auth/usePermission';
import { useCareEpisodesQuery } from '../care-episode/care-episode.queries';
import { formatDateStringVi } from '../encounter/follow-up-date';
import { useConsultationDetailQuery, usePatientEncounterHistoryQuery } from '../encounter/encounter.queries';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { MedicalRecordExportDialog } from '../patient/MedicalRecordExportDialog';
import { GENDER_LABEL, computeAgeLabel } from '../patient/patient-form.utils';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { useChildHistory } from './child-history';
import { useObgynRecord } from './obgyn-record';
import { EpisodeTimeline } from './EpisodeTimeline';
import { MedicalRecordFieldsView } from './MedicalRecordFieldsView';
import { MedicalRecordSheet } from './MedicalRecordSheet';
import { buildFieldGroups, buildMedicalRecordView, bundleSummary, type RecordPatientInfo } from './medical-record-model';
import { useMedicalRecordParaclinicalQuery } from './medical-record.queries';

/** Cách xếp cột lượt khám; chỉ có khi người bệnh có hồ sơ dài hạn (#359). */
type TimelineMode = 'time' | 'episode';
const TIMELINE_MODES = [
  { id: 'time', label: 'Theo thời gian' },
  { id: 'episode', label: 'Theo hồ sơ' },
] as const;

type ViewMode = 'form' | 'fields';
const VIEW_MODES = [
  { id: 'form', label: 'Theo mẫu Bộ Y tế' },
  { id: 'fields', label: 'Theo trường dữ liệu' },
] as const;

function codeNameMap(items: { code: string; name: string }[] | undefined): Record<string, string> {
  return Object.fromEntries((items ?? []).map((i) => [i.code, i.name]));
}

/** Giải mã tên (dân tộc, quốc tịch, nghề nghiệp, tỉnh/phường) của bệnh nhân thành các ô chữ của mục I — cùng cách `PatientAdministrativeInfoCard` đang làm. */
function useRecordPatientInfo(patient: PatientDetail): RecordPatientInfo {
  const provinces = useProvincesQuery();
  const wards = useAllWardsQuery();
  const ethnicity = useReferenceCatalogQuery('ETHNICITY');
  const nationality = useReferenceCatalogQuery('NATIONALITY');
  const occupation = useReferenceCatalogQuery('OCCUPATION');
  return useMemo(() => {
    const provinceName = codeNameMap(provinces.data?.items);
    const wardName = codeNameMap(wards.data?.items);
    const ethnicityName = codeNameMap(ethnicity.data?.items);
    const nationalityName = codeNameMap(nationality.data?.items);
    const occupationName = codeNameMap(occupation.data?.items);
    const a = patient.address;
    const address = [a?.street, a?.neighborhood, a?.ward ? (wardName[a.ward] ?? a.ward) : '', a?.province ? (provinceName[a.province] ?? a.province) : ''].filter(Boolean).join(', ');
    const relativeBits = [patient.relativeFullName, patient.relativeRelationship ? `(${patient.relativeRelationship})` : '', patient.relativePhone ? `— ${patient.relativePhone}` : ''].filter(Boolean);
    return {
      patientCode: patient.patientCode,
      fullName: patient.fullName,
      dob: formatDateStringVi(patient.dob),
      age: computeAgeLabel(patient.dob),
      gender: GENDER_LABEL[patient.gender] ?? patient.gender,
      occupation: patient.occupation ? (occupationName[patient.occupation] ?? patient.occupation) : '',
      ethnicity: patient.ethnicity ? (ethnicityName[patient.ethnicity] ?? patient.ethnicity) : '',
      nationality: patient.nationality ? (nationalityName[patient.nationality] ?? patient.nationality) : '',
      nationalId: patient.nationalId ?? '',
      phone: patient.phone,
      address,
      relative: relativeBits.join(' '),
    };
  }, [patient, provinces.data, wards.data, ethnicity.data, nationality.data, occupation.data]);
}

/** Khung cột trái: tiêu đề, số lượt, nút chuyển cách xếp. Có hồ sơ dài hạn thì rộng hơn và cuộn riêng để danh sách dài không đẩy phiếu ra khỏi màn hình. */
function VisitsPanel({ total, mode, onModeChange, hasEpisodes, episodesError, onRetryEpisodes, children }: {
  total: number;
  mode: TimelineMode;
  onModeChange: (mode: TimelineMode) => void;
  hasEpisodes: boolean;
  episodesError: boolean;
  onRetryEpisodes: () => void;
  children: ReactNode;
}) {
  return (
    <aside
      className={`w-full shrink-0 overflow-hidden rounded-[10px] border border-slate-200 bg-white ${hasEpisodes ? 'flex flex-col lg:sticky lg:top-0 lg:max-h-[calc(100vh-120px)] lg:w-[340px]' : 'lg:w-[290px]'}`}
      aria-label="Các lần khám"
    >
      <div className={`flex-none px-3.5 py-2.5 ${hasEpisodes && mode === 'episode' ? '' : 'border-b border-slate-100'}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">Các lần khám</h2>
          <span className="text-xs tabular-nums text-slate-500">{total} lượt</span>
        </div>
        {hasEpisodes && total > 0 && (
          <div className="mt-2">
            <SegmentedToggle items={TIMELINE_MODES} value={mode} onChange={onModeChange} ariaLabel="Cách xếp lượt khám" />
          </div>
        )}
        {episodesError && (
          <div className="mt-2">
            <ErrorBanner message="Không tải được hồ sơ thai kỳ." onRetry={onRetryEpisodes} />
          </div>
        )}
      </div>
      <div className={hasEpisodes ? 'min-h-0 flex-1 overflow-y-auto' : ''}>{children}</div>
    </aside>
  );
}

/** Các lần khám đã hoàn tất, mới nhất trước. Màn rộng xếp dọc; dưới `lg` thu thành dải ngang cuộn được phía trên phiếu (đúng mockup đã chốt). */
function EncounterTimeline({
  items,
  episodes,
  selectedId,
  onSelect,
  hasMore,
  loadingMore,
  onLoadMore,
  visitTypeName,
}: {
  /** Tên Loại tiếp nhận theo mã ("Khám mới"/"Tái khám"…); `null` khi chưa có danh mục hoặc lượt chưa chọn loại. */
  visitTypeName: (code: string | null) => string | null;
  items: PatientEncounterHistoryItem[];
  episodes: readonly CareEpisode[];
  selectedId: string;
  onSelect: (item: PatientEncounterHistoryItem) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  return (
    <>
      <ul className="flex overflow-x-auto lg:block lg:overflow-visible">
        {items.map((it) => {
          const selected = it.encounterId === selectedId;
          const episode = it.careEpisodeId === null ? undefined : episodes.find((e) => e.id === it.careEpisodeId);
          return (
            <li key={it.encounterId} className="min-w-[236px] border-r border-slate-100 lg:min-w-0 lg:border-b lg:border-r-0">
              <button
                type="button"
                onClick={() => onSelect(it)}
                aria-current={selected ? 'true' : undefined}
                className={`flex w-full flex-col gap-0.5 border-l-[3px] px-3 py-2.5 text-left ${selected ? 'border-brand-teal bg-brand-teal-tint' : 'border-transparent bg-white hover:bg-slate-50'}`}
              >
                <span className="flex items-center justify-between gap-1.5">
                  <span className="text-[13.5px] font-semibold tabular-nums text-slate-900">{formatDateTimeVn(it.checkedInAt).slice(0, 10)}</span>
                  <StatusBadge tone="info">{visitTypeName(it.receptionTypeCode) ?? 'Đã ký'}</StatusBadge>
                </span>
                <span className="text-[11.5px] tabular-nums text-slate-600">Phiếu {it.encounterNo} · Số LT {it.archiveNo ?? '—'}</span>
                <span className="flex min-w-0 items-baseline gap-1.5">
                  {it.clinical?.primaryDiagnosisCode && <span className="shrink-0 text-[11px] font-semibold tabular-nums text-blue-700">{it.clinical.primaryDiagnosisCode}</span>}
                  <span className="truncate text-[12.5px] text-slate-900" title={it.clinical?.primaryDiagnosisName ?? undefined}>{it.clinical?.primaryDiagnosisName ?? 'Chưa có chẩn đoán'}</span>
                </span>
                <span className="truncate text-[11.5px] text-slate-500" title={[it.doctorName, it.branchName].filter(Boolean).join(' · ') || undefined}>{[it.doctorName, it.branchName].filter(Boolean).join(' · ') || '—'}</span>
                {episode && <span className="mt-1 max-w-full self-start truncate rounded-full border border-brand-teal bg-brand-teal-tint px-2.5 py-0.5 text-xs font-semibold text-brand-teal-active">{episode.title}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <div className="border-t border-slate-100 p-2.5">
          <Button type="button" variant="secondary" className="w-full" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore ? 'Đang tải…' : 'Tải thêm lượt khám'}
          </Button>
        </div>
      )}
    </>
  );
}

/** Phiếu của MỘT lượt khám: tải chi tiết + kết quả cận lâm sàng, dựng `MedicalRecordView`, rồi chọn cách xem. */
function MedicalRecordPane({ item, patient, showBranch, visitTypeLabel }: { item: PatientEncounterHistoryItem; patient: PatientDetail; showBranch: boolean; visitTypeLabel: string | null }) {
  const [mode, setMode] = useState<ViewMode>('form');
  // "In bộ hồ sơ" / "Xuất PDF" một lượt khám (#269): cùng quyền với "Xuất toàn bộ bệnh án"; người không có quyền không thấy nút.
  const canExport = useHasPermission('patient', 'export_medical_record');
  const [exportMode, setExportMode] = useState<'print' | 'download' | null>(null);
  const detailQuery = useConsultationDetailQuery(item.encounterId);
  const clsQuery = useMedicalRecordParaclinicalQuery(item.encounterId);
  const patientInfo = useRecordPatientInfo(patient);
  const childHistory = useChildHistory(patient, item.checkedInAt);
  const obgyn = useObgynRecord(patient, item.encounterId, detailQuery.data?.encounter.specialty);
  // Bản mẫu in Bệnh án quyết định bộ hồ sơ có kèm phiếu kết quả/đơn thuốc không (#272); chưa nạp xong thì kèm hết (như mặc định).
  const recordBundle = useResolvedPrintTemplate('MEDICAL_RECORD')?.config.recordBundle;

  const view = useMemo(
    () => (detailQuery.data ? buildMedicalRecordView({ item, detail: detailQuery.data, paraclinical: clsQuery.data?.results ?? [], declined: clsQuery.data?.declined ?? [], patient: patientInfo, showBranch, visitTypeLabel }) : null),
    [item, detailQuery.data, clsQuery.data, patientInfo, showBranch, visitTypeLabel],
  );
  const fieldGroups = useMemo(() => (view ? buildFieldGroups(view, item.doctorName) : []), [view, item.doctorName]);

  if (detailQuery.isPending) {
    return (
      <div className="min-w-0 flex-1 rounded-[10px] border border-slate-300 bg-white p-5" aria-busy="true" aria-label="Đang tải hồ sơ bệnh án">
        <Skeleton className="mb-4 h-6 w-64" />
        <Skeleton className="mb-3 h-24 w-full" />
        <Skeleton className="mb-3 h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (detailQuery.isError || view === null) {
    return (
      <div className="min-w-0 flex-1">
        <RecordLoadError error={detailQuery.error} fallbackMessage="Không tải được hồ sơ bệnh án của lượt khám này." onRetry={() => void detailQuery.refetch()} />
      </div>
    );
  }

  const paraclinicalState = clsQuery.isPending ? ({ state: 'loading' } as const) : clsQuery.isError ? ({ state: 'error' } as const) : ({ state: 'ready' } as const);

  return (
    <div className="min-w-0 flex-1 overflow-hidden rounded-[10px] border border-slate-300 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-[18px] py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-wide text-slate-900">BỆNH ÁN NGOẠI TRÚ</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] tabular-nums text-slate-600">
            <span>
              Hồ sơ {view.patientCode} · Phiếu {view.encounterNo} · Khám ngày {view.visitDate}
            </span>
            {view.visitTypeLabel && <StatusBadge tone="info">{view.visitTypeLabel}</StatusBadge>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle items={VIEW_MODES} value={mode} onChange={setMode} ariaLabel="Chế độ xem hồ sơ bệnh án" />
          {canExport && (
            <>
              <Button type="button" onClick={() => setExportMode('print')}>
                <Printer size={15} weight="bold" aria-hidden="true" className="mr-1.5" />
                In bộ hồ sơ
              </Button>
              <Button type="button" variant="secondary" onClick={() => setExportMode('download')}>
                Xuất PDF
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1.5 border-b border-slate-200 bg-slate-50 px-[18px] py-2.5 text-[12.5px] text-slate-600">
        {view.signedAt && (
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle size={14} weight="fill" className="text-emerald-600" aria-hidden="true" />
            Đã ký {formatDateTimeVn(view.signedAt)}
            {item.doctorName ? ` · ${item.doctorName}` : ''}
          </span>
        )}
        {view.amendNote && <span className="text-amber-800">{view.amendNote}</span>}
      </div>

      {mode === 'form' ? (
        <MedicalRecordSheet view={view} patientId={patient.id} childHistory={childHistory} obgyn={obgyn} paraclinical={paraclinicalState} onRetryParaclinical={() => void clsQuery.refetch()} />
      ) : (
        <MedicalRecordFieldsView groups={fieldGroups} />
      )}

      <div className="flex justify-end border-t border-slate-300 px-[18px] py-3">
        <div className="min-w-[190px] text-center">
          <div className="text-xs text-slate-500">Bác sĩ khám bệnh</div>
          <div className="mt-5 text-[13.5px] font-semibold text-slate-900">{item.doctorName ?? '—'}</div>
          <div className="text-xs tabular-nums text-slate-500">{view.signedAt ? formatDateTimeVn(view.signedAt) : ''}</div>
        </div>
      </div>

      {exportMode && (
        <MedicalRecordExportDialog
          patientId={patient.id}
          encounter={{ encounterId: item.encounterId, mode: exportMode, note: `Bộ hồ sơ gồm: ${bundleSummary(view, recordBundle)}.` }}
          onClose={() => setExportMode(null)}
        />
      )}
    </div>
  );
}

/**
 * Tab "Hồ sơ bệnh án" của Hồ sơ bệnh nhân (docs/DECISIONS.md #269, mockup đã chốt https://claude.ai/artifact/YafdgtM5rQBVMe9LXyLYfK): bệnh án điện tử theo mẫu bệnh án ngoại trú của Bộ Y tế,
 * MỖI LẦN KHÁM MỘT PHIẾU RIÊNG. Cột trái chọn lượt khám (chỉ lượt đã hoàn tất = bệnh án chính thức đã ký), cột phải là phiếu 10 mục I–X. CHỈ ĐỌC. Không có tiền/chi phí — phần đó ở tab "Lịch sử khám".
 */
export function PatientMedicalRecordTab({ patient, focusEpisodeId }: { patient: PatientDetail; /** `?episode=` từ nút "Xem hồ sơ" ở màn khám. */ focusEpisodeId: string | null }) {
  const historyQuery = usePatientEncounterHistoryQuery(patient.id, 'COMPLETED');
  const receptionTypes = useReferenceCatalogQuery('RECEPTION_TYPE');
  const episodesQuery = useCareEpisodesQuery(patient);
  const [timelineMode, setTimelineMode] = useState<TimelineMode>(focusEpisodeId ? 'episode' : 'time');
  const [picked, setPicked] = useState<PatientEncounterHistoryItem | null>(null);
  // Nhãn Khám mới/Tái khám = tên Loại tiếp nhận (danh mục phòng khám tự cấu hình); danh mục lỗi/chưa tải thì không hiện nhãn, phiếu vẫn xem được.
  const visitTypeName = (code: string | null): string | null => (code ? (receptionTypes.data?.items.find((t) => t.code === code)?.name ?? null) : null);

  const items = useMemo(() => historyQuery.data?.pages.flatMap((p) => p.items) ?? [], [historyQuery.data]);
  const firstPage = historyQuery.data?.pages[0];

  if (historyQuery.isPending) {
    return (
      <div className="flex flex-col gap-3.5 lg:flex-row" aria-busy="true" aria-label="Đang tải hồ sơ bệnh án">
        <Skeleton className="h-64 w-full rounded-[10px] lg:w-[290px]" />
        <Skeleton className="h-96 w-full flex-1 rounded-[10px]" />
      </div>
    );
  }
  if (historyQuery.isError) {
    return <ListLoadError error={historyQuery.error} fallbackMessage="Không tải được danh sách lượt khám." onRetry={() => void historyQuery.refetch()} />;
  }
  if (firstPage && !firstPage.canViewClinical) {
    return <ErrorBanner message="Tài khoản của bạn không có quyền xem nội dung lâm sàng của hồ sơ bệnh án." />;
  }
  const episodes = episodesQuery.data?.items ?? [];
  const empty = <EmptyState icon={IdentificationCard} title="Chưa có hồ sơ bệnh án" description="Hồ sơ xuất hiện sau khi bác sĩ hoàn tất một lượt khám." />;
  // Chưa có lượt hoàn tất nhưng đã mở hồ sơ dài hạn: vẫn hiện hồ sơ để đóng hoặc mở lại được.
  if (items.length === 0 && episodes.length === 0) return empty;

  const total = firstPage?.completedCount ?? items.length;
  // Bản trong danh sách mới hơn bản đã bấm chọn (liên kết hồ sơ vừa đổi).
  const selected = items.find((i) => i.encounterId === picked?.encounterId) ?? picked ?? items[0] ?? null;
  const mode = episodes.length === 0 ? 'time' : items.length === 0 ? 'episode' : timelineMode;

  return (
    <div className="flex flex-col items-start gap-3.5 lg:flex-row">
      <VisitsPanel total={total} mode={mode} onModeChange={setTimelineMode} hasEpisodes={episodes.length > 0} episodesError={episodesQuery.isError} onRetryEpisodes={() => void episodesQuery.refetch()}>
        {mode === 'episode' ? (
          <EpisodeTimeline
            patient={patient}
            episodes={episodes}
            completedCount={total}
            selected={selected}
            focusEpisodeId={focusEpisodeId}
            canEdit={patient.mergedIntoId === null}
            onSelect={setPicked}
            visitTypeName={visitTypeName}
          />
        ) : (
          <EncounterTimeline
            items={items}
            episodes={episodes}
            selectedId={selected?.encounterId ?? ''}
            onSelect={setPicked}
            hasMore={historyQuery.hasNextPage}
            loadingMore={historyQuery.isFetchingNextPage}
            onLoadMore={() => void historyQuery.fetchNextPage()}
            visitTypeName={visitTypeName}
          />
        )}
      </VisitsPanel>
      {/* `key` theo lượt khám: đổi lượt thì chế độ xem quay về "Theo mẫu" và trạng thái tải tách bạch từng lượt. */}
      {selected ? (
        <MedicalRecordPane key={selected.encounterId} item={selected} patient={patient} showBranch={firstPage?.multiBranch ?? false} visitTypeLabel={visitTypeName(selected.receptionTypeCode)} />
      ) : (
        <div className="min-w-0 flex-1">{empty}</div>
      )}
    </div>
  );
}
