import { useState, type ReactNode } from 'react';
import type { GynCareResponse, PatientDetail, ScreeningEntry } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { calculateAgeYears } from '../patient/patient-form.utils';
import { ContraceptionDialog } from './ContraceptionDialog';
import type { GynPatient } from './GynDialog';
import { NextStepDialog } from './NextStepDialog';
import { ProcedureDialog } from './ProcedureDialog';
import { ScreeningTimelineDialog } from './ScreeningTimelineDialog';
import { PROCEDURE_STATUS_VIEW, contraceptiveBadge, contraceptiveDueLine, contraceptiveLine, needsConfirmation, screeningLine, screeningSubLine } from './gyn-care-view';
import { useGynCareQuery } from './gyn-care.queries';

type Open = { type: 'timeline'; entry: ScreeningEntry | null } | { type: 'next'; entry: ScreeningEntry } | { type: 'contraception' } | { type: 'procedure'; itemId: string };
const HEAD_BUTTON = 'px-3 py-1.5 text-[13px]';

export const toGynPatient = (p: Pick<PatientDetail, 'id' | 'fullName' | 'patientCode' | 'dob'>): GynPatient => ({ id: p.id, fullName: p.fullName, patientCode: p.patientCode, ageYears: calculateAgeYears(p.dob) });

/** Ba khối phụ khoa ngoài thai kỳ ở màn khám: tầm soát cổ tử cung, tránh thai, thủ thuật của lượt khám (gói Sản phụ khoa S7). */
export function GynCareBlocks({ encounterId, patient, ordering, onOrderProcedure }: { encounterId: string; patient: Pick<PatientDetail, 'id' | 'fullName' | 'patientCode' | 'dob'>; /** Lượt khám còn chỉ định được. */ ordering: boolean; onOrderProcedure: (() => void) | null }) {
  const canRead = useHasPermission('gyn_care', 'read');
  const query = useGynCareQuery(patient.id, encounterId);
  const [open, setOpen] = useState<Open | null>(null);
  if (!canRead) return null;
  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được phần tầm soát, tránh thai và thủ thuật." onRetry={() => void query.refetch()} />;
  if (!query.data) return null;

  const care: GynCareResponse = query.data;
  const person = toGynPatient(patient);
  const today = getVietnamTodayDateString();
  const reload = async () => (await query.refetch()).data;
  const close = () => setOpen(null);
  const current = care.contraception.current;
  const canRecordUse = care.canUpdate || care.canSupport;
  const orderId = ordering ? encounterId : null;

  return (
    <>
      <Block
        title="Tầm soát cổ tử cung"
        action={
          (care.canUpdate || care.screenings.length > 0) && (
            <Button type="button" variant="info" className={HEAD_BUTTON} onClick={() => setOpen({ type: 'timeline', entry: null })}>
              Xem các lần
            </Button>
          )
        }
      >
        {care.screenings.slice(0, 2).map((e, i) => (
          <Row key={e.id} main={screeningLine(e)} sub={screeningSubLine(e)}>
            {i === 0 && care.canUpdate && needsConfirmation(e) ? (
              <Button type="button" className={HEAD_BUTTON} onClick={() => setOpen({ type: 'next', entry: e })}>
                Xác nhận việc tiếp theo
              </Button>
            ) : (
              <Button type="button" variant="secondary" className={HEAD_BUTTON} onClick={() => setOpen({ type: 'timeline', entry: e })}>
                Xem
              </Button>
            )}
          </Row>
        ))}
      </Block>

      <Block
        title="Tránh thai"
        action={
          (canRecordUse || current !== null || care.contraception.past.length > 0) && (
            <Button type="button" variant="info" className={HEAD_BUTTON} onClick={() => setOpen({ type: 'contraception' })}>
              {canRecordUse ? 'Ghi biện pháp' : 'Xem các biện pháp'}
            </Button>
          )
        }
      >
        {current && (
          <Row main={contraceptiveLine(current)} sub={contraceptiveDueLine(current, today)}>
            <StatusBadge tone={contraceptiveBadge(current, today).tone}>{contraceptiveBadge(current, today).label}</StatusBadge>
          </Row>
        )}
      </Block>

      <Block
        title="Thủ thuật"
        action={
          onOrderProcedure && (
            <Button type="button" variant="info" className={HEAD_BUTTON} onClick={onOrderProcedure}>
              Chỉ định thủ thuật
            </Button>
          )
        }
      >
        {care.procedures.map((p) => {
          const status = PROCEDURE_STATUS_VIEW[p.status];
          return (
            <Row key={p.orderItemId} main={`${p.serviceName}, ${formatDay(p.on)}`} sub={status.note}>
              <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
              <Button type="button" variant="info" className={HEAD_BUTTON} onClick={() => setOpen({ type: 'procedure', itemId: p.orderItemId })}>
                Mở phiếu thủ thuật
              </Button>
            </Row>
          );
        })}
      </Block>

      {open?.type === 'timeline' && <ScreeningTimelineDialog patient={person} care={care} encounterId={orderId} initialEntry={open.entry} onReload={reload} onClose={close} />}
      {open?.type === 'next' && <NextStepDialog patient={person} entry={open.entry} encounterId={orderId} onReload={reload} onClose={close} />}
      {open?.type === 'contraception' && <ContraceptionDialog patient={person} care={care} encounterId={orderId} onReload={reload} onClose={close} />}
      {open?.type === 'procedure' && <ProcedureDialog itemId={open.itemId} onClose={close} />}
    </>
  );
}

/** Khối có tiêu đề, nút và các dòng của màn khám sản phụ khoa. */
export function Block({ title, action, empty: emptyText = 'Chưa ghi nhận.', children }: { title: string; action: ReactNode; empty?: string; children: ReactNode }) {
  const empty = !children || (Array.isArray(children) && children.flat().every((c) => !c));
  return (
    <section className="mt-4" aria-label={title}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {action}
      </div>
      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 px-3.5">{empty ? <p className="py-3 text-[13px] text-slate-600">{emptyText}</p> : children}</div>
    </section>
  );
}

export function Row({ main, sub, children }: { main: string; sub: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-semibold text-slate-900">{main}</p>
        {sub && <p className="text-[13px] text-slate-600">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
