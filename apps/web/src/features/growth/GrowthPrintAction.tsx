import { useCallback, useState } from 'react';
import type { GrowthBand, PatientGrowthResponse } from '@nexamed/shared';
import { PrintButton } from '../../shared/print/PrintButton';
import { useAuthStore } from '../auth/auth.store';
import { useRecordProgressPrintMutation } from '../patient-progress/progress.queries';
import { GrowthPrintView, printIndicators } from './GrowthPrintView';

/**
 * Nút "In biểu đồ" của tab Tăng trưởng và hộp biểu đồ ở màn khám. Bấm nút (qua hộp chọn khổ giấy của `PrintButton`) mới dựng tờ in; nạp xong các đường chuẩn thì ghi nhật ký "đã in" (loại GROWTH,
 * chỉ đếm số biểu đồ, không chứa số đo) rồi mở hộp in của trình duyệt. Mỗi lần bấm dựng lại tờ in (`key`) nên in lại nhiều lần được.
 */
export function GrowthPrintAction({
  patientId,
  patientName,
  patientCode,
  data,
  band,
  corrected,
  disabled,
}: {
  patientId: string;
  patientName: string;
  patientCode: string;
  data: PatientGrowthResponse;
  band: GrowthBand;
  corrected: boolean;
  disabled?: boolean;
}) {
  const user = useAuthStore((s) => s.user);
  const record = useRecordProgressPrintMutation(patientId);
  const [request, setRequest] = useState<{ key: number; at: string } | null>(null);
  const count = printIndicators(band).length;
  const { mutate } = record;
  const onReady = useCallback(() => {
    mutate({ kind: 'GROWTH', count });
    window.print();
  }, [mutate, count]);

  return (
    <>
      <PrintButton documentType="REPORT" onPrint={() => setRequest((r) => ({ key: (r?.key ?? 0) + 1, at: new Date().toISOString() }))} disabled={disabled || data.sex === null}>
        In biểu đồ
      </PrintButton>
      {request && (
        <GrowthPrintView
          key={request.key}
          data={data}
          band={band}
          corrected={corrected}
          patientName={patientName}
          patientCode={patientCode}
          printedBy={user?.displayName ?? user?.fullName ?? '—'}
          printedAt={request.at}
          onReady={onReady}
        />
      )}
    </>
  );
}
