import { Injectable, NotFoundException } from '@nestjs/common';
import type { DrugInteraction, Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  DrugInteractionByTierReadOnlyError,
  DrugInteractionNotByTierError,
  DrugInteractionUnknownGroupError,
} from '@nexamed/core';
import type {
  CreateDrugInteractionRequest,
  DisableDrugInteractionRequest,
  DrugInteractionItem,
  ListDrugInteractionsResponse,
  UpdateDrugInteractionRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { DrugInteractionRepository, type DrugInteractionWriteData } from './drug-interaction.repository';

const CLINIC_DELETE_REASON = 'Phòng khám xoá cặp tương tác';

function toItem(row: DrugInteraction): DrugInteractionItem {
  return {
    id: row.id,
    tier: row.tier as DrugInteractionItem['tier'],
    sourceRef: row.sourceRef,
    sourceVersion: row.sourceVersion,
    a: { label: row.sideALabel, names: row.sideANames, groupCodes: row.sideAGroupCodes },
    b: { label: row.sideBLabel, names: row.sideBNames, groupCodes: row.sideBGroupCodes },
    severity: row.severity as DrugInteractionItem['severity'],
    conditional: row.conditional,
    mechanism: row.mechanism,
    consequence: row.consequence,
    management: row.management,
    isActive: row.isActive,
    disabledReason: row.disabledReason,
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    version: row.version,
  };
}

/** Tóm tắt nội dung cặp để ghi nhật ký (không chứa dữ liệu bệnh nhân). */
function snapshot(row: DrugInteraction): Prisma.InputJsonValue {
  return {
    tier: row.tier,
    sideA: row.sideALabel,
    sideB: row.sideBLabel,
    severity: row.severity,
    isActive: row.isActive,
  };
}

/**
 * Tương tác thuốc hai tầng (docs/DECISIONS.md #338). Dữ liệu CHUNG cả công ty. Mỗi thao tác ghi = MỘT transaction, khoá lạc quan bằng `version`,
 * ghi nhật ký cùng transaction. Tầng Bộ Y tế chỉ tạm tắt/bật lại (kèm lý do); tầng phòng khám thêm/sửa/xoá mềm tự do.
 */
@Injectable()
export class DrugInteractionService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: DrugInteractionRepository,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  list(tenantId: string): Promise<ListDrugInteractionsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ items: (await this.repository.list(tx, tenantId)).map(toItem) }));
  }

  async create(tenantId: string, actorId: string, dto: CreateDrugInteractionRequest, meta: RequestMeta): Promise<DrugInteractionItem> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.createInTx(tx, tenantId, actorId, dto, meta));
  }

  /** Thêm một cặp phòng khám trong transaction của người gọi — dùng chung với nhập Excel (cùng kiểm nhóm dị ứng chéo và cùng nhật ký `drug_interaction.created`). */
  async createInTx(tx: Prisma.TransactionClient, tenantId: string, actorId: string, dto: CreateDrugInteractionRequest, meta: RequestMeta): Promise<DrugInteractionItem> {
    await this.assertGroupsExist(tx, tenantId, [...dto.a.groupCodes, ...dto.b.groupCodes]);
    const created = await this.repository.createClinic(tx, tenantId, actorId, this.toWriteData(dto));
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'drug_interaction.created',
      entityType: 'drug_interaction',
      entityId: created.id,
      afterJson: snapshot(created),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return toItem(created);
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateDrugInteractionRequest, meta: RequestMeta): Promise<DrugInteractionItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      await this.assertGroupsExist(tx, tenantId, [...dto.a.groupCodes, ...dto.b.groupCodes]);
      const count = await this.repository.updateClinic(tx, tenantId, id, dto.version, actorId, this.toWriteData(dto));
      if (count === 0) throw new ConcurrentModificationError();
      const updated = await this.reload(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug_interaction.updated',
        entityType: 'drug_interaction',
        entityId: id,
        beforeJson: snapshot(existing),
        afterJson: snapshot(updated),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toItem(updated);
    });
  }

  async remove(tenantId: string, actorId: string, id: string, expectedVersion: number, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      const count = await this.repository.softDeleteClinic(tx, tenantId, id, expectedVersion, actorId, CLINIC_DELETE_REASON);
      if (count === 0) throw new ConcurrentModificationError();
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug_interaction.deleted',
        entityType: 'drug_interaction',
        entityId: id,
        beforeJson: snapshot(existing),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
  }

  async disable(tenantId: string, actorId: string, id: string, dto: DisableDrugInteractionRequest, meta: RequestMeta): Promise<DrugInteractionItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requireByt(tx, tenantId, id);
      const count = await this.repository.disableByt(tx, tenantId, id, dto.version, actorId, dto.reason);
      if (count === 0) throw new ConcurrentModificationError();
      const updated = await this.reload(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug_interaction.disabled',
        entityType: 'drug_interaction',
        entityId: id,
        afterJson: { ...(snapshot(updated) as Record<string, unknown>), reason: dto.reason } as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toItem(updated);
    });
  }

  async enable(tenantId: string, actorId: string, id: string, expectedVersion: number, meta: RequestMeta): Promise<DrugInteractionItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requireByt(tx, tenantId, id);
      const count = await this.repository.enableByt(tx, tenantId, id, expectedVersion, actorId);
      if (count === 0) throw new ConcurrentModificationError();
      const updated = await this.reload(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug_interaction.enabled',
        entityType: 'drug_interaction',
        entityId: id,
        afterJson: snapshot(updated),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toItem(updated);
    });
  }

  private toWriteData(dto: CreateDrugInteractionRequest): DrugInteractionWriteData {
    return {
      sideALabel: dto.a.label,
      sideANames: dto.a.names,
      sideAGroupCodes: dto.a.groupCodes,
      sideBLabel: dto.b.label,
      sideBNames: dto.b.names,
      sideBGroupCodes: dto.b.groupCodes,
      severity: dto.severity,
      mechanism: dto.mechanism,
      consequence: dto.consequence,
      management: dto.management,
    };
  }

  private async requireClinic(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<DrugInteraction> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException();
    if (row.tier !== 'CLINIC') throw new DrugInteractionByTierReadOnlyError();
    return row;
  }

  private async requireByt(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<DrugInteraction> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException();
    if (row.tier !== 'BYT') throw new DrugInteractionNotByTierError();
    return row;
  }

  private async reload(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<DrugInteraction> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** Mã nhóm gửi lên phải là Nhóm dị ứng chéo ĐANG DÙNG của chính công ty (không tin giá trị client). */
  private async assertGroupsExist(tx: Prisma.TransactionClient, tenantId: string, codes: readonly string[]): Promise<void> {
    if (codes.length === 0) return;
    const groups = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false);
    const known = new Set(groups.map((g) => g.code));
    if (codes.some((c) => !known.has(c))) throw new DrugInteractionUnknownGroupError();
  }
}
