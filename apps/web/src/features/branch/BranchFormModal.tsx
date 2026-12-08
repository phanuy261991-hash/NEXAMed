import { useRef, useState } from 'react';
import { TreeStructure } from '@phosphor-icons/react';
import type { BranchSummary, SpecialtyId } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { SPECIALTY_CHOICES, SPECIALTY_ORDER, selectedSpecialty, specialtiesToSubmit } from './branch-specialty';

/** Thẻ chọn 1-trong-nhiều theo token "Lựa chọn" (`ui-guidelines.md` mục 2.1, 12). */
const CHOICE_UNSELECTED = 'border-slate-300 bg-white hover:border-blue-400 hover:bg-brand-teal-tint';
const CHOICE_SELECTED = 'border-brand-teal bg-brand-teal text-white';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

export interface BranchSubmitDto {
  name: string;
  address: string | null;
  phone: string | null;
  /** Mã cơ sở khám chữa bệnh 5 chữ số (#242) — null = chưa nhập (dùng mã công ty). */
  facilityCode: string | null;
  /** Chỉ có khi người dùng ĐỔI loại phòng khám lúc Sửa (#329) — không đổi thì không gửi. */
  enabledSpecialties?: SpecialtyId[];
}

/**
 * Modal Thêm/Sửa chi nhánh (docs/DECISIONS.md #231) — mã `CNxxxxx` tự sinh, không nhập tay. Enter để lưu (form `<form>`),
 * "Lưu và nhập tiếp" khi thêm mới (`.claude/docs/ui-guidelines.md` mục 4.7).
 */
