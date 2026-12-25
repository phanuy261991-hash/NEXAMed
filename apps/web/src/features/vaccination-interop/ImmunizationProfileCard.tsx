import { useState } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { ImmunizationParent, ImmunizationPlace } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasAnyPermission } from '../auth/usePermission';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { ImmunizationProfileDialog } from './ImmunizationProfileDialog';
import { PLACE_KEYS, PLACE_LABEL, joinMissing } from './vaccination-interop-view';
import { useImmunizationProfileQuery, useVaccinationInteropEnabled } from './vaccination-interop.queries';

/** Quyền ghi khớp máy chủ: sửa hồ sơ bệnh nhân hoặc ghi mũi tiêm. */
export const IMMUNIZATION_PROFILE_WRITE = [
  ['patient', 'update'],
  ['vaccination', 'record'],
] as const;

const nameOf = (items: { code: string; name: string }[] | undefined, code: string | null) => (code ? (items?.find((i) => i.code === code)?.name ?? code) : '');

/** Khối "Thông tin tiêm chủng quốc gia" ở hồ sơ bệnh nhân, chỉ hiện khi công ty bật liên thông tiêm chủng. */
export function ImmunizationProfileCard({ patientId, patientName, locked = false }: { patientId: string; patientName: string; locked?: boolean }) {
  const enabled = useVaccinationInteropEnabled();
  return enabled ? <CardContent patientId={patientId} patientName={patientName} locked={locked} /> : null;
}

function CardContent({ patientId, patientName, locked }: { patientId: string; patientName: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const canEdit = useHasAnyPermission(IMMUNIZATION_PROFILE_WRITE) && !locked;
  const query = useImmunizationProfileQuery(patientId);
  const provinces = useProvincesQuery().data?.items;
  const wards = useAllWardsQuery().data?.items;
  const ethnicities = useReferenceCatalogQuery('ETHNICITY').data?.items;
  const nationalities = useReferenceCatalogQuery('NATIONALITY').data?.items;

  if (query.isError) return <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được thông tin tiêm chủng quốc gia.'} onRetry={() => void query.refetch()} />;
  const p = query.data;
  if (!p) return null;

  const place = (v: ImmunizationPlace) => (v.sameAsCurrent ? 'Như nơi ở' : [v.detail, nameOf(wards, v.wardCode), nameOf(provinces, v.provinceCode)].filter(Boolean).join(', '));
  const parent = (v: ImmunizationParent) => [v.fullName, v.birthYear, v.nationalId].filter(Boolean).join(', ');
  const rows: [string, string][] = [
    ['Số định danh cá nhân', p.nationalId ?? ''],
    ['Dân tộc', nameOf(ethnicities, p.ethnicity)],
    ['Quốc tịch', nameOf(nationalities, p.nationality)],
    ...PLACE_KEYS.map((k): [string, string] => [PLACE_LABEL[k], place(p[k])]),
    ['Bố', parent(p.father)],
    ['Mẹ', parent(p.mother)],
  ];

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Syringe size={16} weight="fill" className="text-blue-600" aria-hidden="true" />
          Thông tin tiêm chủng quốc gia
        </h2>
        {canEdit && <EditIconButton onClick={() => setOpen(true)} />}
      </div>
      {p.missing.length > 0 && (
        <p className="px-5 pt-4 text-sm text-amber-800">
          Còn thiếu {p.missing.length} mục bắt buộc: {joinMissing(p.missing)}.
        </p>
      )}
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 p-5 sm:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <span className="mb-0.5 block text-sm font-medium text-slate-500">{label}</span>
            <span className="text-[15px] font-semibold text-slate-900">{value || '—'}</span>
          </div>
        ))}
      </div>
      {open && <ImmunizationProfileDialog patientId={patientId} subtitle={patientName} onClose={() => setOpen(false)} />}
    </section>
  );
}
