import { useState } from 'react';
import { GenderFemale } from '@phosphor-icons/react';
import type { ObgynHistory } from '@nexamed/shared';
import { formatDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { HistoryBoxCard } from '../patient/AllergyBanner';
import { ObgynHistoryDialog } from './ObgynHistoryDialog';
import { RestrictedInfoDialog, RestrictedNotice, RestrictedTag } from './RestrictedInfo';
import { RESTRICTED_INFO_NOTICE, formatPara, obgynHistoryRows, pregnancySummary } from './obgyn-history-view';
import { useObgynHistoryQuery } from './obgyn-history.queries';

interface ObgynPatient {
  id: string;
  fullName: string;
  dob: string;
}

/** Nội dung chỉ đọc: PARA, từng lần mang thai, các dòng khác, phần hạn chế. Dùng chung thẻ màn khám, thẻ hồ sơ và phiếu bệnh án. */
export function ObgynHistoryContent({ item, onViewRestricted, wide = false }: { item: ObgynHistory; onViewRestricted?: () => void; /** Khung rộng: các dòng xếp hai cột. */ wide?: boolean }) {
  const rows = obgynHistoryRows(item);
  return (
    <div className="flex flex-col gap-2.5 text-[13px]">
      {(item.para || item.hasHidden) && (
        <div className="flex items-baseline gap-3">
          <span className="text-slate-600">PARA</span>
          {item.para ? <span className="text-xl font-semibold tabular-nums text-slate-900">{formatPara(item.para)}</span> : <span className="font-semibold text-slate-900">{RESTRICTED_INFO_NOTICE}</span>}
        </div>
      )}
      {item.pregnancies.length > 0 && (
        <ul>
          {item.pregnancies.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-slate-200 py-1.5">
              <span className="w-9 flex-none font-semibold tabular-nums text-slate-900">{p.year}</span>
              <span className="min-w-0 flex-1 text-slate-900">{pregnancySummary(p)}</span>
              {p.restricted && <RestrictedTag />}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
      <dl className={`grid gap-x-6 gap-y-1.5 border-t border-slate-200 pt-2 ${wide ? 'sm:grid-cols-2' : ''}`}>
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-2.5">
            <dt className="text-slate-600">{r.label}</dt>
            <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
              {r.value}
              {r.restricted && (
                <span className="block">
                  <RestrictedTag />
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      )}
      {item.hasHidden && <RestrictedNotice onView={onViewRestricted} />}
    </div>
  );
}

function UpdatedLine({ item }: { item: ObgynHistory }) {
  return (
    <p className="mt-2 text-xs text-slate-500">
      Cập nhật {formatDateTimeVn(item.updatedAt)}
      {item.updatedByName ? `, ${item.updatedByName}` : ''}
    </p>
  );
}

/**
 * Khối "Tiền sử sản phụ khoa" (docs/DECISIONS.md #360): `consult` = khung cột trái màn khám, `profile` = thẻ ở hồ sơ bệnh nhân. Chi nhánh không có loại Sản phụ khoa chỉ đọc
 * khi đã có dữ liệu; `showEmpty` = hiện cả khi chưa có để Thêm. Người bệnh nam thì không hiện.
 */
export function ObgynHistoryCard({ patient, variant, showEmpty, locked = false }: { patient: ObgynPatient; variant: 'consult' | 'profile'; showEmpty: boolean; locked?: boolean }) {
  const canRead = useHasPermission('patient_obgyn_history', 'read');
  const canUpdate = useHasPermission('patient_obgyn_history', 'update');
  const query = useObgynHistoryQuery(patient.id);
  const [dialog, setDialog] = useState<'edit' | 'restricted' | null>(null);

  if (!canRead) return null;
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được tiền sử sản phụ khoa." onRetry={() => void query.refetch()} />;
  const data = query.data;
  if (!data || (data.item === null && !(showEmpty && data.branchAllowsWrite))) return null;

  const { item } = data;
  const editable = canUpdate && data.branchAllowsWrite && !locked;
  const openEdit = () => setDialog('edit');
  const body = item ? (
    <>
      <ObgynHistoryContent item={item} wide={variant === 'profile'} onViewRestricted={() => setDialog('restricted')} />
      <UpdatedLine item={item} />
    </>
  ) : (
    <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>
  );

  return (
    <>
      {variant === 'consult' ? (
        <HistoryBoxCard title="Tiền sử sản phụ khoa" frameKey="obgyn" onAdd={editable ? openEdit : undefined} actionLabel={item ? 'Sửa' : 'Thêm'}>
          {body}
        </HistoryBoxCard>
      ) : (
        <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <GenderFemale size={16} weight="bold" className="text-blue-600" aria-hidden="true" />
              Tiền sử sản phụ khoa
            </h2>
            {editable && item && <EditIconButton onClick={openEdit} />}
            {editable && !item && (
              <Button type="button" variant="secondary" onClick={openEdit}>
                Thêm
              </Button>
            )}
          </div>
          <div className="p-5">{body}</div>
        </section>
      )}
      {dialog === 'edit' && <ObgynHistoryDialog patient={patient} data={data} onClose={() => setDialog(null)} />}
      {dialog === 'restricted' && (
        <RestrictedInfoDialog
          patientId={patient.id}
          patientName={patient.fullName}
          onClose={() => setDialog(null)}
          onGranted={() => {
            setDialog(null);
            void query.refetch();
          }}
        />
      )}
    </>
  );
}
