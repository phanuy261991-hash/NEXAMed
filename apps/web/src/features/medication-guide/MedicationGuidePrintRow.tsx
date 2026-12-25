import { useState } from 'react';
import { ApiError } from '../../shared/api/client';
import { PrintButton } from '../../shared/print/PrintButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useMedicationGuideQuery } from '../inventory/inventory.queries';
import { MedicationGuideSheet } from './MedicationGuideSheet';

/** Hàng "Phiếu hướng dẫn dùng thuốc" ở màn phát thuốc xong (docs/DECISIONS.md #351): in trọn đơn đã ký, không chỉ phần vừa phát. */
export function MedicationGuidePrintRow({ prescriptionId }: { prescriptionId: string }) {
  const query = useMedicationGuideQuery(prescriptionId);
  const [printing, setPrinting] = useState(false);

  function handlePrint() {
    setPrinting(true);
    // Chờ React vẽ xong phiếu rồi mới mở hộp thoại in; in xong gỡ phiếu để không lẫn vào lần in nhãn thuốc.
    setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 150);
  }

  if (query.isPending) return <Skeleton className="h-9 w-full" />;
  if (query.isError) return <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được phiếu hướng dẫn dùng thuốc.'} onRetry={() => void query.refetch()} />;
  return (
    <section aria-label="Phiếu hướng dẫn dùng thuốc" className="flex items-center justify-between gap-3">
      <div>
        <h3 className="text-[15px] font-semibold text-slate-900">Phiếu hướng dẫn dùng thuốc</h3>
        <p className="text-[13px] text-slate-600">Chữ lớn, {query.data.items.length} thuốc</p>
      </div>
      <PrintButton documentType="MEDICATION_GUIDE" onPrint={handlePrint} disabled={printing}>
        In hướng dẫn
      </PrintButton>
      {printing && <MedicationGuideSheet guide={query.data} />}
    </section>
  );
}
