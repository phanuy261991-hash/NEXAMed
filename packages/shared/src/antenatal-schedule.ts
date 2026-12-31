import { z } from 'zod';

/**
 * Danh mục khám thai của công ty (gói Sản phụ khoa S3, docs/DECISIONS.md #362): mốc sàng lọc và dịch vụ gắn với mốc, lịch khám, dấu hiệu nguy hiểm theo quý. CHUNG cả công ty,
 * lưu một bản ở `tenant_setting`; chưa sửa lần nào thì dùng `DEFAULT_ANTENATAL_SCHEDULE` (Quyết định 1139/QĐ-BYT). Tuổi thai tính bằng NGÀY; 0 = từ lần khám đầu.
 */
export const ANTENATAL_SCHEDULE_LIMITS = { maxDays: 42 * 7, name: 150, content: 200, danger: 500, milestones: 30, services: 10, visits: 20, place: 200, note: 500 } as const;
const S = ANTENATAL_SCHEDULE_LIMITS;

const window = { fromDay: z.number().int().min(0).max(S.maxDays), toDay: z.number().int().min(0).max(S.maxDays) };
const ordered = (w: { fromDay: number; toDay: number }) => w.fromDay <= w.toDay;
const ORDER = { message: 'Tuần kết thúc phải sau tuần bắt đầu.', path: ['toDay'] };

export const antenatalMilestoneServiceSchema = z.object({ technicalServiceId: z.string().uuid(), ...window }).refine(ordered, ORDER);
export const antenatalMilestoneDefSchema = z
  .object({
    /** Khoá cố định, dấu tích tay trong hồ sơ trỏ vào đây; đổi tên mốc không đổi khoá. */
    key: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
    name: z.string().trim().min(1, 'Nhập tên mốc.').max(S.name),
    ...window,
    /** Có kết quả của MỘT dịch vụ là mốc tính đã làm. */
    services: z.array(antenatalMilestoneServiceSchema).max(S.services),
    isActive: z.boolean(),
  })
  .refine(ordered, ORDER);
export type AntenatalMilestoneDef = z.infer<typeof antenatalMilestoneDefSchema>;

export const antenatalVisitDefSchema = z.object({ ...window, content: z.string().trim().min(1, 'Nhập nội dung hẹn.').max(S.content) }).refine(ordered, ORDER);
export type AntenatalVisitDef = z.infer<typeof antenatalVisitDefSchema>;

/** Mốc khám lại sau sinh (#370): số ngày tính từ ngày sinh. */
export const POSTPARTUM_MILESTONE_MAX_DAY = 84;
const postpartumDay = z.number().int().min(1).max(POSTPARTUM_MILESTONE_MAX_DAY);
export const postpartumMilestoneDefSchema = z
  .object({
    key: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
    name: z.string().trim().min(1, 'Nhập tên mốc.').max(S.name),
    fromDay: postpartumDay,
    toDay: postpartumDay,
    /** Bắt đầu nhắc trước ngày đầu của mốc. */
    remindDays: z.number().int().min(0).max(30),
    isActive: z.boolean(),
  })
  .refine(ordered, { message: 'Ngày kết thúc phải sau ngày bắt đầu.', path: ['toDay'] });
export type PostpartumMilestoneDef = z.infer<typeof postpartumMilestoneDefSchema>;
export const DEFAULT_POSTPARTUM_MILESTONES: PostpartumMilestoneDef[] = [
  { key: 'FIRST_WEEK', name: 'Khám tuần đầu', fromDay: 3, toDay: 7, remindDays: 1, isActive: true },
  { key: 'SIX_WEEKS', name: 'Khám 6 tuần', fromDay: 35, toDay: 42, remindDays: 7, isActive: true },
];

const dangerText = z.string().trim().max(S.danger);
const unique = <T>(items: T[]) => new Set(items).size === items.length;
export const antenatalScheduleSchema = z.object({
  milestones: z
    .array(antenatalMilestoneDefSchema)
    .max(S.milestones)
    .refine((m) => unique(m.map((x) => x.key)), 'Trùng mốc.')
    .refine((m) => m.every((x) => unique(x.services.map((s) => s.technicalServiceId))), 'Một dịch vụ chỉ gắn một lần trong mỗi mốc.'),
  visits: z.array(antenatalVisitDefSchema).max(S.visits),
  /** 3 tháng đầu, 3 tháng giữa, 3 tháng cuối; mỗi dấu hiệu một dòng. */
  dangerSigns: z.tuple([dangerText, dangerText, dangerText]),
  /** Danh mục lưu trước #370 chưa có phần này thì dùng hai mốc kèm phần mềm. */
  postpartum: z
    .array(postpartumMilestoneDefSchema)
    .max(10)
    .refine((m) => unique(m.map((x) => x.key)), 'Trùng mốc.')
    .default(DEFAULT_POSTPARTUM_MILESTONES),
});
export type AntenatalSchedule = z.infer<typeof antenatalScheduleSchema>;

