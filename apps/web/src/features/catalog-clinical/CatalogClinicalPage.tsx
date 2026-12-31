import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { ConfigScreenShell, type ConfigScreenPill } from '../../shared/ui/ConfigScreenShell';
import { AdviceTemplatePane } from '../advice-template/AdviceTemplatePane';
import { AntenatalSchedulePane } from '../antenatal/AntenatalSchedulePane';
import { AllergenPane } from '../allergen/AllergenPane';
import { branchesHaveSpecialty } from '../branch/specialty-capabilities';
import { useAuthStore } from '../auth/auth.store';
import { useFilterByPermission } from '../auth/usePermission';
import { PermissionDeniedPage } from '../../shared/ui/PermissionDeniedPage';
import { DrugInteractionPane } from '../drug-interaction/DrugInteractionPane';
import { PregnancyDrugPane } from '../pregnancy-drug/PregnancyDrugPane';
import { ContraceptiveTypePane } from '../gyn-care/ContraceptiveTypePane';
import { MaternityPackTemplatePane } from '../maternity-pack/MaternityPackTemplatePane';
import { IngredientDosePane } from '../ingredient-dose/IngredientDosePane';
import { ModulePackGate } from '../module-pack/ModulePackGate';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { VaccinePane } from '../vaccine/VaccinePane';
import { VaccinePackPane } from '../vaccine/VaccinePackPane';
import { Icd10Pane } from './Icd10Pane';
import { LongTermDiseasePane } from './LongTermDiseasePane';
import { RestrictedIcd10Pane } from './RestrictedIcd10Pane';
import { ReferenceCatalogPane } from '../reference-catalog/ReferenceCatalogPane';

/**
 * "Danh mục Chuyên môn" (`/admin/catalog-clinical`, thay `ComingSoonPage`) — S3-01, mở khoá một
 * phần. Pill "ICD-10"/"Dị nguyên" (docs/DECISIONS.md #069) — chừa chỗ mở rộng danh mục chuyên môn
 * khác sau (không dựng pill "Sắp có" cho tính năng chưa xây, đúng .claude/docs/ui-guidelines.md
 * mục 10). Pill "Dịch vụ khám" (category `EXAM_TYPE`) chuyển từ "Danh mục hành chính" sang đây,
 * đổi nhãn từ "Loại khám" — thuộc chuyên môn (giá dịch vụ khám), không phải hành chính. Pill "Từ viết
 * tắt chẩn đoán" (category `ICD10_ABBREVIATION`, docs/DECISIONS.md #206) — từ điển viết tắt cho "Gợi ý mã
 * ICD-10", đặt cạnh ICD-10 (cùng chủ đề lâm sàng). Dùng `ConfigScreenShell` chế độ pill phẳng (không
 * `items`), đúng khuôn `CatalogAdminPage.tsx`. Pill "Mẫu lời dặn" (docs/DECISIONS.md #222) — mẫu lời dặn bác sĩ dùng ở màn khám, chỉ hiện với người có `advice_template.read`.
 */
// `permission` = quyền của API mỗi pill gọi (phải khớp `CLINICAL_CATALOG_PILL_PERMISSIONS` ở `auth/admin-permissions.ts`, dùng chung cho route/menu): chỉ hiện pill dùng được.
const PILLS: ConfigScreenPill[] = [
  { key: 'icd10', label: 'ICD-10', permission: ['patient', 'read'] },
  // Phụ lục VII, Thông tư 26/2025 (chỉ xem) — cùng quyền tra cứu với ICD-10.
  { key: 'long-term-disease', label: 'Bệnh được kê trên 30 ngày', permission: ['patient', 'read'] },
  { key: 'icd10-abbreviation', label: 'Từ viết tắt chẩn đoán', permission: ['reference_catalog', 'read'] },
  // Mã bệnh che với người không có quyền (#373), chung cả công ty.
  { key: 'restricted-icd10', label: 'Mã bệnh hạn chế xem', permission: ['reference_catalog', 'read'] },
  { key: 'allergen', label: 'Dị nguyên', permission: ['allergen_catalog', 'read'] },
  { key: 'drug-interaction', label: 'Tương tác thuốc', permission: ['drug_interaction', 'read'] },
  { key: 'pregnancy-drug', label: 'Thuốc cho thai phụ', permission: ['drug_interaction', 'read'] },
  { key: 'ingredient-dose', label: 'Liều trẻ em', permission: ['drug_interaction', 'read'] },
  // Gói "Tiêm chủng" (#341): pill chỉ hiện khi công ty bật gói (lọc ở `CatalogClinicalPage`).
  { key: 'vaccine', label: 'Vắc-xin & lịch tiêm', permission: ['vaccine_catalog', 'read'] },
  // Gói tiêm mẫu (#341 lát 3a) — cùng quyền danh mục vắc-xin, cùng điều kiện gói bật.
  { key: 'vaccine-pack', label: 'Gói tiêm', permission: ['vaccine_catalog', 'read'] },
  // Gói Sản phụ khoa (#362): chỉ hiện khi có chi nhánh bật loại Sản phụ khoa (lọc ở `CatalogClinicalPage`).
  { key: 'antenatal-schedule', label: 'Mốc khám thai', permission: ['antenatal_exam', 'read'] },
  // Gói Sản phụ khoa S7 (#368): cùng điều kiện với "Mốc khám thai".
  { key: 'contraceptive-type', label: 'Loại tránh thai', permission: ['reference_catalog', 'read'] },
  // Gói thai sản mẫu (#369): cùng điều kiện.
  { key: 'maternity-pack', label: 'Gói thai sản', permission: ['maternity_pack', 'read'] },
  { key: 'exam-type', label: 'Dịch vụ khám', permission: ['reference_catalog', 'read'] },
  { key: 'advice-template', label: 'Mẫu lời dặn', permission: ['advice_template', 'read'] },
];

