import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ProcedureRecord } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  GynCareConflictError,
  ObgynInvalidError,
  ParaclinicalPaymentRequiredError,
  PatientAlreadyMergedError,
  SIGNATURE_PORT,
  getVietnamDateString,
  type ClinicConfigReaderPort,
  type SignaturePort,
  type SignatureResult,
} from '@nexamed/core';
import {
  IUD_REVIEW_DAYS,
  PROCEDURE_DEFAULT_TEXTS,
  PROCEDURE_LIMITS,
  TREATMENT_HPV_MONTHS,
  addMonths,
  calculateAgeYears,
  emptyProcedureInput,
  gestationalDaysOn,
  isDeviceBlockedByPregnancy,
  procedureInputSchema,
  procedureIssues,
  type AmendProcedureRequest,
  type GynProcedureSummary,
  type ProcedureForm,
  type ProcedureInput,
  type ProcedureObservationInput,
  type ProcedureStatus,
  type ProcedureView,
  type SaveProcedureRequest,
  RESTRICTED_INFO_NOTICE,
} from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { ClinicalOrderRepository, isOrderItemPaid, type ProcedureItemRow } from '../clinical-order/clinical-order.repository';
import { DiagnosisRepository } from '../encounter/diagnosis.repository';
import { RestrictedDiagnosisService } from '../restricted-diagnosis/restricted-diagnosis.service';
import { GynecologicalExamRepository } from '../encounter/gynecological-exam.repository';
import { CervicalScreeningRepository } from './cervical-screening.repository';
import { ContraceptiveRepository } from './contraceptive.repository';
import { CLOCK_SKEW_MS, addDays, dayOf, dayOrNull, toDate, toDay, type GynActor } from './gyn-care-actor';
import { GynSupportService } from './gyn-support.service';
import { ProcedureRecordRepository, type ProcedureContent } from './procedure-record.repository';

type Tx = Prisma.TransactionClient;
interface Context {
  item: ProcedureItemRow;
  record: ProcedureRecord | null;
  form: ProcedureForm;
  status: ProcedureStatus;
}

const contentOf = (r: ProcedureRecord): ProcedureContent => r.content as unknown as ProcedureContent;
/** Viêm âm đạo, cổ tử cung cấp theo ICD-10; tiền tố vì có mã chi tiết hơn. */
const INFLAMMATION_CODES = ['N76.0', 'B37.3', 'N77.1', 'N72'];

/** Bỏ phần không thuộc lựa chọn hiện tại (ví dụ chọn loại vòng rồi đổi sang chỉ tháo) để phiếu không lưu dữ liệu thừa. */
function normalize(form: ProcedureForm, data: ProcedureInput): ProcedureInput {
  const empty = emptyProcedureInput(form);
  for (const part of ['device', 'colposcopy', 'treatment'] as const) {
    if ((empty[part] === null) !== (data[part] === null)) throw new ObgynInvalidError('Nội dung phiếu không đúng mẫu của thủ thuật. Tải lại phiếu.');
  }
  const { device, colposcopy } = data;
  return {
    ...data,
    consent: data.consent.signed ? data.consent : { ...data.consent, signedAt: null },
    complicationNote: data.complication === 'NONE' ? '' : data.complicationNote,
    specimen: data.specimen.sent ? data.specimen : empty.specimen,
    device: device && (device.action === 'REMOVE' ? { ...empty.device!, action: 'REMOVE', removeReason: device.removeReason } : { ...device, removeReason: '' }),
    colposcopy: colposcopy && (colposcopy.biopsy ? colposcopy : { ...colposcopy, biopsyCount: null, biopsySites: '' }),
  };
}

/**
 * Phiếu thủ thuật (gói Sản phụ khoa S7, docs/DECISIONS.md #368). Theo CHI NHÁNH của lượt khám khi ghi, xem được ở mọi chi nhánh vì đi theo người bệnh. Ký thì trong cùng transaction dòng
 * chỉ định xong, lần soi hoặc điều trị vào dòng thời gian tầm soát, vòng hoặc que vào biện pháp tránh thai. Chữ ký và cấu hình đọc trước transaction.
 */
