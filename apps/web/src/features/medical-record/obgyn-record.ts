import type { AntenatalExamResponse, GynecologicalExamContent, ObgynHistory, PatientDetail, PostpartumExamResponse } from '@nexamed/shared';
import { capabilitiesOf } from '../branch/specialty-capabilities';
import { useAntenatalExamQuery } from '../antenatal/antenatal.queries';
import { useGynecologicalExamQuery } from '../gynecological-exam/gynecological-exam.queries';
import { useObgynHistoryQuery } from '../obgyn-history/obgyn-history.queries';
import { usePostpartumExamQuery } from '../postpartum/postpartum.queries';

export interface ObgynRecord {
  history: ObgynHistory | null;
  exam: GynecologicalExamContent | null;
  /** Có phiếu khám thai đã ghi; `null` = không có. */
  antenatal: AntenatalExamResponse | null;
  /** Có phiếu khám sau sinh đã ghi; `null` = không có. */
  postpartum: PostpartumExamResponse | null;
  errorMessage: string | null;
  retry: () => void;
}

/** Phần sản phụ khoa của phiếu bệnh án, chỉ với lượt loại Sản phụ khoa, cùng điều kiện với bản in (docs/DECISIONS.md #360). `specialty` chưa có (lượt chưa tải xong) thì chưa tải gì. */
export function useObgynRecord(patient: PatientDetail, encounterId: string, specialty: string | undefined): ObgynRecord {
  const applies = specialty !== undefined && capabilitiesOf([specialty]).obgynRecords;
  const historyQuery = useObgynHistoryQuery(applies ? patient.id : undefined);
  const examQuery = useGynecologicalExamQuery(encounterId, applies);
  const antenatalQuery = useAntenatalExamQuery(encounterId, applies);
  const postpartumQuery = usePostpartumExamQuery(encounterId, applies);
  const failed = [historyQuery.isError ? 'tiền sử sản phụ khoa' : '', examQuery.isError ? 'phiếu khám phụ khoa' : '', antenatalQuery.isError ? 'phiếu khám thai' : '', postpartumQuery.isError ? 'phiếu khám sau sinh' : ''].filter(Boolean);
  return {
    history: applies ? (historyQuery.data?.item ?? null) : null,
    exam: applies ? (examQuery.data?.item ?? null) : null,
    antenatal: applies && antenatalQuery.data?.item ? antenatalQuery.data : null,
    postpartum: applies && postpartumQuery.data?.item ? postpartumQuery.data : null,
    errorMessage: applies && failed.length > 0 ? `Không tải được ${failed.join(', ')}.` : null,
    retry: () => {
      if (historyQuery.isError) void historyQuery.refetch();
      if (examQuery.isError) void examQuery.refetch();
      if (antenatalQuery.isError) void antenatalQuery.refetch();
      if (postpartumQuery.isError) void postpartumQuery.refetch();
    },
  };
}
