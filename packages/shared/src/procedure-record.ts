import { z } from 'zod';
import { OBSERVED_BLEEDINGS } from './abortion-record';
import { SCREENING_OUTCOMES, gynCareDocumentSchema } from './cervical-screening';
import { contraceptiveSupplySchema, contraceptiveTypeSchema, contraceptiveUseSchema, gynStaffSchema } from './contraception';

/**
 * Phiếu thủ thuật (gói Sản phụ khoa S7, docs/DECISIONS.md #368): mỗi dòng chỉ định loại Thủ thuật có một phiếu, mẫu phiếu khai ở dịch vụ kỹ thuật. Ký rồi thì bất biến, sửa là đính
 * chính. Web khai lại nhãn và hàm thuần, `obgyn-drift.spec.ts` giữ khớp.
 */
export const PROCEDURE_FORMS = ['IUD', 'IMPLANT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER'] as const;
export const procedureFormSchema = z.enum(PROCEDURE_FORMS);
export type ProcedureForm = z.infer<typeof procedureFormSchema>;
export const PROCEDURE_FORM_LABELS: Record<ProcedureForm, string> = {
  IUD: 'Đặt, tháo vòng',
  IMPLANT: 'Cấy, tháo que',
  COLPOSCOPY: 'Soi, sinh thiết cổ tử cung',
  CERVICAL_TREATMENT: 'Điều trị cổ tử cung',
  OTHER: 'Thủ thuật khác',
};

/** Câu chữ điền sẵn khi khai dịch vụ, và dùng khi dịch vụ để trống. Phòng khám sửa theo từng dịch vụ. */
export const PROCEDURE_DEFAULT_TEXTS: Record<ProcedureForm, { risk: string; advice: string }> = {
  IUD: {
    risk: 'Đau bụng dưới, ra máu, nhiễm khuẩn, tụt vòng, hiếm gặp thủng tử cung.',
    advice: 'Quay lại ngay khi trễ kinh, đau bụng dưới nhiều, ra máu nhiều, sốt hoặc không sờ thấy dây vòng.',
  },
  IMPLANT: {
    risk: 'Sưng, bầm tím, nhiễm khuẩn chỗ cấy, que lệch chỗ, ra máu âm đạo bất thường.',
    advice: 'Quay lại ngay khi chỗ cấy sưng, đỏ, chảy mủ, que lộ ra ngoài hoặc ra máu âm đạo nhiều.',
  },
  COLPOSCOPY: { risk: 'Ra máu ít, đau nhẹ, nhiễm khuẩn.', advice: 'Quay lại ngay khi sốt hơn 2 ngày, ra máu nhiều, khí hư hôi hoặc đau bụng dưới nhiều.' },
  CERVICAL_TREATMENT: {
    risk: 'Đau bụng dưới, ra máu, nhiễm khuẩn, chít hẹp cổ tử cung, tổn thương còn sót hoặc tái phát.',
    advice: 'Không giao hợp trong 4 tuần, không thụt rửa âm đạo. Quay lại ngay khi sốt hơn 2 ngày, ra máu nhiều, khí hư hôi hoặc đau bụng dưới nhiều.',
  },
  OTHER: { risk: 'Đau, ra máu, nhiễm khuẩn.', advice: 'Quay lại ngay khi ra máu nhiều, sốt hoặc khí hư hôi.' },
};

export const DEVICE_ACTIONS = ['NEW', 'REPLACE', 'REMOVE'] as const;
export type DeviceAction = (typeof DEVICE_ACTIONS)[number];
export const DEVICE_ACTION_LABELS: Record<'IUD' | 'IMPLANT', Record<DeviceAction, string>> = {
  IUD: { NEW: 'Đặt mới', REPLACE: 'Tháo và đặt lại', REMOVE: 'Chỉ tháo' },
  IMPLANT: { NEW: 'Cấy mới', REPLACE: 'Tháo và cấy lại', REMOVE: 'Chỉ tháo' },
};
export const PROCEDURE_COMPLICATIONS = ['NONE', 'BLEEDING', 'PERFORATION', 'OTHER'] as const;
export type ProcedureComplication = (typeof PROCEDURE_COMPLICATIONS)[number];
/** Tai biến chọn được ở từng mẫu phiếu; thủng tử cung chỉ có ở đặt, tháo vòng. */
export function complicationLabels(form: ProcedureForm): Partial<Record<ProcedureComplication, string>> {
  const bleeding = form === 'IMPLANT' ? 'Chảy máu, tụ máu' : 'Chảy máu nhiều';
  return { NONE: 'Không', BLEEDING: bleeding, ...(form === 'IUD' ? { PERFORATION: 'Thủng tử cung' } : {}), OTHER: 'Khác' };
}
export const COLPO_ADEQUACY_LABELS = { ADEQUATE: 'Đầy đủ', INADEQUATE: 'Không đầy đủ' } as const;
export const COLPO_JUNCTION_LABELS = { FULL: 'Thấy hết', PARTIAL: 'Một phần', NONE: 'Không thấy' } as const;
export const COLPO_ZONE_LABELS = { TYPE1: 'Loại 1', TYPE2: 'Loại 2', TYPE3: 'Loại 3' } as const;
export const UTERUS_POSITIONS = ['Ngả trước', 'Trung gian', 'Ngả sau'] as const;
export const IMPLANT_SITES = ['Mặt trong cánh tay trái', 'Mặt trong cánh tay phải'] as const;
export const PROCEDURE_ANESTHESIA = ['Không', 'Uống thuốc giảm đau', 'Gây tê tại chỗ', 'Gây tê cạnh cổ tử cung'] as const;

