import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, Tag } from '@phosphor-icons/react';
import type { StockIssueStatus } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { PrintButton } from '../../shared/print/PrintButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatVnd } from '../../shared/format/currency';
import { PrescriptionNationalCode } from '../../shared/ui/PrescriptionNationalCode';
import { useHasPermission } from '../auth/usePermission';
import { useStockIssueQuery } from './inventory.queries';
import { StockIssuePrintView } from './StockIssuePrintView';
import { MedicineLabelDialog } from './MedicineLabelDialog';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')} ${String(vn.getUTCDate()).padStart(2, '0')}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${vn.getUTCFullYear()}`;
}

/** "Phiếu xuất kho mở rộng" (#170) — badge đúng cả 4 trạng thái, trước đây chỉ 2 (POSTED/VOIDED). */
const STATUS_META: Record<StockIssueStatus, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  POSTED: { label: 'Đã xuất', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
  VOIDED: { label: 'Đã huỷ', tone: 'neutral' },
};

/**
 * Xem chi tiết 1 phiếu xuất kho — CHỈ ĐỌC. Dùng cho tab "Đã phát hôm nay"
 * (`DispenseQueuePage.tsx`). Huỷ phiếu (`voidStockIssue` đã có sẵn ở backend/`inventory.queries.ts`
 * từ #163 nhưng chưa có nơi nào gọi tới) để dành cho khi chủ dự án yêu cầu riêng, không thêm ở đây.
 */
