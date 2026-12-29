import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  normalizeImportName,
  PregnancyDrugApprovalStaleError,
  PregnancyDrugDefaultReadOnlyError,
  PregnancyDrugDuplicateError,
  PregnancyDrugReviewerInvalidError,
  PregnancyDrugUnknownGroupError,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import type {
  ApprovePregnancyDrugRulesRequest,
  CreatePregnancyDrugRuleRequest,
  ListPregnancyDrugRulesResponse,
  PregnancyDrugReviewersResponse,
  PregnancyDrugRuleItem,
  UpdatePregnancyDrugRuleRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { PregnancyDrugRepository, type PregnancyDrugRow } from './pregnancy-drug.repository';

function toItem(row: PregnancyDrugRow): PregnancyDrugRuleItem {
  return {
    id: row.id,
    tier: row.tier as PregnancyDrugRuleItem['tier'],
    sourceVersion: row.sourceVersion,
    label: row.label,
    names: row.names,
    groupCodes: row.groupCodes,
    trimester1: row.trimester1 as PregnancyDrugRuleItem['trimester1'],
    trimester2: row.trimester2 as PregnancyDrugRuleItem['trimester2'],
    trimester3: row.trimester3 as PregnancyDrugRuleItem['trimester3'],
    breastfeeding: row.breastfeeding as PregnancyDrugRuleItem['breastfeeding'],
    reason: row.reason,
    alternative: row.alternative,
    source: row.source,
    approval: row.approvedAt && row.reviewer ? { at: row.approvedAt.toISOString(), reviewerName: row.reviewer.displayName ?? row.reviewer.fullName, note: row.approvalNote } : null,
    version: row.version,
  };
}

const snapshot = ({ label, trimester1, trimester2, trimester3, breastfeeding, source }: PregnancyDrugRow): Prisma.InputJsonValue => ({ label, trimester1, trimester2, trimester3, breastfeeding, source });

/** Hai quy tắc trùng khi cùng tập hoạt chất và nhóm, không kể thứ tự, hoa thường, dấu. */
export function pregnancyRuleKey(rule: { names: readonly string[]; groupCodes: readonly string[] }): string {
  return `${rule.names.map(normalizeImportName).sort().join('|')}#${[...rule.groupCodes].sort().join('|')}`;
}

/** Danh mục "Thuốc cho thai phụ" (docs/DECISIONS.md #364), dữ liệu CHUNG cả công ty. Quy tắc mặc định duyệt rồi thì không sửa, không tắt; quy tắc phòng khám thêm, sửa, xoá mềm tự do. */
@Injectable()
export class PregnancyDrugService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PregnancyDrugRepository,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  list(tenantId: string): Promise<ListPregnancyDrugRulesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ items: (await this.repository.list(tx, tenantId)).map(toItem) }));
  }

  /** Bác sĩ chọn được ở ô "Người duyệt chuyên môn". */
  async reviewers(tenantId: string, branchId: string): Promise<PregnancyDrugReviewersResponse> {
    return { items: (await this.doctorDirectory.listActiveDoctors(tenantId, branchId)).map((d) => ({ id: d.id, fullName: d.displayName ?? d.fullName })) };
  }

  create(tenantId: string, actorId: string, dto: CreatePregnancyDrugRuleRequest, meta: RequestMeta): Promise<PregnancyDrugRuleItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertValid(tx, tenantId, dto, null);
      return this.createInTx(tx, tenantId, actorId, dto, meta);
    });
  }

  /** Dùng chung với nhập Excel; người gọi đã kiểm nhóm và trùng. */
  async createInTx(tx: Prisma.TransactionClient, tenantId: string, actorId: string, dto: CreatePregnancyDrugRuleRequest, meta: RequestMeta): Promise<PregnancyDrugRuleItem> {
    const created = await this.repository.create(tx, tenantId, actorId, dto);
    await this.audit(tx, tenantId, actorId, 'created', created.id, meta, { afterJson: snapshot(created) });
    return toItem(created);
  }

  update(tenantId: string, actorId: string, id: string, { version, ...dto }: UpdatePregnancyDrugRuleRequest, meta: RequestMeta): Promise<PregnancyDrugRuleItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      await this.assertValid(tx, tenantId, dto, id);
      if ((await this.repository.update(tx, tenantId, id, version, actorId, dto)) === 0) throw new ConcurrentModificationError();
      const updated = await this.requireClinic(tx, tenantId, id);
      await this.audit(tx, tenantId, actorId, 'updated', id, meta, { beforeJson: snapshot(existing), afterJson: snapshot(updated) });
      return toItem(updated);
    });
  }

  remove(tenantId: string, actorId: string, id: string, version: number, meta: RequestMeta): Promise<void> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      if ((await this.repository.softDelete(tx, tenantId, id, version, actorId)) === 0) throw new ConcurrentModificationError();
      await this.audit(tx, tenantId, actorId, 'deleted', id, meta, { beforeJson: snapshot(existing) });
    });
  }

  async approve(tenantId: string, branchId: string, actorId: string, dto: ApprovePregnancyDrugRulesRequest, meta: RequestMeta): Promise<{ approvedCount: number }> {
    const doctors = await this.doctorDirectory.listActiveDoctors(tenantId, branchId);
    if (!doctors.some((d) => d.id === dto.reviewerId)) throw new PregnancyDrugReviewerInvalidError();
    const ids = [...new Set(dto.ids)];
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const approvedCount = await this.repository.approve(tx, tenantId, ids, actorId, dto.reviewerId, dto.note);
      if (approvedCount !== ids.length) throw new PregnancyDrugApprovalStaleError();
      await this.audit(tx, tenantId, actorId, 'approved', tenantId, meta, { afterJson: { count: approvedCount, reviewerId: dto.reviewerId, note: dto.note, ids } });
      return { approvedCount };
    });
  }

  private async audit(tx: Prisma.TransactionClient, tenantId: string, actorId: string, action: string, entityId: string, meta: RequestMeta, json: { beforeJson?: Prisma.InputJsonValue; afterJson?: Prisma.InputJsonValue }): Promise<void> {
    await writeAuditLog(tx, tenantId, { actorId, action: `pregnancy_drug_rule.${action}`, entityType: 'pregnancy_drug_rule', entityId, ...json, ip: meta.ip, userAgent: meta.userAgent });
  }

  private async requireClinic(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<PregnancyDrugRow> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException();
    if (row.tier !== 'CLINIC') throw new PregnancyDrugDefaultReadOnlyError();
    return row;
  }

  /** Nhóm phải thuộc danh mục đang dùng của công ty; không có hai quy tắc phòng khám cho cùng một tập hoạt chất. */
  private async assertValid(tx: Prisma.TransactionClient, tenantId: string, dto: CreatePregnancyDrugRuleRequest, selfId: string | null): Promise<void> {
    if (dto.groupCodes.length > 0) {
      const known = new Set((await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false)).map((g) => g.code));
      if (dto.groupCodes.some((c) => !known.has(c))) throw new PregnancyDrugUnknownGroupError();
    }
    const key = pregnancyRuleKey(dto);
    if ((await this.repository.list(tx, tenantId)).some((r) => r.tier === 'CLINIC' && r.id !== selfId && pregnancyRuleKey(r) === key)) throw new PregnancyDrugDuplicateError(dto.label);
  }
}