export const PROCEDURE_LIMITS = { text: 2000, shortText: 200, reason: 500, marks: 10, samples: 20, documents: 10, observations: 40 } as const;
/** Khám lại sau đặt vòng (3 đến 6 tuần) và làm lại HPV sau điều trị. */
export const IUD_REVIEW_DAYS = 28;
export const TREATMENT_HPV_MONTHS = 12;

const L = PROCEDURE_LIMITS;
const day = z.string().date('Ngày không hợp lệ.');
const instant = z.string().datetime({ offset: true, message: 'Ngày giờ không hợp lệ.' });
const text = (max: number = L.text) => z.string().trim().max(max);
const samples = z.number().int().min(1, 'Nhập số mẫu.').max(L.samples, 'Số mẫu không hợp lệ.').nullable();
const labelKeys = <K extends string>(labels: Record<K, string>) => z.enum(Object.keys(labels) as [K, ...K[]]);

export const procedureDeviceSchema = z.object({
  action: z.enum(DEVICE_ACTIONS).nullable(),
  typeCode: text(50),
  supply: contraceptiveSupplySchema,
  expiresOn: day.nullable(),
  /** Lý do tháo, chỉ khi chỉ tháo. */
  removeReason: text(L.reason),
  /** Vòng. */
  uterusPosition: text(L.shortText),
  cavityMm: z.number().int().min(20, 'Từ 2 đến 20 cm.').max(200, 'Từ 2 đến 20 cm.').nullable(),
  stringMm: z.number().int().min(0).max(100, 'Tối đa 10 cm.').nullable(),
  /** Que. */
  site: text(L.shortText),
  palpable: z.boolean(),
});
export type ProcedureDevice = z.infer<typeof procedureDeviceSchema>;

/** Vị trí đánh dấu trên hình cổ tử cung, cùng hệ toạ độ với hình CERVIX ở phiếu khám phụ khoa. */
export const colposcopyMarkSchema = z.object({ x: z.number().int().min(0).max(240), y: z.number().int().min(0).max(240) });
export const procedureColposcopySchema = z.object({
  adequacy: labelKeys(COLPO_ADEQUACY_LABELS).nullable(),
  junction: labelKeys(COLPO_JUNCTION_LABELS).nullable(),
  zone: labelKeys(COLPO_ZONE_LABELS).nullable(),
  impression: z.enum(SCREENING_OUTCOMES.COLPOSCOPY).nullable(),
  marks: z.array(colposcopyMarkSchema).max(L.marks),
  biopsy: z.boolean(),
  biopsyCount: samples,
  biopsySites: text(L.shortText),
  curettage: z.boolean(),
});
export type ProcedureColposcopy = z.infer<typeof procedureColposcopySchema>;

export const procedureInputSchema = z.object({
  consent: z.object({ signed: z.boolean(), signedAt: instant.nullable(), documentIds: z.array(z.string().uuid()).max(L.documents) }),
  startedAt: instant.nullable(),
  endedAt: instant.nullable(),
  doctorId: z.string().uuid().nullable(),
  /** Lý do vẫn làm khi đang mang thai hoặc viêm cấp. */
  overrideReason: text(L.reason),
  indication: text(L.shortText),
  anesthesia: text(L.shortText),
  /** Mô tả (soi), diễn biến (điều trị, khác), ghi chú (que). */
  description: text(),
  complication: z.enum(PROCEDURE_COMPLICATIONS).nullable(),
  complicationNote: text(L.reason),
  followUpOn: day.nullable(),
  /** Gửi mẫu giải phẫu bệnh, ở điều trị và thủ thuật khác. */
  specimen: z.object({ sent: z.boolean(), count: samples }),
  device: procedureDeviceSchema.nullable(),
  colposcopy: procedureColposcopySchema.nullable(),
  treatment: z.object({ method: z.enum(SCREENING_OUTCOMES.TREATMENT).nullable(), hpvOn: day.nullable() }).nullable(),
});
export type ProcedureInput = z.infer<typeof procedureInputSchema>;

