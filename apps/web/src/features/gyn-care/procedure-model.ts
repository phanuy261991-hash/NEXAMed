import type { DeviceAction, ProcedureCheckContext, ProcedureComplication, ProcedureField, ProcedureForm, ProcedureInput } from '@nexamed/shared';

/** Bản khai lại của `packages/shared/src/procedure-record.ts` (web chỉ import KIỂU); `obgyn-drift.spec.ts` giữ hai bản khớp. */

export const PROCEDURE_FORMS = ['IUD', 'IMPLANT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER'] as const;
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
export const DEVICE_ACTION_LABELS: Record<'IUD' | 'IMPLANT', Record<DeviceAction, string>> = {
  IUD: { NEW: 'Đặt mới', REPLACE: 'Tháo và đặt lại', REMOVE: 'Chỉ tháo' },
  IMPLANT: { NEW: 'Cấy mới', REPLACE: 'Tháo và cấy lại', REMOVE: 'Chỉ tháo' },
};
export const PROCEDURE_COMPLICATIONS = ['NONE', 'BLEEDING', 'PERFORATION', 'OTHER'] as const;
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

/** WAITING: chưa ghi; UNPAID: chưa thu tiền nên chưa làm được. */
export const PROCEDURE_STATUSES = ['UNPAID', 'WAITING', 'DRAFT', 'SIGNED'] as const;