export function StockIssueDetailDialog({ issueId, onClose }: { issueId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const canViewInvoice = useHasPermission('invoice', 'read');
  const query = useStockIssueQuery(issueId);
  const issue = query.data;

  const [printing, setPrinting] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  function handlePrint() {
    setPrinting(true);
    setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 100);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Chi tiết phiếu xuất kho">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl">
        <div className="px-5 pt-5">
          <ModalHeader
            icon={Archive}
            title={issue ? `Phiếu ${issue.issueNo}` : 'Phiếu xuất kho'}
            subtitle={issue ? `${issue.warehouseName} · Xuất ${formatDateTime(issue.occurredAt)}` : undefined}
            right={issue && <StatusBadge tone={STATUS_META[issue.status].tone}>{STATUS_META[issue.status].label}</StatusBadge>}
            onClose={onClose}
          />
        </div>

        {query.isPending && (
          <div className="space-y-2 px-5 pb-5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}
        {query.isError && (
          <div className="px-5 pb-5">
            <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được chi tiết phiếu xuất kho.'} onRetry={() => void query.refetch()} />
          </div>
        )}

        {issue && (
          <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-5 pb-4">
            {issue.prescriptionId ? (
              <p className="mb-3 text-sm text-slate-600">
                Bệnh nhân <span className="font-semibold text-slate-900">{issue.patientFullName ?? '—'}</span>
                {issue.patientCode && <span className="text-slate-400"> ({issue.patientCode})</span>}
                {/* Mã chuẩn Bộ Y tế các đơn pháp lý của đơn thuốc nguồn (#242) — truy vết thuốc kiểm soát đặc biệt về đúng đơn. */}
                {issue.prescriptionDocuments.length > 0 && (
                  <span className="ml-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 align-middle">
                    <span className="text-slate-500">Theo đơn</span>
                    {issue.prescriptionDocuments.map((d) => (
                      <PrescriptionNationalCode key={d.nationalCode} code={d.nationalCode} />
                    ))}
                  </span>
                )}
              </p>
            ) : (
              issue.departmentName && (
                <p className="mb-3 text-sm text-slate-600">
                  Khoa/Phòng tiếp nhận <span className="font-semibold text-slate-900">{issue.departmentName}</span>
                </p>
              )
            )}
            {issue.supplierName && (
              <p className="mb-3 text-sm text-slate-600">
                Nhà cung cấp <span className="font-semibold text-slate-900">{issue.supplierName}</span>
                {issue.sourceReceiptNo && <span className="text-slate-400"> · Phiếu nhập gốc {issue.sourceReceiptNo}</span>}
              </p>
            )}

            {issue.narcotic && (
              <p className="mb-3 text-sm text-slate-600">
                Đợt {issue.narcotic.courseNo} · Người nhận <span className="font-semibold text-slate-900">{issue.narcotic.recipientName}</span>
                {issue.narcotic.recipientRelation && ` (${issue.narcotic.recipientRelation})`} · CCCD hoặc hộ chiếu{' '}
                <span className="font-semibold text-slate-900">{issue.narcotic.recipientIdNo ?? 'không đọc được'}</span>
                {issue.narcotic.offScheduleReason && <span className="block">Lý do phát ngoài ngày: {issue.narcotic.offScheduleReason}</span>}
              </p>
            )}

            <div className="flex flex-col divide-y divide-slate-200 rounded-lg border border-slate-200">
              {issue.lines.map((line) => (
                <div key={line.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{line.drugName}</p>
                    <p className="text-xs text-slate-400">
                      {line.batchNo ? `Lô ${line.batchNo} · ` : ''}SL {line.quantity} × {formatVnd(issue.issueType === 'RETURN_TO_SUPPLIER' ? (line.returnUnitPrice ?? 0) : line.sellPrice)}
                    </p>
                  </div>
                  <p className="shrink-0 font-semibold tabular-nums text-slate-900">{formatVnd(line.lineAmount)}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-slate-600">{issue.issueType === 'RETURN_TO_SUPPLIER' ? 'Giá trị trừ công nợ' : 'Tổng tiền'}</span>
              <span className="text-[15px] font-semibold text-slate-900">{formatVnd(issue.totalAmount)}</span>
            </div>

            {issue.note && <p className="mt-2 px-1 text-xs text-slate-500">{issue.prescriptionId ? 'Ghi chú' : 'Lý do'}: {issue.note}</p>}

            {issue.status === 'POSTED' && issue.approvedByName && (
              <div className="mt-3 rounded-md bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                Đã duyệt bởi <span className="font-semibold">{issue.approvedByName}</span>
                {issue.approvedAt && ` lúc ${formatDateTime(issue.approvedAt)}`}
              </div>
            )}
            {issue.status === 'REJECTED' && (
              <div className="mt-3 rounded-md bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                Đã từ chối{issue.rejectionReason && ` — Lý do: ${issue.rejectionReason}`}
              </div>
            )}
            {issue.status === 'VOIDED' && (
              <div className="mt-3 rounded-md bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                Đã huỷ bởi <span className="font-semibold">{issue.voidedByName}</span>
                {issue.voidedAt && ` lúc ${formatDateTime(issue.voidedAt)}`}
                {issue.voidReason && ` — Lý do: ${issue.voidReason}`}
              </div>
            )}
          </div>
        )}

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-4">
          {/* In phiếu — CHỈ phiếu ĐÃ XUẤT chưa huỷ, bổ sung 22/09/2026 theo yêu cầu chủ dự án
              (`docs/DECISIONS.md` #171). */}
          {/* In lại nhãn dán bì thuốc (#267) — chỉ phiếu phát theo đơn thuốc đã xuất. */}
          {issue && issue.status === 'POSTED' && issue.prescriptionId && (
            <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
              <Tag size={16} weight="bold" aria-hidden="true" />
              In nhãn thuốc
            </Button>
          )}
          {issue && issue.status === 'POSTED' && (
            <PrintButton documentType="STOCK_ISSUE" onPrint={handlePrint}>In phiếu</PrintButton>
          )}
          {canViewInvoice && issue?.attachedInvoice && issue.encounterId && (
            <Button type="button" variant="secondary" onClick={() => navigate(`/billing/${issue.encounterId}?invoiceId=${issue.attachedInvoice!.invoiceId}`)}>
              Xem hoá đơn →
            </Button>
          )}
          <Button type="button" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>

      {printing && issue && <StockIssuePrintView issue={issue} />}
      {labelsOpen && issue && <MedicineLabelDialog issueId={issue.id} issueNo={issue.issueNo} onClose={() => setLabelsOpen(false)} />}
    </div>
  );
}
