import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PatientDetail } from '@nexamed/shared';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { useObgynHistoryQuery } from '../obgyn-history/obgyn-history.queries';
import { RestrictedInfoDialog, RestrictedNotice, RestrictedTag } from '../obgyn-history/RestrictedInfo';
import { usePatientAbortionRecordsQuery } from './abortion-record.queries';
import { ABORTION_CARE_METHOD_LABELS, ABORTION_STATUS_LABELS } from './abortion-view';

/** Hồ sơ phá thai ở hồ sơ bệnh nhân. Người chưa được xem chỉ thấy một dải báo không nêu nội dung. */
export function PatientAbortionCard({ patient }: { patient: Pick<PatientDetail, 'id' | 'fullName'> }) {
  const query = usePatientAbortionRecordsQuery(patient.id);
  const historyQuery = useObgynHistoryQuery(patient.id);
  const canOpenEncounter = useHasPermission('encounter', 'read');
  const [unlocking, setUnlocking] = useState(false);

  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được phần thông tin hạn chế." onRetry={() => void query.refetch()} />;
  if (!query.data || historyQuery.isPending) return null;
  const { hasHidden, items } = query.data;
  // Thẻ Tiền sử sản phụ khoa đã có dải báo thì không báo lần hai; mở ở đó là mở cả hai.
  if (hasHidden)
    return historyQuery.data?.item?.hasHidden ? null : (
      <>
        <RestrictedNotice onView={() => setUnlocking(true)} />
        {unlocking && <RestrictedInfoDialog patientId={patient.id} patientName={patient.fullName} onClose={() => setUnlocking(false)} onGranted={() => setUnlocking(false)} />}
      </>
    );
  if (items.length === 0) return null;

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-800">Hồ sơ phá thai</h2>
        <RestrictedTag />
      </div>
      <ul className="divide-y divide-slate-100 px-5">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm text-slate-900">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="font-semibold">{ABORTION_CARE_METHOD_LABELS[i.method]}</span>
              <span className="text-slate-600">{` · ${[`Thai ${formatGestationalAge(i.gestationalDays)}`, i.performedOn && `ngày ${formatDay(i.performedOn)}`, i.branchName].filter(Boolean).join(' · ')}`}</span>
            </span>
            <span className="text-[13px] text-slate-700">{i.status === 'OPEN' && i.followUpOn ? `Hẹn khám lại ${formatDay(i.followUpOn)}` : ABORTION_STATUS_LABELS[i.status]}</span>
            {canOpenEncounter && (
              <Link to={`/encounters/${i.encounterId}`} className="text-[13px] font-semibold text-blue-600 hover:underline">
                Mở lượt khám
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
