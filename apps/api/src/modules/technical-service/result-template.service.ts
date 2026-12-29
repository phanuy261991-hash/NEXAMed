import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ConcurrentModificationError, fetalSexFields, fetalSexMessage, SYSTEM_ACTOR_ID } from '@nexamed/core';
import { DEFAULT_ULTRASOUND_TEMPLATES, isObstetricKind, type UltrasoundKind } from '@nexamed/shared';
import type {
  CreateResultTemplateRequest,
  ListResultTemplatesQuery,
  ListResultTemplatesResponse,
  ResultTemplateItem,
  UpdateResultTemplateRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { ResultTemplateRepository, type ResultTemplateRow, type UpdateResultTemplateData } from './result-template.repository';
import { TechnicalServiceRepository } from './technical-service.repository';

function toItem(row: ResultTemplateRow): ResultTemplateItem {
  return {
    id: row.id,
    technicalServiceId: row.technicalServiceId,
    technicalServiceName: row.service?.name ?? null,
    measureKind: row.measureKind as UltrasoundKind | null,
    name: row.name,
    descriptionText: row.descriptionText,
    conclusionText: row.conclusionText,
    isDefault: row.isDefault,
    isActive: row.isActive,
    version: row.version,
  };
}

/**
 * "Mẫu kết quả" cận lâm sàng (Cận lâm sàng GĐ1, docs/DECISIONS.md #212) — lời Mô tả/Kết luận điền sẵn, DÙNG CHUNG
 * toàn phòng khám (đúng khuôn `PrescriptionTemplateService`). Mẫu KHÔNG chứa giá trị chỉ số xét nghiệm.
 */
@Injectable()
export class ResultTemplateService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: ResultTemplateRepository,
    private readonly serviceRepository: TechnicalServiceRepository,
  ) {}

  async list(tenantId: string, query: ListResultTemplatesQuery): Promise<ListResultTemplatesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (await this.repository.needsMeasureTemplates(tx, tenantId)) {
        const seeds = DEFAULT_ULTRASOUND_TEMPLATES.map(({ kind, ...t }) => ({ ...t, measureKind: kind, technicalServiceId: null, isDefault: false, isActive: true }));
        await this.repository.seedMeasureTemplates(tx, tenantId, SYSTEM_ACTOR_ID, seeds);
      }
      const rows = await this.repository.list(tx, tenantId, { technicalServiceId: query.technicalServiceId, includeInactive: query.includeInactive });
      return { items: rows.map(toItem) };
    });
  }

  /** Mẫu có ô số do quản trị phòng khám giữ (#363): cần quyền sửa danh mục dịch vụ kỹ thuật. Mẫu chỉ có chữ thì bác sĩ vẫn sửa được. */
  private async assertCanManageMeasures(tx: Prisma.TransactionClient, tenantId: string, actorId: string): Promise<void> {
    if (!('technical_service.update' in (await findAllPermissionsForUser(tx, tenantId, actorId)))) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Mẫu siêu âm có ô số chỉ quản trị phòng khám được sửa.' });
    }
  }

  private async assertUsable(tx: Prisma.TransactionClient, tenantId: string, t: { technicalServiceId: string | null; measureKind: UltrasoundKind | null; isDefault: boolean; descriptionText: string | null; conclusionText: string | null }): Promise<void> {
    if (t.technicalServiceId === null) {
      if (t.measureKind === null || t.isDefault) throw new BadRequestException('Chọn dịch vụ dùng mẫu.');
    } else {
      const service = await this.serviceRepository.findRowById(tx, tenantId, t.technicalServiceId);
      if (!service) throw new BadRequestException('Dịch vụ kỹ thuật không tồn tại.');
      if (t.measureKind !== null && (service.serviceKind === 'LAB' || service.resultType === 'INDICATORS')) throw new BadRequestException('Mẫu siêu âm chỉ gắn được với dịch vụ chẩn đoán hình ảnh có mô tả, kết luận.');
    }
    const fields = t.measureKind !== null && isObstetricKind(t.measureKind) ? fetalSexFields([{ label: 'Mô tả', text: t.descriptionText }, { label: 'Kết luận', text: t.conclusionText }]) : [];
    if (fields.length > 0) throw new BadRequestException(fetalSexMessage(fields));
  }

  async create(tenantId: string, actorId: string, dto: CreateResultTemplateRequest, meta: RequestMeta): Promise<ResultTemplateItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (dto.measureKind !== null) await this.assertCanManageMeasures(tx, tenantId, actorId);
      const text = { descriptionText: dto.descriptionText?.trim() ? dto.descriptionText : null, conclusionText: dto.conclusionText?.trim() ? dto.conclusionText : null };

      // Mẫu mặc định phải đang dùng — mẫu đã ẩn không tự điền vào phiếu.
      const isDefault = dto.isDefault && dto.isActive;
      await this.assertUsable(tx, tenantId, { technicalServiceId: dto.technicalServiceId, measureKind: dto.measureKind, isDefault, ...text });
      if (isDefault && dto.technicalServiceId) await this.repository.clearDefaultExcept(tx, tenantId, dto.technicalServiceId, null, actorId);

      const created = await this.repository.create(tx, tenantId, actorId, {
        technicalServiceId: dto.technicalServiceId,
        measureKind: dto.measureKind,
        name: dto.name,
        ...text,
        isDefault,
        isActive: dto.isActive,
      });
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'result_template.created',
        entityType: 'result_template',
        entityId: created.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toItem(created);
    });
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateResultTemplateRequest, meta: RequestMeta): Promise<ResultTemplateItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.repository.findById(tx, tenantId, id);
      if (!existing) throw new NotFoundException();
      if (existing.measureKind !== null || dto.measureKind) await this.assertCanManageMeasures(tx, tenantId, actorId);

      const nextActive = dto.isActive ?? existing.isActive;
      // Ẩn mẫu thì tự bỏ cờ mặc định; đặt mặc định thì bỏ cờ của mọi mẫu khác cùng dịch vụ.
      let nextDefault = dto.isDefault ?? existing.isDefault;
      if (!nextActive) nextDefault = false;

      const data: UpdateResultTemplateData = { isDefault: nextDefault };
      if (dto.name !== undefined) data.name = dto.name;
      if (dto.descriptionText !== undefined) data.descriptionText = dto.descriptionText?.trim() ? dto.descriptionText : null;
      if (dto.conclusionText !== undefined) data.conclusionText = dto.conclusionText?.trim() ? dto.conclusionText : null;
      if (dto.technicalServiceId !== undefined) data.technicalServiceId = dto.technicalServiceId;
      if (dto.measureKind !== undefined) data.measureKind = dto.measureKind;
      if (dto.isActive !== undefined) data.isActive = dto.isActive;

      const resultingDescription = data.descriptionText !== undefined ? data.descriptionText : existing.descriptionText;
      const resultingConclusion = data.conclusionText !== undefined ? data.conclusionText : existing.conclusionText;
      if (!resultingDescription && !resultingConclusion) {
        throw new BadRequestException('Mẫu phải có Mô tả hoặc Kết luận.');
      }

      const technicalServiceId = data.technicalServiceId ?? existing.technicalServiceId;
      const measureKind = data.measureKind === undefined ? (existing.measureKind as UltrasoundKind | null) : data.measureKind;
      await this.assertUsable(tx, tenantId, { technicalServiceId, measureKind, isDefault: nextDefault, descriptionText: resultingDescription, conclusionText: resultingConclusion });
      if (nextDefault && technicalServiceId && (!existing.isDefault || technicalServiceId !== existing.technicalServiceId)) {
        await this.repository.clearDefaultExcept(tx, tenantId, technicalServiceId, id, actorId);
      }
      const count = await this.repository.updateIfVersionMatches(tx, tenantId, id, dto.version, actorId, data);
      if (count === 0) throw new ConcurrentModificationError();

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'result_template.updated',
        entityType: 'result_template',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const updated = await this.repository.findById(tx, tenantId, id);
      if (!updated) throw new NotFoundException();
      return toItem(updated);
    });
  }
}
