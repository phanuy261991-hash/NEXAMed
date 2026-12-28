import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type EncounterGynecologicalExam } from '@prisma/client';
import {
  ClinicalRecordAlreadySignedError,
  ConcurrentModificationError,
  EncounterNotInConsultationError,
  GynecologicalExamNotApplicableError,
  ObgynInvalidError,
  SIGNATURE_PORT,
  type SignaturePort,
} from '@nexamed/core';
import {
  gynecologicalExamContentSchema,
  isEmptyExam,
  specialtyCapabilities,
  type AmendGynecologicalExamRequest,
  type DataScope,
  type GynecologicalExamContent,
  type GynecologicalExamResponse,
  type SaveGynecologicalExamRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { PatientRepository } from '../patient/patient.repository';
import { EncounterRepository } from './encounter.repository';
import { GynecologicalExamRepository } from './gynecological-exam.repository';

interface Actor {
  tenantId: string;
  branchId: string;
  userId: string;
  dataScope: DataScope;
  meta: RequestMeta;
}

/**
 * Phiếu khám phụ khoa của lượt khám (gói Sản phụ khoa S1, docs/DECISIONS.md #360). Theo chi nhánh của lượt: ghi chỉ ở chi nhánh của lượt; xem ở chi nhánh khác chỉ khi lượt đã
 * hoàn tất (cùng quy tắc xem lâm sàng liên chi nhánh, #231). Đang khám thì sửa trực tiếp, đã hoàn tất thì đính chính kèm lý do.
 */
@Injectable()
export class GynecologicalExamService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: GynecologicalExamRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly patientRepository: PatientRepository,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
  ) {}

  get(actor: Omit<Actor, 'meta'>, encounterId: string): Promise<GynecologicalExamResponse> {
    const { tenantId, branchId, userId, dataScope } = actor;
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, tenantId, encounterId);
      if (!encounter || (dataScope === 'personal' && encounter.doctorId !== userId) || (encounter.branchId !== branchId && encounter.status !== 'COMPLETED')) throw new NotFoundException();
      return this.buildResponse(tx, tenantId, encounter);
    });
  }

  save(actor: Actor, encounterId: string, dto: SaveGynecologicalExamRequest): Promise<GynecologicalExamResponse> {
    const { version, ...content } = dto;
    return this.write(actor, encounterId, content, 'gynecological_exam.saved', {}, async (tx, status) => {
      if (status === 'COMPLETED') throw new ClinicalRecordAlreadySignedError();
      if (status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
      return this.repository.upsert(tx, actor.tenantId, encounterId, content, version, actor.userId);
    });
  }

  async amend(actor: Actor, encounterId: string, dto: AmendGynecologicalExamRequest): Promise<GynecologicalExamResponse> {
    const { version, amendmentReason, ...content } = dto;
    const signature = await this.signaturePort.sign(actor.tenantId, actor.userId, { entityType: 'gynecological_exam', entityId: encounterId });
    return this.write(actor, encounterId, content, 'gynecological_exam.amended', { amendmentReason }, async (tx, status) => {
      if (status !== 'COMPLETED') throw new NotFoundException();
      return this.repository.amend(tx, actor.tenantId, encounterId, content, version, actor.userId, { signedAt: signature.signedAt, signedBy: signature.signedBy }, amendmentReason);
    });
  }

  private async write(
    actor: Actor,
    encounterId: string,
    content: GynecologicalExamContent,
    action: string,
    detail: Prisma.InputJsonObject,
    persist: (tx: Prisma.TransactionClient, status: string) => Promise<boolean>,
  ): Promise<GynecologicalExamResponse> {
    const { tenantId, branchId, userId, dataScope, meta } = actor;
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const encounter = await this.encounterRepository.findById(tx, tenantId, branchId, encounterId);
        if (!encounter || (dataScope === 'personal' && encounter.doctorId !== userId)) throw new NotFoundException();
        if (!(await this.isApplicable(tx, tenantId, encounter))) throw new GynecologicalExamNotApplicableError();
        if (isEmptyExam(content)) throw new ObgynInvalidError('Nhập ít nhất một kết quả khám.');
        if (!(await persist(tx, encounter.status))) throw new ConcurrentModificationError();
        const response = await this.buildResponse(tx, tenantId, encounter);
        // Nhật ký không ghi kết quả khám; bản cũ vẫn nằm nguyên trong bảng khi đính chính.
        await writeAuditLog(tx, tenantId, { actorId: userId, action, entityType: 'encounter', entityId: encounterId, afterJson: { examId: response.item?.id ?? null, ...detail }, ip: meta.ip, userAgent: meta.userAgent });
        return response;
      });
    } catch (err) {
      // Hai người cùng tạo phiếu: chỉ mục duy nhất chặn người sau.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
  }

  private async isApplicable(tx: Prisma.TransactionClient, tenantId: string, encounter: { specialty: string; patientId: string }): Promise<boolean> {
    if (!specialtyCapabilities([encounter.specialty]).obgynRecords) return false;
    return (await this.patientRepository.findById(tx, tenantId, encounter.patientId))?.gender === 'female';
  }

  private async buildResponse(tx: Prisma.TransactionClient, tenantId: string, encounter: { id: string; specialty: string; patientId: string }): Promise<GynecologicalExamResponse> {
    const row = await this.repository.findActive(tx, tenantId, encounter.id);
    return {
      item: row ? { id: row.id, ...readExamContent(row), signedAt: row.signedAt?.toISOString() ?? null, amendmentReason: row.amendmentReason, version: row.version } : null,
      applicable: await this.isApplicable(tx, tenantId, encounter),
    };
  }
}

export function readExamContent(row: Pick<EncounterGynecologicalExam, 'content'>): GynecologicalExamContent {
  return gynecologicalExamContentSchema.parse(row.content);
}
