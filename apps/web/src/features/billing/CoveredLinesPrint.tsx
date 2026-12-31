import type { InvoiceCoveredLine } from '@nexamed/shared';
import { coveredPackNos } from '../maternity-pack/maternity-pack-view';

/** Dịch vụ đã trả bằng gói thai sản, in dưới bảng tiền của phiếu thu để người bệnh đối chiếu. */
export function CoveredLinesPrint({ lines }: { lines: readonly InvoiceCoveredLine[] }) {
  if (lines.length === 0) return null;
  const packNos = coveredPackNos(lines);
  return (
    <p className="mt-2">
      Trong gói {packNos}, không thu: {lines.map((l) => (l.quantity > 1 ? `${l.name} × ${l.quantity}` : l.name)).join(', ')}.
    </p>
  );
}
