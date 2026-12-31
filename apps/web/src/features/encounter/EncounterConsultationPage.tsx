import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  CalendarBlank,
  CaretRight,
  CheckCircle,
  ClipboardText,
  Flask,
  ClockCounterClockwise,
  FirstAidKit,
  Image,
  Microscope,
  Package,
  ChartLineUp,
  IdentificationBadge,
  PencilSimple,
  Phone,
  Pill,
  Plus,
  Stethoscope,
  Syringe,
  UsersThree,
  Warning,
  WifiSlash,
  X,
  XCircle,
} from '@phosphor-icons/react';
import type {
  ClinicalNoteSection,
  ConsultationDetailResponse,
  DiagnosisSuggestionGroup,
  DiagnosisSuggestionItem,
  DiagnosisType,
  EncounterHistoryItem,
  LearnedDiagnosisPair,
  PatientGender,
  SaveClinicalNoteRequest,
} from '@nexamed/shared';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { useAutoCollapseSidebar } from '../../shared/layout/sidebar.context';
import { ApiError, isNetworkError } from '../../shared/api/client';
import { clearOfflineDraft, readOfflineDraft, writeOfflineDraft } from '../../shared/offline-draft-storage';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useHotkeys } from '../../shared/hooks/useHotkeys';
import { useOnlineRetry } from '../../shared/hooks/useOnlineRetry';
import { formatClockTime } from '../../shared/format/time';
import { ActionMenu } from '../../shared/ui/ActionMenu';
import { InsuranceBadge } from '../insurance-card/InsuranceBadge';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { Kbd } from '../../shared/ui/Kbd';
import { InfoPill } from '../../shared/ui/InfoPill';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatWeightKg } from '../../shared/format/weight';
import { AbortionRecordBlock } from '../abortion-record/AbortionRecordBlock';
import { GynCareBlocks } from '../gyn-care/GynCareBlocks';
import { GynecologicalExamBlock } from '../gynecological-exam/GynecologicalExamBlock';
import { AntenatalExamBlock, PreviousAntenatalCard } from '../antenatal/AntenatalExamBlock';
import { UltrasoundEncounterBlock } from '../ultrasound/UltrasoundEncounterBlock';
import { MilestoneBlock } from '../antenatal/MilestoneBlock';
import { MaternityPackBlock } from '../maternity-pack/MaternityPackBlock';
import { ObgynHistoryCard } from '../obgyn-history/ObgynHistoryCard';
import { RestrictedInfoDialog, RestrictedNotice, RestrictedText } from '../obgyn-history/RestrictedInfo';
import { diagnosisListText, hasRestrictedDiagnosis, isRestrictedDiagnosis } from '../obgyn-history/obgyn-history-view';
import { BirthHistoryConsultCard } from '../birth-history/BirthHistoryCard';
import { capabilitiesOf, useBranchSpecialties } from '../branch/specialty-capabilities';
import { GrowthConsultCard } from '../growth/GrowthConsultCard';
import { GROWTH_MAX_AGE_YEARS } from '../growth/growth-model';
import { FrameCollapseContext, useFrameCollapseStore } from '../patient/frame-collapse';
import { SPECIALTY_CHOICES, enabledSpecialtyIds, specialtyLabel } from '../branch/branch-specialty';
import { PostpartumExamBlock, PostpartumSwitch } from '../postpartum/PostpartumExamBlock';
import { ConsultationEpisodeBar, OpenPregnancyBadge } from '../care-episode/ConsultationEpisodeBar';
import { OverflowTabs } from '../../shared/ui/OverflowTabs';
import { EncounterImagesTab } from '../patient-document/EncounterImagesTab';
import { useEncounterDocumentsQuery } from '../patient-document/patient-document.queries';
import { BreakGlassDialog } from '../../shared/ui/BreakGlassDialog';
import { CancelEncounterDialog } from '../../shared/ui/CancelEncounterDialog';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { ReleaseEncounterDialog } from '../../shared/ui/ReleaseEncounterDialog';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { calculateAgeYears, computeAgeLabel, buildHistoryUpdatePayload, consultationPatientToHistoryFormValues, GENDER_LABEL } from '../patient/patient-form.utils';
import { PatientProgressDialog, type ProgressTab } from '../patient-progress/PatientProgressDialog';
import { useCanViewResultContent } from '../paraclinical-result/useCanViewResultContent';
import { PatientHistoryDialog } from '../patient/PatientHistoryDialog';
import { AllergyBanner, HistoryBoxCard } from '../patient/AllergyBanner';
import { PersonalHistoryCard } from '../patient/PersonalHistoryCard';
import { FamilyHistoryCard } from '../patient/FamilyHistoryCard';
import { CLINICAL_SECTION_LABEL, DIAGNOSIS_TYPE_LABEL, VitalChip, classifyBmi, type ClinicalKey } from './clinical-display';
import { EncounterHistoryDetailDialog } from './EncounterHistoryDetailDialog';
import type { PatientFormValues } from '../patient/PatientFormFields';
import { formatDobDisplay } from '../../shared/format/date';
import { ClinicalOrderPanel, type OrderKindFilter } from '../clinical-order/ClinicalOrderPanel';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { VaccinationOrderPanel } from '../vaccination-order/VaccinationOrderPanel';
import { ClinicalOrderResultsTab } from '../clinical-order/ClinicalOrderResultsBlock';
import { EncounterConsumptionTab } from '../service-consumption/EncounterConsumptionTab';
import { LabPartnerAwaitingBlock } from '../lab-partner/LabPartnerAwaitingBlock';
import { useClinicalOrderQuery, useMarkResultsSeenMutation } from '../clinical-order/clinical-order.queries';
import { useHasPermission } from '../auth/usePermission';
import { useAuthStore } from '../auth/auth.store';
import { useUpdatePatientMutation } from '../patient/patient.queries';
import { Icd10SearchPicker, type Icd10SearchPickerHandle } from '../../shared/ui/Icd10SearchPicker';
import { useIcd10SuggestionEnabledQuery, usePatientDocumentsEnabledQuery } from '../clinic/clinic.queries';
import { DiagnosisAmendDialog } from './DiagnosisAmendDialog';
import { DiagnosisSuggestionPanel, type DiagnosisSuggestionPanelHandle } from './DiagnosisSuggestionPanel';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { PrescriptionPanel } from './PrescriptionPanel';
import { OrganSuggestionMenu } from './OrganSuggestionMenu';
import { StickyDiagnosisBar } from './StickyDiagnosisBar';
import { TreatmentAmendDialog, type TreatmentAmendValues } from './TreatmentAmendDialog';
import { TreatmentPlanPanel } from './TreatmentPlanPanel';
import { formatDateStringVi, toVietnamDateString, vietnameseWeekdayLabel } from './follow-up-date';
import { insertOrganHeadings, stripEmptyOrganHeadings } from './organ-suggestions';
import { EMPTY_TREATMENT_PLAN, sameTreatmentPlan, toTreatmentPlanPayload, treatmentPlanError, treatmentPlanFromServer, type TreatmentPlanDraft } from './treatment-plan';
import { VitalSignsDialog } from './VitalSignsDialog';
import { saveClinicalNote as saveClinicalNoteRaw } from './encounter.api';
import {
  useAmendClinicalNoteMutation,
  useAmendDiagnosesMutation,
  useCompleteConsultationMutation,
  useConsultationDetailQuery,
  useDiagnosisSuggestionsQuery,
  useSaveClinicalNoteMutation,
  useSaveDiagnosesMutation,
} from './encounter.queries';

/** Ký hồ sơ khám (Sprint 5, S5-02/03) — ghép field form (`ClinicalKey`) sang mã section thật gửi lên `.../clinical-note/amend`. */
const CLINICAL_SECTION_CODE: Record<ClinicalKey, ClinicalNoteSection> = {
  reasonForVisit: 'REASON_FOR_VISIT',
  illnessProgress: 'ILLNESS_PROGRESS',
  preliminaryDiagnosis: 'PRELIMINARY_DIAGNOSIS',
  generalExam: 'GENERAL_EXAM',
  regionalExam: 'REGIONAL_EXAM',
  plan: 'PLAN',
  conclusion: 'CONCLUSION',
  doctorAdvice: 'DOCTOR_ADVICE',
  summary: 'SUMMARY',
  prognosis: 'PROGNOSIS',
};

/** Các mục thuộc tab "Khám & Chẩn đoán" (hộp thoại "Đính chính ghi chú khám"); `plan`/`doctorAdvice` thuộc tab "Điều trị & Hẹn tái khám" (hộp thoại "Đính chính điều trị"). */
const CLINICAL_AMEND_KEYS: ClinicalKey[] = ['reasonForVisit', 'illnessProgress', 'preliminaryDiagnosis', 'generalExam', 'regionalExam', 'conclusion', 'summary', 'prognosis'];

/** Mục ghi chú dạng chữ + hướng điều trị/ngày hẹn (#222) — cùng 1 state để autosave, nháp offline và lưu 1 lần bằng đúng 1 request. */
type ClinicalDraft = Record<ClinicalKey, string> & { treatmentPlan: TreatmentPlanDraft };
type ClinicalVersions = Partial<Record<ClinicalKey | 'treatmentPlan', number>>;
const EMPTY_CLINICAL_DRAFT: ClinicalDraft = {
  reasonForVisit: '',
  illnessProgress: '',
  preliminaryDiagnosis: '',
  generalExam: '',
  regionalExam: '',
  plan: '',
  conclusion: '',
  doctorAdvice: '',
  summary: '',
  prognosis: '',
  treatmentPlan: EMPTY_TREATMENT_PLAN,
};

interface DiagnosisDraft {
  icd10Code: string;
  icd10Name: string;
  type: DiagnosisType;
  note?: string;
  /** Ký hồ sơ khám (Sprint 5, S5-02/03) — có giá trị = dòng này vừa được đính chính, hiện badge. */
  amendmentReason?: string | null;
}

