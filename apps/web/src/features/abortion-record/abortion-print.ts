import type { AbortionCareMethod } from '@nexamed/shared';
import type { ConsentDraft } from './abortion-view';

interface PrintPatient {
  fullName: string;
  patientCode: string;
  dob: string;
  nationalId: string | null;
  phone: string;
  address: string;
}
interface PrintBase {
  patient: PrintPatient;
  doctorName: string | null;
}
export interface ConsentPrintData extends PrintBase {
  kind: 'CONSENT';
  gestation: string;
  method: AbortionCareMethod;
}
export interface GuardianConsentPrintData extends PrintBase {
  kind: 'GUARDIAN';
  gestation: string;
  method: AbortionCareMethod;
  guardian: Pick<ConsentDraft['guardian'], 'fullName' | 'relationship' | 'idNumber' | 'phone'> & { address: string | null };
}
export interface HomeGuidePrintData extends PrintBase {
  kind: 'HOME_GUIDE';
  /** Lần dùng thuốc ở nhà: tên và cách dùng. */
  dose: { name: string; usage: string } | null;
  contraception: string | null;
  followUpOn: string | null;
  emergencyPhone: string;
}
export type AbortionPrintData = ConsentPrintData | GuardianConsentPrintData | HomeGuidePrintData;

export const ABORTION_PRINT_TYPES = { CONSENT: 'ABORTION_CONSENT', GUARDIAN: 'ABORTION_GUARDIAN_CONSENT', HOME_GUIDE: 'ABORTION_HOME_GUIDE' } as const;
export const METHOD_PRINT_LABELS: Record<AbortionCareMethod, string> = { MEDICAL: 'Phá thai bằng thuốc', VACUUM: 'Hút chân không', TRANSFER: 'Chuyển tuyến' };
