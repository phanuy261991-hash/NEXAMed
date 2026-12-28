import type { MouseEvent } from 'react';
import type { ExamDiagram as Diagram } from '@nexamed/shared';
import { DIAGRAM_SHAPES, type ExamMarkDraft } from './exam-view';

/** Sơ đồ khám có các vị trí đánh số (số thứ tự chung cho cả hai hình). `onPick` = bấm lên hình để thêm vị trí. */
export function ExamDiagram({ diagram, marks, onPick, className = '' }: { diagram: Diagram; marks: readonly ExamMarkDraft[]; onPick?: (x: number, y: number) => void; className?: string }) {
  const shape = DIAGRAM_SHAPES[diagram];

  function handleClick(e: MouseEvent<SVGSVGElement>) {
    if (!onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const at = (offset: number, size: number, max: number) => Math.min(max, Math.max(0, Math.round((offset / size) * max)));
    onPick(at(e.clientX - box.left, box.width, shape.width), at(e.clientY - box.top, box.height, shape.height));
  }

  return (
    <svg
      role="img"
      aria-label={shape.label}
      viewBox={`0 0 ${shape.width} ${shape.height}`}
      onClick={handleClick}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      className={`h-auto stroke-slate-700 ${onPick ? 'cursor-crosshair rounded-md hover:bg-slate-50' : ''} ${className}`}
    >
      {shape.paths.map((p) => (
        <path key={p.d} d={p.d} strokeWidth={p.w} strokeDasharray={p.dash} />
      ))}
      {shape.texts.map((t) => (
        <text key={t.text} x={t.x} y={t.y} textAnchor="middle" fontSize={13} className="fill-slate-700 stroke-none">
          {t.text}
        </text>
      ))}
      {marks.map((m, i) =>
        m.diagram === diagram ? (
          <g key={i} className="stroke-none">
            <circle cx={m.x} cy={m.y} r={11} className="fill-rose-700" />
            <text x={m.x} y={m.y + 4.5} textAnchor="middle" fontSize={13} fontWeight={600} className="fill-white">
              {i + 1}
            </text>
          </g>
        ) : null,
      )}
    </svg>
  );
}