function formatHistoryDate(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}/${vn.getUTCFullYear()}`;
}

/** "N ngày/tháng/năm trước" — chỉ dùng để gợi nhớ độ gần/xa của lần khám, không cần chính xác tuyệt đối. */
function formatRelativeTime(iso: string): string {
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60_000)));
  if (days === 0) return 'hôm nay';
  if (days < 30) return `${days} ngày trước`;
  if (days < 365) return `${Math.round(days / 30)} tháng trước`;
  return `${Math.round(days / 365)} năm trước`;
}

/**
 * 3 tab THẬT (Phương án 1 — Tab thật, chốt qua AskUserQuestion khi redesign màn khám cùng lúc
 * Kho Thuốc GĐ5) — "Lời dặn & hẹn tái khám" ẨN HẲN cho tới khi có nội dung thật, không giữ chỗ "Sắp ra mắt".
 * "Chỉ định cận lâm sàng" thêm ở Cận lâm sàng GĐ3 (docs/DECISIONS.md #212), chỉ hiện với ai có quyền xem chỉ định.
 */
/**
 * `shortLabel` + `priority`: thanh tab không cuộn ngang (docs/DECISIONS.md #300) — hiện nhãn rút ngắn, hết chỗ thì tab có `priority` lớn nhất vào menu "Thêm".
 */
const TABS = [
  { id: 'section-kham', label: 'Khám & Chẩn đoán', shortLabel: 'Khám & Chẩn đoán', priority: 0, icon: ClipboardText },
  { id: 'section-dieutri', label: 'Điều trị & Hẹn tái khám', shortLabel: 'Điều trị & Tái khám', priority: 4, icon: FirstAidKit },
  { id: 'section-donthuoc', label: 'Kê đơn thuốc', shortLabel: 'Kê đơn thuốc', priority: 1, icon: Pill },
  { id: 'section-chidinh', label: 'Chỉ định cận lâm sàng', shortLabel: 'Chỉ định CLS', priority: 2, icon: Flask },
  { id: 'section-ketqua', label: 'Kết quả cận lâm sàng', shortLabel: 'Kết quả CLS', priority: 3, icon: Microscope },
  // Chỉ định tiêm (#341 lát 4a) — chỉ hiện khi phòng khám bật gói "Tiêm chủng & vắc-xin" và tài khoản xem được chỉ định.
  { id: 'section-tiem', label: 'Chỉ định tiêm', shortLabel: 'Chỉ định tiêm', priority: 3, icon: Syringe },
  // Ghi vật tư/thuốc đã dùng cho dịch vụ khám (#297 GĐ4) — chỉ hiện với ai có quyền xem tiêu hao.
  { id: 'section-vattu', label: 'Vật tư đã dùng', shortLabel: 'Vật tư', priority: 6, icon: Package },
  // Ảnh/tài liệu của lượt khám (#299 bổ sung 6) — chỉ hiện khi phòng khám dùng "Hình ảnh & Tài liệu" và tài khoản được xem tệp lâm sàng.
  { id: 'section-hinhanh', label: 'Hình ảnh', shortLabel: 'Hình ảnh', priority: 5, icon: Image },
] as const;

/**
 * Màn hình khám bệnh (S3-06/07) — bố cục theo mockup đã duyệt
 * (`docs/design/encounter-consultation-mockup.html`), sau đó tách khối ghi chú từ 4 mục SOAP sang
 * 2 nhóm "Tiền sử"/"Thăm khám" theo yêu cầu chủ dự án 2026-08-20 (xem docs/DECISIONS.md — đổi
 * schema `clinical_note.section`). Chỉ tab 1 ("Chẩn đoán và điều trị") là nội dung thật; tab 2-4
 * chỉ giữ chỗ "Sắp ra mắt". "Hoàn tất khám" không đợi Kê đơn (đã chốt với chủ dự án).
 */
export function EncounterConsultationPage() {
  const { id } = useParams<{ id: string }>();
  const encounterId = id!;
  const navigate = useNavigate();
  const query = useConsultationDetailQuery(encounterId);
  const canSeeClinicalOrders = useHasPermission('clinical_order', 'read');
  const canOrderServices = useHasPermission('clinical_order', 'create');
  const canSeeVaccination = useModulePackEnabled('vaccination').enabled && canSeeClinicalOrders;
  /** Tab "Chỉ định tiêm" còn mũi chưa ký — "Hoàn tất khám" chặn và chuyển sang tab đó (#341 lát 4a). */
  const vaccinationPendingRef = useRef(false);
  const handleVaccinationPending = useCallback((pending: boolean) => {
    vaccinationPendingRef.current = pending;
  }, []);
  const [vaccinationTabVisited, setVaccinationTabVisited] = useState(false);
  const canSeeConsumption = useHasPermission('service_consumption', 'read');
  const canReadClinicalDocuments = useHasPermission('patient_document', 'read');
  const documentsEnabled = usePatientDocumentsEnabledQuery().data?.enabled === true;
  const canSeeImages = documentsEnabled && canReadClinicalDocuments;
  const documentsPatientId = query.data?.patient.id ?? '';
  // Số ảnh của lượt khám cho chấm số trên tab (cùng khoá với tab nên chỉ một lần gọi máy chủ).
  const encounterDocumentsQuery = useEncounterDocumentsQuery(documentsPatientId, encounterId, canSeeImages && documentsPatientId !== '');
  const imageCount = encounterDocumentsQuery.data?.pages.flatMap((p) => p.items).length ?? 0;
  const clinicalOrderQuery = useClinicalOrderQuery(encounterId, canSeeClinicalOrders);
  // Số dịch vụ làm tại phòng khám ĐÃ có kết quả được duyệt — chấm số xanh ở tab "Kết quả cận lâm sàng" (#221).
  const resultReadyCount = clinicalOrderQuery.data?.order?.items.filter((i) => i.performance === 'IN_HOUSE' && i.resultReturnedAt !== null && !i.amendmentPending).length ?? 0;
  const resultReturnedKey = (clinicalOrderQuery.data?.order?.items ?? []).filter((i) => i.resultReturnedAt !== null).map((i) => `${i.id}:${i.resultReturnedAt}`).join('|');
  const clinicalOrderCount = (clinicalOrderQuery.data?.order?.items.filter((i) => i.packageId === null).length ?? 0) + (clinicalOrderQuery.data?.order?.packages.length ?? 0);
  const doctorDisplayName = useAuthStore((s) => s.user?.displayName ?? s.user?.fullName) ?? '';
  const frameCollapse = useFrameCollapseStore(`nexamed.consult-frames.${useAuthStore((s) => s.user?.id) ?? 'anon'}`);

  useBreadcrumb([
    { label: 'Khám bệnh', to: '/reception/doctor-queue' },
    { label: query.data?.patient.fullName ?? 'Đang khám' },
  ]);
  // Nhiều panel/cột (tiền sử + workspace ghi chú+ICD-10) cần không gian ngang rộng — tự thu gọn
  // sidebar lúc vào màn hình khám, tự khôi phục lại khi rời đi (docs/CURRENT.md yêu cầu chủ dự án).
  useAutoCollapseSidebar();

  // `loadedForId` (thay cho `initialized` boolean cũ) — nạp bản nháp từ server đúng 1 lần MỖI
  // lượt khám, không phải đúng 1 lần cho cả vòng đời component. Bug thật phát hiện lúc sửa lỗi
  // vận hành khác (docs/DECISIONS.md): trang `/encounters/:id` không có `key` theo id nên
  // React Router KHÔNG remount khi bấm từ dải hàng chờ sang lượt khám khác cùng route — `initialized`
  // boolean cũ không bao giờ reset, khiến bản nháp CŨ của bệnh nhân trước đó tiếp tục hiện trên màn
  // hình bệnh nhân mới (không phải "mất dữ liệu" mà còn nguy hiểm hơn: lẫn dữ liệu 2 bệnh nhân).
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  /**
   * Tab panel trái ("Tiền sử bệnh" | "Lịch sử khám", theo yêu cầu chủ dự án — tách hẳn 2 tab thay vì
   * cuộn chung 1 cột, giải quyết triệt để thiếu không gian). Mặc định: bệnh nhân MỚI (chưa có lượt
   * khám nào trước đây) → mở "Tiền sử bệnh"; bệnh nhân CŨ (đã có lịch sử) → mở "Lịch sử khám" (bác sĩ
   * thường cần xem lần khám trước trước khi khám mới) — quyết định lúc nạp dữ liệu, xem effect dưới.
   */
  const [historyPanelTab, setHistoryPanelTab] = useState<'personal' | 'visits'>('visits');
  const [clinical, setClinical] = useState<ClinicalDraft>(EMPTY_CLINICAL_DRAFT);
  const [clinicalVersions, setClinicalVersions] = useState<ClinicalVersions>({});
  const [diagnoses, setDiagnoses] = useState<DiagnosisDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  /** ENC-06 — ISO timestamp lúc ghi nháp offline gần nhất, `null` = không có nháp nào đang chờ đồng
   * bộ. Khác `draftSaved` (đã lưu THÀNH CÔNG lên server) — trạng thái này nghĩa là NGƯỢC LẠI: chưa
   * lên được server, chỉ có bản sao tạm trên máy. */
  const [offlineDraftPendingAt, setOfflineDraftPendingAt] = useState<string | null>(null);
  const [vitalsDialogOpen, setVitalsDialogOpen] = useState(false);
  // Hộp "Diễn biến" (docs/DECISIONS.md #317): tab mở sẵn, `null` = đóng. Tab xét nghiệm cần quyền làm việc với kết quả xét nghiệm, tab sinh hiệu cần quyền xem lâm sàng (màn khám đã yêu cầu).
  const [orderKind, setOrderKind] = useState<OrderKindFilter>('ALL');
  const [progressTab, setProgressTab] = useState<ProgressTab | null>(null);
  const canSeeLabProgress = useCanViewResultContent('lab');
  const canSeeVitalProgress = useHasPermission('encounter', 'read_clinical');
  /** "Xem chi tiết đợt khám cũ" (mockup đã duyệt 2026-08-29) — thẻ đã bấm trong panel "Lịch sử khám", `null` = dialog đóng. */
  const [openHistoryItem, setOpenHistoryItem] = useState<EncounterHistoryItem | null>(null);
  /** Dialog "Tiền sử bệnh nhân" (Dị ứng/Bản thân/Gia đình) — dùng lại `PatientHistoryDialog` đã có sẵn, mở từ nút "+ Thêm" ở panel Tiền sử bên trái. */
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [restrictedDialogOpen, setRestrictedDialogOpen] = useState(false);
  // "Xem lại" một lượt khám đã "Hoàn tất khám" — mặc định chỉ xem, bấm "Chỉnh sửa thông tin" mới mở
  // lại các ô nhập (lỗi vận hành thật chủ dự án báo cáo, xem docs/DECISIONS.md).
  const [editingCompleted, setEditingCompleted] = useState(false);
  // Xin vượt quyền tạm thời (break-glass) khi thao tác lưu bị chặn 403 — `retry` gọi lại đúng thao
  // tác vừa bị chặn sau khi xin thành công, xem `BreakGlassDialog`.
  const [breakGlassPrompt, setBreakGlassPrompt] = useState<{ entityType: string; retry: () => void } | null>(null);
  /** Popup "Hoàn tất khám thành công" — cùng khuôn popup "Tiếp nhận thành công" (`ReceptionIntakeForm.tsx`), theo yêu cầu chủ dự án. */
  const [showCompleteSuccessDialog, setShowCompleteSuccessDialog] = useState(false);
  /** #085 "Khách bỏ về" ngay tại màn khám — bác sĩ đang khám dở phát hiện khách đã rời đi. */
  /** Hỏi lại trước khi hoàn tất, chỉ khi bấm bằng phím F9 (bấm nút thì hoàn tất ngay). */
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  /** "Trả về hàng chờ" ngay tại màn khám — trước đây phải quay ra "Hàng đợi khám" mới trả được,
   * theo yêu cầu chủ dự án (lỗ hổng thao tác thật phát hiện lúc dùng thử). */
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);
  /**
   * "Đính chính" (Sprint 5, S5-02/03) — hồ sơ đã ký (`isCompleted`) không sửa tại chỗ được nữa, chỉ
   * qua 2 dialog này (bắt buộc lý do). Chẩn đoán: list-editor đầy đủ (đúng khuôn `PrescriptionPanel`
   * "Sửa đơn"). Ghi chú khám: 1 dialog gộp cả 6 mục — chỉ mục THỰC SỰ đổi nội dung mới gửi lên
   * (`buildClinicalNoteAmendSections`), tránh tạo lịch sử đính chính vô ích cho mục không đổi.
   */
  const [diagnosisAmendOpen, setDiagnosisAmendOpen] = useState(false);
  /** Danh sách chẩn đoán lúc MỞ dialog (bản đã ký) — dialog tự giữ state chỉnh sửa của nó (`DiagnosisAmendDialog.tsx`). */
  const [diagnosisAmendItems, setDiagnosisAmendItems] = useState<DiagnosisDraft[]>([]);
  const [clinicalAmendOpen, setClinicalAmendOpen] = useState(false);
  const [clinicalAmendDraft, setClinicalAmendDraft] = useState<ClinicalDraft>(EMPTY_CLINICAL_DRAFT);
  const [clinicalAmendReason, setClinicalAmendReason] = useState('');
  /** "Đính chính điều trị" (#222) — hộp thoại riêng cho tab Điều trị & Hẹn tái khám. */
  const [treatmentAmendOpen, setTreatmentAmendOpen] = useState(false);
  /** Hộp phiếu khám đang mở; thanh hồ sơ thai kỳ cũng mở được (#370). */
  const [examDialog, setExamDialog] = useState<'postpartum' | 'gyn' | null>(null);

  // Cho phép bấm Enter để xác nhận popup "Hoàn tất khám thành công" (yêu cầu chủ dự án) — nghe
  // phím ở `window` thay vì chỉ `autoFocus` nút, vì Enter cần hoạt động dù focus đang ở đâu (ví dụ
  // vẫn còn ở ô nhập cuối cùng lúc popup vừa hiện).
  useEffect(() => {
    if (!showCompleteSuccessDialog) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Enter') {
        e.preventDefault();
        navigate('/reception/doctor-queue');
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCompleteSuccessDialog, navigate]);

  /** Loại tiếp nhận (Khám mới/Tái khám/...) — chỉ có mã ở `encounter.receptionTypeCode`, tự resolve tên hiển thị qua danh mục dùng chung, hiện ở banner cạnh SĐT. */
  const receptionTypeCatalogQuery = useReferenceCatalogQuery('RECEPTION_TYPE');
  const branchSpecialties = useBranchSpecialties();
  const canReadEpisodes = useHasPermission('care_episode', 'read');
  const saveDiagnosesMutation = useSaveDiagnosesMutation(encounterId);
  const saveClinicalNoteMutation = useSaveClinicalNoteMutation(encounterId);
  const amendDiagnosesMutation = useAmendDiagnosesMutation(encounterId);
  const amendClinicalNoteMutation = useAmendClinicalNoteMutation(encounterId);
  const completeMutation = useCompleteConsultationMutation(encounterId);
  const updatePatientMutation = useUpdatePatientMutation(query.data?.patient.id ?? '');

  /** Ngày khám (ngày lịch giờ Việt Nam của lúc tiếp nhận) — mốc tính số ngày "Hẹn tái khám" (#222). */
  const examDate = query.data ? toVietnamDateString(query.data.encounter.checkedInAt) : '';
  /** "Thứ Năm, 15/10/2026" in cuối đơn thuốc — chỉ khi tích "Hẹn tái khám" và ngày hợp lệ. */
  const followUpPrintLabel =
    clinical.treatmentPlan.directions.includes('FOLLOW_UP') && clinical.treatmentPlan.followUpDate && treatmentPlanError(clinical.treatmentPlan, examDate) === null
      ? `${vietnameseWeekdayLabel(clinical.treatmentPlan.followUpDate)}, ${formatDateStringVi(clinical.treatmentPlan.followUpDate)}`
      : undefined;
  const examDateRef = useRef(examDate);
  examDateRef.current = examDate;

  const isCompleted = query.data?.encounter.status === 'COMPLETED';
  /** Lượt khám đã huỷ (#085) là trạng thái cuối — chỉ xem, không có đường sửa/đính chính (backend cũng chặn mọi thao tác ghi). Chỉ gặp khi mở thẳng URL, hàng đợi không liệt kê lượt đã huỷ. */
  const isCancelled = query.data?.encounter.status === 'CANCELLED';
  /** Kê đơn (Sprint 4) vẫn giữ nguyên "mở khoá sửa tại chỗ" sau hoàn tất — module riêng, chưa ký tự động. */
  const canEditNow = !isCancelled && (!isCompleted || editingCompleted);
  /**
   * Chẩn đoán/ghi chú khám (Sprint 5, S5-02/03) — "Hoàn tất khám" ký NGAY cả hai, nên KHÔNG còn sửa
   * tại chỗ được sau khi hoàn tất (khác `canEditNow` ở trên, dành cho Kê đơn). Sau khi hoàn tất, sửa
   * phải qua "Đính chính" (2 dialog riêng), không mở khoá input trực tiếp nữa.
   */
  const canEditDraft = !isCompleted && !isCancelled;
  /** Còn mã hạn chế mà người này không xem được thì không sửa danh sách chẩn đoán (máy chủ cũng chặn, #373). */
  const diagnosesLocked = hasRestrictedDiagnosis(diagnoses);

  /**
   * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — chỉ chạy khi tenant bật công tắc, hồ sơ còn nháp và ô "Chẩn đoán"
   * có nội dung (đã debounce 0,6 giây, chưa tính ký tự phân cách). Lỗi mạng/lỗi API: ẩn khối gợi ý, ô
   * tìm ICD-10 thủ công bên dưới vẫn dùng được như cũ.
   */
  const suggestionEnabledQuery = useIcd10SuggestionEnabledQuery();
  const debouncedDiagnosisText = useDebouncedValue(clinical.preliminaryDiagnosis, 600).trim();
  const suggestionsActive = (suggestionEnabledQuery.data?.enabled ?? false) && canEditDraft && debouncedDiagnosisText !== '';
  const suggestionsQuery = useDiagnosisSuggestionsQuery(encounterId, debouncedDiagnosisText, suggestionsActive);
  const suggestionGroups: DiagnosisSuggestionGroup[] = suggestionsActive && !suggestionsQuery.isError ? (suggestionsQuery.data?.groups ?? []) : [];
  const suggestionCodeCount = suggestionGroups.reduce((sum, g) => sum + g.items.length, 0);
  const tabScrollRef = useRef<HTMLDivElement>(null);
  const suggestionPanelRef = useRef<DiagnosisSuggestionPanelHandle>(null);
  const icd10PickerRef = useRef<Icd10SearchPickerHandle>(null);
  /**
   * Cặp "cụm từ ↔ mã" bác sĩ đã bấm chọn từ khối gợi ý — gửi kèm "Hoàn tất khám" để server học (chỉ khi
   * tenant bật "Học từ lịch sử chọn mã", server tự bỏ qua nếu không). Chỉ giữ trong bộ nhớ trang này;
   * server chỉ ghi cặp có mã VẪN còn trong chẩn đoán cuối cùng.
   */
  const learnedPairsRef = useRef<Map<string, LearnedDiagnosisPair>>(new Map());

  // Luôn giữ bản mới nhất trong ref — dùng cho autosave debounce/flush lúc rời trang (effect cleanup
  // đóng gói giá trị lúc effect được TẠO, không phải lúc effect CHẠY, nên phải đọc qua ref để luôn
  // lấy đúng nội dung mới nhất thay vì bản state đã cũ tại thời điểm effect setup).
  const clinicalRef = useRef(clinical);
  clinicalRef.current = clinical;
  const clinicalVersionsRef = useRef(clinicalVersions);
  clinicalVersionsRef.current = clinicalVersions;
  const diagnosesRef = useRef(diagnoses);
  diagnosesRef.current = diagnoses;
  /** `true` = có thay đổi ở ghi chú lâm sàng chưa lưu lên server. */
  const dirtyRef = useRef(false);
  /** ENC-06 — `true` = có nháp offline (ghi chú và/hoặc chẩn đoán) chưa đồng bộ được lên server,
   * đang chờ `attemptResync()`. Tách khỏi `dirtyRef` (chỉ riêng ghi chú) vì chẩn đoán không có khái
   * niệm "dirty" thông thường (lưu ngay mỗi lần đổi) — chỉ trở thành "dirty" khi lưu thất bại vì
   * mất mạng. */
  const offlineDraftDirtyRef = useRef(false);
  const offlineDraftKey = `nexamed:encounter-draft:${encounterId}`;
  /** Bỏ qua đúng 1 lần đánh dấu "dirty" ngay sau khi nạp dữ liệu từ server — tránh autosave tưởng
   * nhầm việc NẠP dữ liệu là NGƯỜI DÙNG vừa gõ. */
  const skipNextDirtyRef = useRef(false);

  /** Phương án 1 — Tab thật: bấm tab đổi HẲN nội dung, không còn cuộn/scroll-spy qua nhiều section
   * trong cùng 1 cột (xem `TABS` — chỉ 2 giá trị hợp lệ). */
  // Hàng đợi khám bấm vào nhãn "Có kết quả mới" → `?tab=ket-qua` mở thẳng tab kết quả (#221).
  const [searchParams] = useSearchParams();
  const [activeTabId, setActiveTabId] = useState<(typeof TABS)[number]['id']>(() => (searchParams.get('tab') === 'ket-qua' && canSeeClinicalOrders ? 'section-ketqua' : 'section-kham'));
  // Mở tab kết quả = bác sĩ phụ trách đã xem → tắt nhãn "Có kết quả mới" ở Hàng đợi khám (server chỉ ghi nhận khi actor đúng là bác sĩ phụ trách). Chạy lại khi có kết quả mới về lúc đang mở tab.
  // Tab "Chỉ định tiêm" giữ nguyên (ẩn) sau lần mở đầu để chuyển tab không mất mũi đang soạn.
  useEffect(() => {
    if (activeTabId === 'section-tiem') setVaccinationTabVisited(true);
  }, [activeTabId]);
  const markResultsSeenMutation = useMarkResultsSeenMutation(encounterId);
  const markResultsSeen = markResultsSeenMutation.mutate;
  useEffect(() => {
    if (activeTabId === 'section-ketqua' && canSeeClinicalOrders && resultReturnedKey !== '') markResultsSeen();
  }, [activeTabId, canSeeClinicalOrders, resultReturnedKey, markResultsSeen]);

  /** Trích `version` từng mục ghi chú từ response server — dùng CHUNG cho `populateFromServer` lẫn
   * khôi phục nháp offline (ENC-06, `attemptResync` gọi ngay lúc mount cần versions THẬT của
   * server, không phải `clinicalVersionsRef.current` — ref đó vẫn là state CŨ/rỗng của lượt trước
   * tại đúng thời điểm effect nạp dữ liệu chạy, vì `setClinicalVersions` chưa kịp áp dụng ở lần
   * render kế tiếp — bug thật phát hiện lúc test Playwright, gây `500` "UNIQUE constraint" do gửi
   * `version: undefined` cho một section ĐÃ tồn tại trên server). */
  function extractClinicalVersions(note: ConsultationDetailResponse['clinicalNote']): ClinicalVersions {
    return {
      reasonForVisit: note.reasonForVisit?.version,
      illnessProgress: note.illnessProgress?.version,
      preliminaryDiagnosis: note.preliminaryDiagnosis?.version,
      generalExam: note.generalExam?.version,
      regionalExam: note.regionalExam?.version,
      plan: note.plan?.version,
      conclusion: note.conclusion?.version,
      doctorAdvice: note.doctorAdvice?.version,
      summary: note.summary?.version,
      prognosis: note.prognosis?.version,
      treatmentPlan: note.treatmentPlan?.version,
    };
  }

  /** Đổ dữ liệu server vào form — dùng lúc nạp lần đầu MỖI lượt khám (effect dưới) và lúc bấm "Huỷ" giữa chừng sửa (`handleCancelEdit`). */
  function populateFromServer(data: ConsultationDetailResponse) {
    const note = data.clinicalNote;
    skipNextDirtyRef.current = true;
    setClinical({
      // Chưa từng lưu thì mồi sẵn từ lý do tiếp nhận (`encounter.chiefComplaint`) — bác sĩ gõ
      // thêm/sửa trên đó. Đã lưu rồi (kể cả rỗng có chủ đích) thì tôn trọng đúng giá trị đã lưu.
      reasonForVisit: note.reasonForVisit ? note.reasonForVisit.content : (data.encounter.chiefComplaint ?? ''),
      illnessProgress: note.illnessProgress?.content ?? '',
      preliminaryDiagnosis: note.preliminaryDiagnosis?.content ?? '',
      generalExam: note.generalExam?.content ?? '',
      regionalExam: note.regionalExam?.content ?? '',
      plan: note.plan?.content ?? '',
      conclusion: note.conclusion?.content ?? '',
      doctorAdvice: note.doctorAdvice?.content ?? '',
      summary: note.summary?.content ?? '',
      prognosis: note.prognosis?.content ?? '',
      treatmentPlan: treatmentPlanFromServer(note.treatmentPlan),
    });
    setClinicalVersions(extractClinicalVersions(note));
    setDiagnoses(data.diagnoses.map((d) => ({ icd10Code: d.icd10Code, icd10Name: d.icd10Name, type: d.type, note: d.note ?? undefined, amendmentReason: d.amendmentReason })));
    dirtyRef.current = false;
  }

  // Nạp bản nháp từ server đúng 1 lần MỖI lượt khám (`loadedForId !== encounterId`, không phải chỉ
  // "chưa từng nạp bao giờ") — không ghi đè lại mỗi lần refetch cùng 1 lượt khám (sau khi lưu chẩn
  // đoán/ghi chú) để không mất chỉnh sửa đang gõ dở ở các ô khác, nhưng PHẢI nạp lại khi chuyển sang
  // lượt khám khác (xem chú thích ở khai báo `loadedForId`).
  useEffect(() => {
    if (query.isSuccess && loadedForId !== encounterId) {
      populateFromServer(query.data);
      setEditingCompleted(false);
      setFormError(null);
      setDraftSaved(false);
      setOfflineDraftPendingAt(null);
      setHistoryPanelTab(query.data.history.length === 0 ? 'personal' : 'visits');
      setLoadedForId(encounterId);

      // ENC-06 — còn nháp offline chưa đồng bộ được từ lần trước (mất mạng lúc đang gõ, rồi đóng
      // tab/tải lại trang trước khi kịp gửi lên server): ưu tiên HƠN dữ liệu server (chắc chắn cũ
      // hơn vì chưa từng lưu được), tự đồng bộ ngay lập tức thay vì đợi debounce/sự kiện online.
      const offlineDraft = readOfflineDraft<{ clinical: ClinicalDraft; diagnoses: DiagnosisDraft[] }>(offlineDraftKey);
      if (offlineDraft) {
        // Nháp lưu từ bản cũ chưa có Kết luận/Lời dặn/hướng điều trị — bù mặc định để form không thiếu trường.
        offlineDraft.payload.clinical = { ...EMPTY_CLINICAL_DRAFT, ...offlineDraft.payload.clinical };
        setClinical(offlineDraft.payload.clinical);
        setDiagnoses(offlineDraft.payload.diagnoses);
        dirtyRef.current = true;
        offlineDraftDirtyRef.current = true;
        setOfflineDraftPendingAt(offlineDraft.savedAt);
        void attemptResync(offlineDraft.payload.clinical, offlineDraft.payload.diagnoses, extractClinicalVersions(query.data.clinicalNote));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `offlineDraftKey`/`attemptResync` đổi identity mỗi render (đóng closure qua tham số/ref khi gọi), chỉ cần chạy lại đúng lúc đổi lượt khám như các state khác trong mảng dep.
  }, [query.isSuccess, query.data, loadedForId, encounterId]);

  /** Khớp đúng payload `PUT .../clinical-note` từ state form — dùng chung cho "Lưu nháp"/"Lưu thay đổi", autosave định kỳ, và flush lúc rời trang. */
  function buildClinicalNotePayload(c: ClinicalDraft, v: ClinicalVersions): SaveClinicalNoteRequest {
    return {
      reasonForVisit: { content: c.reasonForVisit, version: v.reasonForVisit },
      illnessProgress: { content: c.illnessProgress, version: v.illnessProgress },
      preliminaryDiagnosis: { content: c.preliminaryDiagnosis, version: v.preliminaryDiagnosis },
      generalExam: { content: c.generalExam, version: v.generalExam },
      // Dòng chỉ có tiêu đề cơ quan từ "Gợi ý theo cơ quan" mà bác sĩ chưa gõ gì thì không lưu (chỉ ở payload gửi đi; ô trên màn hình giữ nguyên để bác sĩ gõ tiếp).
      regionalExam: { content: stripEmptyOrganHeadings(c.regionalExam), version: v.regionalExam },
      plan: { content: c.plan, version: v.plan },
      conclusion: { content: c.conclusion, version: v.conclusion },
      doctorAdvice: { content: c.doctorAdvice, version: v.doctorAdvice },
      summary: { content: c.summary, version: v.summary },
      prognosis: { content: c.prognosis, version: v.prognosis },
      treatmentPlan: toTreatmentPlanPayload(c.treatmentPlan, v.treatmentPlan),
    };
  }

  /** "Lý do khám"/"Chẩn đoán" bắt buộc (Zod `saveClinicalNoteRequestSchema`) — autosave/flush im lặng bỏ qua tới khi đủ, tránh 400 giữa chừng lúc bác sĩ chưa gõ tới đó. */
  function hasRequiredClinicalFields(c: ClinicalDraft): boolean {
    return c.reasonForVisit.trim() !== '' && c.preliminaryDiagnosis.trim() !== '';
  }

  /** Tự lưu/lưu lúc rời trang chỉ chạy khi đủ trường bắt buộc VÀ hướng "Hẹn tái khám" (nếu tích) có ngày hợp lệ — nếu không server trả 400/422 giữa lúc bác sĩ đang gõ dở. */
  function canSaveClinicalSilently(c: ClinicalDraft): boolean {
    return hasRequiredClinicalFields(c) && treatmentPlanError(c.treatmentPlan, examDateRef.current) === null;
  }

  /**
   * ENC-06 — ghi nháp offline (`localStorage`) khi phát hiện MẤT MẠNG thật lúc tự lưu lên server
   * (không gọi khi lỗi là 400/403/409 — những lỗi đó vẫn xử lý như cũ, không phải lưới an toàn
   * offline). Gọi lại từ `runAutosave`/`handleSaveDraft`/`persistDiagnoses`/lúc rời trang.
   */
  function saveOfflineSnapshot(c: ClinicalDraft, d: DiagnosisDraft[]) {
    offlineDraftDirtyRef.current = true;
    writeOfflineDraft(offlineDraftKey, { clinical: c, diagnoses: d });
    setOfflineDraftPendingAt(new Date().toISOString());
  }

  /**
   * Thử gửi lại nháp offline lên server — gọi từ sự kiện `online`/retry định kỳ (`useOnlineRetry`
   * dưới) và ngay sau khi khôi phục nháp lúc mở lại trang. Nhận `override` để dùng NGAY dữ liệu vừa
   * đọc từ `localStorage` thay vì đọc qua ref (ref chỉ cập nhật ở lượt render kế tiếp sau
   * `setClinical`/`setDiagnoses`, gọi ngay sau đó sẽ đọc trúng giá trị CŨ nếu không truyền tham số).
   * Chỉ xoá nháp + tắt banner khi CẢ HAI phần (ghi chú + chẩn đoán) đồng bộ thành công; lỗi mạng thì
   * giữ nguyên trạng thái chờ (không phải lỗi hiển thị, chỉ là "vẫn đang offline"); lỗi nghiệp vụ
   * thật (409/403...) thì hiện rõ qua `formError` như luồng lưu bình thường, KHÔNG tự xoá nháp (để
   * bác sĩ còn cơ hội sửa/thử lại thủ công, tránh mất dữ liệu).
   */
  async function attemptResync(
    overrideClinical?: ClinicalDraft,
    overrideDiagnoses?: DiagnosisDraft[],
    overrideVersions?: ClinicalVersions,
  ) {
    if (!offlineDraftDirtyRef.current) return;
    const c = overrideClinical ?? clinicalRef.current;
    const d = overrideDiagnoses ?? diagnosesRef.current;
    // `overrideVersions` BẮT BUỘC dùng khi gọi ngay lúc mount (restore) — `clinicalVersionsRef`
    // vẫn là state RỖNG của lần render trước tại thời điểm này, `setClinicalVersions` của
    // `populateFromServer` (cùng effect, gọi trước đó) chưa kịp áp dụng (xem docstring
    // `extractClinicalVersions`).
    const v = overrideVersions ?? clinicalVersionsRef.current;
    let clinicalOk = true;
    let diagnosesOk = true;

    if (dirtyRef.current && canSaveClinicalSilently(c)) {
      try {
        const result = await saveClinicalNoteMutation.mutateAsync(buildClinicalNotePayload(c, v));
        setClinicalVersions(extractClinicalVersions(result));
        dirtyRef.current = false;
      } catch (err) {
        clinicalOk = false;
        if (!isNetworkError(err)) {
          handleSaveError(err, 'clinical_note', () => void attemptResync(), 'Không đồng bộ được ghi chú đã lưu tạm, vui lòng kiểm tra lại.');
        }
      }
    }

    if (d.length > 0 && !hasRestrictedDiagnosis(d)) {
      try {
        const result = await saveDiagnosesMutation.mutateAsync({ diagnoses: d.map((x) => ({ icd10Code: x.icd10Code, type: x.type, note: x.note })) });
        setDiagnoses(
          result.items.map((x) => ({ icd10Code: x.icd10Code, icd10Name: x.icd10Name, type: x.type, note: x.note ?? undefined, amendmentReason: x.amendmentReason })),
        );
      } catch (err) {
        diagnosesOk = false;
        if (!isNetworkError(err)) {
          handleSaveError(err, 'diagnosis', () => void attemptResync(), 'Không đồng bộ được chẩn đoán đã lưu tạm, vui lòng kiểm tra lại.');
        }
      }
    }

    if (clinicalOk && diagnosesOk) {
      offlineDraftDirtyRef.current = false;
      clearOfflineDraft(offlineDraftKey);
      setOfflineDraftPendingAt(null);
      setDraftSaved(true);
    }
  }

  // ENC-06 — thử gửi lại nháp offline ngay khi trình duyệt báo có mạng trở lại, CỘNG retry mỗi 15
  // giây trong lúc còn nháp chờ (dự phòng sự kiện `online` báo sai — mạng captive portal/proxy).
  useOnlineRetry(offlineDraftPendingAt !== null, () => void attemptResync());

  // Autosave ghi chú lâm sàng — CHỈ khi đang khám dở (chưa "Hoàn tất khám"): mỗi lần `clinical` đổi,
  // đợi ~4 giây ngừng gõ (debounce) rồi tự lưu lên server, không cần bác sĩ nhớ bấm "Lưu nháp". Lỗi
  // vận hành thật chủ dự án báo cáo: rời màn khám sang bệnh nhân khác khi chưa lưu → mất trắng nội
  // dung đang gõ dở (xem docs/DECISIONS.md). Sửa hồ sơ SAU khi đã hoàn tất KHÔNG autosave (phiên sửa
  // ngắn, chủ động — chỉ lưu khi bấm "Lưu thay đổi", tránh autosave âm thầm đụng break-glass).
  useEffect(() => {
    if (skipNextDirtyRef.current) {
      skipNextDirtyRef.current = false;
      return;
    }
    if (isCompleted) return;
    dirtyRef.current = true;
    const timer = setTimeout(() => void runAutosave(), 4000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ cần đổi `clinical` mới reset debounce, đọc các giá trị khác qua ref/closure lúc timer chạy là đủ mới.
  }, [clinical]);

  // Vừa mở khẩn phần hạn chế: bản đang hiện còn che thì lấy lại từ máy chủ (lúc còn che không sửa được nên không mất gì).
  useEffect(() => {
    const loaded = query.data?.diagnoses;
    if (!loaded || !hasRestrictedDiagnosis(diagnosesRef.current) || hasRestrictedDiagnosis(loaded)) return;
    setDiagnoses(loaded.map((d) => ({ icd10Code: d.icd10Code, icd10Name: d.icd10Name, type: d.type, note: d.note ?? undefined, amendmentReason: d.amendmentReason })));
  }, [query.data]);

  async function runAutosave() {
    if (!dirtyRef.current) return;
    const c = clinicalRef.current;
    if (!canSaveClinicalSilently(c)) return;
    try {
      const result = await saveClinicalNoteMutation.mutateAsync(buildClinicalNotePayload(c, clinicalVersionsRef.current));
      setClinicalVersions(extractClinicalVersions(result));
      dirtyRef.current = false;
      setDraftSaved(true);
    } catch (err) {
      // ENC-06 — mất mạng thật thì lưu nháp offline (banner rõ ràng, không còn "im lặng" như trước
      // — bug thật đã biết: tắt trình duyệt lúc offline mất trắng nội dung). Lỗi nghiệp vụ khác vẫn
      // im lặng như cũ — autosave chạy nền, không làm phiền bác sĩ đang gõ; vòng debounce kế tiếp
      // hoặc bấm "Lưu nháp" thủ công sẽ thử lại, lỗi dai dẳng sẽ lộ ra rõ ràng khi đó.
      if (isNetworkError(err)) {
        saveOfflineSnapshot(c, diagnosesRef.current);
      }
    }
  }

  // Rời trang HOẶC chuyển sang lượt khám khác (route `/encounters/:id` không remount khi chỉ đổi
  // `id`, xem chú thích `loadedForId`) mà còn nội dung chưa lưu — cố lưu 1 lần cuối trước khi state
  // của lượt khám này biến mất. Đóng closure trực tiếp qua `encounterId` (không qua ref) để cleanup
  // của ĐÚNG lượt khám cũ chạy với đúng id cũ — effect này tạo lại mỗi khi `encounterId` đổi, cleanup
  // của bản trước luôn gắn với `encounterId` tại thời điểm nó được tạo. Gọi thẳng API (không qua
  // mutation hook, vì hook đã gắn với `encounterId` MỚI ngay khi render lại) — không cập nhật state
  // sau đó vì component có thể đã rời màn hình khám hẳn.
  useEffect(() => {
    return () => {
      if (dirtyRef.current) {
        const c = clinicalRef.current;
        if (canSaveClinicalSilently(c)) {
          // ENC-06 — mất mạng đúng lúc rời trang thì lưu nháp offline thay vì nuốt lỗi hoàn toàn;
          // `loadedForId`/mount-effect của lượt khám này (nếu quay lại) sẽ tự khôi phục + đồng bộ.
          void saveClinicalNoteRaw(encounterId, buildClinicalNotePayload(c, clinicalVersionsRef.current)).catch((err) => {
            if (isNetworkError(err)) {
              writeOfflineDraft(`nexamed:encounter-draft:${encounterId}`, { clinical: c, diagnoses: diagnosesRef.current });
            }
          });
        }
        dirtyRef.current = false;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup phải gắn đúng `encounterId` lúc effect được tạo; các hàm/giá trị khác đọc qua ref (như mọi effect lưu cuối ở trang này).
  }, [encounterId]);

  // ENC-06 — lưới an toàn cuối cùng cho trường hợp ĐÓNG HẲN TAB/trình duyệt lúc offline (React
  // effect cleanup ở trên KHÔNG chắc chạy khi đóng tab, chỉ chạy chắc chắn khi unmount trong SPA).
  // Ghi đồng bộ (không await được `beforeunload`) thẳng vào `localStorage` — luôn thành công dù
  // mất mạng, vì không cần gọi server. Không cần kiểm tra `isNetworkError` ở đây vì không hề gọi
  // API — chỉ chụp nhanh state hiện có phòng hờ.
  useEffect(() => {
    function handleBeforeUnload() {
      if (dirtyRef.current || offlineDraftDirtyRef.current) {
        writeOfflineDraft(`nexamed:encounter-draft:${encounterId}`, { clinical: clinicalRef.current, diagnoses: diagnosesRef.current });
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [encounterId]);

  function setField(key: ClinicalKey, value: string) {
    setClinical((c) => ({ ...c, [key]: value }));
  }

  /** "Gợi ý theo cơ quan": chèn tiêu đề các cơ quan đã chọn vào CUỐI ô "Kết quả khám bộ phận" rồi đặt con trỏ sau dấu hai chấm của dòng đầu để bác sĩ gõ tiếp. */
  function handleInsertOrgans(keys: string[]) {
    const { text, caret } = insertOrganHeadings(clinical.regionalExam, keys);
    setField('regionalExam', text);
    window.setTimeout(() => {
      const el = document.getElementById('clinical-regional-exam');
      if (el instanceof HTMLTextAreaElement) {
        el.focus();
        el.setSelectionRange(caret, caret);
      }
    }, 0);
  }

  /**
   * Lỗi bị chặn `403 PERMISSION_DENIED` kèm `breakGlassAvailable` → mở dialog xin vượt quyền thay vì
   * chỉ hiện lỗi đỏ; `retry` gọi lại đúng thao tác vừa bị chặn sau khi xin thành công. Lỗi khác thì
   * hiện `formError` như cũ. Dùng chung cho mọi thao tác lưu ở màn hình này (chẩn đoán/ghi chú).
   */
  function handleSaveError(err: unknown, entityType: string, retry: () => void, fallbackMessage: string) {
    if (err instanceof ApiError && err.code === 'PERMISSION_DENIED' && (err.details as { breakGlassAvailable?: boolean } | undefined)?.breakGlassAvailable) {
      setBreakGlassPrompt({ entityType, retry });
      return;
    }
    setFormError(err instanceof ApiError ? err.message : fallbackMessage);
  }

  /**
   * Lưu ngay mỗi lần thêm/xoá/đổi bệnh chính — giữ bất biến "đúng 1 PRIMARY" tại mọi thời điểm nên
   * an toàn để gọi API luôn (không cần nút "Lưu" riêng cho khối chẩn đoán). Danh sách rỗng thì CHỈ
   * cập nhật UI cục bộ (API bắt buộc tối thiểu 1 dòng) — dữ liệu đã lưu trước đó trên server giữ
   * nguyên cho tới khi có ít nhất 1 chẩn đoán trở lại. Cũng dùng lại đúng hàm này khi sửa chẩn đoán
   * SAU khi đã "Hoàn tất khám" (backend đã mở khoá — xem `docs/DECISIONS.md`), chỉ khác ở chỗ UI gọi
   * hàm này có bị ẩn hay không (`canEditNow`, xem JSX bên dưới).
   */
  async function persistDiagnoses(next: DiagnosisDraft[]) {
    setFormError(null);
    try {
      const result = await saveDiagnosesMutation.mutateAsync({
        diagnoses: next.map((d) => ({ icd10Code: d.icd10Code, type: d.type, note: d.note })),
      });
      setDiagnoses(
        result.items.map((d) => ({ icd10Code: d.icd10Code, icd10Name: d.icd10Name, type: d.type, note: d.note ?? undefined, amendmentReason: d.amendmentReason })),
      );
    } catch (err) {
      // ENC-06 — mất mạng: vẫn ÁP DỤNG thay đổi cục bộ (đúng ý định bác sĩ vừa bấm, khác hành vi cũ
      // là giữ nguyên danh sách trước đó khi lưu thất bại) + lưu nháp offline, KHÔNG hiện lỗi đỏ (sẽ
      // tự đồng bộ khi có mạng). Lỗi nghiệp vụ khác (409/403...) giữ nguyên hành vi cũ.
      if (isNetworkError(err)) {
        setDiagnoses(next);
        saveOfflineSnapshot(clinicalRef.current, next);
        return;
      }
      handleSaveError(err, 'diagnosis', () => void persistDiagnoses(next), 'Không lưu được chẩn đoán, vui lòng thử lại.');
    }
  }

  function handleAddDiagnosis(item: { icd10Code: string; icd10Name: string }) {
    const type: DiagnosisType = diagnoses.length === 0 ? 'PRIMARY' : 'SECONDARY';
    void persistDiagnoses([...diagnoses, { icd10Code: item.icd10Code, icd10Name: item.icd10Name, type }]);
  }

  function handleAddSuggestion(item: DiagnosisSuggestionItem, group: DiagnosisSuggestionGroup) {
    learnedPairsRef.current.set(`${group.phraseKey}|${item.icd10Code}`, { phraseKey: group.phraseKey, icd10Code: item.icd10Code });
    handleAddDiagnosis({ icd10Code: item.icd10Code, icd10Name: item.icd10Name });
  }

  function handleSetPrimary(code: string) {
    void persistDiagnoses(diagnoses.map((d) => ({ ...d, type: d.icd10Code === code ? 'PRIMARY' : 'SECONDARY' })));
  }

  function handleRemoveDiagnosis(code: string) {
    const removed = diagnoses.find((d) => d.icd10Code === code);
    const remaining = diagnoses.filter((d) => d.icd10Code !== code);
    if (removed?.type === 'PRIMARY' && remaining.length > 0 && !remaining.some((d) => d.type === 'PRIMARY')) {
      remaining[0] = { ...remaining[0]!, type: 'PRIMARY' };
    }
    void persistDiagnoses(remaining);
  }

  /** "Đính chính chẩn đoán" (Sprint 5, S5-02/03) — chỉ mở được sau khi đã ký (`isCompleted`). */
  function openDiagnosisAmend() {
    setDiagnosisAmendItems(diagnoses);
    setDiagnosisAmendOpen(true);
  }

  async function handleDiagnosisAmendSubmit(items: DiagnosisDraft[], reason: string, learnedPairs: LearnedDiagnosisPair[]) {
    if (reason === '' || items.length === 0) return;
    try {
      const result = await amendDiagnosesMutation.mutateAsync({
        diagnoses: items.map((d) => ({ icd10Code: d.icd10Code, type: d.type, note: d.note })),
        amendmentReason: reason,
        // Học "cụm từ ↔ mã" từ gợi ý bấm trong dialog (#206) — server tự bỏ qua khi phòng khám chưa bật "Học từ lịch sử chọn mã".
        ...(learnedPairs.length > 0 ? { learnedPairs } : {}),
      });
      // Đồng bộ NGAY state cục bộ từ bản đính chính vừa lưu — cùng khuôn `persistDiagnoses()`, vì
      // `diagnoses` không tự đồng bộ lại từ `query.data` sau lần nạp đầu (xem `loadedForId`).
      setDiagnoses(result.items.map((d) => ({ icd10Code: d.icd10Code, icd10Name: d.icd10Name, type: d.type, note: d.note ?? undefined, amendmentReason: d.amendmentReason })));
      setDiagnosisAmendOpen(false);
    } catch (err) {
      handleSaveError(err, 'diagnosis', () => void handleDiagnosisAmendSubmit(items, reason, learnedPairs), 'Không lưu được bản đính chính, vui lòng thử lại.');
    }
  }

  /** "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — chỉ gửi lên MỤC THỰC SỰ đổi nội dung so với bản đã ký, tránh tạo lịch sử vô ích cho mục không đổi. */
  function openClinicalAmend() {
    setClinicalAmendDraft(clinical);
    setClinicalAmendReason('');
    setClinicalAmendOpen(true);
  }

  async function handleClinicalAmendSubmit() {
    if (clinicalAmendReason.trim() === '') return;
    const changedKeys = CLINICAL_AMEND_KEYS.filter((key) => clinicalAmendDraft[key] !== clinical[key]);
    if (changedKeys.length === 0) return;
    try {
      const result = await amendClinicalNoteMutation.mutateAsync({
        amendmentReason: clinicalAmendReason.trim(),
        sections: changedKeys.map((key) => ({
          section: CLINICAL_SECTION_CODE[key],
          content: clinicalAmendDraft[key],
          version: clinicalVersions[key],
        })),
      });
      // Đồng bộ NGAY state cục bộ từ bản đính chính vừa lưu — cùng lý do `handleDiagnosisAmendSubmit()`.
      setClinical((prev) => ({ ...prev, ...Object.fromEntries(CLINICAL_AMEND_KEYS.map((key) => [key, clinicalAmendDraft[key]])) }));
      setClinicalVersions(extractClinicalVersions(result));
      setClinicalAmendOpen(false);
    } catch (err) {
      handleSaveError(err, 'clinical_note', () => void handleClinicalAmendSubmit(), 'Không lưu được bản đính chính, vui lòng thử lại.');
    }
  }

  /** "Đính chính điều trị" (#222) — gửi CHỈ phần thực sự đổi (Nội dung điều trị, Lời dặn, hướng điều trị/ngày hẹn) cùng 1 lý do, 1 transaction. */
  async function handleTreatmentAmendSubmit(values: TreatmentAmendValues, reason: string) {
    const sections: { section: ClinicalNoteSection; content: string; version: number | undefined }[] = [];
    if (values.content !== clinical.plan) sections.push({ section: 'PLAN', content: values.content, version: clinicalVersions.plan });
    if (values.advice !== clinical.doctorAdvice) sections.push({ section: 'DOCTOR_ADVICE', content: values.advice, version: clinicalVersions.doctorAdvice });
    const planChanged = !sameTreatmentPlan(values.plan, clinical.treatmentPlan);
    if (sections.length === 0 && !planChanged) return;
    try {
      const result = await amendClinicalNoteMutation.mutateAsync({
        amendmentReason: reason,
        sections,
        ...(planChanged ? { treatmentPlan: toTreatmentPlanPayload(values.plan, clinicalVersions.treatmentPlan) } : {}),
      });
      setClinical((prev) => ({ ...prev, plan: result.plan?.content ?? '', doctorAdvice: result.doctorAdvice?.content ?? '', treatmentPlan: treatmentPlanFromServer(result.treatmentPlan) }));
      setClinicalVersions(extractClinicalVersions(result));
      setTreatmentAmendOpen(false);
    } catch (err) {
      handleSaveError(err, 'clinical_note', () => void handleTreatmentAmendSubmit(values, reason), 'Không lưu được bản đính chính, vui lòng thử lại.');
    }
  }

  /** "Lưu nháp" (đang khám) HOẶC "Lưu thay đổi" (đang sửa lại sau khi đã "Hoàn tất khám", `editingCompleted=true`) — cùng 1 hàm, tự thoát chế độ sửa sau khi lưu xong nếu đang ở nhánh sau. */
  async function handleSaveDraft() {
    setFormError(null);
    setDraftSaved(false);
    if (!hasRequiredClinicalFields(clinical)) {
      setFormError('"Lý do khám" và "Chẩn đoán" là bắt buộc.');
      return;
    }
    const planError = treatmentPlanError(clinical.treatmentPlan, examDate);
    if (planError) {
      setFormError(planError);
      setActiveTabId('section-dieutri');
      return;
    }
    try {
      const result = await saveClinicalNoteMutation.mutateAsync(buildClinicalNotePayload(clinical, clinicalVersions));
      setClinicalVersions(extractClinicalVersions(result));
      dirtyRef.current = false;
      setDraftSaved(true);
      if (editingCompleted) setEditingCompleted(false);
    } catch (err) {
      // ENC-06 — bấm "Lưu nháp"/"Lưu thay đổi" thủ công đúng lúc mất mạng: lưu nháp offline thay vì
      // báo lỗi đỏ chung chung, tự đồng bộ khi có mạng lại (không thoát chế độ sửa, giữ nguyên form).
      if (isNetworkError(err)) {
        saveOfflineSnapshot(clinical, diagnosesRef.current);
        return;
      }
      handleSaveError(err, 'clinical_note', () => void handleSaveDraft(), 'Không lưu được ghi chú, vui lòng thử lại.');
    }
  }

  /** "Huỷ" lúc đang sửa lại một lượt khám đã hoàn tất — bỏ mọi thay đổi cục bộ chưa lưu, nạp lại đúng dữ liệu thật trên server. */
  async function handleCancelEdit() {
    setFormError(null);
    const result = await query.refetch();
    if (result.data) populateFromServer(result.data);
    setEditingCompleted(false);
  }

  async function handleComplete() {
    setFormError(null);
    // Bảo hiểm cuối trước khi hoàn tất: còn nội dung ghi chú/dị ứng chưa lưu (chưa kịp tới mốc
    // autosave) thì LƯU TRƯỚC, chỉ hoàn tất khi lưu thành công — lỗi vận hành thật chủ dự án báo cáo
    // (trước đây "Hoàn tất khám" không quan tâm ghi chú đã lưu hay chưa, xem lại thì nội dung mất).
    if (dirtyRef.current) {
      const c = clinicalRef.current;
      if (!hasRequiredClinicalFields(c)) {
        setFormError('"Lý do khám" và "Chẩn đoán" là bắt buộc trước khi hoàn tất khám.');
        return;
      }
      const planError = treatmentPlanError(c.treatmentPlan, examDate);
      if (planError) {
        setFormError(planError);
        setActiveTabId('section-dieutri');
        return;
      }
      try {
        const result = await saveClinicalNoteMutation.mutateAsync(buildClinicalNotePayload(c, clinicalVersionsRef.current));
        setClinicalVersions(extractClinicalVersions(result));
        dirtyRef.current = false;
      } catch (err) {
        handleSaveError(err, 'clinical_note', () => void handleComplete(), 'Không lưu được ghi chú trước khi hoàn tất, vui lòng thử lại.');
        return;
      }
    }
    if (!diagnoses.some((d) => d.type === 'PRIMARY')) {
      setFormError('Phải có ít nhất một chẩn đoán chính trước khi hoàn tất khám.');
      return;
    }
    if (vaccinationPendingRef.current) {
      setFormError('Còn chỉ định tiêm chưa ký. Hãy ký hoặc bỏ các mũi ở tab "Chỉ định tiêm" trước khi hoàn tất khám.');
      setActiveTabId('section-tiem');
      return;
    }
    try {
      const learnedPairs = [...learnedPairsRef.current.values()];
      await completeMutation.mutateAsync({ version: query.data!.encounter.version, ...(learnedPairs.length > 0 ? { learnedPairs } : {}) });
      setShowCompleteSuccessDialog(true);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Không hoàn tất được lượt khám, vui lòng thử lại.');
      if (err instanceof ApiError && err.code === 'VACCINATION_ORDER_DRAFT_PENDING') setActiveTabId('section-tiem');
    }
  }

  const savingDraft = saveClinicalNoteMutation.isPending || updatePatientMutation.isPending;
  useHotkeys(
    query.isSuccess && canEditDraft
      ? {
          F8: savingDraft ? undefined : () => void handleSaveDraft(),
          // Chưa có chẩn đoán chính thì không hỏi, để `handleComplete` báo thiếu ngay.
          F9: savingDraft || completeMutation.isPending ? undefined : () => (diagnoses.some((d) => d.type === 'PRIMARY') ? setConfirmCompleteOpen(true) : void handleComplete()),
        }
      : {},
  );

  if (query.isPending) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  if (query.isError) {
    // 404 = không tồn tại HOẶC thuộc chi nhánh khác (máy chủ không phân biệt) → trang "Không có quyền xem" có lối quay lại.
    return (
      <RecordLoadError
        error={query.error}
        fallbackMessage="Không tải được dữ liệu lượt khám."
        onRetry={() => void query.refetch()}
        fallbackTo="/reception/doctor-queue"
        fallbackLabel="Về Hàng đợi khám"
      />
    );
  }

  const { encounter, patient, vitalSigns, history, prescription, insurance } = query.data;
  const bmi =
    vitalSigns?.weightGram && vitalSigns.heightMm
      ? vitalSigns.weightGram / 1000 / (vitalSigns.heightMm / 1000) ** 2
      : null;
  const bmiClass = bmi != null ? classifyBmi(bmi) : null;
  const warningFields = new Set((vitalSigns?.warnings ?? []).map((w) => w.field));
  const encounterCaps = capabilitiesOf([encounter.specialty]);
  const examMode = !isCompleted ? 'edit' : editingCompleted ? 'amend' : 'view';
  const openExamDialog = (kind: 'postpartum' | 'gyn') => {
    setActiveTabId('section-kham');
    setExamDialog(kind);
  };
  const followUpBinding = {
    date: clinical.treatmentPlan.directions.includes('FOLLOW_UP') ? clinical.treatmentPlan.followUpDate : null,
    validate: (date: string) => treatmentPlanError({ directions: ['FOLLOW_UP'], followUpDate: date }, examDate),
    onChange: (date: string | null) =>
      setClinical((c) => {
        const others = c.treatmentPlan.directions.filter((d) => d !== 'FOLLOW_UP');
        return { ...c, treatmentPlan: { directions: date ? [...others, 'FOLLOW_UP'] : others, followUpDate: date } };
      }),
  };
  const receptionTypeName = encounter.receptionTypeCode
    ? (receptionTypeCatalogQuery.data?.items.find((i) => i.code === encounter.receptionTypeCode)?.name ?? null)
    : null;

  function handlePatientHistoryChange(values: PatientFormValues) {
    const payload = buildHistoryUpdatePayload(values, query.data!.patient.version);
    updatePatientMutation.mutate(payload, {
      onSuccess: () => void query.refetch(),
      onError: (err) => handleSaveError(err, 'patient', () => handlePatientHistoryChange(values), 'Không lưu được tiền sử, vui lòng thử lại.'),
    });
  }

  return (
    <div className="flex h-full flex-col">
      {/* Banner bệnh nhân + sinh hiệu (cố định, không cuộn theo nội dung) — 2 tầng rõ rệt: định
          danh chính (tên + mã lượt khám + cảnh báo dị ứng) tách hẳn khỏi dòng metadata có nhãn
          (Mã BN/Tuổi/Giới/SĐT, đúng mẫu tham khảo chủ dự án gửi), và khối sinh hiệu neo cố định bên
          phải (`flex-shrink-0`) — không dồn chung 1 hàng khiến vỡ dòng ở 1366px (CLAUDE.md mục 6). */}
      <div className="flex flex-shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-5 py-3 shadow-sm">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-lg font-semibold text-slate-900">{patient.fullName}</h1>
            <span className="whitespace-nowrap rounded-full bg-brand-teal-tint px-2.5 py-0.5 text-[11px] font-semibold text-brand-teal-active">
              {encounter.encounterNo}
            </span>
            {!canReadEpisodes && <OpenPregnancyBadge patient={patient} />}
            <InsuranceBadge badge={insurance} cardNo={insurance?.cardNo} cardNoUnreadable={insurance?.cardNoUnreadable} />
            {isCompleted && (
              <span className="flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                <CheckCircle size={12} weight="fill" aria-hidden="true" />
                {editingCompleted ? 'Đang chỉnh sửa thông tin' : `Đã hoàn tất${encounter.completedAt ? ` · ${formatHistoryDate(encounter.completedAt)}` : ''}`}
              </span>
            )}
            {patient.allergens.length > 0 && <AllergyBanner allergens={patient.allergens} />}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <InfoPill icon={IdentificationBadge} label="Mã BN" accent>
              {patient.patientCode}
            </InfoPill>
            <InfoPill icon={CalendarBlank} label="Tuổi">
              {computeAgeLabel(patient.dob)}
            </InfoPill>
            <InfoPill icon={UsersThree} label="Giới">
              {GENDER_LABEL[patient.gender] ?? patient.gender}
            </InfoPill>
            <InfoPill icon={Phone} label="SĐT">
              {patient.phone}
            </InfoPill>
            {(encounter.specialty !== 'general' || branchSpecialties.length > 1) && (
              <InfoPill icon={SPECIALTY_CHOICES[enabledSpecialtyIds([encounter.specialty])[0]!].icon} label="Lượt khám">
                {specialtyLabel(encounter.specialty)}
              </InfoPill>
            )}
            {receptionTypeName && (
              <span className="whitespace-nowrap rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                {receptionTypeName}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-shrink-0 items-center gap-2">
          {vitalSigns ? (
            <div className="flex items-stretch divide-x divide-slate-300 rounded-lg border border-slate-200 bg-slate-100">
              <VitalChip label="Mạch" value={vitalSigns.pulse} unit="l/p" tier={warningFields.has('pulse') ? 'danger' : 'normal'} />
              <VitalChip
                label="Huyết áp"
                value={vitalSigns.bpSystolic != null && vitalSigns.bpDiastolic != null ? `${vitalSigns.bpSystolic}/${vitalSigns.bpDiastolic}` : null}
                unit="mmHg"
                tier={warningFields.has('bpSystolic') || warningFields.has('bpDiastolic') ? 'danger' : 'normal'}
              />
              <VitalChip
                label="Nhiệt độ"
                value={vitalSigns.temperatureC}
                unit="°C"
                tier={warningFields.has('temperatureC') ? 'danger' : 'normal'}
              />
              <VitalChip label="SpO2" value={vitalSigns.spo2} unit="%" tier={warningFields.has('spo2') ? 'danger' : 'normal'} />
              <VitalChip
                label="Cân nặng"
                value={formatWeightKg(vitalSigns.weightGram, encounterCaps.weightStepGram)}
                unit="kg"
                tier={warningFields.has('weightGram') ? 'danger' : 'normal'}
              />
              {vitalSigns.headCircumferenceMm != null && (
                <VitalChip label="Vòng đầu" value={String(vitalSigns.headCircumferenceMm / 10).replace('.', ',')} unit="cm" tier={warningFields.has('headCircumferenceMm') ? 'danger' : 'normal'} />
              )}
              <VitalChip
                label="BMI"
                value={bmi != null ? bmi.toFixed(1) : null}
                unit=""
                tier={bmi != null ? bmiClass?.tier : 'normal'}
                sublabel={bmiClass?.label}
              />
            </div>
          ) : (
            <span className="text-xs text-slate-400">Chưa có dữ liệu sinh hiệu</span>
          )}
          {/* "Xem diễn biến" (#317): mở hộp Diễn biến ở tab Sinh hiệu — luôn có, kể cả khi lượt khám đã hoàn tất. */}
          {(canSeeVitalProgress || canSeeLabProgress) && (
            <button
              type="button"
              onClick={() => setProgressTab(canSeeVitalProgress ? 'vitals' : 'lab')}
              title="Xem diễn biến"
              aria-label="Xem diễn biến sinh hiệu và chỉ số xét nghiệm"
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600"
            >
              <ChartLineUp size={15} weight="bold" aria-hidden="true" />
            </button>
          )}
          {/* Nhập/đo lại sinh hiệu chỉ hợp lệ khi CHECKED_IN/IN_CONSULTATION (backend chặn cứng, REC-02/03)
              — ẩn hẳn khi đã "Hoàn tất khám" thay vì hiện nút rồi báo lỗi khi bấm. */}
          {!isCompleted && !isCancelled && (
            <button
              type="button"
              onClick={() => setVitalsDialogOpen(true)}
              title={vitalSigns ? 'Cập nhật sinh hiệu' : 'Bổ sung sinh hiệu'}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600"
            >
              {vitalSigns ? <PencilSimple size={14} weight="bold" aria-hidden="true" /> : <Plus size={15} weight="bold" aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>

      <ConsultationEpisodeBar patient={patient} encounter={{ id: encounterId, specialty: encounter.specialty, careEpisodeId: encounter.careEpisodeId, visitOn: examDate }} readOnly={isCancelled} onPostpartumExam={() => openExamDialog('postpartum')} onGynExam={() => openExamDialog('gyn')} />

      {progressTab !== null && (
        <PatientProgressDialog
          patientId={patient.id}
          patientName={patient.fullName}
          patientCode={patient.patientCode}
          gender={patient.gender}
          ageYears={calculateAgeYears(patient.dob)}
          initialTab={progressTab}
          canSeeLab={canSeeLabProgress}
          canSeeVitals={canSeeVitalProgress}
          onClose={() => setProgressTab(null)}
        />
      )}

      {vitalsDialogOpen && (
        <VitalSignsDialog encounterId={encounterId} patient={patient} doctorId={encounter.doctorId} current={vitalSigns} specialty={encounter.specialty} patientDob={patient.dob} inPregnancy={encounter.careEpisodeId !== null} onClose={() => setVitalsDialogOpen(false)} />
      )}

      {openHistoryItem && (
        <EncounterHistoryDetailDialog
          encounterId={openHistoryItem.encounterId}
          doctorName={openHistoryItem.doctorName}
          onClose={() => setOpenHistoryItem(null)}
        />
      )}

      {/* Không gian làm việc chính — chia đôi */}
      <div className="flex min-h-0 flex-1 bg-slate-50">
        {/* Panel trái — 2 tab riêng biệt "Tiền sử bệnh"/"Lịch sử khám" (thay cột cuộn chung 1 khối
            trước đây — giải quyết triệt để thiếu không gian, giúp bác sĩ tập trung đúng luồng đang
            cần). Tab mặc định chọn theo `historyPanelTab` lúc nạp dữ liệu (xem effect nạp bản nháp):
            bệnh nhân MỚI (chưa có lượt khám nào) → "Tiền sử bệnh"; bệnh nhân CŨ → "Lịch sử khám". Đã
            bỏ dải "Khách đang chờ" (theo yêu cầu chủ dự án) — điều hướng giữa các bệnh nhân quay lại
            "Hàng đợi khám". */}
        <aside className="flex w-[384px] min-h-0 flex-shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex h-11 flex-shrink-0 border-b border-slate-200">
            <button
              type="button"
              onClick={() => setHistoryPanelTab('personal')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 text-xs font-semibold uppercase tracking-wide ${
                historyPanelTab === 'personal' ? 'border-blue-600 bg-blue-50/60 text-blue-700' : 'border-transparent text-slate-500 hover:text-blue-600'
              }`}
            >
              <Warning size={13} weight="bold" aria-hidden="true" />
              Tiền sử bệnh
            </button>
            <button
              type="button"
              onClick={() => setHistoryPanelTab('visits')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 text-xs font-semibold uppercase tracking-wide ${
                historyPanelTab === 'visits' ? 'border-blue-600 bg-blue-50/60 text-blue-700' : 'border-transparent text-slate-500 hover:text-blue-600'
              }`}
            >
              <ClockCounterClockwise size={13} weight="bold" aria-hidden="true" />
              Lịch sử khám
            </button>
          </div>

          {historyPanelTab === 'personal' && (
            <div className="scroll-hover flex-1 overflow-y-auto p-3">
              <FrameCollapseContext.Provider value={frameCollapse}>
              <div className="flex flex-col gap-3">
                {encounterCaps.pregnancyEpisode && encounter.careEpisodeId !== null && <PostpartumSwitch encounterId={encounterId} pregnancy={<PreviousAntenatalCard encounterId={encounterId} patient={patient} />} postpartum={null} />}

                {patient.gender !== 'male' && <ObgynHistoryCard patient={patient} variant="consult" showEmpty={encounterCaps.obgynRecords} />}

                <BirthHistoryConsultCard patientId={patient.id} patientName={patient.fullName} />

                {encounterCaps.growthChart && calculateAgeYears(patient.dob) <= GROWTH_MAX_AGE_YEARS && <GrowthConsultCard patientId={patient.id} patientName={patient.fullName} patientCode={patient.patientCode} />}

                <HistoryBoxCard title="Tiền sử dị ứng" frameKey="allergy" onAdd={() => setHistoryDialogOpen(true)}>
                  {patient.allergens.length === 0 ? (
                    <p className="text-[13px] text-slate-400">Chưa ghi nhận dị ứng nào.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {patient.allergens.map((a) => (
                        <span key={a.id} className="rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-[12px] font-semibold text-rose-700">
                          {a.name} <span className="font-medium text-rose-500">({a.allergenGroupName})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </HistoryBoxCard>

                <PersonalHistoryCard restricted={patient.hasRestrictedHistory} onViewRestricted={() => setRestrictedDialogOpen(true)} conditions={patient.conditions} personalHistory={patient.personalHistory} onAdd={() => setHistoryDialogOpen(true)} />

                <FamilyHistoryCard restricted={patient.hasRestrictedHistory} familyHistoryRows={patient.familyHistoryRows} onAdd={() => setHistoryDialogOpen(true)} />
              </div>
              </FrameCollapseContext.Provider>
            </div>
          )}

          {historyPanelTab === 'visits' && (
            <div className="scroll-hover flex-1 overflow-y-auto p-3">
              {history.length === 0 && <p className="px-1 py-2 text-xs text-slate-400">Chưa có lượt khám nào trước đây.</p>}
              {history.length > 0 && (
                <>
                  <SectionLabel>Lần khám gần nhất</SectionLabel>
                  <HistoryCard item={history[0]!} highlighted onOpen={() => setOpenHistoryItem(history[0]!)} />
                </>
              )}
              {history.length > 1 && (
                <>
                  <SectionLabel className="mt-3">Lịch sử cũ hơn</SectionLabel>
                  <div className="flex flex-col gap-2">
                    {history.slice(1).map((item) => (
                      <HistoryCard key={item.encounterId} item={item} onOpen={() => setOpenHistoryItem(item)} />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </aside>

        {/* Panel phải — khu vực làm việc */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Thanh tab không cuộn ngang (docs/DECISIONS.md #300): hiện vừa đủ, tab còn lại vào nút "Thêm"; tab đang chọn luôn hiện. Icon chỉ hiện từ 1440px. */}
          <OverflowTabs
            ariaLabel="Các phần của màn khám"
            active={activeTabId}
            onChange={setActiveTabId}
            tabs={TABS.filter((tab) =>
              tab.id === 'section-hinhanh' ? canSeeImages : tab.id === 'section-vattu' ? canSeeConsumption : tab.id === 'section-tiem' ? canSeeVaccination : (tab.id !== 'section-chidinh' && tab.id !== 'section-ketqua') || canSeeClinicalOrders,
            ).map((tab) => ({
              id: tab.id,
              label: tab.label,
              shortLabel: tab.shortLabel,
              priority: tab.priority,
              icon: tab.icon,
              badge: tab.id === 'section-chidinh' ? clinicalOrderCount : tab.id === 'section-ketqua' ? resultReadyCount : tab.id === 'section-hinhanh' ? imageCount : undefined,
              badgeTone: tab.id === 'section-ketqua' ? ('green' as const) : ('blue' as const),
              trailing:
                tab.id === 'section-kham' && diagnoses.some((d) => d.type === 'PRIMARY')
                  ? (isActive: boolean) => <CheckCircle size={13} weight="fill" className={isActive ? 'text-white' : 'text-emerald-500'} aria-label="Đã có chẩn đoán chính" />
                  : undefined,
            }))}
          />

          <div ref={tabScrollRef} className="scroll-hover flex-1 overflow-y-auto p-4">
            {activeTabId === 'section-kham' && (
            <div className="flex flex-col gap-6">
              {/* "THÔNG TIN KHÁM LÂM SÀNG" — MỘT khung duy nhất (không tách 3 khung riêng như bản
                  trước), gộp Tiền sử/Thăm khám/Chẩn đoán bằng tiêu đề phụ nhẹ bên trong; ô nhập rút
                  gọn ~50% (`Textarea dense`) và lưới 3 cột để gọn hơn, theo phản hồi chủ dự án. */}
              <div className="relative rounded-lg border border-slate-200 bg-white p-5 pt-8 shadow-sm">
                <span className="absolute -top-3 left-4 flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">
                  <Stethoscope size={12} weight="bold" aria-hidden="true" />
                  Thông tin khám lâm sàng
                </span>

                {/* "Tiền sử" (dị ứng/bệnh lý nền/thói quen/gia đình) đã chuyển sang panel trái
                    (3 khung riêng, có nút "+ Thêm" mở `PatientHistoryDialog`) — không còn hiện ở
                    đây, tránh trùng lặp 2 nơi cùng đọc chung một dữ liệu (theo yêu cầu chủ dự án). */}
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">Thăm khám</h3>
                  {isCompleted && editingCompleted && (
                    <button type="button" onClick={openClinicalAmend} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
                      <PencilSimple size={13} weight="bold" aria-hidden="true" />
                      Đính chính ghi chú khám
                    </button>
                  )}
                </div>
                {isCompleted && query.data!.clinicalNote.reasonForVisit?.signedAt && (
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle size={13} weight="fill" aria-hidden="true" />
                    Đã ký lúc {new Date(query.data!.clinicalNote.reasonForVisit.signedAt).toLocaleString('vi-VN')}
                    {query.data!.clinicalNote.reasonForVisit.amendmentReason && ' (bản đính chính)'}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <Textarea
                    id="clinical-reason"
                    label="Lý do khám"
                    required
                    dense
                    rows={2}
                    value={clinical.reasonForVisit}
                    onChange={(e) => setField('reasonForVisit', e.target.value)}
                    readOnly={!canEditDraft}
                  />
                  <Textarea
                    id="clinical-illness-progress"
                    label="Quá trình bệnh lý"
                    dense
                    rows={2}
                    value={clinical.illnessProgress}
                    onChange={(e) => setField('illnessProgress', e.target.value)}
                    readOnly={!canEditDraft}
                  />
                  <div>
                    <Textarea
                      id="clinical-preliminary-diagnosis"
                      label="Chẩn đoán"
                      required
                      dense
                      rows={2}
                      value={clinical.preliminaryDiagnosis}
                      onChange={(e) => setField('preliminaryDiagnosis', e.target.value)}
                      onKeyDown={(e) => {
                        // Vào khối gợi ý mã ICD-10 bằng bàn phím (không chiếm Tab): Alt+↓, Ctrl+↓, hoặc ↓ khi con trỏ
                        // đang ở CUỐI ô (dòng cuối). Nhiều bộ gõ/tiện ích Windows chiếm Alt+phím nên có 3 đường vào.
                        if (e.key !== 'ArrowDown' && e.code !== 'ArrowDown') return;
                        const el = e.currentTarget;
                        const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
                        if ((e.altKey || e.ctrlKey || (atEnd && !e.shiftKey && !e.metaKey)) && suggestionPanelRef.current?.focusFirst()) {
                          e.preventDefault();
                        }
                      }}
                      readOnly={!canEditDraft}
                    />
                    {suggestionsActive && suggestionCodeCount > 0 && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-blue-700" aria-live="polite">
                        {suggestionGroups.length} cụm · {suggestionCodeCount} mã gợi ý ở mục ICD-10 bên dưới
                        <button
                          type="button"
                          onClick={() => suggestionPanelRef.current?.focusFirst()}
                          className="font-semibold underline underline-offset-2 hover:text-blue-800"
                        >
                          Xem (↓ hoặc Alt+↓)
                        </button>
                      </p>
                    )}
                  </div>
                  <Textarea
                    id="clinical-general-exam"
                    label="Kết quả khám toàn thân"
                    dense
                    rows={2}
                    value={clinical.generalExam}
                    onChange={(e) => setField('generalExam', e.target.value)}
                    readOnly={!canEditDraft}
                  />
                  <div>
                    {/* `h-5` = đúng cao một dòng nhãn (như ô "Kết quả khám toàn thân" bên cạnh): nút icon 28px tràn ra ngoài hàng chứ không đẩy ô nhập xuống làm lệch hai ô. */}
                    <div className="mb-1 flex h-5 items-center justify-between gap-2">
                      <label htmlFor="clinical-regional-exam" className="text-sm font-semibold text-slate-800">
                        Kết quả khám bộ phận
                      </label>
                      {canEditDraft && <OrganSuggestionMenu idPrefix="regional-exam-organ" text={clinical.regionalExam} onInsert={handleInsertOrgans} />}
                    </div>
                    <Textarea
                      id="clinical-regional-exam"
                      label="Kết quả khám bộ phận"
                      hideLabel
                      dense
                      rows={5}
                      value={clinical.regionalExam}
                      onChange={(e) => setField('regionalExam', e.target.value)}
                      readOnly={!canEditDraft}
                    />
                  </div>
                </div>

                {encounterCaps.pregnancyEpisode && !isCancelled && patient.gender !== 'male' && (
                  <MaternityPackBlock encounterId={encounter.id} patient={patient} pregnant={encounter.careEpisodeId !== null} open={!isCompleted} />
                )}

                {encounterCaps.pregnancyEpisode && encounter.careEpisodeId !== null && !isCancelled && (
                  <PostpartumSwitch
                    encounterId={encounter.id}
                    pregnancy={
                      <>
                        {!isCompleted && <MilestoneBlock patient={patient} careEpisodeId={encounter.careEpisodeId} encounterId={encounter.id} editable={encounter.status === 'IN_CONSULTATION'} />}
                        <UltrasoundEncounterBlock patient={patient} careEpisodeId={encounter.careEpisodeId} encounterId={encounter.id} />
                        <AntenatalExamBlock encounterId={encounter.id} patient={patient} mode={examMode} followUp={followUpBinding} onEditVitals={() => setVitalsDialogOpen(true)} />
                      </>
                    }
                    postpartum={
                      <PostpartumExamBlock
                        encounter={encounter}
                        patient={patient}
                        mode={examMode}
                        followUp={followUpBinding}
                        open={examDialog === 'postpartum'}
                        onOpenChange={(open) => setExamDialog(open ? 'postpartum' : null)}
                        onEditVitals={() => setVitalsDialogOpen(true)}
                      />
                    }
                  />
                )}

                {encounterCaps.obgynRecords && !isCancelled && (
                  <GynecologicalExamBlock encounterId={encounter.id} encounterNo={encounter.encounterNo} patientName={patient.fullName} mode={examMode} open={examDialog === 'gyn'} onOpenChange={(open) => setExamDialog(open ? 'gyn' : null)} />
                )}
                {encounterCaps.obgynRecords && !isCancelled && patient.gender !== 'male' && (
                  <GynCareBlocks
                    encounterId={encounter.id}
                    patient={patient}
                    ordering={encounter.status === 'IN_CONSULTATION'}
                    onOrderProcedure={
                      encounter.status === 'IN_CONSULTATION' && canSeeClinicalOrders && canOrderServices
                        ? () => {
                            setOrderKind('PROCEDURE');
                            setActiveTabId('section-chidinh');
                          }
                        : null
                    }
                  />
                )}
                {encounterCaps.obgynRecords && !isCancelled && patient.gender !== 'male' && (
                  <AbortionRecordBlock encounterId={encounter.id} patient={patient} prescriptionItems={prescription?.items ?? []} onOpenPrescription={() => setActiveTabId('section-donthuoc')} />
                )}

                {/* Cùng kiểu với các ô khác của form: nhãn thường, ô tìm viền thường, không khung màu (chủ dự án chê khung xanh kèm dải hổ phách, 28/12/2026). */}
                <div className="mt-4">
                <div className="mb-1 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-800">
                    Chẩn đoán bệnh (ICD-10) <span className="text-rose-500">*</span>
                  </h3>
                  {isCompleted && editingCompleted && !diagnosesLocked && (
                    <button type="button" onClick={openDiagnosisAmend} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
                      <PencilSimple size={13} weight="bold" aria-hidden="true" />
                      Đính chính chẩn đoán
                    </button>
                  )}
                </div>
                {/* "Xem lại" một lượt khám đã hoàn tất (đã ký, Sprint 5) — sửa phải qua "Đính chính" ở trên, không mở lại ô thêm chẩn đoán trực tiếp. */}
                {suggestionsActive && !diagnosesLocked && !suggestionsQuery.isError && (
                  <DiagnosisSuggestionPanel
                    ref={suggestionPanelRef}
                    groups={suggestionGroups}
                    isLoading={suggestionsQuery.isPending || debouncedDiagnosisText !== clinical.preliminaryDiagnosis.trim()}
                    chosenCodes={diagnoses.map((d) => d.icd10Code)}
                    onAdd={handleAddSuggestion}
                    onManualSearch={(text) => icd10PickerRef.current?.search(text)}
                    onRequestInputFocus={() => document.getElementById('clinical-preliminary-diagnosis')?.focus()}
                  />
                )}
                {canEditDraft && !diagnosesLocked && <Icd10SearchPicker ref={icd10PickerRef} placeholder="Gõ mã hoặc tên bệnh" excludeCodes={diagnoses.map((d) => d.icd10Code)} onSelect={handleAddDiagnosis} />}

                {diagnoses.length === 0 ? (
                  canEditDraft && <p className="mt-1.5 text-[13px] text-slate-600">Cần một bệnh chính để hoàn tất khám.</p>
                ) : (
                  <ul aria-label="Chẩn đoán đã chọn" className="mt-2 divide-y divide-slate-300 overflow-hidden rounded-md border border-slate-400 bg-white">
                    {diagnoses.map((d, index) => (
                      <li key={d.icd10Code || index} className={`flex items-center gap-3 px-3 py-2.5 text-[15px] text-slate-900 ${d.type === 'PRIMARY' ? 'bg-blue-100' : ''}`}>
                        {d.icd10Code && <span className="w-14 flex-none font-semibold tabular-nums text-blue-700">{d.icd10Code}</span>}
                        <span className={`min-w-0 flex-1 ${d.type === 'PRIMARY' ? 'font-semibold' : 'font-medium'}`}>
                          {d.icd10Code ? d.icd10Name : <RestrictedText />}
                          {d.amendmentReason && <span className="ml-1.5 text-xs text-slate-600">(đã đính chính)</span>}
                        </span>
                        {d.type === 'PRIMARY' || !canEditDraft || diagnosesLocked ? (
                          <StatusBadge tone={d.type === 'PRIMARY' ? 'info' : 'dark'}>{DIAGNOSIS_TYPE_LABEL[d.type]}</StatusBadge>
                        ) : (
                          <button type="button" onClick={() => handleSetPrimary(d.icd10Code)} className="flex-none text-[13px] font-semibold text-blue-600 hover:text-blue-700">
                            Đặt làm bệnh chính
                          </button>
                        )}
                        {canEditDraft && !diagnosesLocked && (
                          <button type="button" onClick={() => handleRemoveDiagnosis(d.icd10Code)} className="flex-none text-slate-500 hover:text-rose-600" aria-label={`Bỏ chẩn đoán ${d.icd10Code}`}>
                            <X size={15} weight="bold" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {diagnosesLocked && (
                  <div className="mt-2">
                    <RestrictedNotice onView={() => setRestrictedDialogOpen(true)} />
                  </div>
                )}
                </div>

                {/* "Kết luận" (#222) — kết luận bệnh cuối cùng của bác sĩ, thuộc nhóm thông tin khám lâm sàng, ký cùng lúc khi Hoàn tất khám; KHÔNG bắt buộc. */}
                <div className="mt-4">
                  <Textarea
                    id="clinical-conclusion"
                    label="Kết luận"
                    rows={3}
                    value={clinical.conclusion}
                    onChange={(e) => setField('conclusion', e.target.value)}
                    readOnly={!canEditDraft}
                    placeholder={canEditDraft ? 'Kết luận bệnh cuối cùng của lượt khám…' : undefined}
                  />
                </div>

                {/* "Tóm tắt bệnh án" + "Tiên lượng" (#269) — mục VI và IX của mẫu bệnh án ngoại trú; TUỲ CHỌN (không chặn "Hoàn tất khám"), ký cùng lúc, đính chính qua cùng hộp thoại. */}
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Textarea
                    id="clinical-summary"
                    label="Tóm tắt bệnh án"
                    rows={3}
                    value={clinical.summary}
                    onChange={(e) => setField('summary', e.target.value)}
                    readOnly={!canEditDraft}
                    placeholder={canEditDraft ? 'Tóm tắt ngắn quá trình bệnh, khám và xét nghiệm…' : undefined}
                  />
                  <Textarea
                    id="clinical-prognosis"
                    label="Tình trạng người bệnh khi kết thúc khám"
                    rows={3}
                    value={clinical.prognosis}
                    onChange={(e) => setField('prognosis', e.target.value)}
                    readOnly={!canEditDraft}
                    placeholder={canEditDraft ? 'Ví dụ: ổn định, tiếp tục điều trị ngoại trú…' : undefined}
                  />
                </div>
              </div>
            </div>
            )}

            {/* Tab "Điều trị & Hẹn tái khám" (#222) — hướng điều trị (chọn nhiều), nội dung điều trị, lời dặn (có mẫu), hẹn tái khám. Đã ký thì chỉ xem, sửa qua "Đính chính điều trị". */}
            {activeTabId === 'section-dieutri' && (
              <div className="flex flex-col gap-4">
                {isCompleted && query.data!.clinicalNote.treatmentPlan?.signedAt ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-emerald-700">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle size={13} weight="fill" aria-hidden="true" />
                      Đã ký lúc {new Date(query.data!.clinicalNote.treatmentPlan.signedAt).toLocaleString('vi-VN')}
                      {query.data!.clinicalNote.treatmentPlan.amendmentReason && ' (bản đính chính)'}
                    </span>
                  </div>
                ) : null}
                {isCompleted && !isCancelled && (
                  <div className="flex justify-end">
                    <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setTreatmentAmendOpen(true)}>
                      <PencilSimple size={13} weight="bold" aria-hidden="true" />
                      Đính chính điều trị
                    </Button>
                  </div>
                )}
                <TreatmentPlanPanel
                  idPrefix="plan"
                  plan={clinical.treatmentPlan}
                  onPlanChange={(treatmentPlan) => setClinical((c) => ({ ...c, treatmentPlan }))}
                  content={clinical.plan}
                  onContentChange={(value) => setField('plan', value)}
                  advice={clinical.doctorAdvice}
                  onAdviceChange={(value) => setField('doctorAdvice', value)}
                  examDate={examDate}
                  readOnly={!canEditDraft}
                />
              </div>
            )}

            {/* Tab "Kê đơn thuốc" (Sprint 4, S4-01/02/04; Kho Thuốc GĐ5) — thanh chẩn đoán dính
                trên đỉnh khung cuộn (Phương án 1, chốt qua AskUserQuestion): không phải quay lại
                tab "Khám & Chẩn đoán" để nhớ mã bệnh lúc đang kê đơn. */}
            {activeTabId === 'section-donthuoc' && (
            <div>
              {diagnoses.length > 0 && <StickyDiagnosisBar diagnoses={diagnoses} scrollRef={tabScrollRef} />}
              <PrescriptionPanel
                encounterId={encounterId}
                prescription={prescription}
                hasPrimaryDiagnosis={diagnoses.some((d) => d.type === 'PRIMARY')}
                isEditableEncounter={canEditNow}
                patientId={patient.id}
                patientFullName={patient.fullName}
                patientDob={formatDobDisplay(patient.dob)}
                patientGender={GENDER_LABEL[patient.gender] ?? patient.gender}
                diagnosisLabel={diagnosisListText(diagnoses)}
                adviceText={clinical.doctorAdvice}
                followUpLabel={followUpPrintLabel}
                patientDobIso={patient.dob}
                followUpDate={followUpPrintLabel ? clinical.treatmentPlan.followUpDate : null}
                onOpenVitals={() => setVitalsDialogOpen(true)}
              />
            </div>
            )}

            {/* Tab "Chỉ định cận lâm sàng" (Cận lâm sàng GĐ3, #212) — chỉ định 2 đường + gói, tiền cộng vào hoá đơn khi lưu. */}
            {activeTabId === 'section-chidinh' && canSeeClinicalOrders && <LabPartnerAwaitingBlock variant="encounter" encounterId={encounterId} />}
            {activeTabId === 'section-chidinh' && canSeeClinicalOrders && (
              <ClinicalOrderPanel
                kind={orderKind}
                onKindChange={setOrderKind}
                encounterId={encounterId}
                isEditableEncounter={!isCompleted && !isCancelled}
                encounterNo={encounter.encounterNo}
                packPatient={patient}
                patientFullName={patient.fullName}
                patientCode={patient.patientCode}
                patientDob={formatDobDisplay(patient.dob)}
                patientGender={GENDER_LABEL[patient.gender] ?? patient.gender}
                patientPhone={patient.phone}
                diagnosisLabel={diagnosisListText(diagnoses)}
                doctorName={doctorDisplayName}
              />
            )}

            {canSeeVaccination && (vaccinationTabVisited || activeTabId === 'section-tiem') && (
              <div hidden={activeTabId !== 'section-tiem'}>
                <VaccinationOrderPanel
                  encounterId={encounterId}
                  isEditableEncounter={encounter.status === 'IN_CONSULTATION'}
                  isCancelledEncounter={isCancelled}
                  patient={{
                    id: patient.id,
                    fullName: patient.fullName,
                    patientCode: patient.patientCode,
                    dob: patient.dob,
                    gender: patient.gender as PatientGender,
                    weightText: vitalSigns?.weightGram ? `${formatWeightKg(vitalSigns.weightGram, encounterCaps.weightStepGram)} kg` : null,
                  }}
                  onPendingChange={handleVaccinationPending}
                />
              </div>
            )}

            {/* Tab "Kết quả cận lâm sàng" (#221) — tách khỏi tab Chỉ định: danh sách dịch vụ làm tại phòng khám + trạng thái + nút Xem. */}
            {activeTabId === 'section-ketqua' && canSeeClinicalOrders && (
              <>
                <LabPartnerAwaitingBlock variant="encounter" encounterId={encounterId} />
                <ClinicalOrderResultsTab encounterId={encounterId} onOpenProgress={() => setProgressTab(canSeeLabProgress ? 'lab' : 'vitals')} />
              </>
            )}

            {activeTabId === 'section-vattu' && canSeeConsumption && <EncounterConsumptionTab encounterId={encounterId} />}
            {activeTabId === 'section-hinhanh' && canSeeImages && <EncounterImagesTab patientId={patient.id} patientName={patient.fullName} encounterId={encounterId} encounterLabel={encounter.encounterNo} completedAt={encounter.completedAt} />}
          </div>
        </main>
      </div>

      {/* Thanh hành động cố định */}
      <footer className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        <div className="min-w-0 text-xs text-slate-500">
          {/* Lỗi hiển thị INLINE tại chỗ phát sinh (không dùng Toast — `.claude/docs/ui-guidelines.md`
              mục 4.3), nhưng làm nổi bật rõ ràng (khung nền/viền đỏ + icon) thay vì chỉ 1 dòng chữ
              nhỏ dễ bỏ lỡ — phản hồi thật của chủ dự án khi dùng thử. */}
          {formError && (
            <div role="alert" className="flex items-center gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-700">
              <Warning size={16} weight="fill" className="flex-shrink-0" aria-hidden="true" />
              {formError}
            </div>
          )}
          {/* ENC-06 — banner "chưa đồng bộ" ưu tiên hơn "Đã lưu" (draftSaved): đang có nháp offline
              nghĩa là nội dung MỚI NHẤT chưa chắc đã lên server, không nên hiện "Đã lưu" gây hiểu
              lầm. Amber (`.claude/docs/ui-guidelines.md` mục 2.1, "Lưu ý/Đang chờ") — đây là trạng
              thái tạm thời tự khắc phục được, không phải lỗi nghiêm trọng như `formError` (rose). */}
          {!formError && offlineDraftPendingAt && (
            <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-800">
              <WifiSlash size={16} weight="fill" className="flex-shrink-0" aria-hidden="true" />
              Mất mạng — đã lưu tạm trên máy lúc {formatClockTime(offlineDraftPendingAt)}, đang tự đồng bộ khi có mạng lại
            </div>
          )}
          {!formError && !offlineDraftPendingAt && draftSaved && (
            <span className="flex items-center gap-1.5 font-medium text-emerald-600">
              <CheckCircle size={14} weight="fill" aria-hidden="true" /> Đã lưu
            </span>
          )}
          {isCancelled && (
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-rose-700">
              <XCircle size={15} weight="fill" aria-hidden="true" /> Lượt khám đã huỷ — chỉ xem, không chỉnh sửa được.
            </span>
          )}
        </div>
        <div className="flex gap-3">
          {/* Đang khám (chưa hoàn tất) — luồng gốc, không đổi. */}
          {!isCompleted && !isCancelled && (
            <>
              {/* Gộp "Trả về hàng chờ" + "Hủy khám" vào 1 nút "Xử lý" xổ menu (chốt 2026-08-29,
                  yêu cầu chủ dự án) — đúng khuôn `ActionMenu` mới trích xuất từ dropdown tài khoản
                  ở `TopBar.tsx`, quy tắc ">3 nút gộp menu" mục 4.5 áp dụng sớm cho 2 nút phụ (không
                  phải hành động chính "Lưu"/"Hoàn tất khám") để thanh hành động gọn hơn.
                  "Trả về hàng chờ": không đóng ca, chỉ nhả `doctorId` về NULL cho bác sĩ khác nhận
                  — trước đây phải quay ra "Hàng đợi khám" mới trả được (lỗ hổng thao tác thật).
                  "Hủy khám" (#085): khách bỏ về giữa chừng, đóng ca hẳn ngay tại đây. COMPLETED là
                  trạng thái cuối nên cả 2 không hiện khi đã hoàn tất (state machine không cho lùi). */}
              <ActionMenu
                label="Xử lý"
                openDirection="up"
                items={[
                  {
                    key: 'release',
                    label: 'Trả về hàng chờ',
                    icon: <ArrowCounterClockwise size={15} weight="bold" aria-hidden="true" />,
                    onClick: () => setReleaseDialogOpen(true),
                  },
                  {
                    key: 'cancel',
                    label: 'Hủy khám',
                    icon: <XCircle size={15} weight="bold" aria-hidden="true" />,
                    danger: true,
                    onClick: () => setCancelDialogOpen(true),
                  },
                ]}
              />
              <Button
                type="button"
                variant="secondary"
                loading={savingDraft}
                onClick={() => void handleSaveDraft()}
              >
                Lưu
                <Kbd hint>F8</Kbd>
              </Button>
              <Button type="button" loading={completeMutation.isPending} onClick={() => void handleComplete()}>
                <CheckCircle size={15} weight="bold" aria-hidden="true" />
                Hoàn tất khám
                <Kbd hint>F9</Kbd>
              </Button>
            </>
          )}
          {/* Đã "Hoàn tất khám", chỉ xem — lỗi vận hành thật chủ dự án báo cáo: trước đây vẫn hiện
              y hệt 2 nút trên dù không lưu được gì. Chỉ 1 lối vào duy nhất để sửa. */}
          {isCompleted && !editingCompleted && (
            <Button type="button" variant="secondary" onClick={() => setEditingCompleted(true)}>
              <PencilSimple size={14} weight="bold" aria-hidden="true" />
              Chỉnh sửa thông tin
            </Button>
          )}
          {/* Đang hiện các nút "Đính chính" (Sprint 5) — chẩn đoán/ghi chú khám đã ký không còn sửa
              tại chỗ được (khác Kê đơn, vẫn "Lưu thay đổi" trực tiếp qua `PrescriptionPanel`), nên
              chỉ còn "Đóng" để ẩn các nút Đính chính đi, không có gì phải Huỷ/Lưu ở đây nữa. */}
          {isCompleted && editingCompleted && (
            <Button type="button" variant="secondary" onClick={() => void handleCancelEdit()}>
              Đóng
            </Button>
          )}
        </div>
      </footer>

      <PatientHistoryDialog
        open={historyDialogOpen}
        onClose={() => setHistoryDialogOpen(false)}
        values={consultationPatientToHistoryFormValues(patient)}
        onChange={handlePatientHistoryChange}
      />

      {restrictedDialogOpen && <RestrictedInfoDialog patientId={patient.id} patientName={patient.fullName} onGranted={() => setRestrictedDialogOpen(false)} onClose={() => setRestrictedDialogOpen(false)} />}

      {breakGlassPrompt && (
        <BreakGlassDialog
          entityType={breakGlassPrompt.entityType}
          entityId={encounterId}
          onGranted={() => {
            const retry = breakGlassPrompt.retry;
            setBreakGlassPrompt(null);
            retry();
          }}
          onClose={() => setBreakGlassPrompt(null)}
        />
      )}

      {confirmCompleteOpen && (
        <ConfirmDialog
          icon={CheckCircle}
          title="Hoàn tất khám"
          rows={[{ label: 'Bệnh nhân', value: patient.fullName }]}
          note="Sau khi hoàn tất, chẩn đoán và ghi chú khám chỉ sửa được bằng đính chính."
          onClose={() => setConfirmCompleteOpen(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirmCompleteOpen(false)}>
                Huỷ
              </Button>
              <Button
                type="button"
                autoFocus
                onClick={() => {
                  setConfirmCompleteOpen(false);
                  void handleComplete();
                }}
              >
                Hoàn tất khám
              </Button>
            </>
          }
        />
      )}

      {showCompleteSuccessDialog && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-8 text-center shadow-2xl">
            <CheckCircle size={56} weight="fill" className="mx-auto mb-4 text-emerald-500" aria-hidden="true" />
            <h3 className="mb-1 text-lg font-semibold uppercase tracking-wide text-emerald-600">Thành công</h3>
            <p className="mb-6 text-sm text-slate-700">Hoàn tất khám thành công</p>
            <Button type="button" autoFocus className="w-full" onClick={() => navigate('/reception/doctor-queue')}>
              Về Hàng đợi khám
            </Button>
          </div>
        </div>
      )}

      {cancelDialogOpen && query.data && (
        <CancelEncounterDialog
          encounterId={encounterId}
          version={query.data.encounter.version}
          onCancelled={() => navigate('/reception/doctor-queue')}
          onClose={() => setCancelDialogOpen(false)}
        />
      )}

      {releaseDialogOpen && query.data && (
        <ReleaseEncounterDialog
          encounterId={encounterId}
          patientFullName={patient.fullName}
          version={query.data.encounter.version}
          onReleased={() => navigate('/reception/doctor-queue')}
          onClose={() => setReleaseDialogOpen(false)}
        />
      )}

      {/* "Đính chính chẩn đoán" (Sprint 5, S5-02/03; gợi ý ICD-10 #206) — tách thành component riêng (`DiagnosisAmendDialog.tsx`). */}
      {diagnosisAmendOpen && (
        <DiagnosisAmendDialog
          encounterId={encounterId}
          initialItems={diagnosisAmendItems}
          submitting={amendDiagnosesMutation.isPending}
          onSubmit={({ items, reason, learnedPairs }) => void handleDiagnosisAmendSubmit(items, reason, learnedPairs)}
          onClose={() => setDiagnosisAmendOpen(false)}
        />
      )}

      {treatmentAmendOpen && (
        <TreatmentAmendDialog
          initial={{ plan: clinical.treatmentPlan, content: clinical.plan, advice: clinical.doctorAdvice }}
          examDate={examDate}
          submitting={amendClinicalNoteMutation.isPending}
          onSubmit={(values, reason) => void handleTreatmentAmendSubmit(values, reason)}
          onClose={() => setTreatmentAmendOpen(false)}
        />
      )}

      {/* "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — 1 dialog gộp các mục của tab Khám & Chẩn đoán (kể cả Kết luận), chỉ mục THỰC SỰ đổi nội dung mới gửi lên (`handleClinicalAmendSubmit`). */}
      {clinicalAmendOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg bg-white p-5 shadow-xl">
            <h2 className="text-[15px] font-semibold text-slate-900">Đính chính ghi chú khám</h2>
            <p className="mt-1 text-xs text-slate-500">Chỉ mục nào sửa nội dung mới tạo bản đính chính — mục không đổi giữ nguyên bản đã ký.</p>

            <div className="scroll-hover mt-3 flex-1 space-y-2 overflow-y-auto">
              {CLINICAL_AMEND_KEYS.map((key) => (
                <Textarea
                  key={key}
                  id={`clinical-amend-${key}`}
                  label={CLINICAL_SECTION_LABEL[key]}
                  dense
                  rows={2}
                  value={clinicalAmendDraft[key]}
                  onChange={(e) => setClinicalAmendDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-1.5">
              <label htmlFor="clinical-amend-reason" className="text-sm font-semibold text-slate-800">
                Lý do đính chính
              </label>
              <textarea
                id="clinical-amend-reason"
                rows={2}
                value={clinicalAmendReason}
                onChange={(e) => setClinicalAmendReason(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setClinicalAmendOpen(false)}>
                Huỷ
              </Button>
              <Button
                type="button"
                onClick={() => void handleClinicalAmendSubmit()}
                loading={amendClinicalNoteMutation.isPending}
                disabled={clinicalAmendReason.trim() === '' || CLINICAL_AMEND_KEYS.every((key) => clinicalAmendDraft[key] === clinical[key])}
              >
                Lưu bản đính chính
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionLabel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700 ${className}`}>{children}</div>;
}


