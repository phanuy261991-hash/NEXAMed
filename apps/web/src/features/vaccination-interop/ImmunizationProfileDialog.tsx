import { useEffect, useState } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { ImmunizationProfileResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useProvincesQuery, useWardsQuery } from '../geo/geo.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import {
  PLACE_KEYS,
  PLACE_LABEL,
  PLACE_MISSING_CODE,
  formToRequest,
  joinMissing,
  profileToForm,
  validateImmunizationForm,
  type ImmunizationForm,
  type ParentForm,
  type PlaceForm,
} from './vaccination-interop-view';
import { useImmunizationProfileQuery, useSaveImmunizationProfileMutation } from './vaccination-interop.queries';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-600';
const labelClassName = 'mb-1.5 block text-sm font-semibold text-slate-800';
const groupClassName = 'mb-2 text-[15px] font-semibold text-slate-900';
const star = <span className="text-rose-500">*</span>;
/** Ô bắt buộc còn thiếu: viền đỏ quanh cả ô thường lẫn ô chọn. */
const missingClass = (on: boolean) => (on ? '[&_input]:border-rose-500' : '');

function PlaceRow({ id, label, value, missing, locked = false, onChange }: { id: string; label: string; value: PlaceForm; missing: boolean; locked?: boolean; onChange?: (next: PlaceForm) => void }) {
  const provinces = useProvincesQuery();
  const wards = useWardsQuery(value.province);
  const disabled = locked || value.sameAsCurrent;
  const set = (next: Partial<PlaceForm>) => onChange?.({ ...value, ...next });
  return (
    <div role="group" aria-label={label} className={`grid grid-cols-2 items-center gap-2.5 border-b border-slate-100 py-2 last:border-b-0 md:grid-cols-[132px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_104px] ${missingClass(missing)}`}>
      <span className="col-span-2 text-sm font-semibold text-slate-800 md:col-span-1">
        {label} {star}
      </span>
      <Combobox
        id={`${id}-province`}
        placeholder="Chọn tỉnh"
        disabled={disabled}
        value={value.province}
        onChange={(province) => set({ province, ward: '' })}
        options={withLegacyValueOption((provinces.data?.items ?? []).map((p) => ({ value: p.code, label: p.name })), value.province)}
      />
      <Combobox
        id={`${id}-ward`}
        placeholder="Chọn xã, phường"
        disabled={disabled || value.province === ''}
        value={value.ward}
        onChange={(ward) => set({ ward })}
        options={withLegacyValueOption((wards.data?.items ?? []).map((w) => ({ value: w.code, label: w.name })), value.ward)}
      />
      <input id={`${id}-detail`} aria-label={`${label}: số nhà, đường`} placeholder="Số nhà, đường" className={`${inputClassName} !border-slate-300`} disabled={disabled} maxLength={500} value={value.detail} onChange={(e) => set({ detail: e.target.value })} />
      {locked ? (
        <span className={`text-[13px] ${missing ? 'text-rose-600' : 'text-slate-500'}`}>{missing ? 'sửa ở hồ sơ' : 'theo hồ sơ'}</span>
      ) : (
        <label className="flex items-center gap-1.5 text-[13px] text-slate-700">
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={value.sameAsCurrent} onChange={(e) => set({ sameAsCurrent: e.target.checked })} />
          Như nơi ở
        </label>
      )}
    </div>
  );
}

function ParentRow({ id, who, value, yearError, idError, onChange }: { id: string; who: 'bố' | 'mẹ'; value: ParentForm; yearError?: string; idError?: string; onChange: (next: ParentForm) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_100px_minmax(0,200px)] gap-3">
      <div>
        <label htmlFor={`${id}-name`} className={labelClassName}>{`Họ tên ${who}`}</label>
        <input id={`${id}-name`} className={inputClassName} maxLength={255} value={value.fullName} onChange={(e) => onChange({ ...value, fullName: e.target.value })} />
      </div>
      <div>
        <label htmlFor={`${id}-year`} className={labelClassName}>
          Năm sinh
        </label>
        <input id={`${id}-year`} className={inputClassName} inputMode="numeric" maxLength={4} value={value.birthYear} onChange={(e) => onChange({ ...value, birthYear: e.target.value })} />
        {yearError && <p className="mt-1 text-[13px] text-rose-600">{yearError}</p>}
      </div>
      <div>
        <label htmlFor={`${id}-national-id`} className={labelClassName}>{`Số định danh ${who}`}</label>
        <input id={`${id}-national-id`} className={inputClassName} maxLength={15} value={value.nationalId} onChange={(e) => onChange({ ...value, nationalId: e.target.value })} />
        {idError && <p className="mt-1 text-[13px] text-rose-600">{idError}</p>}
      </div>
    </div>
  );
}

