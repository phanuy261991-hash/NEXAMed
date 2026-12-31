import { SCREENING_OUTCOME_LABELS } from './cervical-screening';
import { COLPO_ADEQUACY_LABELS, COLPO_JUNCTION_LABELS, COLPO_ZONE_LABELS, DEVICE_ACTION_LABELS, complicationLabels, type ProcedureForm, type ProcedureInput } from './procedure-record';

/** Chữ của phiếu thủ thuật đã ký khi in kèm bệnh án (docs/DECISIONS.md #374). Tờ in riêng ở web (`gyn-care/procedure-print.ts`) khai lại các hàm này, `obgyn-drift.spec.ts` giữ hai bản khớp. */
export interface ProcedurePrintRow {
  /** Rỗng = chỉ in chữ, không có nhãn. */
  label: string;
  value: string;
  wide?: boolean;
}

const VN_OFFSET_MS = 7 * 60 * 60_000;
const formatDay = (day: string): string => day.split('-').reverse().join('/');
/** Ngày và giờ Việt Nam của một mốc UTC. */
function vnDayTime(iso: string): { day: string; time: string } {
  const local = new Date(new Date(iso).getTime() + VN_OFFSET_MS).toISOString();
  return { day: formatDay(local.slice(0, 10)), time: local.slice(11, 16) };
}
const cm = (mm: number): string => `${String(mm / 10).replace('.', ',')} cm`;
/** Hạ chữ đầu để đặt giữa câu; tên viết tắt ("LEEP") giữ nguyên. */
const lower = (s: string): string => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1));

export function procedureTimeText({ startedAt, endedAt }: Pick<ProcedureInput, 'startedAt' | 'endedAt'>): string | null {
  if (!startedAt || !endedAt) return null;
  const [from, to] = [vnDayTime(startedAt), vnDayTime(endedAt)];
  return from.day === to.day ? `${from.time} đến ${to.time} ngày ${from.day}` : `${from.time} ngày ${from.day} đến ${to.time} ngày ${to.day}`;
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
export function procedureRows(form: ProcedureForm, v: ProcedureInput, typeName: string): ProcedurePrintRow[] {
  const { device: d, colposcopy: c, treatment } = v;
  const complication: ProcedurePrintRow = { label: 'Tai biến', value: complicationText(form, v) };
  const anesthesia: ProcedurePrintRow = { label: 'Giảm đau', value: v.anesthesia };
  let rows: ProcedurePrintRow[];
  if (d?.action === 'REMOVE') {
    rows = [
      { label: 'Ngày tháo', value: v.startedAt ? vnDayTime(v.startedAt).day : '' },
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
    rows = [
      { label: 'Quan sát', value: c.adequacy === 'INADEQUATE' ? COLPO_ADEQUACY_LABELS[c.adequacy] : '', wide: true },
      { label: 'Vùng chuyển tiếp', value: [c.zone && COLPO_ZONE_LABELS[c.zone], c.junction && `${lower(COLPO_JUNCTION_LABELS[c.junction])} ranh giới lát trụ`].filter(Boolean).join(', '), wide: true },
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
      { label: 'Mẫu gửi giải phẫu bệnh', value: v.specimen.sent ? `${v.specimen.count ?? ''} mẫu`.trim() : '' },
      ...(treatment ? [{ label: 'Làm lại HPV', value: treatment.hpvOn ? formatDay(treatment.hpvOn) : '' }] : []),
      { label: 'Diễn biến', value: v.description, wide: true },
    ];
  }
  return rows.filter((r) => r.value !== '');
}

/** Một phiếu thủ thuật ĐÃ KÝ trong bệnh án in. */
export interface SignedProcedure {
  form: ProcedureForm;
  serviceName: string;
  typeName: string;
  doctorName: string;
  data: ProcedureInput;
}
const procedureDay = (p: SignedProcedure): string => (p.data.startedAt ? vnDayTime(p.data.startedAt).day : '');

/** Dòng ở mục "Đã xử lý": "30/12/2026: Soi cổ tử cung, sinh thiết. BS. A. Nhận định độ 1 (nhẹ); sinh thiết 2 mẫu ở vị trí 1 giờ; không tai biến." Chi tiết nằm ở trang kèm. */
export function procedureSummaryLine(p: SignedProcedure): string {
  const { data: v, form } = p;
  const { device: d, colposcopy: c } = v;
  const result: (string | false | null)[] = c
    ? [
        c.impression && `nhận định ${lower(SCREENING_OUTCOME_LABELS.COLPOSCOPY[c.impression]!)}`,
        c.biopsy && ['sinh thiết', c.biopsyCount && `${c.biopsyCount} mẫu`, c.biopsySites && `ở vị trí ${c.biopsySites}`].filter(Boolean).join(' '),
        c.curettage && 'nạo ống cổ tử cung',
      ]
    : d?.action === 'REMOVE'
      ? [d.removeReason && `lý do tháo: ${d.removeReason}`]
      : d
        ? [p.typeName, d.expiresOn && `hạn thay ${formatDay(d.expiresOn)}`]
        : [v.description];
  const complication = v.complication === null ? '' : v.complication === 'NONE' ? 'không tai biến' : `tai biến: ${lower(complicationText(form, v))}`;
  const found = [...result, complication].filter((s): s is string => Boolean(s)).map((s) => s.trim().replace(/\.+$/, '')).join('; ');
  const sentences = [procedureTitle(form, p.serviceName, v), p.doctorName, found && found.charAt(0).toLocaleUpperCase('vi-VN') + found.slice(1)].filter(Boolean).map((s) => `${s}.`);
  return [procedureDay(p) && `${procedureDay(p)}:`, ...sentences].filter(Boolean).join(' ');
}

/** Dòng ở "Phương pháp điều trị" của phần tổng kết: "Thủ thuật: soi cổ tử cung, sinh thiết (30/12/2026)." */
export function proceduresTreatmentLine(items: readonly SignedProcedure[]): string {
  if (items.length === 0) return '';
  return `Thủ thuật: ${items.map((p) => `${lower(procedureTitle(p.form, p.serviceName, p.data))}${procedureDay(p) && ` (${procedureDay(p)})`}`).join('; ')}.`;
}
