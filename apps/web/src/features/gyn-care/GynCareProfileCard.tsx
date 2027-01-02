import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PatientDetail } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { useBranchSpecialties } from '../branch/specialty-capabilities';
import { formatDay } from '../care-episode/pregnancy-view';
import { bookingHref } from '../follow-up/follow-up-model';
import { toGynPatient } from './GynCareBlocks';
import { ScreeningTimelineDialog } from './ScreeningTimelineDialog';
import { SCREENING_METHOD_LABELS, screeningResultText } from './screening-model';
import { dueLabel, lowerFirst, needsConfirmation, nextStepText, screeningSubLine } from './gyn-care-view';
import { useGynCareQuery, useGynDueQuery } from './gyn-care.queries';

/** Thẻ "Phụ khoa" ở hồ sơ bệnh nhân. Người chỉ hẹn lịch thấy ngày cần hẹn, không thấy vì việc gì. */
export function GynCareProfileCard({ patient }: { patient: PatientDetail }) {
  const canRead = useHasPermission('gyn_care', 'read');
  const canFollowUp = useHasPermission('gyn_follow_up', 'read');
  if (canRead) return <ClinicalCard patient={patient} />;
  return canFollowUp ? <DueCard patient={patient} /> : null;
}

function ClinicalCard({ patient }: { patient: PatientDetail }) {
  const hasObstetric = useBranchSpecialties().includes('obstetric');
  const query = useGynCareQuery(patient.id);
  const [open, setOpen] = useState(false);
  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được phần phụ khoa." onRetry={() => void query.refetch()} />;
  if (!query.data) return null;
  const care = query.data;
  const latest = care.screenings[0];
  const { current } = care.contraception;
  const rows: [string, string][] = [];
  if (latest) {
    rows.push(['Tầm soát gần nhất', `${SCREENING_METHOD_LABELS[latest.method]} ${formatDay(latest.performedOn)}, ${lowerFirst(screeningResultText(latest))}`]);
    const next = needsConfirmation(latest) ? 'Chưa xác nhận' : nextStepText(latest) || screeningSubLine(latest);
    if (next) rows.push(['Việc tiếp theo', next]);
  }
  if (current) rows.push(['Tránh thai', `${current.typeName}${current.expiresOn ? `, ${lowerFirst(dueLabel(current))} ${formatDay(current.expiresOn)}` : ''}`]);
  if (care.procedures.length > 0) rows.push(['Thủ thuật', care.procedures.map((p) => `${p.serviceName} ${formatDay(p.on)}`).join('; ')]);
  // Chi nhánh không có Sản phụ khoa thì chỉ hiện khi người bệnh đã có dữ liệu.
  if (rows.length === 0 && !hasObstetric) return null;

  return (
    <ProfileCard
      action={
        (care.screenings.length > 0 || care.canUpdate) && (
          <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setOpen(true)}>
            Xem các lần tầm soát
          </Button>
        )
      }
      rows={rows}
    >
      {open && <ScreeningTimelineDialog patient={toGynPatient(patient)} care={care} encounterId={null} onReload={async () => (await query.refetch()).data} onClose={() => setOpen(false)} />}
    </ProfileCard>
  );
}

function DueCard({ patient }: { patient: PatientDetail }) {
  const navigate = useNavigate();
  const canBook = useHasPermission('appointment', 'create');
  const query = useGynDueQuery(patient.id, true);
  const today = getVietnamTodayDateString();
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được ngày cần hẹn khám phụ khoa." onRetry={() => void query.refetch()} />;
  const dueOn = query.data?.dueOn;
  if (!dueOn) return null;
  return (
    <ProfileCard
      action={
        canBook && (
          <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => navigate(bookingHref({ patientName: patient.fullName, phone: patient.phone, doctorId: null, followUpDate: dueOn }, today, 'Khám phụ khoa'))}>
            Đặt lịch hẹn
          </Button>
        )
      }
      rows={[
        ['Cần hẹn', 'Đến hạn khám phụ khoa'],
        ['Ngày cần hẹn', formatDay(dueOn)],
      ]}
    />
  );
}

/** Thẻ nhãn, giá trị ở hồ sơ bệnh nhân. */
export function ProfileCard({ title = 'Phụ khoa', empty = 'Chưa ghi nhận.', action, rows, children }: { title?: string; empty?: string; action: ReactNode; rows: readonly (readonly [string, string])[]; children?: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm" aria-label={title}>
      <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-slate-100 px-5 py-2.5">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-3.5 text-sm text-slate-600">{empty}</p>
      ) : (
        <dl className="grid gap-y-1.5 px-5 py-3.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-3">
              <dt className="text-slate-600">{label}</dt>
              <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}