/** Phiếu trống của một mẫu; dùng khi mở lần đầu. */
export function emptyProcedureInput(form: ProcedureForm): ProcedureInput {
  return {
    consent: { signed: false, signedAt: null, documentIds: [] },
    startedAt: null,
    endedAt: null,
    doctorId: null,
    overrideReason: '',
    indication: '',
    anesthesia: '',
    description: '',
    complication: null,
    complicationNote: '',
    followUpOn: null,
    specimen: { sent: false, count: null },
    device:
      form === 'IUD' || form === 'IMPLANT'
        ? { action: null, typeCode: '', supply: { drugId: null, drugName: '', lotNumber: '', lotExpiresOn: null }, expiresOn: null, removeReason: '', uterusPosition: '', cavityMm: null, stringMm: null, site: '', palpable: false }
        : null,
    colposcopy: form === 'COLPOSCOPY' ? { adequacy: null, junction: null, zone: null, impression: null, marks: [], biopsy: false, biopsyCount: null, biopsySites: '', curettage: false } : null,
    treatment: form === 'CERVICAL_TREATMENT' ? { method: null, hpvOn: null } : null,
  };
}

export type ProcedureField =
  | 'signedAt' | 'startedAt' | 'endedAt' | 'doctorId' | 'overrideReason' | 'description' | 'complication' | 'complicationNote' | 'specimenCount'
  | 'action' | 'typeCode' | 'expiresOn' | 'removeReason' | 'site' | 'adequacy' | 'impression' | 'biopsyCount' | 'method' | 'followUpOn' | 'hpvOn';
export interface ProcedureCheckContext {
  now: string;
  /** Ngày làm theo giờ Việt Nam. */
  performedOn: string | null;
  pregnant: boolean;
  inflamed: boolean;
}

/** Đang mang thai thì chặn đặt vòng, cấy que; chỉ tháo vẫn làm được nếu ghi lý do. */
export function isDeviceBlockedByPregnancy(input: Pick<ProcedureInput, 'device'>, pregnant: boolean): boolean {
  return pregnant && input.device !== null && input.device.action !== 'REMOVE';
}
/** Viêm âm đạo, cổ tử cung cấp chỉ ảnh hưởng thủ thuật qua đường âm đạo. */
export function procedureNeedsOverride(form: ProcedureForm, ctx: Pick<ProcedureCheckContext, 'pregnant' | 'inflamed'>): boolean {
  return ctx.pregnant || (ctx.inflamed && form !== 'IMPLANT');
}

/** Các ô còn thiếu hoặc sai để ký được; rỗng = ký được. Lưu nháp thì không xét. */
export function procedureIssues(form: ProcedureForm, v: ProcedureInput, ctx: ProcedureCheckContext): Partial<Record<ProcedureField, string>> {
  const out: Partial<Record<ProcedureField, string>> = {};
  const now = Date.parse(ctx.now);
  const at = (iso: string | null) => (iso === null ? NaN : Date.parse(iso));
  if (v.consent.signed && v.consent.signedAt === null) out.signedAt = 'Nhập ngày giờ ký.';
  else if (v.consent.signed && at(v.consent.signedAt) > now) out.signedAt = 'Không được sau bây giờ.';
  if (v.startedAt === null) out.startedAt = 'Nhập giờ bắt đầu.';
  else if (at(v.startedAt) > now) out.startedAt = 'Không được sau bây giờ.';
  if (v.endedAt === null) out.endedAt = 'Nhập giờ kết thúc.';
  else if (at(v.endedAt) > now) out.endedAt = 'Không được sau bây giờ.';
  else if (at(v.endedAt) < at(v.startedAt)) out.endedAt = 'Phải sau giờ bắt đầu.';
  if (v.doctorId === null) out.doctorId = 'Chọn bác sĩ thực hiện.';
  if (procedureNeedsOverride(form, ctx) && v.overrideReason === '') out.overrideReason = 'Ghi lý do vẫn làm.';
  if (v.complication === null) out.complication = 'Chọn tai biến.';
  else if (!(v.complication in complicationLabels(form))) out.complication = 'Tai biến không hợp với thủ thuật.';
  else if (v.complication === 'OTHER' && v.complicationNote === '') out.complicationNote = 'Ghi rõ tai biến.';
  if (v.specimen.sent && v.specimen.count === null) out.specimenCount = 'Nhập số mẫu.';
  if (form === 'OTHER' && v.description === '') out.description = 'Ghi diễn biến.';
  if (v.followUpOn !== null && ctx.performedOn !== null && v.followUpOn <= ctx.performedOn) out.followUpOn = 'Phải sau ngày làm.';
  if (v.device) {
    const d = v.device;
    if (d.action === null) out.action = 'Chọn việc làm.';
    else if (d.action === 'REMOVE') {
      if (d.removeReason === '') out.removeReason = 'Ghi lý do tháo.';
    } else {
      if (d.typeCode === '') out.typeCode = 'Chọn loại.';
      if (d.expiresOn === null) out.expiresOn = 'Nhập hạn thay.';
      else if (ctx.performedOn !== null && d.expiresOn <= ctx.performedOn) out.expiresOn = 'Phải sau ngày làm.';
      if (form === 'IMPLANT' && d.site === '') out.site = 'Chọn vị trí cấy.';
    }
  }
  if (v.colposcopy) {
    if (v.colposcopy.adequacy === null) out.adequacy = 'Chọn mức quan sát.';
    if (v.colposcopy.impression === null) out.impression = 'Chọn nhận định.';
    if (v.colposcopy.biopsy && v.colposcopy.biopsyCount === null) out.biopsyCount = 'Nhập số mẫu.';
  }
  if (v.treatment) {
    if (v.treatment.method === null) out.method = 'Chọn phương pháp.';
    if (v.treatment.hpvOn !== null && ctx.performedOn !== null && v.treatment.hpvOn <= ctx.performedOn) out.hpvOn = 'Phải sau ngày làm.';
  }
  return out;
}

