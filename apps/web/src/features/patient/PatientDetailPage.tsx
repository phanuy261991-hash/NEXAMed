import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { IdentificationCard, Warning } from '@phosphor-icons/react';
import type { PatientSummary } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useHasPermission } from '../auth/usePermission';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { EmptyState } from '../../shared/ui/EmptyState';
import { Skeleton } from '../../shared/ui/Skeleton';
import { PatientSearchDialog } from '../reception/PatientSearchDialog';
import { usePatientQuery, usePatientClinicalSummaryQuery, useUpdatePatientMutation } from './patient.queries';
import type { PatientFormValues } from './PatientFormFields';
import { PatientHistoryDialog } from './PatientHistoryDialog';
import { MergePatientsDialog } from './MergePatientsDialog';
import { patientDetailToFormValues, buildHistoryUpdatePayload, calculateAgeYears } from './patient-form.utils';
import { PatientProfileHeader } from './PatientProfileHeader';
import { PatientClinicalKpiRow } from './PatientClinicalKpiRow';
import { PatientAdministrativeInfoCard } from './PatientAdministrativeInfoCard';
import { PatientAbortionCard } from '../abortion-record/PatientAbortionCard';
import { GynCareProfileCard } from '../gyn-care/GynCareProfileCard';
import { MaternityPackProfileCard } from '../maternity-pack/MaternityPackBlock';
import { ObgynHistoryCard } from '../obgyn-history/ObgynHistoryCard';
import { RestrictedInfoDialog } from '../obgyn-history/RestrictedInfo';
import { BirthHistoryProfileCard } from '../birth-history/BirthHistoryCard';
import { ImmunizationProfileCard } from '../vaccination-interop/ImmunizationProfileCard';
import { InsuranceCardSection } from '../insurance-card/InsuranceCardSection';
import { PatientVitalSection } from '../patient-progress/PatientVitalSection';
import { PatientHistorySummaryCard } from './PatientHistorySummaryCard';
import { PatientEditDialog } from './PatientEditDialog';
import { MedicalRecordExportDialog } from './MedicalRecordExportDialog';
import { PatientWalletTab } from '../patient-wallet/PatientWalletTab';
import { PatientEncounterHistoryTab } from './PatientEncounterHistoryTab';
import { PatientParaclinicalResultsTab, useCanSeePatientParaclinicalTab } from './PatientParaclinicalResultsTab';
import { PatientMedicalRecordTab } from '../medical-record/PatientMedicalRecordTab';
import { PatientDocumentsTab } from '../patient-document/PatientDocumentsTab';
import { usePatientDocumentsEnabledQuery } from '../clinic/clinic.queries';
import { useCompanyHasSpecialty } from '../branch/specialty-capabilities';
import { PatientGrowthTab } from '../growth/PatientGrowthTab';
import { GROWTH_MAX_AGE_YEARS } from '../growth/growth-model';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { PatientVaccinationTab } from '../vaccine/PatientVaccinationTab';

type ProfileTabId = 'info' | 'wallet' | 'record' | 'history' | 'growth' | 'vaccination' | 'cls' | 'documents';

const TABS: { id: ProfileTabId; label: string; comingSoon: boolean }[] = [
  { id: 'info', label: 'Thông tin cá nhân', comingSoon: false },
  { id: 'wallet', label: 'Ví tạm ứng', comingSoon: false },
  { id: 'record', label: 'Hồ sơ bệnh án', comingSoon: false },
  { id: 'growth', label: 'Tăng trưởng', comingSoon: false },
  { id: 'vaccination', label: 'Tiêm chủng', comingSoon: false },
  { id: 'history', label: 'Lịch sử khám', comingSoon: false },
  { id: 'cls', label: 'Kết quả cận lâm sàng', comingSoon: false },
  { id: 'documents', label: 'Hình ảnh & Tài liệu', comingSoon: false },
];

