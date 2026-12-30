import type { ProcedureForm, ProcedureInput } from '@nexamed/shared';
import { toVnDateAndTime } from '../../shared/format/time';
import { formatDay } from '../care-episode/pregnancy-view';
import { COLPO_ADEQUACY_LABELS, COLPO_JUNCTION_LABELS, COLPO_ZONE_LABELS, DEVICE_ACTION_LABELS, complicationLabels } from './procedure-model';
import { SCREENING_OUTCOME_LABELS } from './screening-model';

/** Dữ liệu hai tờ in của phiếu thủ thuật, tách khỏi React để kiểm được. */
export interface ProcedurePrintPatient {
  fullName: string;
  patientCode: string;
  dob: string;
  nationalId: string | null;
  phone: string;
  address: string;
}
interface Common {
  patient: ProcedurePrintPatient;
  serviceName: string;
  doctorName: string | null;
}
export type ProcedurePrintData =
  | (Common & { kind: 'CONSENT'; riskText: string })
  | (Common & { kind: 'RECORD'; form: ProcedureForm; diagnosis: string; typeName: string; data: ProcedureInput; adviceText: string });

export interface PrintRow {
  /** Rỗng = chỉ in chữ, không có nhãn. */
  label: string;
  value: string;
  wide?: boolean;
}

const cm = (mm: number): string => `${String(mm / 10).replace('.', ',')} cm`;
const lower = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);

/** "09:10 đến 09:25 ngày 30/12/2026"; còn thiếu giờ thì để trống cho ghi tay. */
export function procedureTimeText({ startedAt, endedAt }: Pick<ProcedureInput, 'startedAt' | 'endedAt'>): string | null {
  if (!startedAt || !endedAt) return null;
  const from = toVnDateAndTime(startedAt);
  const to = toVnDateAndTime(endedAt);
  return from.date === to.date ? `${from.time} đến ${to.time} ngày ${formatDay(from.date)}` : `${from.time} ngày ${formatDay(from.date)} đến ${to.time} ngày ${formatDay(to.date)}`;
}

/** Tên thủ thuật trên giấy: đặt, tháo thì ghi rõ việc làm; soi có lấy mẫu thì ghi thêm. */
export function procedureTitle(form: ProcedureForm, serviceName: string, v: ProcedureInput): string {
  const { device, colposcopy, treatment } = v;
  if (device?.action && (form === 'IUD' || form === 'IMPLANT')) {
    const noun = form === 'IUD' ? 'vòng tránh thai' : 'que tránh thai';
    return device.action === 'REMOVE' ? `Tháo ${noun}` : `${DEVICE_ACTION_LABELS[form][device.action].replace(/ mới$/, '')} ${noun}`;
  }
  if (colposcopy) return [serviceName, colposcopy.biopsy && !/sinh thiết/i.test(serviceName) && 'sinh thiết', colposcopy.curettage && 'nạo ống cổ tử cung'].filter(Boolean).join(', ');
  if (treatment?.method) return SCREENING_OUTCOME_LABELS.TREATMENT[treatment.method]!;
  return serviceName;
}

function complicationText(form: ProcedureForm, v: ProcedureInput): string {
  if (v.complication === null) return '';
  return v.complication === 'OTHER' && v.complicationNote ? v.complicationNote : (complicationLabels(form)[v.complication] ?? '');
}

/** Phần "Kết quả thực hiện" của từng mẫu phiếu, chỉ các mục có ghi. */
export function procedureRows(form: ProcedureForm, v: ProcedureInput, typeName: string): PrintRow[] {
  const { device: d, colposcopy: c, treatment } = v;
  const complication: PrintRow = { label: 'Tai biến', value: complicationText(form, v) };
  const anesthesia: PrintRow = { label: 'Giảm đau', value: v.anesthesia };
  const specimen: PrintRow = { label: 'Mẫu gửi giải phẫu bệnh', value: v.specimen.sent ? `${v.specimen.count ?? ''} mẫu`.trim() : '' };
  let rows: PrintRow[];
  if (d?.action === 'REMOVE') {
    rows = [
      { label: 'Ngày tháo', value: v.startedAt ? formatDay(toVnDateAndTime(v.startedAt).date) : '' },
      { label: 'Lý do tháo', value: d.removeReason },
      ...(form === 'IMPLANT' ? [anesthesia] : []),
      complication,
      { label: 'Ghi chú', value: v.description, wide: true },
    ];
  } else if (d) {
    rows = [
      { label: 'Dụng cụ', value: typeName },
      { label: 'Số lô', value: d.supply.lotNumber },
      ...(form === 'IUD'
        ? [
            { label: 'Tư thế tử cung', value: d.uterusPosition },
            { label: 'Buồng tử cung', value: d.cavityMm === null ? '' : cm(d.cavityMm) },
            { label: 'Dây để lại', value: d.stringMm === null ? '' : cm(d.stringMm) },
          ]
        : [{ label: 'Vị trí cấy', value: [d.site, d.palpable && 'sờ thấy que dưới da'].filter(Boolean).join(', ') }, anesthesia]),
      complication,
      { label: 'Hạn thay', value: d.expiresOn ? formatDay(d.expiresOn) : '' },
      { label: 'Ghi chú', value: v.description, wide: true },
    ];
  } else if (c) {
    const zone = [c.zone && COLPO_ZONE_LABELS[c.zone], c.junction && `${lower(COLPO_JUNCTION_LABELS[c.junction])} ranh giới lát trụ`].filter(Boolean).join(', ');
    rows = [
      { label: 'Quan sát', value: c.adequacy === 'INADEQUATE' ? COLPO_ADEQUACY_LABELS[c.adequacy] : '', wide: true },
      { label: 'Vùng chuyển tiếp', value: zone, wide: true },
      { label: 'Nhận định', value: c.impression ? SCREENING_OUTCOME_LABELS.COLPOSCOPY[c.impression]! : '', wide: true },
      { label: '', value: v.description, wide: true },
      { label: 'Sinh thiết', value: c.biopsy ? [`${c.biopsyCount ?? ''} mẫu`.trim(), c.biopsySites && `vị trí ${c.biopsySites}`].filter(Boolean).join(', ') : '', wide: true },
      { label: 'Nạo ống cổ tử cung', value: c.curettage ? 'Có' : '', wide: true },
      { ...complication, wide: true },
    ];
  } else {
    rows = [
      { label: 'Chỉ định', value: v.indication },
      anesthesia,
      complication,
      specimen,
      ...(treatment ? [{ label: 'Làm lại HPV', value: treatment.hpvOn ? formatDay(treatment.hpvOn) : '' }] : []),
      { label: 'Diễn biến', value: v.description, wide: true },
    ];
  }
  return rows.filter((r) => r.value !== '');
}
