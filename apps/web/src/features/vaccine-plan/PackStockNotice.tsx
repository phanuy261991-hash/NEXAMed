import { useMemo } from 'react';
import type { VaccinePackCatalogVaccine } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatCount } from '../report/operations/operations-model';
import { ReportGridTable } from '../report/ReportGridTable';
import type { SaleRow } from '../vaccine/vaccine-pack-sale-form';
import { StockWarningBox } from './StockWarningBox';
import { packStockRows, shortVaccineCount, type PackStockDose } from './stock-warning';
import { usePackSaleAvailabilityQuery } from './vaccine-plan.queries';

/**
 * Cảnh báo thiếu vắc-xin khi bán gói (docs/DECISIONS.md #345, mockup duyệt 22/12/2026): chỉ hiện khi có mũi đến hạn trong số ngày giữ hàng mà kho không đủ. CHỈ BÁO, không chặn bán.
 * Cần biết ngày sinh (có ngày dự kiến) và mũi đã chọn sản phẩm; không kiểm được tồn thì không hiện gì.
 */
export function PackStockNotice({ rows, plannedDates, vaccineById }: { rows: readonly SaleRow[]; plannedDates: ReadonlyMap<string, string>; vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine> }) {
  const doses = useMemo<PackStockDose[]>(
    () =>
      rows.flatMap((r) => {
        const plannedDate = plannedDates.get(r.key);
        return r.drugId && r.doseNo !== null && plannedDate ? [{ key: r.key, drugId: r.drugId, vaccineName: vaccineById.get(r.vaccineId)?.name ?? '', doseNo: r.doseNo, plannedDate }] : [];
      }),
    [rows, plannedDates, vaccineById],
  );
  const { data } = usePackSaleAvailabilityQuery(doses.map((d) => d.drugId));
  if (!data) return null;
  const checked = packStockRows(doses, data);
  const short = shortVaccineCount(checked);
  if (short === 0) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="p-3">
        <StockWarningBox strong={`Có thể thiếu ${short} vắc-xin trong ${data.holdDays} ngày tới.`} text="Vẫn bán được gói, cần đặt thêm hàng." />
      </div>
      <ReportGridTable
        ariaLabel="Tồn vắc-xin cho gói đang bán"
        minWidth={560}
        columns={[{ header: 'Vắc-xin và mũi', width: 'minmax(180px, 2fr)' }, { header: 'Ngày dự kiến', width: '120px' }, { header: 'Còn bán được', align: 'right', width: '130px' }, { header: 'Tình trạng', width: '130px', indent: true }]}
        rows={checked.map((r) => [
          `${r.vaccineName}, mũi ${r.doseNo}`,
          formatDobDisplay(r.plannedDate),
          formatCount(r.sellable),
          <StatusBadge key="s" tone={r.short ? 'warning' : 'success'}>{r.short ? 'Sẽ thiếu' : 'Đủ'}</StatusBadge>,
        ])}
      />
    </div>
  );
}
