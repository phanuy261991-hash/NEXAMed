import { DIAGRAM_SHAPES, EXAM_DIAGRAMS, EXAM_MARK_KIND_LABELS, examMarkPosition, type ExamDiagram, type ExamMark } from '@nexamed/shared';
import { escapeHtml } from './medical-record-html-utils';

export function diagramSvg(diagram: ExamDiagram, marks: { mark: Pick<ExamMark, 'x' | 'y'>; no: number }[]): string {
  const { width, height, label, paths, texts } = DIAGRAM_SHAPES[diagram];
  const lines = paths.map((p) => `<path d="${p.d}" stroke-width="${p.w}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ''}/>`).join('');
  const names = texts.map((t) => `<text x="${t.x}" y="${t.y}">${t.text}</text>`).join('');
  const dots = marks
    .map(({ mark, no }) => `<circle cx="${mark.x}" cy="${mark.y}" r="11" fill="#000"/><text x="${mark.x}" y="${mark.y + 4.5}" fill="#fff" font-weight="600">${no}</text>`)
    .join('');
  return `<svg role="img" aria-label="${label}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">${lines}<g stroke="none" fill="#000" font-size="13" text-anchor="middle">${names}${dots}</g></svg>`;
}

/** Trang kèm "Hình vẽ khám phụ khoa" (gói Sản phụ khoa S1, #360): hai sơ đồ có số vị trí và bảng giải thích. Không có vị trí nào thì không in trang này. */
export function renderGynecologicalExamSheet(marks: readonly ExamMark[]): string {
  if (marks.length === 0) return '';
  const numbered = marks.map((mark, i) => ({ mark, no: i + 1 }));
  return `<div style="display:flex;justify-content:center;align-items:center;gap:24px;margin:20px 0">${EXAM_DIAGRAMS.map((d) => diagramSvg(d, numbered.filter((n) => n.mark.diagram === d))).join('')}</div>
<table class="data-table"><thead><tr><th style="width:40px">Số</th><th>Vị trí</th><th>Loại</th><th>Ghi chú</th></tr></thead><tbody>${numbered
    .map(({ mark, no }) => `<tr><td>${no}</td><td>${escapeHtml(examMarkPosition(mark))}</td><td>${escapeHtml(EXAM_MARK_KIND_LABELS[mark.kind])}</td><td>${escapeHtml(mark.note)}</td></tr>`)
    .join('')}</tbody></table>`;
}
