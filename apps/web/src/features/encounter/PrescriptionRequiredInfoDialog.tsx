import { useState, type FormEvent, type ReactNode } from 'react';
import { User } from '@phosphor-icons/react';
import type { PatientDetail, ResidenceType, SavePrescriptionRequiredInfoRequest } from '@nexamed/shared';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatAgeLabel } from '../../shared/format/age';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption, type ComboboxOption } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useHasPermission } from '../auth/usePermission';
import { useProvincesQuery, useWardsQuery } from '../geo/geo.queries';
import { FAMILY_RELATION_LABELS, RESIDENCE_TYPE_LABEL } from '../patient/patient-form.utils';
import { usePatientQuery } from '../patient/patient.queries';
import { INPUT_BOX, SuffixField } from './dose-controls';
import { parseWeightGram } from './prescription-compliance-ui';

/** Phần cần hỏi: chỉ hiện đúng thứ đơn đang thiếu. */
export interface RequiredInfoParts {
  residence: boolean;
  weight: boolean;
  escort: boolean;
}

const asOption = (text: string): ComboboxOption => ({ value: text, label: text });
const createLocalOption = (name: string) => Promise.resolve(asOption(name));
const RESIDENCE_OPTIONS = Object.entries(RESIDENCE_TYPE_LABEL).map(([value, label]) => ({ value, label }));
const RELATION_OPTIONS = Object.values(FAMILY_RELATION_LABELS).map(asOption);

