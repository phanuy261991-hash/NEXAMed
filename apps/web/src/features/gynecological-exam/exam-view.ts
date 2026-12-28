import type { ExamDiagram, ExamMark, ExamOrgan, GynecologicalExamContent } from '@nexamed/shared';

/**
 * Phiếu khám phụ khoa ở web (gói Sản phụ khoa S1, docs/DECISIONS.md #360). Web chỉ import KIỂU từ `@nexamed/shared` nên nhãn, nét vẽ sơ đồ và cách ghép câu khai lại ở đây;
 * `obgyn-drift.spec.ts` ở API giữ hai bản khớp.
 */
export const EXAM_ORGANS = ['vulva', 'vagina', 'cervix', 'uterus', 'adnexaRight', 'adnexaLeft'] as const satisfies readonly ExamOrgan[];
export const EXAM_ORGAN_LABELS: Record<ExamOrgan, string> = {
  vulva: 'Âm hộ',
  vagina: 'Âm đạo',
  cervix: 'Cổ tử cung',
  uterus: 'Tử cung',
  adnexaRight: 'Phần phụ phải',
  adnexaLeft: 'Phần phụ trái',
};

export const EXAM_FINDING_STATUSES = ['NORMAL', 'ABNORMAL', 'NOT_EXAMINED'] as const;
export const EXAM_FINDING_STATUS_LABELS: Record<(typeof EXAM_FINDING_STATUSES)[number], string> = { NORMAL: 'Bình thường', ABNORMAL: 'Bất thường', NOT_EXAMINED: 'Không khám' };

export const DISCHARGE_OPTIONS = {
  amount: ['Không có', 'Ít', 'Vừa', 'Nhiều'],
  color: ['Trong', 'Trắng đục', 'Vàng', 'Xanh', 'Nâu', 'Lẫn máu'],
  texture: ['Loãng', 'Nhầy', 'Đặc', 'Vón cục', 'Có bọt'],
  odor: ['Không mùi', 'Hôi', 'Tanh'],
} as const;
export const DISCHARGE_LABELS: Record<keyof typeof DISCHARGE_OPTIONS, string> = { amount: 'Lượng', color: 'Màu', texture: 'Tính chất', odor: 'Mùi' };

export const EXAM_MARK_KINDS = ['ECTROPION', 'POLYP', 'NABOTHIAN', 'MASS', 'CYST', 'TENDER', 'OTHER'] as const;
export const EXAM_MARK_KIND_LABELS: Record<(typeof EXAM_MARK_KINDS)[number], string> = {
  ECTROPION: 'Lộ tuyến',
  POLYP: 'Polyp',
  NABOTHIAN: 'Nang Naboth',
  MASS: 'Khối u',
  CYST: 'U nang',
  TENDER: 'Điểm đau',
  OTHER: 'Khác',
};

export const EXAM_LIMITS = { note: 500, marks: 20, markNote: 100 } as const;

export function isEmptyExam(c: GynecologicalExamContent): boolean {
  return EXAM_ORGANS.every((o) => c.findings[o].status === null && c.findings[o].note === '') && Object.values(c.discharge).every((v) => v === null) && c.marks.length === 0 && c.note === '';
}

export const DIAGRAM_SHAPES: Record<ExamDiagram, { width: number; height: number; label: string; paths: readonly { d: string; w: number; dash?: string }[]; texts: readonly { x: number; y: number; text: string }[] }> = {
  CERVIX: {
    width: 240,
    height: 240,
    label: 'Sơ đồ cổ tử cung theo mặt đồng hồ',
    paths: [
      { d: 'M34 120a86 86 0 1 0 172 0a86 86 0 1 0 -172 0', w: 2 },
      { d: 'M100 120a20 8 0 1 0 40 0a20 8 0 1 0 -40 0', w: 2 },
      { d: 'M78 120a42 42 0 1 0 84 0a42 42 0 1 0 -84 0', w: 1.2, dash: '4 4' },
      { d: 'M120 34v6M163 45.5l-3 5.2M194.5 77l-5.2 3M206 120h-6M194.5 163l-5.2 -3M163 194.5l-3 -5.2M120 206v-6M77 194.5l3 -5.2M45.5 163l5.2 -3M34 120h6M45.5 77l5.2 3M77 45.5l3 5.2', w: 2 },
    ],
    texts: [
      { x: 120, y: 26, text: '12' },
      { x: 220, y: 125, text: '3' },
      { x: 120, y: 224, text: '6' },
      { x: 20, y: 125, text: '9' },
    ],
  },
  UTERUS: {
    width: 340,
    height: 240,
    label: 'Sơ đồ tử cung và hai phần phụ',
    paths: [
      { d: 'M122 62C140 44 200 44 218 62C222 92 200 122 192 150L190 206M150 206L148 150C140 122 118 92 122 62', w: 2 },
      { d: 'M144 74C160 68 180 68 196 74C190 98 174 118 172 150L172 196M168 196L168 150C166 118 150 98 144 74', w: 1.3 },
      { d: 'M122 62C96 40 66 36 44 58M126 74C102 54 72 52 54 70M218 62C244 40 274 36 296 58M214 74C238 54 268 52 286 70', w: 2 },
      { d: 'M44 58l-10 4 6 5-8 6 10 3-2 8 14-14M296 58l10 4-6 5 8 6-10 3 2 8-14-14', w: 2 },
      { d: 'M56 96a24 15 0 1 0 48 0a24 15 0 1 0 -48 0M236 96a24 15 0 1 0 48 0a24 15 0 1 0 -48 0', w: 2 },
      { d: 'M104 94L128 88M236 94L212 88', w: 1.3 },
      { d: 'M134 170C140 166 146 166 148 170M192 170C194 166 200 166 206 170M134 170L134 232M206 170L206 232', w: 2 },
    ],
    texts: [
      { x: 18, y: 20, text: 'Phải' },
      { x: 322, y: 20, text: 'Trái' },
    ],
  },
};