/**
 * "Hồ sơ bệnh nhân" — bố cục mới (mockup đã duyệt qua nhiều vòng, 2026-09-08): dải định danh NGANG
 * + dải KPI 2 tầng + tab (chỉ "Thông tin cá nhân" xây đầy đủ đợt này, 2 tab còn lại "Sắp có").
 * "Sửa hồ sơ" đổi từ sửa-tại-chỗ sang dialog riêng (`PatientEditDialog`).
 */
export function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const patientId = id!;
  const query = usePatientQuery(patientId);
  const summaryQuery = usePatientClinicalSummaryQuery(patientId);
  const updateHistoryMutation = useUpdatePatientMutation(patientId);
  const canEdit = useHasPermission('patient', 'update');
  const canMerge = useHasPermission('patient', 'merge');
  const canExportMedicalRecord = useHasPermission('patient', 'export_medical_record');
  // Tab "Kết quả cận lâm sàng" (#234) chỉ hiện cho người làm chuyên môn của ít nhất một nhóm (Nhập hoặc Duyệt) — lễ tân không thấy.
  const canSeeParaclinicalTab = useCanSeePatientParaclinicalTab();
  // Tab "Hồ sơ bệnh án" (#269) là dữ liệu lâm sàng đầy đủ của từng lượt khám: chỉ người có quyền xem hồ sơ khám (`encounter.read_clinical`) thấy — lễ tân không thấy, máy chủ cũng chặn.
  const canSeeMedicalRecordTab = useHasPermission('encounter', 'read_clinical');
  // Tab "Hình ảnh & Tài liệu" (#299): hiện khi có MỘT trong hai nhóm quyền xem (tệp lâm sàng / hợp đồng và giấy tờ); máy chủ lọc loại tệp theo từng nhóm.
  const canReadClinicalDocuments = useHasPermission('patient_document', 'read');
  const canReadContractDocuments = useHasPermission('patient_contract', 'read');
  // Công tắc "Dùng Hình ảnh & Tài liệu" (#299 giai đoạn 3): tắt thì ẩn tab; máy chủ cũng từ chối (409).
  const documentsFeatureEnabled = usePatientDocumentsEnabledQuery().data?.enabled === true;
  const canSeeDocumentsTab = documentsFeatureEnabled && (canReadClinicalDocuments || canReadContractDocuments);
  // Tab "Tăng trưởng" (gói Nhi N2, #333): chỉ khi công ty có chi nhánh Nhi, bệnh nhân từ 19 tuổi trở xuống và người xem có quyền xem hồ sơ khám (cùng quyền với xu hướng sinh hiệu).
  const companyHasPediatric = useCompanyHasSpecialty('pediatric');
  const patientDob = query.data?.dob;
  const canSeeGrowthTab = companyHasPediatric && canSeeMedicalRecordTab && patientDob !== undefined && calculateAgeYears(patientDob) <= GROWTH_MAX_AGE_YEARS;
  // Tab "Tiêm chủng" (#341 lát 4c): khi công ty bật gói Tiêm chủng — "Sổ mũi tiêm" ai mở được hồ sơ cũng xem; pill "Gói tiêm đã mua" tự ẩn khi thiếu `vaccine_pack.read`.
  const canSeeVaccinationTab = useModulePackEnabled('vaccination').enabled;
  const visibleTabs = TABS.filter(
    (tab) =>
      (tab.id !== 'cls' || canSeeParaclinicalTab) &&
      (tab.id !== 'record' || canSeeMedicalRecordTab) &&
      (tab.id !== 'growth' || canSeeGrowthTab) &&
      (tab.id !== 'vaccination' || canSeeVaccinationTab) &&
      (tab.id !== 'documents' || canSeeDocumentsTab),
  );

  const [activeTab, setActiveTab] = useState<ProfileTabId>('info');
  // `?tab=wallet` (vd hộp Gộp hồ sơ dẫn tới ví cần tất toán) mở thẳng đúng tab — cả khi đang ở chính trang này.
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  useEffect(() => {
    const tab = TABS.find((t) => t.id === requestedTab);
    if (tab) setActiveTab(tab.id);
  }, [requestedTab]);
  const [editing, setEditing] = useState(false);
  const [restrictedDialogOpen, setRestrictedDialogOpen] = useState(false);
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [searchingMergeTarget, setSearchingMergeTarget] = useState(false);
  const [mergeTarget, setMergeTarget] = useState<PatientSummary | null>(null);
  const [exportingMedicalRecord, setExportingMedicalRecord] = useState(false);

  useBreadcrumb([
    { label: 'Hồ sơ Bệnh nhân' },
    { label: 'Danh sách bệnh nhân', to: '/patients' },
    // Tra hồ sơ hỏng/không tồn tại thì KHÔNG để đường dẫn kẹt ở "Đang tải..." vĩnh viễn (lỗi thật 21/10/2026) — đổi sang đúng điều đang hiện ở thân trang.
    { label: query.isError ? 'Không tìm thấy hồ sơ' : (query.data?.fullName ?? 'Đang tải...') },
  ]);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-5 p-6">
        <Skeleton className="h-[104px] w-full rounded-lg" />
        <Skeleton className="h-[132px] w-full rounded-lg" />
        <Skeleton className="h-10 w-80 rounded-full" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (query.isError) {
    const err = query.error;
    if (err instanceof ApiError && err.code === 'NOT_FOUND') {
      return (
        <EmptyState
          icon={IdentificationCard}
          title="Không tìm thấy hồ sơ"
          description="Hồ sơ bệnh nhân này không tồn tại hoặc đã bị chuyển sang phòng khám khác."
          action={
            <Link to="/patients">
              <Button type="button">Về danh sách bệnh nhân</Button>
            </Link>
          }
        />
      );
    }
    return (
      <ErrorBanner
        message={err instanceof ApiError ? err.message : 'Không tải được hồ sơ bệnh nhân.'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const patient = query.data;
  const merged = patient.mergedIntoId !== null;

  function handlePatientHistoryChange(values: PatientFormValues) {
    updateHistoryMutation.mutate(buildHistoryUpdatePayload(values, patient.version));
  }

  return (
    <div className="flex flex-col gap-5 p-6">
      <h1 className="sr-only">Hồ sơ bệnh nhân {patient.fullName}</h1>

      {merged && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Warning size={18} weight="fill" className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <span>
            Hồ sơ này đã được gộp vào hồ sơ khác, không còn tạo được lượt khám mới.{' '}
            <Link to={`/patients/${patient.mergedIntoId}`} className="font-semibold underline">
              Xem hồ sơ đích
            </Link>
          </span>
        </div>
      )}

      <PatientProfileHeader
        patient={patient}
        canEdit={canEdit}
        canMerge={canMerge}
        canExportMedicalRecord={canExportMedicalRecord}
        merged={merged}
        onEdit={() => setEditing(true)}
        onMerge={() => setSearchingMergeTarget(true)}
        onExportMedicalRecord={() => setExportingMedicalRecord(true)}
      />

      <PatientClinicalKpiRow
        totalCompletedVisits={summaryQuery.data?.totalCompletedVisits ?? 0}
        lastCompletedVisitAt={summaryQuery.data?.lastCompletedVisitAt ?? null}
        vitalSigns={summaryQuery.data?.recentVitalSigns ?? []}
        allergenCount={patient.allergens.length}
      />
      {summaryQuery.isError && <ErrorBanner message="Không tải được số liệu lâm sàng." onRetry={() => void summaryQuery.refetch()} />}

      <div className="flex flex-wrap gap-1.5">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            disabled={tab.comingSoon}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : tab.comingSoon
                  ? 'cursor-not-allowed text-slate-400'
                  : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {tab.label}
            {tab.comingSoon && (
              <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Sắp có</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'info' && (
        <div className="flex flex-col gap-5">
          <PatientAdministrativeInfoCard patient={patient} onEdit={canEdit ? () => setEditing(true) : undefined} />
          <BirthHistoryProfileCard patientId={patient.id} patientName={patient.fullName} locked={merged} />
          {patient.gender !== 'male' && <ObgynHistoryCard patient={patient} variant="profile" showEmpty locked={merged} />}
          {patient.gender !== 'male' && <MaternityPackProfileCard patient={patient} />}
          {patient.gender === 'female' && <GynCareProfileCard patient={patient} />}
          {patient.gender !== 'male' && <PatientAbortionCard patient={patient} />}
          <ImmunizationProfileCard patientId={patient.id} patientName={patient.fullName} locked={merged} />
          <InsuranceCardSection patient={patient} canEdit={canEdit} />
          <PatientVitalSection
            patientId={patient.id}
            patientName={patient.fullName}
            patientCode={patient.patientCode}
            gender={patient.gender}
            ageYears={calculateAgeYears(patient.dob)}
            vitalSigns={summaryQuery.data?.recentVitalSigns ?? []}
          />
          <PatientHistorySummaryCard
            conditions={patient.conditions}
            familyHistoryRows={patient.familyHistoryRows}
            personalHistory={patient.personalHistory}
            restricted={patient.hasRestrictedHistory}
            onViewRestricted={() => setRestrictedDialogOpen(true)}
            onAdd={() => setHistoryDialogOpen(true)}
          />
        </div>
      )}
      {activeTab === 'wallet' && <PatientWalletTab patientId={patient.id} />}
      {activeTab === 'record' && canSeeMedicalRecordTab && <PatientMedicalRecordTab patient={patient} focusEpisodeId={searchParams.get('episode')} />}
      {activeTab === 'growth' && canSeeGrowthTab && <PatientGrowthTab patientId={patient.id} patientName={patient.fullName} patientCode={patient.patientCode} canEditProfile={canEdit && !merged} onEditProfile={() => setEditing(true)} onShowHistory={() => setActiveTab('history')} />}
      {activeTab === 'vaccination' && canSeeVaccinationTab && <PatientVaccinationTab patient={patient} />}
      {activeTab === 'history' && <PatientEncounterHistoryTab patientId={patient.id} mergedIntoId={patient.mergedIntoId} />}
      {activeTab === 'cls' && canSeeParaclinicalTab && <PatientParaclinicalResultsTab patientId={patient.id} />}
      {activeTab === 'documents' && canSeeDocumentsTab && <PatientDocumentsTab patientId={patient.id} patientName={patient.fullName} merged={merged} />}

      <PatientHistoryDialog
        open={historyDialogOpen}
        onClose={() => setHistoryDialogOpen(false)}
        values={patientDetailToFormValues(patient)}
        onChange={handlePatientHistoryChange}
      />

      {restrictedDialogOpen && <RestrictedInfoDialog patientId={patient.id} patientName={patient.fullName} onGranted={() => setRestrictedDialogOpen(false)} onClose={() => setRestrictedDialogOpen(false)} />}

      {editing && <PatientEditDialog patient={patient} onClose={() => setEditing(false)} />}

      {searchingMergeTarget && (
        <PatientSearchDialog
          excludeId={patient.id}
          onClose={() => setSearchingMergeTarget(false)}
          onPick={(target) => {
            setSearchingMergeTarget(false);
            setMergeTarget(target);
          }}
        />
      )}

      {mergeTarget && (
        <MergePatientsDialog
          mode="confirm"
          source={patient}
          target={mergeTarget}
          onClose={() => setMergeTarget(null)}
          onSuccess={() => setMergeTarget(null)}
        />
      )}

      {exportingMedicalRecord && <MedicalRecordExportDialog patientId={patient.id} onClose={() => setExportingMedicalRecord(false)} />}
    </div>
  );
}
