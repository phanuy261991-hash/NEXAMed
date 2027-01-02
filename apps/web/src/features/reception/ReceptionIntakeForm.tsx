import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, CalendarX, CheckCircle, DotsThreeVertical, Plus, Prohibit, Trash, UserPlus, Warning } from '@phosphor-icons/react';
import type { EncounterServiceItemInput, PatientDetail, PatientSummary, SpecialtyId } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatVnd } from '../../shared/format/currency';
import { computeBmi } from '../../shared/format/bmi';
import { isDateRangeActiveToday } from '../../shared/format/date';
import { pickInitialPriceTypeCode } from './default-price-type';
import { formatClockTime } from '../../shared/format/time';
import { makeDraftId } from '../../shared/make-draft-id';
import { Button } from '../../shared/ui/Button';
import { FormDataErrorBanner } from '../../shared/ui/FormDataErrorBanner';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { DoctorBreakDialog } from '../../shared/ui/DoctorBreakDialog';
import { DoctorEndShiftDialog } from '../../shared/ui/DoctorEndShiftDialog';
import { TimeInput } from '../../shared/ui/TimeInput';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useDoctorWorkShiftsQuery, useDoctorsQuery, useScheduleConfigQuery } from '../appointment/appointment.queries';
import { getVietnamTodayDateString, minutesToLabel, vietnamNowMinutes, vnDateTimeToIso } from '../appointment/schedule-grid.utils';
import { describeLeaveToday, formatLeaveWindow } from '../leave-request/leave-window';
import {
  useDeferredPaymentEnabledQuery,
  useDoctorAvailabilityPolicyQuery,
  useDoctorAvailabilityTodayQuery,
  useReceptionInfantPrioritySuggestionQuery,
  useRoomOptionsQuery,
  useSetDoctorAvailabilityMutation,
} from '../clinic/clinic.queries';
import { useDepartmentOptionsQuery } from '../department/department.queries';
import { checkPatientDuplicate } from '../patient/patient.api';
import {
  useCreatePatientMutation,
  usePatientByNationalIdQuery,
  usePatientByPhoneQuery,
  usePatientQuery,
  useUpdatePatientMutation,
} from '../patient/patient.queries';
import { patientDetailToFormValues, toCreatePatientRequest, toUpdatePatientRequest } from '../patient/patient-form.utils';
import { EMPTY_PATIENT_FORM, PatientFormFields, type PatientFormValues } from '../patient/PatientFormFields';
import { PatientMatchDialog } from '../patient/PatientMatchDialog';
import { saveBirthHistory } from '../birth-history/birth-history.api';
import { ReceptionBirthHistoryBlock, useReceptionBirthHistory } from '../birth-history/ReceptionBirthHistoryBlock';
import { EMPTY_BIRTH_HISTORY_FORM, birthHistoryToRequest, hasAnyBirthHistoryInput, validateBirthHistory, type BirthHistoryFormValues } from '../birth-history/birth-history-view';
import { specialtyLabel } from '../branch/branch-specialty';
import { suggestEncounterSpecialty } from '../branch/encounter-specialty';
import { capabilitiesOf, showsHeadCircumference, useBranchSpecialties } from '../branch/specialty-capabilities';
import { useHasPermission } from '../auth/usePermission';
import { usePregnancyTag } from '../care-episode/care-episode.queries';
import { ageInMonths, ageInYears } from '../../shared/format/age';
import { NoticeRow } from '../../shared/ui/NoticeRow';
import { createInsuranceCard, uploadInsuranceCardPhoto } from '../insurance-card/insurance-card.api';
import type { InsuranceCardDraft } from '../insurance-card/insurance-card-view';
import { ReceptionInsuranceBlock } from '../insurance-card/ReceptionInsuranceBlock';
import { useHotkeys } from '../../shared/hooks/useHotkeys';
import { Kbd } from '../../shared/ui/Kbd';
import { PatientSearchDialog } from './PatientSearchDialog';
import { MaternityPackDialog } from '../maternity-pack/MaternityPackDialog';
import { usePatientMaternityPackQuery } from '../maternity-pack/maternity-pack.queries';
import { examRemainingText, previewLines } from '../maternity-pack/maternity-pack-view';
import { ChargeSeparatelyDialog, PackPaymentCell, PackStrip } from '../maternity-pack/PackCoverage';
import { resolvePrices } from '../pricing/pricing.api';
import { useResolvedPriceQuery } from '../pricing/pricing.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { useCheckInMutation, useReceptionListQuery, useRegisterReceptionMutation } from './reception.queries';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const labelClassName = 'mb-1.5 block text-sm font-semibold text-slate-800';
// Mốc "trẻ sơ sinh" của gợi ý ưu tiên (#339); khớp INFANT_PRIORITY_SUGGESTION_MAX_MONTHS ở packages/shared (web chỉ import type nên khai báo cục bộ).
const INFANT_PRIORITY_MAX_MONTHS = 2;
/** Boxed Section Form Pattern — .claude/docs/ui-guidelines.md mục 9b. */
const sectionBoxClassName = 'relative rounded-lg border border-slate-200 p-5 pt-7';
const sectionBadgeClassName =
  'absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white';
const sectionBadgeTealClassName =
  'absolute -top-3 left-4 rounded-md bg-brand-teal px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white';

interface VitalValues {
  pulse: string;
  temperatureC: string;
  bpSystolic: string;
  bpDiastolic: string;
  respiratoryRate: string;
  spo2: string;
  weightKg: string;
  heightCm: string;
  headCm: string;
}

const EMPTY_VITALS: VitalValues = {
  pulse: '',
  temperatureC: '',
  bpSystolic: '',
  bpDiastolic: '',
  respiratoryRate: '',
  spo2: '',
  weightKg: '',
  heightCm: '',
  headCm: '',
};

