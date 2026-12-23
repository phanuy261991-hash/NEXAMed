import type { VaccinePlanRow } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { Button } from '../../shared/ui/Button';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { SectionCard } from '../../shared/ui/SectionCard';
import { Skeleton } from '../../shared/ui/Skeleton';
import { formatCount } from '../report/operations/operations-model';
import { ReportGridTable } from '../report/ReportGridTable';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { PlanDialogShell } from './PlanDialogShell';
import { StockWarningBox } from './StockWarningBox';
import type { PlanQueryParams } from './vaccine-plan.api';
import { useVaccinePlanDetailQuery } from './vaccine-plan.queries';
import { sliceLabel } from './vaccine-plan-model';

const num = (header: string) => ({ header, align: 'right' as const });

/** Chi tiết một vắc-xin: nhu cầu theo từng khoảng 30 ngày, lô đang có, bệnh nhân đang được giữ hàng. */
export function PlanDetailDialog({ row, params, onClose }: { row: VaccinePlanRow; params: PlanQueryParams; onClose: () => void }) {
  const query = useVaccinePlanDetailQuery(row.drugId, params);
  const d = query.data;
  return (
    <PlanDialogShell
      title={`${row.vaccineName} · ${row.drugName}`}
      onClose={onClose}
      footer={
        <Button type="button" variant="secondary" autoFocus onClick={onClose}>
          Đóng
        </Button>
      }
    >
      {query.isPending ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : query.isError || !d ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được chi tiết vắc-xin." onRetry={() => void query.refetch()} />
      ) : (
        <div className="space-y-4">
          <SectionCard title="Nhu cầu theo tháng" hint="Chưa gồm dự phòng">
            <ReportGridTable
              ariaLabel="Nhu cầu theo tháng"
              minWidth={640}
              columns={[{ header: 'Tháng', width: 'minmax(130px, 1.4fr)' }, num('Tồn đầu'), num('Hàng về'), num('Mũi của gói'), num('Tiêm lẻ'), ...(d.expiring > 0 ? [num('Hết hạn')] : []), num('Cuối tháng')]}
              rows={d.slices.map((s) => [
                sliceLabel(s),
                formatCount(s.opening),
                formatCount(s.arriving),
                formatCount(s.pack),
                formatCount(s.single),
                ...(d.expiring > 0 ? [formatCount(s.expiring)] : []),
                s.shortage > 0 ? <span key="c" className="font-semibold text-rose-700">Thiếu {formatCount(s.shortage)}</span> : formatCount(s.closing),
              ])}
            />
          </SectionCard>
          <SectionCard title="Lô đang có" hint={`${formatCount(d.lots.reduce((s, l) => s + l.quantity, 0))} liều`}>
            {d.expiring > 0 && (
              <div className="px-4 pt-3">
                <StockWarningBox strong={`${formatCount(d.expiring)} liều sẽ hết hạn trước khi dùng tới.`} text="Nên ưu tiên dùng hoặc đổi trả." />
              </div>
            )}
            <ReportGridTable
              ariaLabel="Lô đang có"
              minWidth={520}
              columns={[{ header: 'Số lô' }, { header: 'Kho' }, { header: 'Hạn dùng' }, num('Còn')]}
              rows={d.lots.map((l) => [l.batchNo, l.warehouseName, l.expiryDate ? formatDobDisplay(l.expiryDate) : '–', formatCount(l.quantity)])}
              emptyText="Kho không còn lô nào dùng được."
            />
          </SectionCard>
          <SectionCard title="Bệnh nhân đang được giữ" hint={`${formatCount(d.heldTotal)} mũi`}>
            <ReportGridTable
              ariaLabel="Bệnh nhân đang được giữ"
              minWidth={680}
              maxBodyHeightClass="max-h-[320px]"
              columns={[{ header: 'Bệnh nhân', width: 'minmax(170px, 1.5fr)' }, { header: 'Mũi', width: '70px' }, { header: 'Gói', width: 'minmax(140px, 1.2fr)' }, { header: 'Ngày dự kiến', width: '120px' }, { header: 'Lịch hẹn', width: '110px' }]}
              rows={d.held.map((h) => [
                <TwoLineCell truncate={false} key="p" main={h.patientName} sub={h.patientCode} />,
                `Mũi ${h.doseNo}`,
                h.packName,
                formatDobDisplay(h.plannedDate),
                h.appointmentDate ? formatDobDisplay(h.appointmentDate) : <span key="a" className="text-slate-600">Chưa có</span>,
              ])}
              emptyText="Không có mũi gói nào đến hạn trong kỳ."
            />
            {d.heldTotal > 0 && (
              <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900">
                Đang hiện {formatCount(d.held.length)} trên {formatCount(d.heldTotal)} mũi
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </PlanDialogShell>
  );
}