/** "Thông tin tiêm chủng quốc gia" của một bệnh nhân (docs/DECISIONS.md #353). Lưu được khi chưa đủ; mũi tiêm nằm chờ tới khi đủ mục bắt buộc. */
export function ImmunizationProfileDialog({ patientId, subtitle, onClose }: { patientId: string; subtitle: string; onClose: () => void }) {
  const query = useImmunizationProfileQuery(patientId);
  // Bản đang sửa giữ nguyên khi truy vấn tự làm mới; chỉ nạp lại khi người dùng bấm "Tải lại dữ liệu mới".
  const [base, setBase] = useState<ImmunizationProfileResponse | null>(null);
  useEffect(() => {
    if (query.data && !query.isFetching) setBase((b) => b ?? query.data);
  }, [query.data, query.isFetching]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Thông tin tiêm chủng quốc gia">
      <div className="max-h-[92vh] w-full max-w-[920px] overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={Syringe} title="Thông tin tiêm chủng quốc gia" subtitle={subtitle} onClose={onClose} />
        {!base && query.isError && <RecordLoadError error={query.error} fallbackMessage="Không tải được thông tin tiêm chủng quốc gia." onRetry={() => void query.refetch()} />}
        {!base && !query.isError && <Skeleton className="h-80 w-full" />}
        {base && (
          <ProfileForm
            key={`${base.patientVersion}-${base.profileVersion ?? 0}`}
            profile={base}
            onReload={async () => {
              const fresh = await query.refetch();
              if (fresh.data) setBase(fresh.data);
            }}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}

function ProfileForm({ profile, onReload, onClose }: { profile: ImmunizationProfileResponse; onReload: () => Promise<void>; onClose: () => void }) {
  const mutation = useSaveImmunizationProfileMutation(profile.patientId);
  const ethnicities = useReferenceCatalogQuery('ETHNICITY');
  const nationalities = useReferenceCatalogQuery('NATIONALITY');
  const [form, setForm] = useState<ImmunizationForm>(() => profileToForm(profile));
  const [showErrors, setShowErrors] = useState(false);
  const { saveError, run } = useSaveAttempt();
  const found = validateImmunizationForm(form, new Date().getFullYear());
  const errors = showErrors ? found : {};
  const isMissing = (code: string) => profile.missing.some((m) => m.code === code);
  const set = (next: Partial<ImmunizationForm>) => setForm((f) => ({ ...f, ...next }));
  const current: PlaceForm = { sameAsCurrent: false, province: profile.current.provinceCode ?? '', ward: profile.current.wardCode ?? '', detail: profile.current.detail ?? '' };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (Object.keys(found).length > 0 || mutation.isPending) return;
    if (await run(() => mutation.mutateAsync(formToRequest(form, profile)))) onClose();
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <div className="space-y-5">
        {profile.missing.length > 0 && (
          <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Còn thiếu {profile.missing.length} mục bắt buộc: {joinMissing(profile.missing)}.
          </p>
        )}
        <section>
          <h3 className={groupClassName}>Định danh</h3>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className={missingClass(isMissing('NATIONAL_ID') && !form.nationalId.trim())}>
              <label htmlFor="ip-national-id" className={labelClassName}>
                Số định danh cá nhân {star}
              </label>
              <input id="ip-national-id" autoFocus className={inputClassName} maxLength={12} value={form.nationalId} onChange={(e) => set({ nationalId: e.target.value })} placeholder="12 số trên giấy khai sinh" />
              {errors.nationalId && <p className="mt-1 text-[13px] text-rose-600">{errors.nationalId}</p>}
            </div>
            <div className={missingClass(isMissing('ETHNICITY') && form.ethnicity === (profile.ethnicity ?? ''))}>
              <label htmlFor="ip-ethnicity" className={labelClassName}>
                Dân tộc {star}
              </label>
              <Combobox id="ip-ethnicity" value={form.ethnicity} onChange={(ethnicity) => set({ ethnicity })} options={withLegacyValueOption((ethnicities.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })), form.ethnicity)} />
            </div>
            <div>
              <label htmlFor="ip-nationality" className={labelClassName}>
                Quốc tịch
              </label>
              <Combobox id="ip-nationality" value={form.nationality} onChange={(nationality) => set({ nationality })} options={withLegacyValueOption((nationalities.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })), form.nationality)} />
            </div>
          </div>
        </section>
        <section>
          <h3 className={groupClassName}>Địa chỉ</h3>
          <PlaceRow id="ip-current" label={PLACE_LABEL.current} value={current} missing={isMissing(PLACE_MISSING_CODE.current)} locked />
          {PLACE_KEYS.map((key) => {
            const value = form[key];
            const shown = value.sameAsCurrent ? { ...current, sameAsCurrent: true } : value;
            return (
              <PlaceRow
                key={key}
                id={`ip-${key}`}
                label={PLACE_LABEL[key]}
                value={shown}
                missing={isMissing(PLACE_MISSING_CODE[key]) && !value.sameAsCurrent && (value.province === '' || value.ward === '')}
                // Bỏ chọn "Như nơi ở" thì giữ địa chỉ đang hiện để sửa tiếp.
                onChange={(next) => set({ [key]: next })}
              />
            );
          })}
        </section>
        <section>
          <h3 className={groupClassName}>Bố và mẹ</h3>
          <div className="space-y-3">
            <ParentRow id="ip-father" who="bố" value={form.father} yearError={errors.fatherYear} idError={errors.fatherId} onChange={(father) => set({ father })} />
            <ParentRow id="ip-mother" who="mẹ" value={form.mother} yearError={errors.motherYear} idError={errors.motherId} onChange={(mother) => set({ mother })} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Không bắt buộc. Lấy sẵn từ Người thân nếu hồ sơ đã có.</p>
        </section>
        <RecordFormNotice saveError={saveError} onReload={onReload} />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Lưu
        </Button>
      </div>
    </form>
  );
}