/** "Bổ sung thông tin để ký đơn" (Thông tư 26/2025, mockup màn 2): nơi cư trú vào hồ sơ, cân nặng vào sinh hiệu lượt khám, người đưa trẻ vào đơn. */
export function PrescriptionRequiredInfoDialog(props: {
  patientId: string;
  parts: RequiredInfoParts;
  escortName: string | null;
  escortRelation: string | null;
  onSubmit: (body: SavePrescriptionRequiredInfoRequest) => Promise<void>;
  onClose: () => void;
}) {
  const patientQuery = usePatientQuery(props.patientId);
  const patient = patientQuery.data;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Bổ sung thông tin để ký đơn">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={User} title="Bổ sung thông tin để ký đơn" description={patient ? `${patient.fullName} · ${formatAgeLabel(patient.dob)}` : undefined} onClose={props.onClose} />
        {patient ? (
          <RequiredInfoForm {...props} patient={patient} onReload={() => patientQuery.refetch()} />
        ) : patientQuery.isError ? (
          <ErrorBanner error={patientQuery.error} message="Không tải được hồ sơ bệnh nhân." onRetry={() => void patientQuery.refetch()} />
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </div>
    </div>
  );
}

function RequiredInfoForm({
  patient,
  parts,
  escortName,
  escortRelation,
  onSubmit,
  onClose,
  onReload,
}: {
  patient: PatientDetail;
  parts: RequiredInfoParts;
  escortName: string | null;
  escortRelation: string | null;
  onSubmit: (body: SavePrescriptionRequiredInfoRequest) => Promise<void>;
  onClose: () => void;
  onReload: () => Promise<unknown>;
}) {
  const canEditPatient = useHasPermission('patient', 'update');
  const canRecordVitals = useHasPermission('vital_sign', 'create');
  const askResidence = parts.residence && canEditPatient;
  const askWeight = parts.weight && canRecordVitals;

  const [residenceType, setResidenceType] = useState<ResidenceType>(patient.address?.residenceType ?? 'PERMANENT');
  const [province, setProvince] = useState(patient.address?.province ?? '');
  const [ward, setWard] = useState(patient.address?.ward ?? '');
  const [street, setStreet] = useState(patient.address?.street ?? '');
  const [weightKg, setWeightKg] = useState('');
  // Chưa có người đưa trẻ trên đơn thì điền sẵn người thân trong hồ sơ, bác sĩ xem lại rồi lưu.
  const [name, setName] = useState(escortName ?? patient.relativeFullName ?? '');
  const [relation, setRelation] = useState(escortName !== null ? (escortRelation ?? '') : (patient.relativeRelationship ?? ''));
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);

  const provincesQuery = useProvincesQuery();
  const wardsQuery = useWardsQuery(province);
  const provinceOptions = withLegacyValueOption((provincesQuery.data?.items ?? []).map((p) => ({ value: p.code, label: p.name })), province);
  const wardOptions = withLegacyValueOption((wardsQuery.data?.items ?? []).map((w) => ({ value: w.code, label: w.name })), ward);
  const nameOptions = withLegacyValueOption(patient.relativeFullName ? [asOption(patient.relativeFullName)] : [], name);
  const relationOptions = withLegacyValueOption(RELATION_OPTIONS, relation);

  const weightGram = parseWeightGram(weightKg);
  const errors = {
    province: askResidence && province === '' ? 'Chọn tỉnh, thành phố' : undefined,
    ward: askResidence && ward === '' ? 'Chọn phường, xã' : undefined,
    weight: askWeight && weightGram === null ? 'Nhập cân nặng từ 0,5 đến 300 kg' : undefined,
    escort: parts.escort && name.trim() === '' ? 'Nhập người đưa trẻ' : undefined,
  };
  const nothingToSave = !askResidence && !askWeight && !parts.escort;

  function pickEscort(next: string) {
    setName(next);
    if (next === patient.relativeFullName && patient.relativeRelationship) setRelation(patient.relativeRelationship);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (saving || nothingToSave || Object.values(errors).some((x) => x !== undefined)) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        ...(askResidence ? { address: { residenceType, province, ward, street: street.trim() }, patientVersion: patient.version } : {}),
        ...(askWeight && weightGram !== null ? { weightGram } : {}),
        ...(parts.escort ? { escortName: name.trim(), escortRelation: relation.trim() } : {}),
      });
      onClose();
    } catch (err) {
      setError({ message: describeSaveError(err), conflict: isConflictError(err) });
      setSaving(false);
    }
  }

  const show = (message: string | undefined) => (checked ? message : undefined);

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate>
      {error && <SaveErrorBanner message={error.message} onReload={error.conflict ? () => void onReload().then(() => setError(null)) : undefined} />}

      {parts.residence && (
        <section>
          <h3 className="mb-2.5 text-[15px] font-semibold text-slate-900">Nơi cư trú</h3>
          {askResidence ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <InfoField id="rx-residence-type" label="Loại địa chỉ">
                  <Combobox id="rx-residence-type" value={residenceType} options={RESIDENCE_OPTIONS} onChange={(v) => setResidenceType(v as ResidenceType)} floating />
                </InfoField>
                <InfoField id="rx-province" label="Tỉnh, thành phố" required error={show(errors.province)}>
                  <Combobox
                    id="rx-province"
                    value={province}
                    options={provinceOptions}
                    placeholder="Chọn tỉnh"
                    floating
                    onChange={(code) => {
                      if (code !== province) setWard('');
                      setProvince(code);
                    }}
                  />
                </InfoField>
                <InfoField id="rx-ward" label="Phường, xã" required error={show(errors.ward)}>
                  <Combobox id="rx-ward" value={ward} options={wardOptions} disabled={province === ''} placeholder={province === '' ? 'Chọn tỉnh trước' : 'Chọn phường'} floating onChange={setWard} />
                </InfoField>
              </div>
              {(provincesQuery.isError || wardsQuery.isError) && (
                <div className="mt-2">
                  <ErrorBanner error={wardsQuery.error} message="Không tải được danh mục tỉnh, phường." onRetry={() => void (provincesQuery.isError ? provincesQuery.refetch() : wardsQuery.refetch())} />
                </div>
              )}
              <div className="mt-3">
                <InfoField id="rx-street" label="Số nhà, đường">
                  <input id="rx-street" type="text" maxLength={200} value={street} onChange={(e) => setStreet(e.target.value)} placeholder="Ví dụ: 12 Nguyễn Trãi" className={INPUT_BOX} />
                </InfoField>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600">Bạn không có quyền sửa hồ sơ bệnh nhân. Nhờ lễ tân bổ sung địa chỉ.</p>
          )}
        </section>
      )}

      {(parts.weight || parts.escort) && (
        <section className={parts.residence ? 'mt-5 border-t border-slate-200 pt-4' : ''}>
          <h3 className="mb-2.5 text-[15px] font-semibold text-slate-900">Trẻ dưới 72 tháng tuổi</h3>
          {parts.weight && !askWeight && <p className="mb-2 text-sm text-slate-600">Bạn không có quyền ghi sinh hiệu. Nhờ điều dưỡng nhập cân nặng.</p>}
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[10rem_1fr_10rem]">
            {askWeight && (
                <SuffixField id="rx-weight" label="Cân nặng" required value={weightKg} suffix="kg" suffixWidthClass="pr-10" onChange={setWeightKg} error={show(errors.weight)} />
            )}
            {parts.escort && (
              <>
                <InfoField id="rx-escort" label="Người đưa trẻ" required error={show(errors.escort)}>
                  <Combobox id="rx-escort" value={name} options={nameOptions} placeholder="Chọn hoặc gõ họ tên" allowCreate onCreateOption={createLocalOption} floating onChange={pickEscort} />
                </InfoField>
                <InfoField id="rx-escort-relation" label="Quan hệ">
                  <Combobox id="rx-escort-relation" value={relation} options={relationOptions} placeholder="Chọn quan hệ" allowCreate onCreateOption={createLocalOption} floating onChange={setRelation} />
                </InfoField>
              </>
            )}
          </div>
        </section>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          {nothingToSave ? 'Đóng' : 'Huỷ'}
        </Button>
        {!nothingToSave && (
          <Button type="submit" loading={saving}>
            Lưu
          </Button>
        )}
      </div>
    </form>
  );
}

export function InfoField({ id, label, required, error, children }: { id: string; label: string; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-slate-800">
        {label}
        {required && <span className="text-rose-600"> *</span>}
      </label>
      {children}
      {error && <p className="mt-1 text-xs font-semibold text-rose-700">{error}</p>}
    </div>
  );
}
