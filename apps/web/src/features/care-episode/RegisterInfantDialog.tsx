import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { CareEpisode, CareEpisodeInfant, CareEpisodeListResponse, RegisterInfantRequest } from '@nexamed/shared';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { FAMILY_RELATION_LABELS } from '../patient/family-relation';
import { EpisodeDialog, type EpisodePatient } from './EpisodeDialog';
import { episodeGestation } from './pregnancy-view';
import { useDeliveryMethodOptions } from './use-delivery-methods';

const GENDER_OPTIONS = [
  { value: 'male', label: 'Nam' },
  { value: 'female', label: 'Nữ' },
  { value: 'other', label: 'Khác' },
];
const RELATION_OPTIONS = Object.values(FAMILY_RELATION_LABELS).map((label) => ({ value: label, label }));
/** Khoảng của khối "Tiền sử sinh" (gói Nhi). */
const BIRTH_WEEKS = { min: 20, max: 45 };
const BIRTH_WEIGHT_GRAM = { min: 300, max: 8000 };
const within = (n: number | null, r: { min: number; max: number }) => n === null || (!Number.isNaN(n) && n >= r.min && n <= r.max);

/** Tạo hồ sơ bệnh nhân cho một bé, thông tin điền sẵn từ hồ sơ của mẹ. Khối Tiền sử sinh chỉ có khi chi nhánh bật loại Nhi. */
export function RegisterInfantDialog({ patient, episode, infant, onSaved, onClose }: { patient: EpisodePatient; episode: CareEpisode; infant: CareEpisodeInfant; onSaved?: (list: CareEpisodeListResponse) => void; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const withBirthHistory = useBranchCapabilities().birthHistory;
  const weeksAtBirth = episode.closedOn ? episodeGestation(episode.dueDate, episode.closedOn) : null;
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState(episode.closedOn ?? '');
  const [guardianName, setGuardianName] = useState(patient.fullName);
  const [relationship, setRelationship] = useState(FAMILY_RELATION_LABELS.MOTHER);
  const [phone, setPhone] = useState(patient.phone);
  const [weeks, setWeeks] = useState(weeksAtBirth ? String(Math.floor(weeksAtBirth.days / 7)) : '');
  const [deliveryMethod, setDeliveryMethod] = useState(episode.deliveryMethod ?? '');
  const [weight, setWeight] = useState(infant.weightGram === null ? '' : infant.weightGram.toLocaleString('vi-VN'));
  const [showErrors, setShowErrors] = useState(false);
  const deliveryOptions = useDeliveryMethodOptions(deliveryMethod, episode.deliveryMethodName);

  const phoneDigits = phone.replace(/[\s.]/g, '');
  const found: Record<string, string> = {};
  if (fullName.trim() === '') found.fullName = 'Nhập tên bé.';
  if (gender === '') found.gender = 'Chọn giới tính.';
  if (dob === '') found.dob = 'Nhập ngày sinh.';
  else if (dob > today) found.dob = 'Không được sau hôm nay.';
  if (guardianName.trim() === '') found.guardianName = 'Nhập người giám hộ.';
  if (relationship === '') found.relationship = 'Chọn quan hệ.';
  if (phoneDigits.length < 8 || phoneDigits.length > 15) found.phone = 'Số điện thoại không hợp lệ.';
  if (withBirthHistory && !within(parseWhole(weeks), BIRTH_WEEKS)) found.weeks = `Từ ${BIRTH_WEEKS.min} đến ${BIRTH_WEEKS.max} tuần.`;
  if (withBirthHistory && !within(parseWhole(weight), BIRTH_WEIGHT_GRAM)) found.weight = 'Từ 300 đến 8.000 g.';
  const errors = showErrors ? found : {};

  return (
    <EpisodeDialog
      patientId={patient.id}
      icon={Baby}
      title="Tạo hồ sơ cho bé"
      subtitle={`Mẹ: ${patient.fullName} · ${patient.patientCode}${infant.label ? ` · ${infant.label}` : ''}`}
      submitLabel="Tạo hồ sơ"
      cancelLabel="Để sau"
      buildAction={() => {
        setShowErrors(true);
        if (Object.keys(found).length > 0) return null;
        return {
          type: 'register-infant',
          id: episode.id,
          infantId: infant.id,
          body: {
            fullName: fullName.trim(),
            gender: gender as RegisterInfantRequest['gender'],
            dob,
            guardianName: guardianName.trim(),
            guardianRelationship: relationship,
            phone: phoneDigits,
            gestationalAgeWeeks: withBirthHistory ? parseWhole(weeks) : null,
            deliveryMethod: withBirthHistory ? deliveryMethod || null : null,
            birthWeightGram: withBirthHistory ? parseWhole(weight) : null,
          },
        };
      }}
      onSaved={onSaved}
      onClose={onClose}
      wide
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <InputField id="infant-name" label="Họ và tên" required autoFocus maxLength={200} className="sm:col-span-2" value={fullName} onChange={setFullName} error={errors.fullName} />
        <Field id="infant-gender" label="Giới tính" required error={errors.gender}>
          <Combobox id="infant-gender" value={gender} onChange={setGender} options={GENDER_OPTIONS} placeholder="Chọn" />
        </Field>
        <Field id="infant-dob" label="Ngày sinh" required error={errors.dob}>
          <DateInput id="infant-dob" value={dob} onChange={setDob} />
        </Field>
        <InputField id="infant-guardian" label="Người giám hộ" required maxLength={200} className="sm:col-span-2" value={guardianName} onChange={setGuardianName} error={errors.guardianName} />
        <Field id="infant-relation" label="Quan hệ" required error={errors.relationship}>
          <Combobox id="infant-relation" value={relationship} onChange={setRelationship} options={RELATION_OPTIONS} />
        </Field>
        <InputField id="infant-phone" label="Số điện thoại" required numeric maxLength={20} value={phone} onChange={setPhone} error={errors.phone} />
      </div>
      {withBirthHistory && (
        <div className="pt-3">
          <BoxedSection badge="Tiền sử sinh">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <InputField id="infant-weeks" label="Tuổi thai" numeric suffix="tuần" value={weeks} onChange={setWeeks} error={errors.weeks} />
              <Field id="infant-delivery" label="Cách sinh">
                <Combobox id="infant-delivery" value={deliveryMethod} onChange={setDeliveryMethod} options={deliveryOptions} />
              </Field>
              <InputField id="infant-weight" label="Cân nặng" numeric suffix="g" value={weight} onChange={setWeight} error={errors.weight} />
            </div>
          </BoxedSection>
        </div>
      )}
      <p className="text-[13px] text-slate-600">Địa chỉ lấy theo hồ sơ của mẹ, sửa được sau.</p>
    </EpisodeDialog>
  );
}