const w = (weeks: number, days = 0): number => weeks * 7 + days;
const milestone = (key: string, name: string, fromDay: number, toDay: number): AntenatalMilestoneDef => ({ key, name, fromDay, toDay, services: [], isActive: true });
export const DEFAULT_ANTENATAL_SCHEDULE: AntenatalSchedule = {
  milestones: [
    milestone('FIRST_VISIT', 'Khám lần đầu, siêu âm xác định thai', w(0), w(13, 6)),
    milestone('BLOOD_GROUP', 'Nhóm máu ABO, Rh, công thức máu', w(0), w(13, 6)),
    milestone('INFECTION', 'HIV, giang mai, viêm gan B', w(0), w(40)),
    milestone('NUCHAL', 'Siêu âm độ mờ da gáy', w(11), w(13, 6)),
    milestone('ANEUPLOIDY', 'Sàng lọc lệch bội', w(10), w(21)),
    milestone('MORPHOLOGY', 'Siêu âm hình thái', w(18), w(22)),
    milestone('DIABETES', 'Đái tháo đường thai kỳ', w(24), w(27, 6)),
    milestone('BLOOD_COUNT_2', 'Công thức máu lần 2', w(28), w(32)),
    milestone('GBS', 'Liên cầu nhóm B', w(36), w(40)),
  ],
  visits: [
    { fromDay: w(6), toDay: w(7), content: 'Khám lần đầu, siêu âm' },
    { fromDay: w(11), toDay: w(13, 6), content: 'Khám thai, siêu âm độ mờ da gáy' },
    { fromDay: w(18), toDay: w(20), content: 'Khám thai, siêu âm hình thái' },
    { fromDay: w(24), toDay: w(27, 6), content: 'Khám thai, đái tháo đường thai kỳ' },
    { fromDay: w(28), toDay: w(32), content: 'Khám thai, công thức máu' },
    { fromDay: w(36), toDay: w(40), content: 'Khám thai, chọn nơi sinh' },
  ],
  dangerSigns: ['Đau bụng\nRa máu âm đạo', 'Đau bụng\nRa máu, ra nước âm đạo', 'Đau bụng, ra máu, ra nước âm đạo\nCử động thai bất thường\nPhù'],
  postpartum: DEFAULT_POSTPARTUM_MILESTONES,
};

export const antenatalScheduleResponseSchema = z.object({
  schedule: antenatalScheduleSchema,
  /** Tên các dịch vụ đang gắn, kể cả dịch vụ đã ngừng dùng. */
  services: z.array(z.object({ id: z.string().uuid(), name: z.string(), isActive: z.boolean() })),
  /** 0 = chưa sửa lần nào. */
  version: z.number().int().min(0),
});
export type AntenatalScheduleResponse = z.infer<typeof antenatalScheduleResponseSchema>;
export const saveAntenatalScheduleRequestSchema = z.object({ schedule: antenatalScheduleSchema, version: z.number().int().min(0) });
export type SaveAntenatalScheduleRequest = z.infer<typeof saveAntenatalScheduleRequestSchema>;

export const MILESTONE_STATUSES = ['DONE', 'ELSEWHERE', 'DECLINED', 'DUE', 'PASSED', 'UPCOMING'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const antenatalMilestoneSchema = z.object({
  key: z.string(),
  name: z.string(),
  fromDay: z.number().int(),
  toDay: z.number().int(),
  /** Ngày dương lịch theo ngày dự sinh đang dùng; `null` khi chưa rõ tuổi thai. */
  fromOn: z.string().nullable(),
  toOn: z.string().nullable(),
  /** `null` = chưa rõ tuổi thai và chưa có kết quả. */
  status: z.enum(MILESTONE_STATUSES).nullable(),
  doneOn: z.string().nullable(),
  /** Tóm tắt kết quả tại phòng khám; `null` khi người xem không có quyền xem nội dung kết quả. */
  resultText: z.string().nullable(),
  place: z.string().nullable(),
  note: z.string().nullable(),
  services: z.array(z.object({ technicalServiceId: z.string().uuid(), name: z.string(), fromDay: z.number().int(), toDay: z.number().int(), isPerformedInHouse: z.boolean() })),
});
export type AntenatalMilestone = z.infer<typeof antenatalMilestoneSchema>;

export const antenatalMilestoneListResponseSchema = z.object({
  gestationalDays: z.number().int().nullable(),
  items: z.array(antenatalMilestoneSchema),
  /** Gợi ý ngày hẹn theo lịch khám; `null` khi hết lịch hoặc chưa rõ tuổi thai. */
  nextVisit: z.object({ on: z.string(), fromDay: z.number().int(), toDay: z.number().int(), content: z.string() }).nullable(),
});
export type AntenatalMilestoneListResponse = z.infer<typeof antenatalMilestoneListResponseSchema>;

/** `status: null` = bỏ dấu, mốc quay về theo tuổi thai. */
export const markAntenatalMilestoneRequestSchema = z
  .object({
    status: z.enum(['ELSEWHERE', 'DECLINED']).nullable(),
    doneOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    place: z.string().trim().max(S.place).nullable(),
    note: z.string().trim().max(S.note).nullable(),
  })
  .refine((v) => v.status !== 'ELSEWHERE' || v.doneOn !== null, { message: 'Nhập ngày làm.', path: ['doneOn'] });
export type MarkAntenatalMilestoneRequest = z.infer<typeof markAntenatalMilestoneRequestSchema>;
