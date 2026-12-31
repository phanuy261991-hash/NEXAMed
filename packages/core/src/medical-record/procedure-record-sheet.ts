import { procedureRows, procedureTimeText, procedureTitle, type SignedProcedure } from '@nexamed/shared';
import { diagramSvg } from './gynecological-exam-sheet';
import { escapeHtml } from './medical-record-html-utils';

const line = (label: string, value: string | null): string => (value ? `<p style="margin:3px 0;white-space:pre-line">${label ? `<b>${label}:</b> ` : ''}${escapeHtml(value)}</p>` : '');

/** Nội dung trang kèm "Phiếu thủ thuật" (#374). Không có giấy cam kết, lời dặn về nhà: hai phần đó đưa cho người bệnh. */
export function renderProcedureSheet(p: SignedProcedure, diagnosis: string): string {
  const rows = procedureRows(p.form, p.data, p.typeName).map((r) => line(r.label, r.value)).join('');
  const marks = p.data.colposcopy?.marks.map((m, i) => ({ mark: m, no: i + 1 })) ?? [];
  const result = `<p style="margin:12px 0 4px"><b>Kết quả thực hiện</b></p>${rows}`;
  return `${line('Chẩn đoán', diagnosis)}${line('Thủ thuật', procedureTitle(p.form, p.serviceName, p.data))}${line('Thời gian', procedureTimeText(p.data))}
${p.data.colposcopy ? `<div style="display:flex;gap:24px;align-items:flex-start;break-inside:avoid;margin-top:8px"><div style="flex:none">${diagramSvg('CERVIX', marks)}</div><div style="flex:1;min-width:0">${result}</div></div>` : result}
<div style="width:260px;margin:28px 0 0 auto;text-align:center;break-inside:avoid"><b>Bác sĩ thực hiện</b><div style="height:64px"></div>${escapeHtml(p.doctorName)}</div>`;
}
