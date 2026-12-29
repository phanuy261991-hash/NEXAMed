import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMutation } from '@tanstack/react-query';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { listCareEpisodes } from '../care-episode/care-episode.api';
import { getCurrentMedications } from '../current-medication/current-medication.api';
import { getObgynHistory } from '../obgyn-history/obgyn-history.api';
import { getPatient } from '../patient/patient.api';
import { listPregnancyUltrasounds } from '../ultrasound/ultrasound.api';
import { AntenatalPaperView, type AntenatalPaperJob } from './AntenatalPaperView';
import { getAntenatalSchedule, listAntenatalMilestones, listAntenatalVisits } from './antenatal.api';
import type { AntenatalPaper } from './print-model';

/** In một trong ba giấy đưa mẹ: lấy bản mới nhất rồi mở hộp in. Tờ in gắn thẳng vào `body` vì nơi gọi có thể là hộp thoại cố định. Lỗi tải đi qua hộp báo lỗi chung. Phần người in không có quyền xem thì bỏ khỏi giấy. */
export function useAntenatalPaper({ patientId, careEpisodeId, encounterId, nextVisitOn }: { patientId: string; careEpisodeId: string; encounterId: string; nextVisitOn: string | null }): { print: (paper: AntenatalPaper) => void; printing: boolean; sheet: ReactNode } {
  const canReadEpisode = useHasPermission('care_episode', 'read');
  const canReadHistory = useHasPermission('patient_obgyn_history', 'read');
  const canReadMedications = useHasPermission('patient_external_medication', 'read');
  const canReadImaging = useHasPermission('imaging_result', 'read');
  const signerName = useAuthStore((s) => s.user?.fullName ?? '');
  const { job, print } = usePrintJob<AntenatalPaperJob>();
  const load = useMutation({
    mutationFn: async (paper: AntenatalPaper): Promise<AntenatalPaperJob> => {
      const [patient, episodes, visits, milestones, history, medications, schedule, ultrasounds] = await Promise.all([
        getPatient(patientId),
        canReadEpisode ? listCareEpisodes(patientId) : null,
        listAntenatalVisits(patientId, careEpisodeId),
        listAntenatalMilestones(patientId, careEpisodeId),
        canReadHistory ? getObgynHistory(patientId) : null,
        canReadMedications ? getCurrentMedications(patientId) : null,
        getAntenatalSchedule(),
        canReadImaging && paper === 'summary' ? listPregnancyUltrasounds(patientId, careEpisodeId) : null,
      ]);
      return {
        paper,
        encounterId,
        nextVisitOn,
        signerName,
        data: {
          patient,
          episode: episodes?.items.find((e) => e.id === careEpisodeId) ?? null,
          visits: visits.items,
          fetusCount: visits.fetusCount,
          prePregnancyWeightGram: visits.prePregnancyWeightGram,
          heightMm: visits.heightMm,
          gestationalDays: milestones.gestationalDays,
          milestones: milestones.items,
          ultrasounds,
          history: history?.item ?? null,
          medications,
          dangerSigns: schedule.schedule.dangerSigns,
        },
      };
    },
    onSuccess: print,
  });
  return { print: load.mutate, printing: load.isPending, sheet: job && createPortal(<AntenatalPaperView key={job.key} job={job.data} at={job.at} />, document.body) };
}
