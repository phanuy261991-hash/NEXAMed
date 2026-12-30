import type { ProcedureForm, ProcedureInput } from '@nexamed/shared';
import { PROCEDURE_DEFAULT_TEXTS, emptyProcedureInput } from '../gyn-care/procedure-model';
import type { ProcedurePrintData } from '../gyn-care/procedure-print';

/** Dữ liệu mẫu cho hai tờ in của phiếu thủ thuật (#368), đủ cả năm mẫu phiếu. */
const COMMON = {
  patient: { fullName: 'Trần Thị Mai Lan', patientCode: 'BN2612000952', dob: '1988-06-22', nationalId: '079188000512', phone: '0900 000 040', address: '12 Lý Chính Thắng, Phường Xuân Hoà, Thành phố Hồ Chí Minh' },
  doctorName: 'BS. Phạm Minh Đức',
};
const CASES: Record<ProcedureForm, { serviceName: string; diagnosis: string; typeName?: string; data: Partial<ProcedureInput> }> = {
  COLPOSCOPY: {
    serviceName: 'Soi cổ tử cung',
    diagnosis: 'HPV týp 16 dương tính',
    data: {
      description: 'Biểu mô trắng mỏng sau acid acetic ở vị trí 1 giờ và 3 giờ, bờ không đều.',
      colposcopy: { adequacy: 'ADEQUATE', junction: 'FULL', zone: 'TYPE1', impression: 'GRADE1', marks: [{ x: 150, y: 72 }, { x: 180, y: 124 }], biopsy: true, biopsyCount: 2, biopsySites: '1 giờ và 3 giờ', curettage: false },
    },
  },
  IUD: {
    serviceName: 'Đặt vòng tránh thai',
    diagnosis: 'Đặt dụng cụ tránh thai trong tử cung',
    typeName: 'Vòng TCu-380A',
    data: {
      followUpOn: '2027-01-27',
      device: { action: 'NEW', typeCode: 'TCU380A', supply: { drugId: null, drugName: 'Vòng TCu-380A', lotNumber: 'TC2409', lotExpiresOn: null }, expiresOn: '2036-12-30', removeReason: '', uterusPosition: 'Ngả trước', cavityMm: 70, stringMm: 25, site: '', palpable: false },
    },
  },
  IMPLANT: {
    serviceName: 'Cấy que tránh thai',
    diagnosis: 'Tránh thai bằng que cấy',
    typeName: 'Que cấy một nang (etonogestrel 68 mg)',
    data: {
      anesthesia: 'Gây tê tại chỗ',
      device: { action: 'NEW', typeCode: 'ETONOGESTREL', supply: { drugId: null, drugName: 'Que cấy một nang', lotNumber: 'IM2511', lotExpiresOn: null }, expiresOn: '2029-12-30', removeReason: '', uterusPosition: '', cavityMm: null, stringMm: null, site: 'Mặt trong cánh tay trái', palpable: true },
    },
  },
  CERVICAL_TREATMENT: {
    serviceName: 'Điều trị cổ tử cung',
    diagnosis: 'CIN 2',
    data: { anesthesia: 'Gây tê tại chỗ', indication: 'CIN 2', description: 'Cắt một mảnh, cầm máu tốt.', specimen: { sent: true, count: 1 }, followUpOn: '2027-01-27', treatment: { method: 'LEEP', hpvOn: '2027-12-30' } },
  },
  OTHER: {
    serviceName: 'Xoắn polyp cổ tử cung',
    diagnosis: 'Polyp cổ tử cung',
    data: { indication: 'Polyp cổ tử cung', description: 'Xoắn polyp 1 cm ở lỗ ngoài, cầm máu tốt.', specimen: { sent: true, count: 1 } },
  },
};

export const SAMPLE_PROCEDURE_CONSENT: ProcedurePrintData = { kind: 'CONSENT', ...COMMON, serviceName: 'Đặt vòng tránh thai, vòng TCu-380A', riskText: PROCEDURE_DEFAULT_TEXTS.IUD.risk };
export function sampleProcedureRecord(form: ProcedureForm): ProcedurePrintData {
  const { serviceName, diagnosis, typeName = '', data } = CASES[form];
  return {
    kind: 'RECORD',
    ...COMMON,
    form,
    serviceName,
    diagnosis,
    typeName,
    adviceText: PROCEDURE_DEFAULT_TEXTS[form].advice,
    data: { ...emptyProcedureInput(form), startedAt: '2026-12-30T02:10:00.000Z', endedAt: '2026-12-30T02:25:00.000Z', complication: 'NONE', ...data },
  };
}