const version = z.number().int().min(1);
export const saveProcedureRequestSchema = z.object({ version: version.optional(), data: procedureInputSchema });
export type SaveProcedureRequest = z.infer<typeof saveProcedureRequestSchema>;
export const amendProcedureRequestSchema = z.object({ version, amendmentReason: z.string().trim().min(1, 'Nhập lý do.').max(L.reason), data: procedureInputSchema });
export type AmendProcedureRequest = z.infer<typeof amendProcedureRequestSchema>;

export const procedureObservationInputSchema = z.object({
  observedAt: instant,
  pulse: z.number().int().min(20).max(250).nullable(),
  bpSystolic: z.number().int().min(40).max(300).nullable(),
  bpDiastolic: z.number().int().min(20).max(200).nullable(),
  bleeding: z.enum(OBSERVED_BLEEDINGS),
});
export type ProcedureObservationInput = z.infer<typeof procedureObservationInputSchema>;
export const procedureObservationSchema = procedureObservationInputSchema.extend({ id: z.string(), byName: z.string() });
export type ProcedureObservation = z.infer<typeof procedureObservationSchema>;

/** WAITING: chưa ghi; UNPAID: chưa thu tiền nên chưa làm được. */
export const PROCEDURE_STATUSES = ['UNPAID', 'WAITING', 'DRAFT', 'SIGNED'] as const;
export const procedureStatusSchema = z.enum(PROCEDURE_STATUSES);
export type ProcedureStatus = z.infer<typeof procedureStatusSchema>;

export const procedureViewSchema = z.object({
  itemId: z.string(),
  encounterId: z.string(),
  patientId: z.string(),
  patientName: z.string(),
  patientCode: z.string(),
  ageYears: z.number().int(),
  orderNo: z.string(),
  serviceName: z.string(),
  form: procedureFormSchema,
  riskText: z.string(),
  adviceText: z.string(),
  /** Chẩn đoán của lượt khám, in trên phiếu. */
  diagnosis: z.string(),
  status: procedureStatusSchema,
  /** Người đang xem ghi, ký hoặc đính chính được lúc này. */
  canEdit: z.boolean(),
  canObserve: z.boolean(),
  pregnancy: z.object({ careEpisodeId: z.string(), gestationalDays: z.number().int().nullable() }).nullable(),
  /** Căn cứ thấy viêm cấp, ví dụ "Phiếu khám phụ khoa"; `null` = không thấy. */
  inflammationSource: z.string().nullable(),
  currentUse: contraceptiveUseSchema.nullable(),
  record: z
    .object({
      version: z.number().int(),
      data: procedureInputSchema,
      doctorName: z.string(),
      /** Tên loại vòng, que lúc ký. */
      typeName: z.string(),
      signedAt: z.string().nullable(),
      signedByName: z.string(),
      amendmentReason: z.string(),
      documents: z.array(gynCareDocumentSchema),
    })
    .nullable(),
  observations: z.array(procedureObservationSchema),
  types: z.array(contraceptiveTypeSchema),
  doctors: z.array(gynStaffSchema),
});
export type ProcedureView = z.infer<typeof procedureViewSchema>;