export function BranchFormModal({
  mode,
  branch,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  branch?: BranchSummary;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của chi nhánh này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: BranchSubmitDto) => Promise<void>;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState({ name: branch?.name ?? '', address: branch?.address ?? '', phone: branch?.phone ?? '', facilityCode: branch?.facilityCode ?? '' });
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();
  const originalSpecialty = selectedSpecialty(branch?.enabledSpecialties ?? []);
  const [specialty, setSpecialty] = useState<SpecialtyId>(originalSpecialty);
  const [confirmingSpecialty, setConfirmingSpecialty] = useState(false);
  const specialtyChanged = mode === 'edit' && specialty !== originalSpecialty;

  const facilityCodeValid = values.facilityCode === '' || /^\d{5}$/.test(values.facilityCode);
  const isValid = values.name.trim() !== '' && facilityCodeValid && !stale;

  function buildDto(): BranchSubmitDto {
    const enabledSpecialties = mode === 'edit' ? specialtiesToSubmit(branch?.enabledSpecialties ?? [], specialty) : undefined;
    return {
      name: values.name.trim(),
      address: values.address.trim() || null,
      phone: values.phone.trim() || null,
      facilityCode: values.facilityCode || null,
      ...(enabledSpecialties ? { enabledSpecialties } : {}),
    };
  }

  async function save() {
    const ok = await run(() => onSubmit(buildDto()));
    // Lỗi lưu hiện ở khung thông báo trong form (dữ liệu giữ nguyên) nên phải đóng hộp xác nhận để người dùng thấy.
    setConfirmingSpecialty(false);
    if (ok) onCancel();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid) return;
    // Đổi loại phòng khám ảnh hưởng cách nhập liệu của cả chi nhánh nên luôn hỏi lại một lần (mockup N0-3).
    if (specialtyChanged) {
      setConfirmingSpecialty(true);
      return;
    }
    await save();
  }

  async function handleSaveAndContinue() {
    if (!isValid) return;
    if (!(await run(() => onSubmit(buildDto())))) return;
    setValues({ name: '', address: '', phone: '', facilityCode: '' });
    nameRef.current?.focus();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader
          icon={TreeStructure}
          title={mode === 'create' ? 'Thêm chi nhánh' : 'Sửa chi nhánh'}
          subtitle="Quản trị: Chi nhánh"
          onClose={onCancel}
          right={
            mode === 'edit' && branch ? (
              <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600" title="Mã tự sinh, không sửa được">
                Mã: {branch.code}
              </span>
            ) : undefined
          }
        />

        <SaveFlashBanner visible={flashVisible} />

        <BoxedSection badge="Thông tin chi nhánh">
          <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label htmlFor="branch-name" className="text-sm font-semibold text-slate-800">
                Tên chi nhánh <span className="text-rose-500">*</span>
              </label>
              <input
                id="branch-name"
                ref={nameRef}
                autoFocus
                value={values.name}
                onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                className={inputClassName}
                maxLength={100}
              />
            </div>
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <label htmlFor="branch-address" className="text-sm font-semibold text-slate-800">
                Địa chỉ
              </label>
              <input
                id="branch-address"
                value={values.address}
                onChange={(e) => setValues((v) => ({ ...v, address: e.target.value }))}
                className={inputClassName}
                maxLength={500}
              />
              <p className="text-xs text-slate-500">In ở đầu phiếu của các lượt khám tại chi nhánh này.</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="branch-phone" className="text-sm font-semibold text-slate-800">
                Số điện thoại
              </label>
              <input
                id="branch-phone"
                value={values.phone}
                onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
                className={inputClassName}
                maxLength={50}
                inputMode="tel"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="branch-facility-code" className="text-sm font-semibold text-slate-800">
                Mã cơ sở KCB (5 chữ số)
              </label>
              <input
                id="branch-facility-code"
                value={values.facilityCode}
                onChange={(e) => setValues((v) => ({ ...v, facilityCode: e.target.value.replace(/\D/g, '').slice(0, 5) }))}
                className={inputClassName}
                inputMode="numeric"
                maxLength={5}
                placeholder="Ví dụ 79001"
                aria-invalid={!facilityCodeValid}
              />
              {!facilityCodeValid ? (
                <p className="text-xs font-semibold text-rose-700">Mã cơ sở KCB phải gồm đúng 5 chữ số.</p>
              ) : (
                <p className="text-xs text-slate-500">
                  Là 5 ký tự đầu của mã đơn thuốc chuẩn Bộ Y tế. Để trống = dùng mã của công ty.
                  {mode === 'edit' && branch?.facilityCode && values.facilityCode !== branch.facilityCode ? ' Đơn mới sẽ mang mã mới, đơn đã cấp giữ mã cũ.' : ''}
                </p>
              )}
            </div>
          </div>
        </BoxedSection>

        {mode === 'edit' && (
          <div className="mt-7">
            <BoxedSection badge="Loại phòng khám">
              <div role="radiogroup" aria-label="Loại phòng khám" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SPECIALTY_ORDER.map((id) => {
                  const choice = SPECIALTY_CHOICES[id];
                  const selected = specialty === id;
                  const ChoiceIcon = choice.icon;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSpecialty(id)}
                      className={`flex items-start gap-3 rounded-lg border px-4 py-3.5 text-left transition-colors ${selected ? CHOICE_SELECTED : CHOICE_UNSELECTED}`}
                    >
                      <ChoiceIcon size={22} weight="regular" className={`mt-0.5 flex-none ${selected ? '' : 'text-slate-500'}`} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className={`block text-[15px] font-semibold ${selected ? '' : 'text-slate-900'}`}>{choice.label}</span>
                        <span className={`mt-0.5 block text-[13px] ${selected ? 'text-white/90' : 'text-slate-500'}`}>{choice.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-slate-500">Đổi loại chỉ áp cho lượt khám mới.</p>
            </BoxedSection>
          </div>
        )}

        <div className="mt-4">
          <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={!isValid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={!isValid}>
            Lưu
          </Button>
        </div>
      </form>

      {confirmingSpecialty && branch && (
        <ConfirmDialog
          icon={TreeStructure}
          title="Đổi loại phòng khám"
          rows={[
            { label: 'Chi nhánh', value: branch.name },
            { label: 'Loại hiện tại', value: SPECIALTY_CHOICES[originalSpecialty].label },
            { label: 'Đổi sang', value: SPECIALTY_CHOICES[specialty].label },
          ]}
          note={SPECIALTY_CHOICES[specialty].confirmNote}
          onClose={() => setConfirmingSpecialty(false)}
          actions={
            <>
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => setConfirmingSpecialty(false)}>
                Huỷ
              </Button>
              <Button type="button" loading={submitting} onClick={() => void save()}>
                Xác nhận đổi
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
