import { z } from 'zod';

/**
 * Phiếu khám phụ khoa của MỘT lượt khám (gói Sản phụ khoa S1, docs/DECISIONS.md #360). Không bắt buộc; chỉ có ở lượt loại Sản phụ khoa của người bệnh nữ. "Hoàn tất khám" ký
 * phiếu, sửa sau đó là bản đính chính kèm lý do. Kết quả đổ vào mục IV.2 của bệnh án in, vị trí đánh dấu in ở trang hình kèm theo.
 */
export const EXAM_ORGANS = ['vulva', 'vagina', 'cervix', 'uterus', 'adnexaRight', 'adnexaLeft'] as const;
export type ExamOrgan = (typeof EXAM_ORGANS)[number];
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

export const EXAM_DIAGRAMS = ['CERVIX', 'UTERUS'] as const;
export type ExamDiagram = (typeof EXAM_DIAGRAMS)[number];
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

/** Toạ độ vị trí theo khung hình của từng sơ đồ (số nguyên). */
export const examMarkSchema = z
  .object({
    diagram: z.enum(EXAM_DIAGRAMS),
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    kind: z.enum(EXAM_MARK_KINDS),
    note: z.string().trim().max(EXAM_LIMITS.markNote),
  })
  .refine((m) => m.x <= DIAGRAM_SHAPES[m.diagram].width && m.y <= DIAGRAM_SHAPES[m.diagram].height, 'Vị trí nằm ngoài hình.');
export type ExamMark = z.infer<typeof examMarkSchema>;

const findingSchema = z.object({ status: z.enum(EXAM_FINDING_STATUSES).nullable(), note: z.string().trim().max(EXAM_LIMITS.note) });
const findingsSchema = z.object({ vulva: findingSchema, vagina: findingSchema, cervix: findingSchema, uterus: findingSchema, adnexaRight: findingSchema, adnexaLeft: findingSchema });
const dischargeSchema = z.object({
  amount: z.enum(DISCHARGE_OPTIONS.amount).nullable(),
  color: z.enum(DISCHARGE_OPTIONS.color).nullable(),
  texture: z.enum(DISCHARGE_OPTIONS.texture).nullable(),
  odor: z.enum(DISCHARGE_OPTIONS.odor).nullable(),
});

/** Nội dung phiếu, lưu nguyên khối ở cột `content` (JSON) và kiểm bằng schema này cả lúc ghi lẫn lúc đọc. */
export const gynecologicalExamContentSchema = z.object({
  findings: findingsSchema,
  discharge: dischargeSchema,
  marks: z.array(examMarkSchema).max(EXAM_LIMITS.marks),
  note: z.string().trim().max(EXAM_LIMITS.note),
});
export type GynecologicalExamContent = z.infer<typeof gynecologicalExamContentSchema>;

export function isEmptyExam(c: GynecologicalExamContent): boolean {
  return EXAM_ORGANS.every((o) => c.findings[o].status === null && c.findings[o].note === '') && Object.values(c.discharge).every((v) => v === null) && c.marks.length === 0 && c.note === '';
}

export const saveGynecologicalExamRequestSchema = gynecologicalExamContentSchema.extend({ version: z.number().int().min(1).optional() });
export type SaveGynecologicalExamRequest = z.infer<typeof saveGynecologicalExamRequestSchema>;

export const amendGynecologicalExamRequestSchema = saveGynecologicalExamRequestSchema.extend({ amendmentReason: z.string().trim().min(1, 'Nhập lý do đính chính.').max(500) });
export type AmendGynecologicalExamRequest = z.infer<typeof amendGynecologicalExamRequestSchema>;

export const gynecologicalExamResponseSchema = z.object({
  item: gynecologicalExamContentSchema.extend({ id: z.string().uuid(), signedAt: z.string().nullable(), amendmentReason: z.string().nullable(), version: z.number().int() }).nullable(),
  /** Lượt loại Sản phụ khoa của người bệnh nữ. */
  applicable: z.boolean(),
});
export type GynecologicalExamResponse = z.infer<typeof gynecologicalExamResponseSchema>;

/** Nét vẽ sơ đồ. Web khai lại (chỉ import kiểu); `obgyn-drift.spec.ts` ở API giữ khớp. */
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

/** Đoạn "Các bộ phận" (IV.2) của bệnh án in. */
export function formatGynecologicalExamText(c: GynecologicalExamContent | null): string {
  if (!c || isEmptyExam(c)) return '';
  const clean = (s: string) => s.trim().replace(/[.\s]+$/, '');
  const parts: string[] = [];
  for (const organ of EXAM_ORGANS) {
    const value = clean(findingSummary(c.findings[organ]));
    if (value) parts.push(`${EXAM_ORGAN_LABELS[organ]}: ${lower(value)}`);
    if (organ === 'vagina') {
      const discharge = dischargeSummary(c.discharge);
      if (discharge) parts.push(`Khí hư: ${lower(discharge)}`);
    }
  }
  if (c.note.trim()) parts.push(clean(c.note));
  if (c.marks.length > 0) parts.push('Hình vẽ kèm theo ở trang sau');
  return `Khám phụ khoa: ${parts.join('. ')}.`;
}