/** Tên vị trí của một điểm đánh dấu: cổ tử cung theo giờ, sơ đồ tử cung theo vùng (bên phải người bệnh nằm bên trái hình). */
export function examMarkPosition(m: Pick<ExamMark, 'diagram' | 'x' | 'y'>): string {
  if (m.diagram === 'CERVIX') {
    const dx = m.x - 120;
    const dy = m.y - 120;
    if (Math.hypot(dx, dy) < 22) return 'Cổ tử cung, lỗ ngoài';
    const hour = Math.round((Math.atan2(dx, -dy) * 6) / Math.PI);
    return `Cổ tử cung, ${hour <= 0 ? hour + 12 : hour} giờ`;
  }
  if (m.y >= 168 && m.x >= 125 && m.x <= 215) return m.x > 150 && m.x < 190 && m.y < 206 ? 'Cổ tử cung' : 'Âm đạo';
  if (m.x < 120) return 'Phần phụ phải';
  if (m.x > 220) return 'Phần phụ trái';
  return m.y < 72 ? 'Đáy tử cung' : 'Thân tử cung';
}

const lower = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);

export function dischargeSummary(d: GynecologicalExamContent['discharge']): string {
  if (d.amount === 'Không có') return 'Không có';
  return [d.amount ? `lượng ${lower(d.amount)}` : '', d.color ? lower(d.color) : '', d.texture ? lower(d.texture) : '', d.odor ? lower(d.odor) : ''].filter(Boolean).join(', ');
}

/** "Bất thường" đã có mô tả thì chỉ ghi mô tả; "Bình thường" kèm mô tả thì ghi cả hai. */
export function findingSummary(f: GynecologicalExamContent['findings'][ExamOrgan]): string {
  const label = f.status ? EXAM_FINDING_STATUS_LABELS[f.status] : '';
  if (!f.note) return label;
  return f.status === null || f.status === 'ABNORMAL' ? f.note : `${label}, ${lower(f.note)}`;
}

/** Các dòng kết quả đã có, theo thứ tự khám. */
export function examRows(c: GynecologicalExamContent): { label: string; value: string }[] {
  const rows = EXAM_ORGANS.flatMap((organ) => {
    const row = { label: EXAM_ORGAN_LABELS[organ], value: findingSummary(c.findings[organ]) };
    return organ === 'vagina' ? [row, { label: 'Khí hư', value: capitalize(dischargeSummary(c.discharge)) }] : [row];
  });
  return [...rows, { label: 'Ghi chú', value: c.note }].filter((r) => r.value !== '');
}

const capitalize = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);

/** Vị trí đang đánh dấu: `kind` rỗng = chưa chọn loại. */
export type ExamMarkDraft = Omit<ExamMark, 'kind'> & { kind: ExamMark['kind'] | '' };
export type ExamDraft = Omit<GynecologicalExamContent, 'marks'> & { marks: ExamMarkDraft[] };

const emptyFinding = () => ({ status: null, note: '' });
export const emptyExam = (): ExamDraft => ({
  findings: { vulva: emptyFinding(), vagina: emptyFinding(), cervix: emptyFinding(), uterus: emptyFinding(), adnexaRight: emptyFinding(), adnexaLeft: emptyFinding() },
  discharge: { amount: null, color: null, texture: null, odor: null },
  marks: [],
  note: '',
});

/** "Tất cả bình thường": chỉ điền bộ phận CHƯA chọn, không đè kết quả đã ghi. */
export function fillNormal(findings: ExamDraft['findings']): ExamDraft['findings'] {
  return Object.fromEntries(EXAM_ORGANS.map((o) => [o, findings[o].status === null ? { ...findings[o], status: 'NORMAL' } : findings[o]])) as ExamDraft['findings'];
}

/** `null` khi còn vị trí chưa chọn loại. */
export function examFromDraft(d: ExamDraft): GynecologicalExamContent | null {
  return d.marks.every((m) => m.kind !== '') ? { ...d, marks: d.marks as ExamMark[] } : null;
}