/** Pill của gói Sản phụ khoa: chỉ hiện khi có chi nhánh bật loại này. */
const OBSTETRIC_PILLS = new Set(['antenatal-schedule', 'contraceptive-type', 'maternity-pack']);
/** Pill thuộc gói "Tiêm chủng" — chỉ hiện khi công ty bật gói. */
const VACCINATION_PILLS = new Set(['vaccine', 'vaccine-pack']);

export function CatalogClinicalPage() {
  const vaccinePackEnabled = useModulePackEnabled('vaccination').enabled;
  const hasObstetric = useAuthStore((s) => branchesHaveSpecialty(s.user?.branches ?? [], 'obstetric'));
  const pills = useFilterByPermission(PILLS).filter((p) => (!VACCINATION_PILLS.has(p.key) || vaccinePackEnabled) && (!OBSTETRIC_PILLS.has(p.key) || hasObstetric));
  const location = useLocation();
  // `?pill=` cho liên kết mở ở thẻ mới (không mang theo được `state`).
  const [selectedPillKey, setActivePillKey] = useState<string | null>((location.state as { pillKey?: string } | null)?.pillKey ?? new URLSearchParams(location.search).get('pill'));
  const activePill = pills.find((p) => p.key === selectedPillKey) ?? pills[0];
  const activePillKey = activePill?.key ?? '';

  useBreadcrumb([
    { label: 'Quản trị' },
    { label: 'Danh mục Chuyên môn', to: '/admin/catalog-clinical' },
    { label: activePill?.label ?? 'Không có quyền truy cập' },
  ]);

  if (!activePill) return <PermissionDeniedPage />;

  return (
    <ConfigScreenShell pageLabel="Danh mục Chuyên môn" pills={pills} activePillKey={activePillKey} onSelectPill={setActivePillKey}>
      {activePillKey === 'icd10' && <Icd10Pane />}
      {activePillKey === 'long-term-disease' && <LongTermDiseasePane />}
      {activePillKey === 'icd10-abbreviation' && <ReferenceCatalogPane category="ICD10_ABBREVIATION" categoryLabel="Từ viết tắt chẩn đoán" />}
      {activePillKey === 'restricted-icd10' && <RestrictedIcd10Pane />}
      {activePillKey === 'allergen' && <AllergenPane />}
      {activePillKey === 'drug-interaction' && <DrugInteractionPane />}
      {activePillKey === 'pregnancy-drug' && <PregnancyDrugPane />}
      {activePillKey === 'ingredient-dose' && <IngredientDosePane />}
      {activePillKey === 'vaccine' && (
        <ModulePackGate packId="vaccination">
          <VaccinePane />
        </ModulePackGate>
      )}
      {activePillKey === 'vaccine-pack' && (
        <ModulePackGate packId="vaccination">
          <VaccinePackPane />
        </ModulePackGate>
      )}
      {activePillKey === 'antenatal-schedule' && <AntenatalSchedulePane />}
      {activePillKey === 'contraceptive-type' && <ContraceptiveTypePane />}
      {activePillKey === 'maternity-pack' && <MaternityPackTemplatePane />}
      {activePillKey === 'exam-type' &&<ReferenceCatalogPane category="EXAM_TYPE" categoryLabel="Dịch vụ khám" />}
      {activePillKey === 'advice-template' && <AdviceTemplatePane />}
    </ConfigScreenShell>
  );
}