function toNumber(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

/** "Chỉ định dịch vụ khám" (docs/DECISIONS.md #080) — 1 dòng đã thêm vào danh sách nháp. */
/** `basePrice`/`priceListName` chỉ có khi một bảng giá có thời hạn (Cận lâm sàng GĐ2, #212) đang áp lên dòng này — để hiện "giảm từ ... theo bảng ...". */
interface ServiceLineDraft extends EncounterServiceItemInput {
  draftId: string;
  basePrice?: number;
  priceListName?: string;
}

function VitalField({ id, label, value, onChange, step }: { id: string; label: string; value: string; onChange: (v: string) => void; step?: string }) {
  return (
    <div>
      <label className={labelClassName} htmlFor={id}>
        {label}
      </label>
      <input id={id} type="number" step={step} value={value} onChange={(e) => onChange(e.target.value)} className={inputClassName} />
    </div>
  );
}

export interface ReceptionIntakeCheckinContext {
  appointmentId: string;
  appointmentVersion: number;
  /** `null` ở lịch Tiêm chủng cả ngày (#341 lát lịch hẹn) — không có bác sĩ mặc định, lễ tân chọn bác sĩ khám sàng lọc. */
  doctorId: string | null;
  doctorName: string | null;
  fullName: string;
  phone: string;
  reason?: string;
}

/**
 * Biểu mẫu tiếp nhận DÙNG CHUNG cho cả 2 luồng (`docs/DECISIONS.md` #044, thiết kế lại theo mockup
 * đã duyệt — xem cuộc trò chuyện thiết kế lại "Tiếp nhận bệnh nhân"). Khác bản trước: KHÔNG còn
 * dùng `PatientPicker` (card tóm tắt) — hiện đủ field bệnh nhân ngay từ đầu, gõ SĐT/CCCD tự tra
 * trùng; khớp CCCD (duy nhất trong tenant) thì tự khoá luôn, khớp SĐT (được phép trùng) thì hiện
 * danh sách để chọn đúng người. Sau khi khớp: khoá CCCD/Mã bệnh nhân/Họ tên/Ngày sinh
 * (`PatientFormFields identityLocked`), các field còn lại vẫn sửa được — sửa xong thì PATCH cập
 * nhật hồ sơ gốc lúc lưu (chỉ gọi khi thật sự có thay đổi).
 *
 * `mode='direct'`: trang "Tiếp nhận bệnh nhân" (`/reception/new`), đủ trường ngày giờ/bác sĩ tự
 * chọn. `mode='checkin'`: popup trên panel chi tiết Lịch hẹn — bác sĩ cố định theo lịch hẹn (không
 * cho sửa), NHƯNG ngày/giờ tiếp nhận vẫn sửa được ở cả 2 chế độ (yêu cầu chủ dự án khi duyệt mockup).
 */
export function ReceptionIntakeForm({
  mode,
  checkin,
  initialPatientId = null,
  onSuccess,
  onCancel,
}: {
  mode: 'direct' | 'checkin';
  checkin?: ReceptionIntakeCheckinContext;
  /** Chọn sẵn hồ sơ khi mở từ nơi khác (tạo lượt khám cho bé ở phiếu khám sau sinh). */
  initialPatientId?: string | null;
  onSuccess: (encounterNo: string) => void;
  onCancel: () => void;
}) {
  const [formValues, setFormValues] = useState<PatientFormValues>({
    ...EMPTY_PATIENT_FORM,
    fullName: checkin?.fullName ?? '',
    phone: checkin?.phone ?? '',
  });
  const [matchedPatient, setMatchedPatient] = useState<PatientDetail | null>(null);
  const [matchedOriginalValues, setMatchedOriginalValues] = useState<PatientFormValues | null>(null);
  const [pendingMatchId, setPendingMatchId] = useState<string | null>(initialPatientId);
  /** Popup "Tìm kiếm khách hàng" (Sprint 5) — icon cạnh ô Mã bệnh nhân, chọn xong tái dùng đúng pipeline `pendingMatchId` ở trên. */
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [duplicates, setDuplicates] = useState<PatientSummary[] | null>(null);
  /** Thẻ BHYT dùng cho lượt khám (S2-04, #243): `undefined` = máy chủ tự gợi ý, `null` = "Không dùng thẻ", uuid = thẻ đó. Đổi hồ sơ khớp thì quay về gợi ý. */
  const [insuranceCardChoice, setInsuranceCardChoice] = useState<string | null | undefined>(undefined);
  /** Thẻ BHYT nhập cho hồ sơ MỚI (chưa lưu): tạo sau khi tạo hồ sơ, lúc bấm Lưu tiếp nhận. */
  const [insuranceCardDraft, setInsuranceCardDraft] = useState<InsuranceCardDraft | null>(null);
  /** Tiền sử sinh nhập nháp (gói Nhi N1-7, #330): ghi sau khi có hồ sơ, lúc bấm Lưu tiếp nhận. */
  const [birthDraft, setBirthDraft] = useState<BirthHistoryFormValues>(EMPTY_BIRTH_HISTORY_FORM);
  /** Đóng popup "trùng SĐT"/"trùng CCCD" thì không tự bật lại cho tới khi giá trị field đó đổi khác. */
  const [phoneMatchDismissed, setPhoneMatchDismissed] = useState(false);
  const [nationalIdMatchDismissed, setNationalIdMatchDismissed] = useState(false);

  const [date, setDate] = useState(getVietnamTodayDateString());
  const [time, setTime] = useState(minutesToLabel(vietnamNowMinutes()));
  const [reason, setReason] = useState(checkin?.reason ?? '');
  const [patientSourceCode, setPatientSourceCode] = useState('');
  const [receptionTypeCode, setReceptionTypeCode] = useState('');
  /** Chuyên khoa lễ tân tự chọn; `null` = theo gợi ý từ tuổi và giới. */
  const [pickedSpecialty, setPickedSpecialty] = useState<SpecialtyId | null>(null);
  const [examFormCode, setExamFormCode] = useState('');
  const [isPriority, setIsPriority] = useState(false);
  const [priorityReasonCode, setPriorityReasonCode] = useState('');
  const [infantHintDismissed, setInfantHintDismissed] = useState(false);
  const [serviceLines, setServiceLines] = useState<ServiceLineDraft[]>([]);
  const [packDialogOpen, setPackDialogOpen] = useState(false);
  /** Dòng đang chuyển sang thu lẻ (`draftId`). */
  const [chargeLineId, setChargeLineId] = useState<string | null>(null);
  const canSellMaternityPack = useHasPermission('maternity_pack', 'sell');
  const [addingService, setAddingService] = useState(false);
  const [draftExamTypeCode, setDraftExamTypeCode] = useState('');
  const [draftPriceTypeCode, setDraftPriceTypeCode] = useState('');
  // Loại giá đang chọn là do HỆ THỐNG chọn sẵn (mức mặc định của phòng khám, #268) chứ chưa phải lễ tân bấm — để hiện dòng "mặc định, đổi được".
  const [priceTypeAutoSelected, setPriceTypeAutoSelected] = useState(false);
  const [draftQuantity, setDraftQuantity] = useState(1);
  const [serviceError, setServiceError] = useState<string | null>(null);
  // Thu ngân cơ bản (Sprint 5/6) — ý nghĩa thật đã ghi nhận từ #080: true = lượt khám được PHÉP
  // vào Hàng đợi khám dù chưa thu tiền. Chỉ hiện khi tenant đã bật "Cấu hình thanh toán" (xem
  // `deferredPaymentEnabledQuery` bên dưới) — lúc đó mặc định TÍCH SẴN (đồng bộ theo cấu hình bật,
  // xem effect bên dưới), lễ tân tự bỏ tick nếu ca này không muốn cho nợ.
  const [allowsDeferredPayment, setAllowsDeferredPayment] = useState(false);
  // Điều phối Bác sĩ/Khoa ("Hàng đợi ảo", docs/DECISIONS.md #064) — mặc định "theo bác sĩ", giữ
  // đúng bác sĩ đã đặt lịch cho mode='checkin' (vẫn sửa được, khác hành vi cũ khoá cứng).
  const [routingMode, setRoutingMode] = useState<'doctor' | 'department'>('doctor');
  const [doctorId, setDoctorId] = useState(checkin?.doctorId ?? '');
  const [departmentId, setDepartmentId] = useState('');
  /** Bộ lọc Khoa trong tab "Bác sĩ" (yêu cầu chủ dự án 2026-08-21, tách tab để không bể giao diện
   * khi nhiều Khoa/bác sĩ) — chỉ có ý nghĩa khi có ≥2 Khoa (dropdown mới hiện), 1 Khoa thì danh
   * sách bác sĩ coi như đã lọc sẵn theo đúng Khoa đó (không cần dropdown thừa). */
  const [doctorFilterDepartmentId, setDoctorFilterDepartmentId] = useState('');
  const [vitals, setVitals] = useState<VitalValues>(EMPTY_VITALS);
  const [error, setError] = useState<string | null>(null);
  /** Popup "Tiếp nhận thành công" (mode='direct') — thay điều hướng ngay lập tức, cho phép tiếp
   * nhận liên tiếp nhiều bệnh nhân không rời trang (yêu cầu chủ dự án, mẫu tham khảo đã gửi). */
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);

  const doctorsQuery = useDoctorsQuery();
  const departmentsQuery = useDepartmentOptionsQuery(true);
  const roomOptionsQuery = useRoomOptionsQuery();
  const deferredPaymentStatusQuery = useDeferredPaymentEnabledQuery();
  const deferredPaymentFeatureEnabled = deferredPaymentStatusQuery.data?.enabled ?? false;
  // Đồng bộ mặc định checkbox theo cấu hình mỗi khi cờ tenant đổi (tải trang, admin bật/tắt xong
  // reload) — KHÔNG chạy lại khi chỉ đổi state cục bộ, nên lễ tân tự bỏ tick vẫn giữ nguyên lựa
  // chọn của họ cho tới lần đổi cấu hình/tenant kế tiếp.
  useEffect(() => {
    setAllowsDeferredPayment(deferredPaymentFeatureEnabled);
  }, [deferredPaymentFeatureEnabled]);
  // "Đang chờ: N" theo bác sĩ/Khoa cho danh sách thẻ điều phối (mockup
  // docs/design/doctor-queue-virtual-queue-mockup.html) — tái dùng nguyên `GET /reception/list`
  // của "Hàng đợi khám" thay vì thêm endpoint đếm riêng, lễ tân đã có `encounter.read=global` nên
  // không cần lọc theo actor.
  const todayQueueQuery = useReceptionListQuery(getVietnamTodayDateString());
  // "Tạm nghỉ / Đóng ca" (đặc tả gốc) — badge trạng thái + thao tác hộ trên thẻ bác sĩ điều phối.
  const availabilityQuery = useDoctorAvailabilityTodayQuery();
  // "Ca làm việc" Giai đoạn 2 — CHỈ đánh dấu (badge) bác sĩ có ca đăng ký hôm nay trên thẻ điều
  // phối, KHÔNG lọc bớt bác sĩ nào (đã hỏi và chốt trực tiếp với chủ dự án): tính năng đăng ký ca
  // là tuỳ chọn (opt-in), lọc theo "có ca hôm đó" sẽ khiến danh sách rỗng cho mọi phòng khám không
  // dùng tính năng này (đa số, đặc biệt quy mô 1-3 bác sĩ, thị trường chính PRD).
  const doctorWorkShiftsQuery = useDoctorWorkShiftsQuery(getVietnamTodayDateString());
  const scheduleConfigQuery = useScheduleConfigQuery();
  const blockBookingOutsideWorkShift = scheduleConfigQuery.data?.blockBookingOutsideWorkShiftEnabled ?? false;
  /** Bước xác nhận nhẹ — CHỈ khi phòng khám đã bật "Chặn đặt lịch ngoài ca" (họ chủ động muốn
   * enforce ca), và CHỈ cảnh báo (không chặn cứng): đúng hành vi lưới Lịch hẹn cho trường hợp bác
   * sĩ chưa đăng ký ca hôm đó (DECISIONS #102 điểm 5 — không giới hạn gì thêm dù công tắc bật) —
   * chặn cứng ở đây sẽ nghiêm ngặt hơn cả Lịch hẹn, mâu thuẫn, và sập luồng Tiếp nhận cho mọi
   * phòng khám không dùng tính năng đăng ký ca (mặc định tắt, đa số 1-2 bác sĩ). Ngoại lệ (09/10/2026): công tắc con
   * "Chặn cả khi bác sĩ không có ca nào trong ngày" BẬT thì CHẶN CỨNG ở ngày đã có bác sĩ khác đăng ký ca — xem
   * `blockWhenNoShift`. */
  const [unregisteredShiftConfirmDoctorId, setUnregisteredShiftConfirmDoctorId] = useState<string | null>(null);
  /** Bác sĩ vừa bấm chọn nhưng bị chặn cứng vì không có ca hôm nay (`blockWhenNoShift`). */
  const [noShiftBlockedDoctorId, setNoShiftBlockedDoctorId] = useState<string | null>(null);
  /** "Đơn xin nghỉ" (#224) — bác sĩ được DUYỆT nghỉ (chưa kết thúc) hôm nay: hỏi xác nhận, KHÔNG chặn cứng
   * (tiếp nhận tại quầy có thể có lý do đặc biệt, cùng tinh thần #103). */
  const [leaveConfirmDoctorId, setLeaveConfirmDoctorId] = useState<string | null>(null);
  function selectDoctor(doctor: { id: string; hasShiftToday: boolean; leaveToday?: { startMinute: number; endMinute: number } | null }) {
    if (doctor.leaveToday) {
      setLeaveConfirmDoctorId(doctor.id);
      return;
    }
    if (blockWhenNoShift && !doctor.hasShiftToday) {
      setNoShiftBlockedDoctorId(doctor.id);
      return;
    }
    if (blockBookingOutsideWorkShift && !doctor.hasShiftToday) {
      setUnregisteredShiftConfirmDoctorId(doctor.id);
      return;
    }
    setDoctorId(doctor.id);
  }
  const availabilityPolicyQuery = useDoctorAvailabilityPolicyQuery();
  const allowReceptionistEndShift = availabilityPolicyQuery.data?.allowReceptionistEndShift ?? false;
  const allowEmergencyEndShift = availabilityPolicyQuery.data?.allowEmergencyEndShift ?? true;
  const setAvailabilityMutation = useSetDoctorAvailabilityMutation();
  const [availabilityMenuDoctorId, setAvailabilityMenuDoctorId] = useState<string | null>(null);
  const [availabilityDialog, setAvailabilityDialog] = useState<{ doctorId: string; kind: 'break' | 'end' } | null>(null);
  const patientSourceQuery = useReferenceCatalogQuery('PATIENT_SOURCE');
  const receptionTypeQuery = useReferenceCatalogQuery('RECEPTION_TYPE');
  const examFormQuery = useReferenceCatalogQuery('EXAM_FORM');
  const priorityReasonQuery = useReferenceCatalogQuery('PRIORITY_REASON');
  const priceTypeQuery = useReferenceCatalogQuery('PRICE_TYPE');
  const unitQuery = useReferenceCatalogQuery('UNIT');
  const examTypeQuery = useReferenceCatalogQuery('EXAM_TYPE');
  const registerMutation = useRegisterReceptionMutation();
  const checkInMutation = useCheckInMutation();
  const matchedPatientId = matchedPatient?.id;
  useEffect(() => {
    setInsuranceCardChoice(undefined);
  }, [matchedPatientId]);
  const createPatientMutation = useCreatePatientMutation();
  const updatePatientMutation = useUpdatePatientMutation(matchedPatient?.id ?? '');
  const submitting =
    registerMutation.isPending || checkInMutation.isPending || createPatientMutation.isPending || updatePatientMutation.isPending;

  // Tra trùng SĐT/CCCD ngay trên field (thay PatientPicker) — không tra khi đã khớp xong.
  const phoneMatchQuery = usePatientByPhoneQuery(matchedPatient ? '' : formValues.phone);
  const nationalIdMatchQuery = usePatientByNationalIdQuery(matchedPatient ? '' : formValues.nationalId);
  const patientDetailQuery = usePatientQuery(pendingMatchId ?? '', pendingMatchId !== null);

  // Chi tiết đầy đủ (đủ field ethnicity/nationality/người thân...) cho hồ sơ vừa khớp — load xong thì khoá form.
  useEffect(() => {
    if (patientDetailQuery.data && pendingMatchId === patientDetailQuery.data.id) {
      const values = patientDetailToFormValues(patientDetailQuery.data);
      setMatchedPatient(patientDetailQuery.data);
      setMatchedOriginalValues(values);
      setFormValues(values);
      setPickedSpecialty(null);
      setPendingMatchId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientDetailQuery.data]);

  useEffect(() => {
    setPhoneMatchDismissed(false);
  }, [formValues.phone]);

  useEffect(() => {
    setNationalIdMatchDismissed(false);
  }, [formValues.nationalId]);

  function unmatch() {
    setMatchedPatient(null);
    setMatchedOriginalValues(null);
    setPendingMatchId(null);
    setPickedSpecialty(null);
    setFormValues(EMPTY_PATIENT_FORM);
  }

  /** "Nhập lại" — xoá hết những gì đã nhập, đưa form về đúng trạng thái ban đầu lúc mount (khớp
   * initializer của từng state ở trên: `checkin` prefill vẫn giữ cho mode='checkin', trắng hoàn
   * toàn cho mode='direct'). Dùng lại sau popup "Tiếp nhận thành công" để tiếp nhận NGAY bệnh nhân
   * kế tiếp không rời trang, và cho nút "Nhập lại" bấm trực tiếp giữa chừng (yêu cầu chủ dự án). */
  function resetForm() {
    setMatchedPatient(null);
    setMatchedOriginalValues(null);
    setPendingMatchId(null);
    setDuplicates(null);
    setPhoneMatchDismissed(false);
    setNationalIdMatchDismissed(false);
    setFormValues({ ...EMPTY_PATIENT_FORM, fullName: checkin?.fullName ?? '', phone: checkin?.phone ?? '' });
    setDate(getVietnamTodayDateString());
    setTime(minutesToLabel(vietnamNowMinutes()));
    setReason(checkin?.reason ?? '');
    setPatientSourceCode('');
    setReceptionTypeCode('');
    setExamFormCode('');
    setPickedSpecialty(null);
    setIsPriority(false);
    setPriorityReasonCode('');
    setInfantHintDismissed(false);
    setServiceLines([]);
    setDraftExamTypeCode('');
    setDraftPriceTypeCode('');
    setDraftQuantity(1);
    setServiceError(null);
    setAllowsDeferredPayment(deferredPaymentFeatureEnabled);
    setRoutingMode('doctor');
    setDoctorId(checkin?.doctorId ?? '');
    setDepartmentId('');
    setDoctorFilterDepartmentId('');
    setVitals(EMPTY_VITALS);
    setInsuranceCardDraft(null);
    setInsuranceCardChoice(undefined);
    setBirthDraft(EMPTY_BIRTH_HISTORY_FORM);
    setError(null);
  }

  // Khu vực "Chuyển vào hàng đợi" (đúng mockup docs/design/doctor-queue-virtual-queue-mockup.html,
  // yêu cầu chủ dự án 2026-08-21 — thay hẳn toggle+Combobox trước đó) — danh sách thẻ bác sĩ kèm
  // số "Đang chờ" thời gian thực (đếm từ `todayQueueQuery`, status CHECKED_IN), cùng thẻ "Khoa X
  // (chung)" viền nét đứt cho hàng chờ chung. "Phòng làm việc hôm nay" (#054) hiện làm phụ đề mỗi
  // thẻ bác sĩ khi có (`currentRoomName`), cùng quy tắc `DoctorAvailabilityList.tsx`.
  const todayItems = todayQueueQuery.data?.items ?? [];
  const waitingCountByDoctor = new Map<string, number>();
  const waitingCountByDepartmentPool = new Map<string, number>();
  for (const it of todayItems) {
    if (it.status !== 'CHECKED_IN') continue;
    if (it.doctorId) {
      waitingCountByDoctor.set(it.doctorId, (waitingCountByDoctor.get(it.doctorId) ?? 0) + 1);
    } else {
      waitingCountByDepartmentPool.set(it.departmentId, (waitingCountByDepartmentPool.get(it.departmentId) ?? 0) + 1);
    }
  }

  const availabilityByDoctor = new Map((availabilityQuery.data?.items ?? []).map((a) => [a.doctorId, a]));
  const nowMinutesVn = vietnamNowMinutes();
  const doctorCards = (doctorsQuery.data?.items ?? []).map((d) => ({
    id: d.id,
    fullName: d.displayName ?? d.fullName,
    departmentId: d.departmentId,
    departmentName: d.departmentId ? (departmentsQuery.data?.items.find((dep) => dep.id === d.departmentId)?.name ?? null) : null,
    roomName: d.currentRoomName ?? null,
    waitingCount: waitingCountByDoctor.get(d.id) ?? 0,
    availability: availabilityByDoctor.get(d.id) ?? null,
    hasShiftToday: (doctorWorkShiftsQuery.data?.byDoctorId[d.id]?.length ?? 0) > 0,
    // Khung nghỉ ĐÃ DUYỆT hôm nay chưa kết thúc (đã qua giờ nghỉ thì không còn nhắc).
    leaveToday: (doctorWorkShiftsQuery.data?.leaveByDoctorId[d.id] ?? []).find((l) => l.status === 'APPROVED' && l.endMinute > nowMinutesVn) ?? null,
  }));
  /** Công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày" (09/10/2026) — chỉ chặn khi ngày hôm nay đã có ít
   * nhất 1 bác sĩ đăng ký ca (phòng khám chưa dùng ca thì không chặn); server cũng kiểm lại (409 DOCTOR_NO_SHIFT_ON_DATE). */
  const blockWhenNoShift =
    blockBookingOutsideWorkShift && (scheduleConfigQuery.data?.blockBookingWhenNoShiftEnabled ?? false) && doctorCards.some((c) => c.hasShiftToday);
  // Điều phối theo Khoa ("Hàng đợi ảo", #064) — hiện thẻ "(chung)" cho MỌI Khoa active, kể cả Khoa
  // chưa có bác sĩ nào gán vào (lễ tân vẫn cần đẩy bệnh nhân vào hàng chờ của Khoa mới tạo trước
  // khi có bác sĩ, hoặc bác sĩ sẽ gán vào sau) — sửa lại đúng hành vi gốc, bản trước lọc theo
  // `doctorCount > 0` khiến Khoa mới tạo (chưa gán bác sĩ) không bao giờ hiện được, phát hiện thật
  // khi chủ dự án tạo "Khoa Tai Mũi Họng" mà chỉ thấy đúng Khoa mặc định. Tự ẩn hoàn toàn khu vực
  // này khi tenant chỉ có 1 Khoa, đúng khuôn #054/#055: không có gì để chọn thì không hiện lựa chọn.
  // "N bác sĩ đang trực" (yêu cầu chủ dự án 2026-08-21, làm rõ căn cứ đếm sau khi bị hỏi lại) —
  // KHÔNG phải "đang đăng nhập" (không có cơ chế theo dõi phiên thời gian thực cho việc này, sẽ
  // phải đụng sang `user_session` của module `iam`, không đáng công cho một con số hiển thị) mà là
  // đã CHỌN PHÒNG LÀM VIỆC HÔM NAY (`doctor_room_session`, chọn phòng bắt buộc phải đang đăng nhập
  // mới làm được nên đã bao hàm "có online lúc đó") — CHỈ có ý nghĩa khi tenant ≥2 phòng active
  // (đúng 1 phòng thì không ai từng tạo `doctor_room_session`, #054). Fallback về "thuộc Khoa" khi
  // ≤1 phòng để vẫn hữu ích ở quy mô 1-3 bác sĩ (thị trường chính, PRD).
  const multiRoomActive = (roomOptionsQuery.data?.items.length ?? 0) > 1;
  const departmentPoolCards = (departmentsQuery.data?.items ?? []).map((dep) => ({
    id: dep.id,
    name: dep.name,
    doctorCount: doctorCards.filter((d) => d.departmentId === dep.id && (!multiRoomActive || d.roomName !== null)).length,
    waitingCount: waitingCountByDepartmentPool.get(dep.id) ?? 0,
  }));
  const departmentRoutingAvailable = departmentPoolCards.length > 1;
  // Bộ lọc Khoa trong tab "Bác sĩ" — chỉ hiện dropdown khi có ≥2 Khoa (departmentRoutingAvailable);
  // 1 Khoa thì danh sách bác sĩ coi như đã đúng phạm vi Khoa đó, không lọc gì thêm.
  const filteredDoctorCards = departmentRoutingAvailable
    ? doctorCards.filter((d) => doctorFilterDepartmentId === '' || d.departmentId === doctorFilterDepartmentId)
    : doctorCards;
  const patientSourceOptions = withLegacyValueOption(
    (patientSourceQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })),
    patientSourceCode,
  );
  const receptionTypeOptions = withLegacyValueOption(
    (receptionTypeQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })),
    receptionTypeCode,
  );
  const examFormOptions = withLegacyValueOption(
    (examFormQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })),
    examFormCode,
  );
  // Gợi ý ưu tiên trẻ sơ sinh (#339) — chỉ khi phòng khám BẬT công tắc; chỉ gợi ý, lễ tân bấm mới đặt (#200).
  const infantSuggestionOn = useReceptionInfantPrioritySuggestionQuery().data?.enabled === true;
  const patientMonths = formValues.dob === '' ? null : ageInMonths(formValues.dob);
  const showInfantHint = infantSuggestionOn && !infantHintDismissed && patientMonths !== null && patientMonths < INFANT_PRIORITY_MAX_MONTHS;
  const infantReasonCode = 'TRE_EM_DUOI_6_TUOI';
  const priorityReasonOptions = withLegacyValueOption(
    (priorityReasonQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })),
    priorityReasonCode,
  );
  // "Chỉ định dịch vụ khám" (docs/DECISIONS.md #080) — cascade thật theo `exam_type_price` (#079):
  // chọn Loại khám → lọc `prices[]` của mục đó còn hiệu lực HÔM NAY → "Loại giá dịch vụ" chỉ hiện
  // đúng các mức đã cấu hình, Đơn vị/Đơn giá tự điền theo dòng giá đã chọn. Đảo ngược #052 điểm 6
  // (khi đó cố ý làm phẳng, bảng exam_type_price chưa tồn tại).
  const priceTypeLabelByCode = new Map((priceTypeQuery.data?.items ?? []).map((i) => [i.code, i.name] as const));
  // Loại giá mặc định của phòng khám (#268) — chọn sẵn khi dịch vụ vừa chọn có đơn giá hiệu lực cho đúng mức đó, không thì để lễ tân tự chọn.
  const defaultPriceTypeCode = (priceTypeQuery.data?.items ?? []).find((i) => i.isDefault)?.code ?? '';
  const unitLabelByCode = new Map((unitQuery.data?.items ?? []).map((i) => [i.code, i.name] as const));
  const examTypeItems = examTypeQuery.data?.items ?? [];
  const examTypeOptions = examTypeItems.map((i) => ({ value: i.code, label: i.name }));
  const draftExamType = examTypeItems.find((i) => i.code === draftExamTypeCode) ?? null;
  const todayDate = getVietnamTodayDateString();
  const draftActivePrices = (draftExamType?.prices ?? []).filter((p) => isDateRangeActiveToday(p.effectiveFrom, p.effectiveTo, todayDate));
  const draftHasConfiguredPrice = draftActivePrices.length > 0;
  const draftPriceTypeOptions = draftActivePrices.map((p) => ({ value: p.priceTypeCode, label: priceTypeLabelByCode.get(p.priceTypeCode) ?? p.priceTypeCode }));
  const draftSelectedPrice = draftActivePrices.find((p) => p.priceTypeCode === draftPriceTypeCode) ?? null;
  const draftUnitLabel = draftSelectedPrice ? (unitLabelByCode.get(draftSelectedPrice.unitCode) ?? draftSelectedPrice.unitCode) : '—';
  // "Bảng giá có thời hạn" (Cận lâm sàng GĐ2, #212) — giá áp dụng theo NGÀY TIẾP NHẬN (`date` của form), xem trước ngay khi chọn Loại giá.
  const draftResolvedQuery = useResolvedPriceQuery(
    draftExamType && draftSelectedPrice ? { itemKind: 'EXAM_TYPE', ref: draftExamType.code, priceTypeCode: draftSelectedPrice.priceTypeCode } : null,
    date,
  );
  const draftResolved = draftResolvedQuery.data ?? null;
  // Gói thai sản (#369): dòng nằm trong gói thì trừ lượt, không thu tiền. Đây là dự báo, máy chủ quyết định lúc lưu.
  const maternityPack = usePatientMaternityPackQuery(matchedPatient).data?.pack ?? null;
  const activePack = maternityPack?.stage === 'ACTIVE' ? maternityPack : null;
  const lineCoverage = previewLines(activePack, serviceLines.map((l) => ({ kind: 'EXAM_TYPE', ref: l.examTypeCode, quantity: l.quantity, optOutReason: l.packOptOutReason })));
  const coverageOf = (line: ServiceLineDraft) => lineCoverage[serviceLines.indexOf(line)] ?? { state: 'none' as const };
  const serviceLinesTotal = serviceLines.reduce((sum, l) => (coverageOf(l).state !== 'covered' && l.examTypePrice !== undefined ? sum + l.examTypePrice * l.quantity : sum), 0);
  const serviceLinesHasUnpriced = serviceLines.some((l) => coverageOf(l).state !== 'covered' && l.examTypePrice === undefined);

  async function addServiceLine() {
    if (!draftExamType || addingService) return;
    if (draftHasConfiguredPrice && !draftSelectedPrice) {
      setServiceError('Vui lòng chọn Loại giá dịch vụ.');
      return;
    }
    setServiceError(null);
    // Chốt giá TẠI THỜI ĐIỂM bấm thêm (không dựa vào bản xem trước có thể đã cũ): giá áp dụng theo ngày tiếp nhận, sau bảng giá
    // có thời hạn đang hiệu lực. Không tra được (không có quyền `price_list.read`/mất mạng) → dùng giá mặc định như trước GĐ2.
    let amount = draftSelectedPrice?.amount;
    let basePrice: number | undefined;
    let priceListName: string | undefined;
    if (draftSelectedPrice) {
      setAddingService(true);
      try {
        const res = await resolvePrices({ date, items: [{ itemKind: 'EXAM_TYPE', ref: draftExamType.code, priceTypeCode: draftSelectedPrice.priceTypeCode }] });
        const resolved = res.items[0];
        if (resolved && resolved.amount !== null) {
          amount = resolved.amount;
          if (resolved.applied) {
            basePrice = resolved.baseAmount ?? undefined;
            priceListName = resolved.applied.name;
          }
        }
      } catch {
        // dùng giá mặc định — xem comment trên
      } finally {
        setAddingService(false);
      }
    }
    setServiceLines((prev) => [
      ...prev,
      {
        draftId: makeDraftId(),
        examTypeCode: draftExamType.code,
        examTypeName: draftExamType.name,
        priceTypeCode: draftSelectedPrice?.priceTypeCode,
        unitCode: draftSelectedPrice?.unitCode,
        examTypePrice: amount,
        quantity: draftQuantity,
        basePrice,
        priceListName,
      },
    ]);
    setDraftExamTypeCode('');
    setDraftPriceTypeCode('');
    setPriceTypeAutoSelected(false);
    setDraftQuantity(1);
  }

  function removeServiceLine(draftId: string) {
    setServiceLines((prev) => prev.filter((l) => l.draftId !== draftId));
  }

  const weightGram = toNumber(vitals.weightKg) !== undefined ? Math.round(Number(vitals.weightKg) * 1000) : undefined;
  const heightMm = toNumber(vitals.heightCm) !== undefined ? Math.round(Number(vitals.heightCm) * 10) : undefined;
  const bmi = computeBmi(weightGram, heightMm);

  // Chuyên khoa của lượt (#359): chi nhánh một loại thì không có ô chọn; nhiều loại thì điền sẵn theo tuổi, giới và lễ tân đổi được.
  const branchSpecialties = useBranchSpecialties();
  const ageYears = ageInYears(formValues.dob);
  const specialty = pickedSpecialty ?? suggestEncounterSpecialty(branchSpecialties, { ageYears, gender: formValues.gender });
  const hasOpenPregnancy = usePregnancyTag(matchedPatient) !== null;
  // Gói Nhi N1 (#330): ô Vòng đầu + cân nặng 2 số lẻ theo chuyên khoa của lượt; khối Tiền sử sinh cho bé dưới 6 tuổi.
  const visitCaps = capabilitiesOf(specialty ? [specialty] : []);
  const showHeadCircumference = showsHeadCircumference(visitCaps, ageYears);
  const headCircumferenceMm = showHeadCircumference && toNumber(vitals.headCm) !== undefined ? Math.round(Number(vitals.headCm) * 10) : undefined;
  const birth = useReceptionBirthHistory(matchedPatient?.id ?? null, formValues.dob);
  const birthErrors = birth.visible && birth.existing === null ? validateBirthHistory(birthDraft) : {};
  const birthPending = birth.needsDraftSave(birth.existing) && hasAnyBirthHistoryInput(birthDraft);

  const phoneMatches = matchedPatient ? [] : (phoneMatchQuery.data?.items ?? []);
  const nationalIdMatches = matchedPatient ? [] : (nationalIdMatchQuery.data?.items ?? []);

  const administrativeComplete =
    formValues.fullName.trim() !== '' && formValues.dob !== '' && formValues.phone.trim() !== '' && formValues.gender !== '';
  const routingComplete = routingMode === 'doctor' ? doctorId !== '' : departmentId !== '';
  const canSubmit =
    administrativeComplete &&
    receptionTypeCode !== '' &&
    examFormCode !== '' &&
    specialty !== null &&
    serviceLines.length > 0 &&
    (!isPriority || priorityReasonCode !== '') &&
    Object.keys(birthErrors).length === 0 &&
    routingComplete;

  useHotkeys({
    F3: duplicates === null ? () => setSearchDialogOpen(true) : undefined,
    F9: canSubmit && duplicates === null && !submitting ? () => void submit(false) : undefined,
  });

  function buildVitalsPayload() {
    return {
      pulse: toNumber(vitals.pulse),
      temperatureC: toNumber(vitals.temperatureC),
      bpSystolic: toNumber(vitals.bpSystolic),
      bpDiastolic: toNumber(vitals.bpDiastolic),
      respiratoryRate: toNumber(vitals.respiratoryRate),
      spo2: toNumber(vitals.spo2),
      weightGram,
      heightMm,
      headCircumferenceMm,
    };
  }

  /** Trả về `patientId` để dùng tiếp cho check-in/tiếp nhận, hoặc `null` nếu bị chặn (nghi trùng chờ xác nhận). */
  async function resolvePatientId(confirmDuplicate: boolean): Promise<string | null> {
    if (matchedPatient && matchedOriginalValues) {
      const changed = JSON.stringify(formValues) !== JSON.stringify(matchedOriginalValues);
      if (!changed) return matchedPatient.id;
      const updated = await updatePatientMutation.mutateAsync(toUpdatePatientRequest(formValues, matchedPatient.version));
      return updated.id;
    }

    if (!confirmDuplicate) {
      const dup = await checkPatientDuplicate(formValues.fullName, formValues.dob);
      if (dup.items.length > 0) {
        setDuplicates(dup.items);
        return null;
      }
    }
    const created = await createPatientMutation.mutateAsync(toCreatePatientRequest(formValues));
    return created.id;
  }

  /** Khoá cả chuỗi bước lưu (dò trùng, hồ sơ, thẻ, tiếp nhận): `submitting` nhả giữa các bước nên bấm nhanh hai lần từng tạo hai lượt khám. */
  const submitLock = useRef(false);

  async function submit(confirmDuplicate: boolean) {
    if (serviceLines.length === 0 || !routingComplete || submitLock.current) return;
    submitLock.current = true;
    setError(null);
    try {
      const patientId = await resolvePatientId(confirmDuplicate);
      if (patientId === null) return; // chặn bởi nghi trùng (PAT-03), chờ người dùng quyết định

      // Thẻ BHYT nhập cho hồ sơ MỚI: hồ sơ vừa được tạo nên giờ mới lưu được thẻ. Xoá bản nháp ngay khi thẻ đã tạo để bấm lại không tạo trùng.
      let insuranceCardId = insuranceCardChoice;
      if (matchedPatient === null && insuranceCardDraft !== null && insuranceCardChoice !== null) {
        const created = await createInsuranceCard(patientId, {
          cardNo: insuranceCardDraft.cardNo,
          validFrom: insuranceCardDraft.validFrom,
          validTo: insuranceCardDraft.validTo,
          facilityCode: insuranceCardDraft.facilityCode,
          facilityName: insuranceCardDraft.facilityName,
          benefitRate: insuranceCardDraft.benefitRate,
        });
        insuranceCardId = created.card.id;
        let version = created.card.version;
        const staged: Array<['front' | 'back', File | null]> = [['front', insuranceCardDraft.frontFile], ['back', insuranceCardDraft.backFile]];
        for (const [side, file] of staged) {
          if (!file) continue;
          try {
            version = (await uploadInsuranceCardPhoto(patientId, created.card.id, side, version, file)).card.version;
          } catch {
            break; // thẻ đã lưu; ảnh thêm lại được ở hồ sơ bệnh nhân
          }
        }
        setInsuranceCardDraft(null);
      } else if (matchedPatient === null) {
        insuranceCardId = insuranceCardChoice === null ? null : undefined;
      }

      // Tiền sử sinh nháp (gói Nhi N1-7): hồ sơ đã có id nên ghi được. Ghi XONG mới xoá nháp để bấm lại không ghi trùng; lỗi thì dừng, dữ liệu nhập vẫn còn.
      if (birthPending) {
        await saveBirthHistory(patientId, birthHistoryToRequest(birthDraft));
        setBirthDraft(EMPTY_BIRTH_HISTORY_FORM);
      }

      // Điều phối Bác sĩ/Khoa ("Hàng đợi ảo", #064) — CHỈ gửi field đúng nhánh đang chọn (server tự
      // suy departmentId từ hồ sơ bác sĩ khi routingMode='doctor', không tin departmentId client
      // gửi kèm cho nhánh đó — xem `ReceptionService.resolveRouting()`).
      const routingFields = routingMode === 'doctor' ? { doctorId } : { departmentId };

      const sharedFields = {
        patientId,
        ...routingFields,
        chiefComplaint: reason.trim() === '' ? undefined : reason.trim(),
        patientSourceCode: patientSourceCode === '' ? undefined : patientSourceCode,
        services: serviceLines.map((l): EncounterServiceItemInput => ({
          examTypeCode: l.examTypeCode,
          examTypeName: l.examTypeName,
          priceTypeCode: l.priceTypeCode,
          unitCode: l.unitCode,
          examTypePrice: l.examTypePrice,
          quantity: l.quantity,
          ...(l.packOptOutReason ? { packOptOutReason: l.packOptOutReason } : {}),
        })),
        receptionTypeCode,
        examFormCode,
        specialty: specialty ?? undefined,
        isPriority,
        priorityReasonCode: isPriority && priorityReasonCode !== '' ? priorityReasonCode : undefined,
        insuranceCardId,
        // Tắt tính năng ở cấp phòng khám thì LUÔN gửi false, bất kể state cục bộ còn giữ gì (checkbox
        // đã ẩn khỏi giao diện lúc đó — xem khối "Chỉ định dịch vụ khám" bên dưới).
        allowsDeferredPayment: deferredPaymentFeatureEnabled && allowsDeferredPayment,
        ...buildVitalsPayload(),
      };

      if (mode === 'direct') {
        await registerMutation.mutateAsync({
          ...sharedFields,
          checkedInAt: vnDateTimeToIso(date, time),
        });
        // Hiện popup xác nhận ngay tại trang (không điều hướng) — lễ tân tiếp nhận liên tiếp nhiều
        // bệnh nhân, "Tiếp nhận mới" xoá trắng form thay vì rời trang mỗi lần (yêu cầu chủ dự án).
        setShowSuccessDialog(true);
      } else if (checkin) {
        const created = await checkInMutation.mutateAsync({
          ...sharedFields,
          appointmentId: checkin.appointmentId,
          version: checkin.appointmentVersion,
        });
        onSuccess(created.encounterNo);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    } finally {
      submitLock.current = false;
    }
  }

  const chargeLine = serviceLines.find((l) => l.draftId === chargeLineId);
  const serviceColumns: DataTableColumn<(typeof serviceLines)[number]>[] = [
    { key: 'service', header: 'Dịch vụ', cell: (line) => <TwoLineCell truncate={false} main={line.examTypeName} sub={line.examTypeCode} /> },
    { key: 'quantity', header: 'Số lượng', align: 'right', nowrap: true, cell: (line) => line.quantity },
    ...(activePack ? [{ key: 'coverage', header: 'Thanh toán', cell: (line: ServiceLineDraft) => <PackPaymentCell coverage={coverageOf(line)} /> }] : []),
    {
      key: 'price',
      header: activePack ? 'Giá lẻ' : 'Đơn giá',
      align: 'right',
      cell: (line) => (
        <>
          <div className="whitespace-nowrap">{line.examTypePrice !== undefined ? formatVnd(line.examTypePrice) : '—'}</div>
          {line.priceListName && line.basePrice !== undefined && (
            <div className="text-[11px] font-semibold text-emerald-700" title={`Theo bảng giá "${line.priceListName}"`}>
              giảm từ {formatVnd(line.basePrice)} · {line.priceListName}
            </div>
          )}
        </>
      ),
    },
    { key: 'amount', header: activePack ? 'Phải thu' : 'Thành tiền', align: 'right', nowrap: true, cell: (line) => <span className="font-semibold">{coverageOf(line).state === 'covered' ? formatVnd(0) : line.examTypePrice !== undefined ? formatVnd(line.examTypePrice * line.quantity) : '—'}</span> },
    ...(activePack ? [] : [{ key: 'status', header: 'Trạng thái', align: 'center' as const, nowrap: true, cell: () => <span className="rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white">Chờ thực hiện</span> }]),
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (line) => (
        <span className="inline-flex items-center gap-2">
          {canSellMaternityPack && coverageOf(line).state === 'covered' && (
            <Button type="button" variant="secondary" className="px-3 py-1 text-[13px]" onClick={() => setChargeLineId(line.draftId)}>
              Chuyển thu lẻ
            </Button>
          )}
          <button
            type="button"
            onClick={() => removeServiceLine(line.draftId)}
            aria-label={`Xoá ${line.examTypeName}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash size={15} weight="regular" aria-hidden="true" />
          </button>
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      {duplicates && duplicates.length > 0 && (
        <PatientMatchDialog
          variant="warning"
          title="Có thể trùng với hồ sơ đã có"
          description="Tên và ngày sinh vừa nhập khớp với (các) hồ sơ dưới đây — chọn đúng người nếu là cùng một bệnh nhân, hoặc vẫn tạo hồ sơ mới nếu chỉ trùng tên."
          candidates={duplicates}
          onPick={(p) => {
            setDuplicates(null);
            setPendingMatchId(p.id);
          }}
          onCreateNew={() => void submit(true)}
          creating={submitting}
          onClose={() => setDuplicates(null)}
        />
      )}

      {!matchedPatient && nationalIdMatches.length > 0 && !nationalIdMatchDismissed ? (
        <PatientMatchDialog
          variant="info"
          title="Tìm thấy hồ sơ trùng CCCD/CMND"
          description="Số CCCD/CMND này đã dùng cho hồ sơ dưới đây (mỗi CCCD chỉ thuộc một bệnh nhân) — bấm Chọn để dùng hồ sơ cũ, hoặc đóng để tiếp tục nhập hồ sơ mới."
          candidates={nationalIdMatches}
          onPick={(p) => setPendingMatchId(p.id)}
          onClose={() => setNationalIdMatchDismissed(true)}
        />
      ) : (
        !matchedPatient &&
        phoneMatches.length > 0 &&
        !phoneMatchDismissed && (
          <PatientMatchDialog
            variant="info"
            title="Tìm thấy hồ sơ trùng số điện thoại"
            description="Số điện thoại này đã dùng cho (các) hồ sơ dưới đây — chọn đúng khách hàng nếu là cùng người, hoặc đóng để tiếp tục nhập hồ sơ mới (số điện thoại được phép dùng chung, ví dụ người thân)."
            candidates={phoneMatches}
            onPick={(p) => setPendingMatchId(p.id)}
            onClose={() => setPhoneMatchDismissed(true)}
          />
        )
      )}

      {matchedPatient && (
        <div className="flex items-center gap-3 rounded-lg border border-brand-teal bg-brand-teal-tint px-4 py-2.5 text-sm">
          <span className="h-2 w-2 flex-none rounded-full bg-brand-teal" aria-hidden="true" />
          <span className="text-slate-700">
            Đã khớp hồ sơ cũ — <strong className="font-semibold text-slate-900">{matchedPatient.fullName}</strong>, mã{' '}
            <strong className="font-semibold text-brand-teal">{matchedPatient.patientCode}</strong>. CCCD/Mã bệnh nhân/Họ tên/Ngày sinh
            đã khoá theo hồ sơ gốc.
          </span>
          <button type="button" onClick={unmatch} className="ml-auto text-xs font-semibold text-blue-600 underline hover:text-blue-700">
            Không phải người này?
          </button>
        </div>
      )}

      <PatientFormFields
        values={formValues}
        onChange={setFormValues}
        identityLocked={matchedPatient !== null}
        disabled={duplicates !== null}
        hidePhoneDuplicateHint
        patientId={matchedPatient?.id}
        patientCode={matchedPatient?.patientCode}
        onSearchPatient={() => setSearchDialogOpen(true)}
      />

      {searchDialogOpen && (
        <PatientSearchDialog
          onClose={() => setSearchDialogOpen(false)}
          onPick={(patient) => {
            setPendingMatchId(patient.id);
            setSearchDialogOpen(false);
          }}
        />
      )}

      <ReceptionInsuranceBlock
        patient={matchedPatient}
        choice={insuranceCardChoice}
        onChoiceChange={setInsuranceCardChoice}
        draft={insuranceCardDraft}
        onDraftChange={setInsuranceCardDraft}
        draftPatientName={formValues.fullName}
        draftPatientNationalId={formValues.nationalId.trim() === '' ? null : formValues.nationalId}
      />

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Thông tin tiếp nhận</span>
        <FormDataErrorBanner className="mb-4" sources={[{ label: 'bác sĩ', query: doctorsQuery }, { label: 'khoa', query: departmentsQuery }, { label: 'phòng', query: roomOptionsQuery }, { label: 'loại tiếp nhận', query: receptionTypeQuery, required: true }, { label: 'hình thức khám', query: examFormQuery, required: true }, { label: 'loại khám', query: examTypeQuery }, { label: 'loại giá', query: priceTypeQuery }, { label: 'lý do ưu tiên', query: priorityReasonQuery }, { label: 'nguồn khách', query: patientSourceQuery }, { label: 'đơn vị tính', query: unitQuery }]} />
        {showInfantHint && !isPriority && (
          <div className="mb-3">
            <NoticeRow
              title="Trẻ dưới 2 tháng tuổi, nên ưu tiên khám."
              label="Gợi ý ưu tiên khám cho trẻ sơ sinh"
              action={
                <span className="flex items-center gap-2">
                  <Button
                    id="intake-infant-priority-apply"
                    type="button"
                    variant="amber"
                    onClick={() => {
                      setIsPriority(true);
                      if (priorityReasonOptions.some((o) => o.value === infantReasonCode)) setPriorityReasonCode(infantReasonCode);
                    }}
                  >
                    Đặt ưu tiên
                  </Button>
                  <Button id="intake-infant-priority-dismiss" type="button" variant="secondary" onClick={() => setInfantHintDismissed(true)}>
                    Bỏ qua
                  </Button>
                </span>
              }
            >
              Lý do gợi ý: Trẻ em dưới 6 tuổi.
            </NoticeRow>
          </div>
        )}
        {hasOpenPregnancy && visitCaps.pregnancyEpisode && (
          <p role="status" className="mb-3 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800">
            <CheckCircle size={16} weight="fill" className="flex-none text-emerald-600" aria-hidden="true" />
            Người bệnh đang có hồ sơ thai kỳ. Lượt khám này sẽ được gắn vào hồ sơ đó.
          </p>
        )}
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-36 flex-none">
            <label htmlFor="intake-date" className={labelClassName}>
              Ngày tiếp nhận
            </label>
            <DateInput id="intake-date" value={date} onChange={setDate} dense />
          </div>
          <div className="w-24 flex-none">
            <label htmlFor="intake-time" className={labelClassName}>
              Giờ tiếp nhận
            </label>
            <TimeInput id="intake-time" value={time} onChange={setTime} className={inputClassName} />
          </div>
          <div className="min-w-[160px] flex-1">
            <label htmlFor="intake-reception-type" className={labelClassName}>
              Loại tiếp nhận <span className="text-rose-500">*</span>
            </label>
            <Combobox id="intake-reception-type" value={receptionTypeCode} onChange={setReceptionTypeCode} options={receptionTypeOptions} required />
          </div>
          <div className="min-w-[160px] flex-1">
            <label htmlFor="intake-exam-form" className={labelClassName}>
              Hình thức khám <span className="text-rose-500">*</span>
            </label>
            <Combobox id="intake-exam-form" value={examFormCode} onChange={setExamFormCode} options={examFormOptions} required />
          </div>
          {branchSpecialties.length > 1 && (
            <div className="min-w-[160px] flex-1">
              <label htmlFor="intake-specialty" className={labelClassName}>
                Chuyên khoa <span className="text-rose-500">*</span>
              </label>
              <Combobox
                id="intake-specialty"
                value={specialty ?? ''}
                onChange={(v) => setPickedSpecialty(branchSpecialties.find((id) => id === v) ?? null)}
                options={branchSpecialties.map((id) => ({ value: id, label: specialtyLabel(id) }))}
                required
              />
            </div>
          )}
          <div className="w-40 flex-none">
            <label htmlFor="intake-priority" className={labelClassName}>
              Ưu tiên khám
            </label>
            <label htmlFor="intake-priority" className="flex h-[38px] cursor-pointer items-center gap-2 rounded-md border border-slate-300 px-3 text-[14px] font-semibold text-slate-800">
              <input
                id="intake-priority"
                type="checkbox"
                checked={isPriority}
                onChange={(e) => {
                  setIsPriority(e.target.checked);
                  if (!e.target.checked) setPriorityReasonCode('');
                }}
                className="h-4 w-4 accent-blue-600"
              />
              Có ưu tiên
            </label>
          </div>
          <div className="min-w-[160px] flex-1">
            <label htmlFor="intake-priority-reason" className={labelClassName}>
              Lý do ưu tiên {isPriority && <span className="text-rose-500">*</span>}
            </label>
            <Combobox
              id="intake-priority-reason"
              value={priorityReasonCode}
              onChange={setPriorityReasonCode}
              options={priorityReasonOptions}
              disabled={!isPriority}
              placeholder={isPriority ? 'Gõ để tìm...' : 'Chọn "Ưu tiên khám" trước'}
              required={isPriority}
            />
          </div>
          <div className="min-w-[220px] flex-1">
            <label htmlFor="intake-source" className={labelClassName}>
              Nguồn khách
            </label>
            <Combobox
              id="intake-source"
              value={patientSourceCode}
              onChange={setPatientSourceCode}
              options={patientSourceOptions}
              placeholder="Không bắt buộc — gõ để tìm..."
            />
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="intake-reason" className={labelClassName}>
            Lý do tiếp nhận
          </label>
          <textarea
            id="intake-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Không bắt buộc"
            className={inputClassName}
          />
          {mode === 'checkin' && checkin?.reason && (
            <p className="mt-1 text-xs text-slate-400">Đã tự điền từ lý do khám ghi lúc đặt lịch — vẫn sửa được.</p>
          )}
        </div>

        {/*
         * "Chuyển vào hàng đợi" (trước đây "Điều phối") — danh sách thẻ bác sĩ kèm "Đang chờ: N"
         * thời gian thực + thẻ "Khoa X (chung)" viền nét đứt, đúng
         * docs/design/doctor-queue-virtual-queue-mockup.html (thay hẳn toggle+Combobox trước đó,
         * yêu cầu chủ dự án 2026-08-21 — bản toggle+Combobox là bản đơn giản hoá lúc code #064,
         * chưa từng đối chiếu lại đúng mockup đã duyệt).
         */}
        <div className="mt-4">
          <span className={`${labelClassName} mb-2 block`}>
            Chuyển vào hàng đợi <span className="text-rose-500">*</span>
          </span>
          <div>
            {/* Tách tab Bác sĩ/Khoa (yêu cầu chủ dự án 2026-08-21) — danh sách phẳng gộp chung dễ bể
                giao diện khi tenant có nhiều Khoa × nhiều bác sĩ; CHỈ hiện tab khi có ≥2 Khoa
                (đúng khuôn #054/#055, 1 Khoa thì không có gì để tách). Lưới nhiều cột (không phải
                danh sách dọc 1 cột) để không kéo dài vô hạn khi có nhiều bác sĩ/Khoa — yêu cầu chủ
                dự án 2026-08-21 lần 2. */}
            {departmentRoutingAvailable && (
              <div className="mb-2.5 flex border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setRoutingMode('doctor')}
                  className={`-mb-px border-b-2 px-3.5 py-2 text-[13px] font-semibold ${
                    routingMode === 'doctor' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Bác sĩ
                </button>
                <button
                  type="button"
                  onClick={() => setRoutingMode('department')}
                  className={`-mb-px border-b-2 px-3.5 py-2 text-[13px] font-semibold ${
                    routingMode === 'department' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Khoa
                </button>
              </div>
            )}

            {routingMode === 'doctor' && (
              <div>
                {departmentRoutingAvailable && (
                  <Combobox
                    id="doctor-filter-department"
                    value={doctorFilterDepartmentId}
                    onChange={setDoctorFilterDepartmentId}
                    className="mb-2 max-w-xs"
                    options={[{ value: '', label: 'Tất cả Khoa' }, ...departmentPoolCards.map((dept) => ({ value: dept.id, label: dept.name }))]}
                  />
                )}
                {filteredDoctorCards.length === 0 && doctorsQuery.isSuccess && (
                  <p className="text-sm text-slate-400">
                    {doctorCards.length === 0 ? 'Chưa có bác sĩ nào đang hoạt động để chọn.' : 'Không có bác sĩ nào thuộc Khoa đã lọc.'}
                  </p>
                )}
                {availabilityMenuDoctorId && <div className="fixed inset-0 z-10" onClick={() => setAvailabilityMenuDoctorId(null)} />}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {filteredDoctorCards.map((doctor) => {
                  const active = routingMode === 'doctor' && doctorId === doctor.id;
                  const availabilityStatus = doctor.availability?.status ?? 'ACTIVE';
                  const menuOpenHere = availabilityMenuDoctorId === doctor.id;
                  return (
                    <div key={doctor.id} className="relative">
                      <button
                        type="button"
                        onClick={() => selectDoctor(doctor)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border-2 px-3.5 py-2.5 text-left shadow-sm transition-colors ${
                          availabilityStatus === 'BREAK'
                            ? 'border-amber-300 bg-amber-50'
                            : availabilityStatus === 'ENDED'
                              ? 'border-slate-300 bg-slate-50 opacity-70'
                              : active
                                ? 'border-brand-teal bg-brand-teal'
                                : doctor.leaveToday
                                  ? 'border-rose-300 bg-rose-50 hover:border-rose-400'
                                  : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {active && availabilityStatus === 'ACTIVE' && (
                            <CheckCircle size={18} weight="fill" className="flex-shrink-0 text-white" aria-hidden="true" />
                          )}
                          <div className="min-w-0">
                            <div className={`truncate text-[13.5px] font-semibold ${active && availabilityStatus === 'ACTIVE' ? 'text-white' : 'text-slate-900'}`} title={doctor.fullName}>
                              {doctor.fullName}
                            </div>
                            <div className={`truncate text-xs ${active && availabilityStatus === 'ACTIVE' ? 'text-white/80' : 'text-slate-500'}`} title={[doctor.departmentName, doctor.roomName].filter(Boolean).join(' · ') || undefined}>
                              {[doctor.departmentName, doctor.roomName].filter(Boolean).join(' · ') || '—'}
                            </div>
                            {doctor.leaveToday && (
                              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-semibold text-white">
                                {describeLeaveToday(doctor.leaveToday)}
                              </div>
                            )}
                            {doctor.hasShiftToday && !doctor.leaveToday && (
                              <div
                                className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  active && availabilityStatus === 'ACTIVE'
                                    ? 'border-white/40 bg-white/10 text-white'
                                    : 'border-brand-teal/40 bg-brand-teal-tint text-brand-teal'
                                }`}
                              >
                                <CalendarCheck size={11} weight="bold" aria-hidden="true" />
                                Có ca hôm nay
                              </div>
                            )}
                            {blockWhenNoShift && !doctor.hasShiftToday && !doctor.leaveToday && (
                              <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                                Không có ca hôm nay
                              </div>
                            )}
                            {doctor.availability && availabilityStatus !== 'ACTIVE' && (
                              <div
                                className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                                  availabilityStatus === 'BREAK' ? 'border-amber-300 bg-white text-amber-700' : 'border-slate-300 bg-white text-slate-600'
                                }`}
                              >
                                {availabilityStatus === 'BREAK' ? 'Tạm nghỉ từ' : 'Đã đóng ca lúc'} {formatClockTime(doctor.availability.statusChangedAt)}
                              </div>
                            )}
                          </div>
                        </div>
                        <span
                          className={`flex-shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                            active && availabilityStatus === 'ACTIVE' ? 'bg-white text-brand-teal' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          Đang chờ: {doctor.waitingCount}
                        </span>
                      </button>

                      {allowReceptionistEndShift && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAvailabilityMenuDoctorId(menuOpenHere ? null : doctor.id);
                          }}
                          aria-label="Thao tác hộ trạng thái sẵn sàng nhận bệnh"
                          className="absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-black/5 hover:text-slate-600"
                        >
                          <DotsThreeVertical size={16} weight="bold" aria-hidden="true" />
                        </button>
                      )}
                      {menuOpenHere && (
                        <div className="absolute right-1.5 top-8 z-20 w-44 rounded-md border border-slate-200 bg-white py-1 shadow-md">
                          {availabilityStatus === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvailabilityMenuDoctorId(null);
                                setAvailabilityDialog({ doctorId: doctor.id, kind: 'break' });
                              }}
                              className="flex w-full items-center px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Cho tạm nghỉ hộ
                            </button>
                          )}
                          {availabilityStatus !== 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvailabilityMenuDoctorId(null);
                                setAvailabilityMutation.mutate({ doctorId: doctor.id, body: { status: 'ACTIVE' } });
                              }}
                              className="flex w-full items-center px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {availabilityStatus === 'BREAK' ? 'Mở lại hộ' : 'Mở lại ca hộ'}
                            </button>
                          )}
                          {availabilityStatus !== 'ENDED' && allowEmergencyEndShift && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvailabilityMenuDoctorId(null);
                                setAvailabilityDialog({ doctorId: doctor.id, kind: 'end' });
                              }}
                              className="flex w-full items-center px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Đóng ca hộ
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}

            {routingMode === 'department' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {departmentPoolCards.map((dept) => {
                  const active = routingMode === 'department' && departmentId === dept.id;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => setDepartmentId(dept.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border-2 border-dashed px-3.5 py-2.5 text-left shadow-sm transition-colors ${
                        active ? 'border-blue-600 bg-blue-600' : 'border-blue-300 bg-blue-50/40 hover:border-blue-400'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {active && <CheckCircle size={18} weight="fill" className="flex-shrink-0 text-white" aria-hidden="true" />}
                        <div className="min-w-0">
                          <div className={`truncate text-[13.5px] font-semibold ${active ? 'text-white' : 'text-slate-900'}`}>{dept.name} (chung)</div>
                          <div className={`truncate text-xs ${active ? 'text-white/80' : 'text-slate-500'}`}>
                            {dept.doctorCount > 0 ? `${dept.doctorCount} bác sĩ đang trực · chưa cần chọn ai` : 'Chưa có bác sĩ nào — vẫn tiếp nhận được'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`flex-shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          active ? 'bg-white text-blue-700' : dept.waitingCount > 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        Đang chờ: {dept.waitingCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {mode === 'checkin' && routingMode === 'doctor' && (
            <p className="mt-1.5 text-xs text-slate-400">
              {checkin?.doctorId ? `Mặc định theo bác sĩ đã đặt lịch (${checkin.doctorName ?? '—'}) — vẫn chọn được bác sĩ khác.` : 'Lịch tiêm cả ngày — chọn bác sĩ khám sàng lọc.'}
            </p>
          )}
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Sinh hiệu</span>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <VitalField id="intake-pulse" label="Mạch (l/p)" value={vitals.pulse} onChange={(v) => setVitals((p) => ({ ...p, pulse: v }))} />
          <VitalField
            id="intake-temperature"
            label="Nhiệt độ (°C)"
            step="0.1"
            value={vitals.temperatureC}
            onChange={(v) => setVitals((p) => ({ ...p, temperatureC: v }))}
          />
          <VitalField id="intake-spo2" label="SpO2 (%)" value={vitals.spo2} onChange={(v) => setVitals((p) => ({ ...p, spo2: v }))} />
          <VitalField
            id="intake-bp-systolic"
            label="HA tâm thu"
            value={vitals.bpSystolic}
            onChange={(v) => setVitals((p) => ({ ...p, bpSystolic: v }))}
          />
          <VitalField
            id="intake-bp-diastolic"
            label="HA tâm trương"
            value={vitals.bpDiastolic}
            onChange={(v) => setVitals((p) => ({ ...p, bpDiastolic: v }))}
          />
          <VitalField
            id="intake-respiratory-rate"
            label="Nhịp thở (l/p)"
            value={vitals.respiratoryRate}
            onChange={(v) => setVitals((p) => ({ ...p, respiratoryRate: v }))}
          />
          <VitalField
            id="intake-weight"
            label="Cân nặng (kg)"
            step={String(visitCaps.weightStepGram / 1000)}
            value={vitals.weightKg}
            onChange={(v) => setVitals((p) => ({ ...p, weightKg: v }))}
          />
          <VitalField
            id="intake-height"
            label="Chiều cao (cm)"
            step="0.1"
            value={vitals.heightCm}
            onChange={(v) => setVitals((p) => ({ ...p, heightCm: v }))}
          />
          {showHeadCircumference && (
            <VitalField id="intake-head" label="Vòng đầu (cm)" step="0.1" value={vitals.headCm} onChange={(v) => setVitals((p) => ({ ...p, headCm: v }))} />
          )}
          {showHeadCircumference && (
            <div className="col-span-2 flex items-center justify-between gap-4 self-end rounded-lg border border-blue-100 bg-blue-50 px-5 py-3.5 sm:col-span-3">
              <p className="text-[12.5px] font-semibold uppercase tracking-wide text-blue-700">Chỉ số khối cơ thể (BMI)</p>
              <div className="flex-none text-[28px] font-semibold leading-none text-blue-700">{bmi !== null ? bmi.toFixed(1) : '—'}</div>
            </div>
          )}
        </div>

        {!showHeadCircumference && (
          <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-blue-100 bg-blue-50 px-5 py-3.5">
            <p className="text-[12.5px] font-semibold uppercase tracking-wide text-blue-700">Chỉ số khối cơ thể (BMI)</p>
            <div className="flex-none text-[28px] font-semibold leading-none text-blue-700">{bmi !== null ? bmi.toFixed(1) : '—'}</div>
          </div>
        )}
      </div>

      {birth.visible && !birth.loading && (
        <ReceptionBirthHistoryBlock
          patientId={matchedPatient?.id ?? null}
          patientName={formValues.fullName}
          existing={birth.existing}
          draft={birthDraft}
          errors={birthErrors}
          onDraftChange={setBirthDraft}
        />
      )}

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeTealClassName}>Chỉ định dịch vụ khám</span>
        {activePack && (
          <PackStrip
            action={
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setPackDialogOpen(true)}>
                Xem gói
              </Button>
            }
          >
            Có {activePack.name}, {examRemainingText(activePack)}.
          </PackStrip>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="intake-exam-type" className={labelClassName}>
              Loại khám
            </label>
            <Combobox
              id="intake-exam-type"
              value={draftExamTypeCode}
              onChange={(v) => {
                setDraftExamTypeCode(v);
                const initial = pickInitialPriceTypeCode(defaultPriceTypeCode, examTypeItems.find((i) => i.code === v)?.prices ?? [], todayDate);
                setDraftPriceTypeCode(initial);
                setPriceTypeAutoSelected(initial !== '');
                setServiceError(null);
              }}
              options={examTypeOptions}
            />
          </div>
          <div className="min-w-[180px] flex-1">
            <label htmlFor="intake-price-type" className={labelClassName}>
              Loại giá dịch vụ
            </label>
            <Combobox
              id="intake-price-type"
              value={draftPriceTypeCode}
              onChange={(v) => {
                setDraftPriceTypeCode(v);
                setPriceTypeAutoSelected(false);
              }}
              options={draftPriceTypeOptions}
              disabled={!draftExamType || !draftHasConfiguredPrice}
              placeholder={draftExamType && !draftHasConfiguredPrice ? 'Chưa cấu hình đơn giá' : 'Gõ để tìm...'}
            />
          </div>
          <div className="w-28 flex-none">
            <span className={labelClassName}>Đơn vị</span>
            <div className="flex h-[38px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-[15px] font-normal text-slate-800">
              {draftUnitLabel}
            </div>
          </div>
          <div className="w-24 flex-none">
            <label htmlFor="intake-quantity" className={labelClassName}>
              Số lượng
            </label>
            <input
              id="intake-quantity"
              type="number"
              min={1}
              value={draftQuantity}
              onChange={(e) => setDraftQuantity(Math.max(1, Number(e.target.value) || 1))}
              className={inputClassName}
            />
          </div>
          {deferredPaymentFeatureEnabled && (
            <div className="w-40 flex-none">
              <span className={labelClassName}>Thanh toán</span>
              <label
                htmlFor="intake-allows-deferred-payment"
                className="flex h-[38px] cursor-pointer items-center gap-2 rounded-md border border-slate-300 px-3 text-[14px] font-semibold text-slate-800"
              >
                <input
                  id="intake-allows-deferred-payment"
                  type="checkbox"
                  checked={allowsDeferredPayment}
                  onChange={(e) => setAllowsDeferredPayment(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
                Thanh toán sau
              </label>
            </div>
          )}
          <Button id="intake-service-add" type="button" variant="add" onClick={() => void addServiceLine()} disabled={!draftExamTypeCode} loading={addingService}>
            <Plus size={14} weight="bold" aria-hidden="true" />
            Thêm dịch vụ
          </Button>
        </div>

        {priceTypeAutoSelected && draftSelectedPrice && (
          <p className="mt-1.5 text-xs text-slate-500">
            Loại giá <span className="font-semibold text-slate-700">{priceTypeLabelByCode.get(draftSelectedPrice.priceTypeCode) ?? draftSelectedPrice.priceTypeCode}</span> là mặc định của phòng khám — đổi được ở ô Loại giá dịch vụ.
          </p>
        )}
        {draftExamType && !draftHasConfiguredPrice && (
          <p className="mt-1.5 text-xs text-amber-600">Chưa cấu hình đơn giá hiệu lực cho dịch vụ này — vẫn thêm được, chỉ thiếu Đơn giá/Đơn vị.</p>
        )}
        {draftResolved && draftResolved.applied && draftResolved.amount !== null && (
          <p className="mt-1.5 text-xs font-semibold text-emerald-700">
            Giá áp dụng ngày {date.split('-').reverse().join('/')}: {formatVnd(draftResolved.amount)} theo bảng "{draftResolved.applied.name}"
            {draftResolved.baseAmount !== null ? ` (giảm từ ${formatVnd(draftResolved.baseAmount)})` : ''}.
          </p>
        )}
        {serviceError && (
          <p role="alert" className="mt-1.5 text-xs font-semibold text-rose-600">
            {serviceError}
          </p>
        )}

        <div className="mt-4">
          <DataTable
            ariaLabel="Dịch vụ chỉ định"
            minWidth={activePack ? 860 : 680}
            columns={serviceColumns}
            rows={serviceLines}
            getRowKey={(line) => line.draftId}
            footer={{ service: `Tổng cộng${serviceLinesHasUnpriced ? ' (chưa gồm dịch vụ thiếu đơn giá)' : ''}`, amount: formatVnd(serviceLinesTotal) }}
            empty={<>Chưa có dịch vụ chỉ định — chọn &quot;Loại khám&quot; ở trên rồi bấm &quot;Thêm&quot;.</>}
          />
        </div>
      </div>

      {packDialogOpen && activePack && <MaternityPackDialog packId={activePack.id} onClose={() => setPackDialogOpen(false)} />}
      {chargeLine && (
        <ChargeSeparatelyDialog
          service={chargeLine.examTypeName}
          price={chargeLine.examTypePrice === undefined ? 'Chưa có giá' : formatVnd(chargeLine.examTypePrice * chargeLine.quantity)}
          onConfirm={async (packOptOutReason) => setServiceLines((prev) => prev.map((l) => (l.draftId === chargeLine.draftId ? { ...l, packOptOutReason } : l)))}
          onClose={() => setChargeLineId(null)}
        />
      )}

      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2.5">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Quay lại
        </Button>
        <Button type="button" variant="secondary" onClick={resetForm}>
          Nhập lại
        </Button>
        <Button type="button" disabled={!canSubmit || duplicates !== null} loading={submitting} onClick={() => void submit(false)}>
          {mode === 'direct' ? 'Lưu tiếp nhận' : 'Xác nhận tiếp nhận'}
          <Kbd hint>F9</Kbd>
        </Button>
      </div>

      {showSuccessDialog && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-8 text-center shadow-2xl">
            <CheckCircle size={56} weight="fill" className="mx-auto mb-4 text-emerald-500" aria-hidden="true" />
            <h3 className="mb-1 text-lg font-semibold uppercase tracking-wide text-emerald-600">Thành công</h3>
            <p className="mb-6 text-sm text-slate-700">Tiếp nhận thành công</p>
            <Button
              type="button"
              autoFocus
              className="w-full"
              onClick={() => {
                setShowSuccessDialog(false);
                resetForm();
              }}
            >
              <UserPlus size={18} weight="bold" aria-hidden="true" />
              Tiếp nhận mới
            </Button>
          </div>
        </div>
      )}

      {availabilityDialog?.kind === 'break' && (
        <DoctorBreakDialog doctorId={availabilityDialog.doctorId} onDone={() => setAvailabilityDialog(null)} onClose={() => setAvailabilityDialog(null)} />
      )}
      {availabilityDialog?.kind === 'end' && (
        <DoctorEndShiftDialog doctorId={availabilityDialog.doctorId} onDone={() => setAvailabilityDialog(null)} onClose={() => setAvailabilityDialog(null)} />
      )}

      {leaveConfirmDoctorId && (
        <ConfirmDialog
          icon={CalendarX}
          tone="danger"
          title="Bác sĩ đang nghỉ"
          rows={[{ label: 'Bác sĩ', value: doctorCards.find((d) => d.id === leaveConfirmDoctorId)?.fullName ?? 'Bác sĩ này' }]}
          note={(() => {
            const leave = doctorCards.find((d) => d.id === leaveConfirmDoctorId)?.leaveToday;
            return leave ? `Được duyệt nghỉ hôm nay (${formatLeaveWindow(leave)}). Vẫn chuyển bệnh nhân vào hàng đợi của bác sĩ này?` : 'Được duyệt nghỉ. Vẫn chuyển bệnh nhân vào hàng đợi của bác sĩ này?';
          })()}
          onClose={() => setLeaveConfirmDoctorId(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setLeaveConfirmDoctorId(null)}>
                Chọn bác sĩ khác
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setDoctorId(leaveConfirmDoctorId);
                  setLeaveConfirmDoctorId(null);
                }}
              >
                Vẫn chọn
              </Button>
            </>
          }
        />
      )}

      {noShiftBlockedDoctorId && (
        <ConfirmDialog
          icon={Prohibit}
          tone="danger"
          title="Không có ca làm việc hôm nay"
          rows={[{ label: 'Bác sĩ', value: doctorCards.find((d) => d.id === noShiftBlockedDoctorId)?.fullName ?? 'Bác sĩ này' }]}
          note='Phòng khám đang chặn tiếp nhận bác sĩ không có ca. Chọn bác sĩ có ca, chọn "Theo Khoa" hoặc nhờ quản lý xếp ca.'
          onClose={() => setNoShiftBlockedDoctorId(null)}
          actions={
            <Button type="button" onClick={() => setNoShiftBlockedDoctorId(null)}>
              Đã hiểu
            </Button>
          }
        />
      )}

      {unregisteredShiftConfirmDoctorId && (
        <ConfirmDialog
          icon={Warning}
          title="Chưa đăng ký ca hôm nay"
          rows={[{ label: 'Bác sĩ', value: doctorCards.find((d) => d.id === unregisteredShiftConfirmDoctorId)?.fullName ?? 'Bác sĩ này' }]}
          note="Vẫn chọn được nếu bác sĩ đang có mặt, đây chỉ là lời nhắc."
          onClose={() => setUnregisteredShiftConfirmDoctorId(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setUnregisteredShiftConfirmDoctorId(null)}>
                Huỷ
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setDoctorId(unregisteredShiftConfirmDoctorId);
                  setUnregisteredShiftConfirmDoctorId(null);
                }}
              >
                Vẫn chọn
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
