import { useMemo, useState } from 'react';
import type { ResolveStockTransferVarianceRequest, StockTransferDetail, StockTransferVarianceResolution } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatVnd } from '../../shared/format/currency';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { Combobox } from '../../shared/ui/Combobox';
import { useResolveStockTransferVarianceMutation } from './inventory.queries';
import { VARIANCE_REASON_LABEL, VARIANCE_RESOLUTION_LABEL } from './stock-transfer-meta';

const RESOLUTION_OPTIONS = (Object.keys(VARIANCE_RESOLUTION_LABEL) as StockTransferVarianceResolution[]).map((value) => ({ value, label: VARIANCE_RESOLUTION_LABEL[value] }));

/**
 * "Xử lý chênh lệch" của chi nhánh GỬI (Đợt 2 chi nhánh, docs/DECISIONS.md #233, mockup màn 4b-3, Q7): phiếu "Nhận có chênh lệch" — mỗi dòng thiếu chọn MỘT
 * cách: "Hàng đã về kho gửi" (tồn kho gửi tăng lại, sinh phiếu nhập hoàn trả) hoặc "Ghi hao hụt" (không cộng tồn, vào báo cáo hao hụt). Chỉ bên gửi
 * thấy GIÁ TRỊ phần thiếu (giá vốn chốt lúc Duyệt xuất). Phải xử lý ĐỦ mọi dòng thiếu.
 */
export function StockTransferResolvePanel({ transfer, onDone, onCancel }: { transfer: StockTransferDetail; onDone: () => void; onCancel: () => void }) {
  const shortLines = useMemo(() => transfer.lines.filter((l) => l.quantityReceived !== null && l.quantityReceived < l.quantityShipped), [transfer.lines]);
  const [resolutions, setResolutions] = useState<Record<string, StockTransferVarianceResolution | ''>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useResolveStockTransferVarianceMutation();

  const rows = shortLines.map((l) => {
    const shortage = l.quantityShipped - (l.quantityReceived ?? 0);
    return { line: l, shortage, value: shortage * (l.unitCost ?? 0), resolution: resolutions[l.id] ?? '' };
  });
  const allResolved = rows.length > 0 && rows.every((r) => r.resolution !== '');
  const total = rows.reduce((s, r) => s + r.value, 0);
  const writeOffValue = rows.filter((r) => r.resolution === 'WRITE_OFF').reduce((s, r) => s + r.value, 0);
  const returnedValue = rows.filter((r) => r.resolution === 'RETURN_TO_SOURCE').reduce((s, r) => s + r.value, 0);

  async function handleSubmit() {
    setError(null);
    const body: ResolveStockTransferVarianceRequest = {
      version: transfer.version,
      note: note.trim() || undefined,
      lines: rows.map((r) => ({ lineId: r.line.id, resolution: r.resolution as StockTransferVarianceResolution })),
    };
    try {
      await mutation.mutateAsync({ id: transfer.id, body });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Xử lý chênh lệch thất bại, vui lòng thử lại.');
    }
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (allResolved) void handleSubmit();
      }}
    >
      <div className="flex-shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
        Chi nhánh nhận <strong className="break-words">{transfer.toBranchName}</strong> báo nhận thiếu. Với <strong>từng dòng</strong>, chọn: <strong>Hàng đã về kho gửi</strong> (chỉ chọn khi hàng thật sự
        đã quay về) hoặc <strong>Ghi hao hụt</strong>. Phiếu giữ trạng thái chờ xử lý cho tới khi mọi dòng thiếu đều đã có cách xử lý.
      </div>

      <DataTable
        fill
        entry
        minWidth={980}
        ariaLabel="Xử lý chênh lệch"
        rows={rows}
        getRowKey={(r) => r.line.id}
        footer={{ drug: 'Tổng', value: formatVnd(total), reason: `Hao hụt ghi nhận: ${formatVnd(writeOffValue)}`, resolution: `Hàng về kho gửi: ${formatVnd(returnedValue)}` }}
        columns={[
          { key: 'drug', header: 'Thuốc / vật tư · lô', widthClassName: 'w-[26%]', truncate: true, cell: (r) => <TwoLineCell main={r.line.drugName} sub={[r.line.drugCode, r.line.batchNo ? `Lô ${r.line.batchNo}` : null].filter(Boolean).join(' · ')} /> },
          { key: 'shipped', header: 'SL xuất', align: 'right', nowrap: true, cell: (r) => r.line.quantityShipped },
          { key: 'received', header: 'Thực nhận', align: 'right', nowrap: true, cell: (r) => r.line.quantityReceived },
          { key: 'shortage', header: 'Thiếu', align: 'right', nowrap: true, cell: (r) => <span className="font-semibold text-rose-600">{r.shortage}</span> },
          { key: 'value', header: 'Giá trị thiếu', align: 'right', nowrap: true, cell: (r) => <span className="font-semibold">{formatVnd(r.value)}</span> },
          {
            key: 'reason',
            header: 'Lý do bên nhận',
            cell: (r) => {
              const reason = r.line.varianceReason ? VARIANCE_REASON_LABEL[r.line.varianceReason] : '';
              return <TwoLineCell truncate={false} main={reason || '—'} sub={r.line.varianceNote && r.line.varianceNote !== reason ? r.line.varianceNote : null} />;
            },
          },
          {
            key: 'resolution',
            header: 'Cách xử lý',
            widthClassName: 'w-60',
            cell: (r) => (
              <Combobox
                id={`resolve-${r.line.id}`}
                value={r.resolution}
                onChange={(v) => setResolutions((prev) => ({ ...prev, [r.line.id]: v as StockTransferVarianceResolution | '' }))}
                placeholder="— Chọn cách xử lý —"
                options={RESOLUTION_OPTIONS}
              />
            ),
          },
        ]}
      />

      <div className="flex-shrink-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="resolve-note" className="mb-1 block text-sm font-semibold text-slate-800">
          Ghi chú xử lý
        </label>
        <textarea
          id="resolve-note"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Vd: Đã gọi chi nhánh nhận xác nhận; băng gạc đã gửi trả bằng xe nội bộ."
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-[14px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {error && <p className="mr-auto text-sm font-medium text-rose-600">{error}</p>}
          <Button type="button" variant="secondary" onClick={onCancel}>
            Để sau
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!allResolved}>
            Xác nhận xử lý
          </Button>
        </div>
      </div>
    </form>
  );
}