/**
 * Thẻ tóm tắt 1 lần khám trước — lần gần nhất nổi bật (viền/nền xanh đậm hơn, chữ to hơn), các lần
 * cũ hơn gọn/phẳng — theo mẫu tham khảo chủ dự án gửi (2026-08-21), làm nổi bật các trường thông
 * tin để dễ đọc hơn bản trước. Chỉ hiện CHẨN ĐOÁN CHÍNH (không phải toàn bộ chẩn đoán — đã hỏi và
 * chốt giữ nguyên phạm vi `docs/DECISIONS.md` #059, chỉ mở rộng thêm tên bác sĩ). Đơn thuốc cũ/kết
 * quả cận lâm sàng CHƯA hiện được — module Kê đơn (Sprint 4) và Cận lâm sàng (ngoài phạm vi v1)
 * chưa xây, không có dữ liệu.
 */
/** Bấm mở `EncounterHistoryDetailDialog` xem đầy đủ đợt khám đó (chỉ đọc) — mockup đã duyệt 2026-08-29. */
function HistoryCard({ item, highlighted = false, onOpen }: { item: EncounterHistoryItem; highlighted?: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group relative w-full rounded-lg border p-3 pr-16 text-left transition-colors ${
        highlighted ? 'border-blue-300 bg-blue-50/70 shadow-sm hover:border-blue-400 hover:bg-blue-50' : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/60'
      }`}
    >
      {/* Panel chỉ rộng 280px — ngày + tên bác sĩ KHÔNG đủ chỗ chung 1 hàng (vỡ dòng xấu khi tên
          bác sĩ dài), xuống 2 dòng riêng thay vì `justify-between` trên cùng 1 hàng. */}
      <div className="mb-1.5">
        <span className={`flex items-center gap-1.5 font-semibold ${highlighted ? 'text-[13px] text-blue-700' : 'text-xs text-blue-600'}`}>
          <CalendarBlank size={highlighted ? 13 : 12} weight="bold" aria-hidden="true" />
          {formatHistoryDate(item.checkedInAt)}
          {highlighted && <span className="text-[11px] font-medium text-slate-400">({formatRelativeTime(item.checkedInAt)})</span>}
        </span>
        {item.doctorName && <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">{item.doctorName}</div>}
        {/* Tên chi nhánh CHỈ ghi khi lượt đó khác chi nhánh đang làm việc (docs/DECISIONS.md #231) — cùng chi nhánh/công ty 1 chi nhánh: `branchName` là null, không hiện gì. */}
        {item.branchName && (
          <span className="mt-1 inline-block max-w-full truncate rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white" title={item.branchName}>
            {item.branchName}
          </span>
        )}
      </div>
      {item.primaryDiagnosisName && (
        <div className={`mb-1 font-semibold text-slate-900 ${highlighted ? 'text-[13.5px]' : 'text-[12.5px]'}`}>{isRestrictedDiagnosis(item.primaryDiagnosisName) ? <RestrictedText /> : item.primaryDiagnosisName}</div>
      )}
      {item.chiefComplaint && (
        <p className={`leading-relaxed text-slate-600 ${highlighted ? 'text-[12.5px]' : 'truncate text-[11.5px]'}`}>
          <span className="font-semibold text-slate-700">Lý do: </span>
          {item.chiefComplaint}
        </p>
      )}
      <span className="pointer-events-none absolute bottom-2.5 right-3 flex items-center gap-0.5 text-[10px] font-semibold text-blue-600 opacity-0 transition-opacity group-hover:opacity-100">
        Xem chi tiết
        <CaretRight size={9} weight="bold" aria-hidden="true" />
      </span>
    </button>
  );
}