@Injectable()
export class ProcedureRecordService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: ProcedureRecordRepository,
    private readonly orderRepository: ClinicalOrderRepository,
    private readonly screeningRepository: CervicalScreeningRepository,
    private readonly contraceptiveRepository: ContraceptiveRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly diagnosisRepository: DiagnosisRepository,
    private readonly examRepository: GynecologicalExamRepository,
    private readonly support: GynSupportService,
    private readonly restrictedDiagnosis: RestrictedDiagnosisService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
  ) {}

  allowBeforePayment(tenantId: string): Promise<boolean> {
    return this.clinicConfig.getParaclinicalBeforePaymentEnabled(tenantId);
  }

  // ---------------------------------------------------------------- đọc

  /** Thủ thuật của lượt khám đang mở, hoặc mọi thủ thuật đã ký của người bệnh. Gọi trong transaction của người gọi. */
  async listSummaries(tx: Tx, tenantId: string, patientId: string, encounterId: string | undefined, allowBeforePayment: boolean): Promise<GynProcedureSummary[]> {
    if (!encounterId) {
      return (await this.repository.listSignedForPatient(tx, tenantId, patientId)).map((r) => ({
        orderItemId: r.orderItemId,
        encounterId: r.encounterId,
        serviceName: r.orderItem.name,
        form: r.form as ProcedureForm,
        status: 'SIGNED',
        on: toDay(r.performedOn!),
      }));
    }
    const items = (await this.orderRepository.findProcedureItems(tx, tenantId, { encounterId })).filter((i) => i.order.encounter.patient.id === patientId);
    const records = new Map((await this.repository.listActive(tx, tenantId, items.map((i) => i.id))).map((r) => [r.orderItemId, r]));
    return items.map((item) => {
      const { form, status, record } = this.contextOf(item, records.get(item.id) ?? null, allowBeforePayment);
      return { orderItemId: item.id, encounterId, serviceName: item.name, form, status, on: dayOrNull(record?.performedOn ?? null) ?? getVietnamDateString(item.createdAt) };
    });
  }

  async get(actor: GynActor, itemId: string): Promise<ProcedureView> {
    const allowBeforePayment = await this.allowBeforePayment(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => this.build(tx, actor, await this.load(tx, actor.tenantId, itemId, allowBeforePayment)));
  }

  // ---------------------------------------------------------------- bác sĩ ghi

  save(actor: GynActor, itemId: string, dto: SaveProcedureRequest): Promise<ProcedureView> {
    return this.write(actor, itemId, 'procedure_record.saved', async (tx, ctx) => {
      this.assertUnsigned(ctx);
      await this.store(tx, actor, ctx, dto, null);
    });
  }

  async sign(actor: GynActor, itemId: string, dto: SaveProcedureRequest): Promise<ProcedureView> {
    const signature = await this.requestSignature(actor, itemId);
    return this.write(actor, itemId, 'procedure_record.signed', async (tx, ctx) => {
      this.assertUnsigned(ctx);
      const pregnant = (await this.pregnancyOf(tx, actor.tenantId, ctx)) !== null;
      if (isDeviceBlockedByPregnancy(dto.data, pregnant)) throw new GynCareConflictError('Đang có hồ sơ thai kỳ nên không đặt vòng, cấy que.');
      this.assertComplete(ctx.form, dto.data, { pregnant, inflamed: (await this.inflammationSource(tx, actor.tenantId, ctx)) !== null });
      const content = await this.store(tx, actor, ctx, dto, signature);
      if ((await this.orderRepository.completeProcedure(tx, actor.tenantId, itemId, actor.userId)) === 0) throw new ConcurrentModificationError();
      await this.applySigned(tx, actor, ctx, content, null);
    });
  }

  /** Đính chính sau khi ký. Việc đã làm (đặt, thay, tháo) giữ nguyên vì đã đổi biện pháp đang dùng. */
  async amend(actor: GynActor, itemId: string, dto: AmendProcedureRequest): Promise<ProcedureView> {
    const signature = await this.requestSignature(actor, itemId);
    return this.write(actor, itemId, 'procedure_record.amended', async (tx, ctx) => {
      if (!ctx.record?.signedAt) throw new GynCareConflictError('Phiếu chưa ký, sửa trực tiếp được.');
      const old = contentOf(ctx.record);
      if ((old.device?.action ?? null) !== (dto.data.device?.action ?? null)) throw new ObgynInvalidError('Việc đã làm không đính chính được.');
      // Có thai, viêm xét ở lúc làm; phiếu gốc từng phải ghi lý do thì bản đính chính vẫn phải có.
      this.assertComplete(ctx.form, dto.data, { pregnant: old.overrideReason !== '', inflamed: false });
      const content = await this.toContent(tx, actor, ctx, dto.data);
      const data = { ...this.recordKeys(ctx), content, performedOn: toDate(dayOf(content.startedAt!)), signedAt: signature.signedAt, signedBy: signature.signedBy, amendmentReason: dto.amendmentReason };
      if ((await this.repository.amend(tx, actor.tenantId, ctx.record.id, dto.version, actor.userId, data)) === null) throw new ConcurrentModificationError();
      await this.applySigned(tx, actor, ctx, content, old);
    });
  }

  // ---------------------------------------------------------------- điều dưỡng ghi

  addObservation(actor: GynActor, itemId: string, dto: ProcedureObservationInput): Promise<ProcedureView> {
    return this.write(actor, itemId, 'procedure_record.observed', async (tx, ctx) => {
      const startedAt = ctx.record && contentOf(ctx.record).startedAt;
      if (!startedAt) throw new GynCareConflictError('Phiếu chưa có giờ bắt đầu nên chưa có gì để theo dõi.');
      if (Date.parse(dto.observedAt) > Date.now() + CLOCK_SKEW_MS) throw new ObgynInvalidError('Giờ theo dõi không được sau bây giờ.');
      if (Date.parse(dto.observedAt) < Date.parse(startedAt)) throw new ObgynInvalidError('Giờ theo dõi phải sau giờ bắt đầu thủ thuật.');
      if ((await this.repository.listObservations(tx, actor.tenantId, itemId)).length >= PROCEDURE_LIMITS.observations) throw new ObgynInvalidError('Đã đủ số lần theo dõi.');
      await this.repository.addObservation(tx, actor.tenantId, itemId, actor.userId, dto);
    });
  }

  // ---------------------------------------------------------------- khung ghi

  /** Lượt khám của chi nhánh khác hoặc công ty khác là 404. Lượt đã hoàn tất vẫn ghi được vì thủ thuật thường làm sau khi bác sĩ khám xong. */
  private async write(actor: GynActor, itemId: string, action: string, apply: (tx: Tx, ctx: Context) => Promise<void>): Promise<ProcedureView> {
    const allowBeforePayment = await this.allowBeforePayment(actor.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
        const ctx = await this.load(tx, actor.tenantId, itemId, allowBeforePayment);
        const { encounter } = ctx.item.order;
        if (encounter.branchId !== actor.branchId) throw new NotFoundException();
        if (encounter.patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
        if (!this.isOpenForWriting(ctx)) throw new GynCareConflictError('Lượt khám chưa bắt đầu hoặc đã huỷ.');
        if (ctx.status === 'UNPAID') throw new ParaclinicalPaymentRequiredError();
        await apply(tx, ctx);
        const next = await this.load(tx, actor.tenantId, itemId, allowBeforePayment);
        await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'procedure_record', entityId: next.record!.id, afterJson: { orderItemId: itemId }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
        return this.build(tx, actor, next);
      });
    } catch (err) {
      // Hai người cùng mở phiếu mới: chỉ mục duy nhất chặn người sau.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
  }

  private async load(tx: Tx, tenantId: string, itemId: string, allowBeforePayment: boolean): Promise<Context> {
    const [item] = await this.orderRepository.findProcedureItems(tx, tenantId, { id: itemId });
    if (!item) throw new NotFoundException();
    const [record] = await this.repository.listActive(tx, tenantId, [itemId]);
    return this.contextOf(item, record ?? null, allowBeforePayment);
  }

  private contextOf(item: ProcedureItemRow, record: ProcedureRecord | null, allowBeforePayment: boolean): Context {
    const form = (record?.form ?? item.technicalService?.procedureForm ?? 'OTHER') as ProcedureForm;
    const status: ProcedureStatus = record?.signedAt ? 'SIGNED' : !allowBeforePayment && !isOrderItemPaid(item) ? 'UNPAID' : record ? 'DRAFT' : 'WAITING';
    return { item, record, form, status };
  }

  private isOpenForWriting = (ctx: Context): boolean => ['IN_CONSULTATION', 'COMPLETED'].includes(ctx.item.order.encounter.status);

  private assertUnsigned(ctx: Context): void {
    if (ctx.record?.signedAt) throw new GynCareConflictError('Phiếu đã ký, chỉ đính chính được.');
  }

  private assertComplete(form: ProcedureForm, data: ProcedureInput, ctx: { pregnant: boolean; inflamed: boolean }): void {
    const issues = Object.values(procedureIssues(form, normalize(form, data), { ...ctx, now: new Date(Date.now() + CLOCK_SKEW_MS).toISOString(), performedOn: data.startedAt && dayOf(data.startedAt) }));
    if (issues.length > 0) throw new ObgynInvalidError(`Chưa ký được. ${issues.join(' ')}`);
  }

  private recordKeys(ctx: Context) {
    const { encounter } = ctx.item.order;
    return { branchId: encounter.branchId, patientId: encounter.patient.id, encounterId: encounter.id, orderItemId: ctx.item.id, form: ctx.form };
  }

  private async store(tx: Tx, actor: GynActor, ctx: Context, dto: SaveProcedureRequest, signature: SignatureResult | null): Promise<ProcedureContent> {
    if ((ctx.record === null) !== (dto.version === undefined)) throw new ConcurrentModificationError();
    const content = await this.toContent(tx, actor, ctx, dto.data);
    const data = { content, performedOn: content.startedAt ? toDate(dayOf(content.startedAt)) : null, ...(signature ? { signedAt: signature.signedAt, signedBy: signature.signedBy } : {}) };
    if (!ctx.record) await this.repository.create(tx, actor.tenantId, actor.userId, { ...this.recordKeys(ctx), ...data });
    else if ((await this.repository.updateDraft(tx, actor.tenantId, ctx.record.id, dto.version!, actor.userId, data)) === 0) throw new ConcurrentModificationError();
    return content;
  }

  private async toContent(tx: Tx, actor: GynActor, ctx: Context, input: ProcedureInput): Promise<ProcedureContent> {
    const data = normalize(ctx.form, input);
    const old = ctx.record && contentOf(ctx.record);
    await this.support.assertDocuments(tx, actor.tenantId, ctx.item.order.encounter.patient.id, data.consent.documentIds);
    const doctorName = data.doctorId === null ? '' : old?.doctorId === data.doctorId ? old.doctorName : (await this.support.requireStaff(tx, actor, data.doctorId, 'DOCTOR')).name;
    let typeName = '';
    if (data.device?.typeCode) {
      const type = (await this.support.listTypes(tx, actor.tenantId)).find((t) => t.code === data.device!.typeCode);
      if (!type || type.group !== ctx.form || (!type.isActive && old?.device?.typeCode !== type.code)) throw new ObgynInvalidError('Loại vòng, que không còn dùng, chọn loại khác.');
      typeName = type.name;
      const supply = await this.support.resolveSupply(tx, actor.tenantId, data.device.supply, data.startedAt ? dayOf(data.startedAt) : getVietnamDateString());
      data.device = { ...data.device, supply: { ...data.device.supply, drugName: supply.drugName ?? '' } };
    }
    return { ...data, doctorName, typeName, ...(old && ctx.record!.signedAt ? { riskText: old.riskText, adviceText: old.adviceText } : this.serviceTexts(ctx)) };
  }

  private serviceTexts(ctx: Context): { riskText: string; adviceText: string } {
    const defaults = PROCEDURE_DEFAULT_TEXTS[ctx.form];
    return { riskText: ctx.item.technicalService?.riskText || defaults.risk, adviceText: ctx.item.technicalService?.adviceText || defaults.advice };
  }

  private requestSignature(actor: GynActor, itemId: string): Promise<SignatureResult> {
    return this.signaturePort.sign(actor.tenantId, actor.userId, { entityType: 'procedure_record', entityId: itemId });
  }

  // ---------------------------------------------------------------- sau khi ký

  /** `old`: nội dung trước đính chính; `null` = ký lần đầu. */
  private async applySigned(tx: Tx, actor: GynActor, ctx: Context, content: ProcedureContent, old: ProcedureContent | null): Promise<void> {
    const { tenantId, userId } = actor;
    const keys: Omit<ReturnType<ProcedureRecordService['recordKeys']>, 'form'> & { form?: unknown } = { ...this.recordKeys(ctx) };
    delete keys.form;
    const performedOn = dayOf(content.startedAt!);
    if (content.colposcopy) {
      const { impression, biopsy, curettage } = content.colposcopy;
      await this.screeningRepository.syncFromOrderItem(tx, tenantId, userId, { ...keys, source: 'PROCEDURE', performedOn, result: { method: 'COLPOSCOPY', outcome: impression!, hpvTypes: [] }, awaitingHistology: biopsy || curettage });
    }
    if (content.treatment) {
      const dueOn = content.treatment.hpvOn ?? addMonths(performedOn, TREATMENT_HPV_MONTHS);
      const keepNext = old !== null && old.treatment?.hpvOn === content.treatment.hpvOn;
      await this.screeningRepository.syncFromOrderItem(tx, tenantId, userId, {
        ...keys,
        source: 'PROCEDURE',
        performedOn,
        result: { method: 'TREATMENT', outcome: content.treatment.method!, hpvTypes: [] },
        awaitingHistology: false,
        ...(keepNext && old.treatment?.method === content.treatment.method ? {} : { next: { action: 'HPV', dueOn } }),
      });
    }
    if (content.device) await this.applyDevice(tx, actor, ctx, content, performedOn, old !== null);
  }

  private async applyDevice(tx: Tx, actor: GynActor, ctx: Context, content: ProcedureContent, performedOn: string, amending: boolean): Promise<void> {
    const { tenantId, userId } = actor;
    const { form, ...keys } = this.recordKeys(ctx);
    const device = content.device!;
    const group = form as 'IUD' | 'IMPLANT';
    const removing = device.action === 'REMOVE';
    const reason = removing ? device.removeReason : `Thay bằng ${content.typeName}`;
    if (amending) {
      const closed = (await this.contraceptiveRepository.listUses(tx, tenantId, keys.patientId)).filter((u) => u.endedById === keys.orderItemId);
      if (closed.some((u) => toDay(u.startedOn) > performedOn)) throw new ObgynInvalidError('Ngày làm không được trước ngày bắt đầu của biện pháp vừa tháo.');
      await this.contraceptiveRepository.relinkClosed(tx, tenantId, keys.orderItemId, userId, { endedOn: toDate(performedOn), endReason: reason, endedById: keys.orderItemId });
    } else await this.contraceptiveRepository.closeOpen(tx, tenantId, keys.patientId, userId, { on: performedOn, reason, endedById: keys.orderItemId, ...(removing ? { group } : {}) });
    if (removing) return;
    const type = (await this.support.listTypes(tx, tenantId)).find((t) => t.code === device.typeCode)!;
    const data = {
      typeCode: device.typeCode,
      typeName: content.typeName,
      methodGroup: group,
      lateDays: type.lateDays,
      startedOn: toDate(performedOn),
      expiresOn: toDate(device.expiresOn!),
      reviewOn: content.followUpOn ? toDate(content.followUpOn) : group === 'IUD' ? toDate(addDays(performedOn, IUD_REVIEW_DAYS)) : null,
      drugId: device.supply.drugId,
      drugName: device.supply.drugName || null,
      lotNumber: device.supply.lotNumber || null,
      lotExpiresOn: device.supply.lotExpiresOn ? toDate(device.supply.lotExpiresOn) : null,
      site: device.site || null,
      performerId: content.doctorId,
    };
    const use = amending ? await this.contraceptiveRepository.findUse(tx, tenantId, { orderItemId: keys.orderItemId }) : null;
    if (!use) {
      await this.contraceptiveRepository.createUse(tx, tenantId, userId, { ...keys, ...data });
      return;
    }
    if (use.endedOn && toDay(use.endedOn) < performedOn) throw new ObgynInvalidError('Ngày làm không được sau ngày biện pháp này đã ngừng.');
    await this.contraceptiveRepository.updateUse(tx, tenantId, use.id, use.version, userId, data);
  }

  // ---------------------------------------------------------------- dựng phản hồi

  private async pregnancyOf(tx: Tx, tenantId: string, ctx: Context): Promise<ProcedureView['pregnancy']> {
    const patientId = ctx.item.order.encounter.patient.id;
    const open = await this.careEpisodeRepository.findOpen(tx, tenantId, patientId, 'PREGNANCY');
    if (!open) return null;
    const [episode] = await this.careEpisodeRepository.listOpenPregnancies(tx, tenantId, [patientId]);
    return { careEpisodeId: open.id, gestationalDays: episode?.dueDate ? gestationalDaysOn(toDay(episode.dueDate), getVietnamDateString()) : null };
  }

  private async inflammationSource(tx: Tx, tenantId: string, ctx: Context): Promise<string | null> {
    const encounterId = ctx.item.order.encounter.id;
    const diagnosis = (await this.diagnosisRepository.listForEncounter(tx, tenantId, encounterId)).find((d) => INFLAMMATION_CODES.some((c) => d.icd10Code.startsWith(c)));
    if (diagnosis) return `Chẩn đoán ${diagnosis.icd10Code}`;
    const exam = await this.examRepository.findActive(tx, tenantId, encounterId);
    const findings = (exam?.content as { findings?: Record<string, { status: string | null; note: string }> } | undefined)?.findings;
    const inflamed = ['vagina', 'cervix'].some((organ) => findings?.[organ]?.status === 'ABNORMAL' && /viêm/iu.test(findings[organ].note.normalize('NFC')));
    return inflamed ? 'Phiếu khám phụ khoa' : null;
  }

  private async build(tx: Tx, actor: GynActor, ctx: Context): Promise<ProcedureView> {
    const { tenantId } = actor;
    const { item, record, form, status } = ctx;
    const { encounter } = item.order;
    const { patient } = encounter;
    const permissions = await findAllPermissionsForUser(tx, tenantId, actor.userId);
    const writable = encounter.branchId === actor.branchId && patient.mergedIntoId === null && this.isOpenForWriting(ctx) && status !== 'UNPAID';
    const canEdit = writable && 'procedure_record.update' in permissions;
    const observations = await this.repository.listObservations(tx, tenantId, item.id);
    const names = await this.support.names(tx, tenantId, [record?.signedBy ?? null, ...observations.map((o) => o.createdBy)]);
    const content = record && contentOf(record);
    const diagnoses = await this.diagnosisRepository.listForEncounter(tx, tenantId, encounter.id);
    const hides = await this.restrictedDiagnosis.hidesFor(tx, actor, diagnoses.map((d) => ({ patientId: patient.id, code: d.icd10Code })));
    return {
      itemId: item.id,
      encounterId: encounter.id,
      patientId: patient.id,
      patientName: patient.fullName,
      patientCode: patient.patientCode,
      ageYears: calculateAgeYears(toDay(patient.dob)),
      orderNo: item.order.orderNo,
      serviceName: item.name,
      form,
      ...(content && record.signedAt ? { riskText: content.riskText, adviceText: content.adviceText } : this.serviceTexts(ctx)),
      diagnosis: [...new Set(diagnoses.map((d) => (hides(patient.id, d.icd10Code) ? RESTRICTED_INFO_NOTICE : `${d.icd10.nameVi} (${d.icd10Code})`)))].join('; '),
      status,
      canEdit,
      canObserve: writable && 'gyn_care.support' in permissions,
      pregnancy: await this.pregnancyOf(tx, tenantId, ctx),
      inflammationSource: await this.inflammationSource(tx, tenantId, ctx),
      currentUse: await this.support.currentUse(tx, tenantId, patient.id),
      record: content && {
        version: record.version,
        data: procedureInputSchema.parse(content),
        doctorName: content.doctorName,
        typeName: content.typeName,
        signedAt: record.signedAt?.toISOString() ?? null,
        signedByName: names.get(record.signedBy ?? '') ?? '',
        amendmentReason: record.amendmentReason ?? '',
        documents: await this.support.documents(tx, tenantId, patient.id, content.consent.documentIds),
      },
      observations: observations.map((o) => ({
        id: o.id,
        observedAt: o.observedAt.toISOString(),
        pulse: o.pulse,
        bpSystolic: o.bpSystolic,
        bpDiastolic: o.bpDiastolic,
        bleeding: o.bleeding as ProcedureView['observations'][number]['bleeding'],
        byName: names.get(o.createdBy) ?? '',
      })),
      types: await this.support.listTypes(tx, tenantId),
      doctors: canEdit ? (await this.support.listStaff(tx, actor)).filter((s) => s.doctor) : [],
    };
  }
}
