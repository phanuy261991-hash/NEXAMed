import { NoticeRow } from '../../shared/ui/NoticeRow';
import { useEncounterInteropInfoQuery, usePrescriptionInteropStatusQuery } from './prescription-interop.queries';

/** Nhắc trong hộp Đính chính khi có tờ đơn đã gửi lên cổng: tờ đổi nội dung sẽ nhận mã mới nên phải in lại (docs/DECISIONS.md #372). */
export function AmendSentNotice({ encounterId, prescriptionVersion }: { encounterId: string; prescriptionVersion: number }) {
  const enabled = usePrescriptionInteropStatusQuery().data?.enabled === true;
  const info = useEncounterInteropInfoQuery(encounterId, prescriptionVersion, enabled).data;
  if (!enabled || !info?.kinds.some((k) => k.submissionStatus === 'SENT')) return null;
  return <NoticeRow title="Đơn đã gửi lên cổng quốc gia.">Tờ đơn có thay đổi sẽ nhận mã mới, cần in lại cho người bệnh.</NoticeRow>;
}
