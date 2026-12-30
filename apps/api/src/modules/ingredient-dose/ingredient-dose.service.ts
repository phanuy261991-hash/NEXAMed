import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  DefaultRuleApprovalStaleError,
  DefaultRuleReadOnlyError,
  DefaultRuleReviewerInvalidError,
  describeRuleAge,
  DOCTOR_DIRECTORY_PORT,
  findOverlappingDoseRules,
  IngredientDoseRuleInvalidError,
  ingredientSetKey,
  joinIngredientNames,
  normalizeImportName,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import type { ApproveDefaultRulesRequest, CreateIngredientDoseRuleRequest, IngredientDoseRuleItem, ListIngredientDoseRulesResponse, RuleReviewersResponse, UpdateIngredientDoseRuleRequest } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { doseRuleFieldsOf } from '../../common/dose-rule-columns';
import type { RequestMeta } from '../../common/request-meta';
import { loadIngredientCatalog } from '../reference-catalog/ingredient-target-import';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { IngredientDoseRepository, type IngredientDoseRow } from './ingredient-dose.repository';

export function toIngredientDoseItem(row: IngredientDoseRow): IngredientDoseRuleItem {
  return {
    ...doseRuleFieldsOf(row),
    ageTo: { value: row.ageToValue, unit: row.ageToUnit },
    id: row.id,
    tier: row.tier as IngredientDoseRuleItem['tier'],
    sourceVersion: row.sourceVersion,
    names: row.names,
    basisName: row.basisName,
    source: row.source,
    approval: row.approvedAt && row.reviewer ? { at: row.approvedAt.toISOString(), reviewerName: row.reviewer.displayName ?? row.reviewer.fullName, note: row.approvalNote } : null,
    version: row.version,
  };
}

const snapshot = (row: IngredientDoseRow): Prisma.InputJsonValue => ({ ...doseRuleFieldsOf(row), names: row.names, basisName: row.basisName, source: row.source }) as unknown as Prisma.InputJsonValue;

type RuleSpan = Pick<IngredientDoseRuleItem, 'id' | 'names' | 'ageFrom' | 'ageTo' | 'weightFromKg' | 'weightToKg'>;

/** Quy tắc cùng bộ hoạt chất chồng khoảng tuổi và cân nặng với `rule`; hai quy tắc cùng khớp một trẻ thì không biết áp quy tắc nào. */
export function findOverlap<T extends RuleSpan>(rule: Omit<RuleSpan, 'id'>, others: readonly T[]): T | undefined {
  const key = ingredientSetKey(rule.names);
  return others.find((o) => ingredientSetKey(o.names) === key && findOverlappingDoseRules([{ ...rule, id: 'new' }, { ...o, id: 'old' }]).length > 0);
}

/** Danh mục "Liều trẻ em" (docs/DECISIONS.md #366), dữ liệu CHUNG cả công ty. Quy tắc mặc định duyệt rồi thì không sửa, không tắt; quy tắc phòng khám thêm, sửa, xoá mềm tự do. */
@Injectable()
export class IngredientDoseService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: IngredientDoseRepository,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  list(tenantId: string): Promise<ListIngredientDoseRulesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ items: (await this.repository.list(tx, tenantId)).map(toIngredientDoseItem) }));
  }

  /** Bác sĩ chọn được ở ô "Người duyệt chuyên môn". */
  async reviewers(tenantId: string, branchId: string): Promise<RuleReviewersResponse> {
    return { items: (await this.doctorDirectory.listActiveDoctors(tenantId, branchId)).map((d) => ({ id: d.id, fullName: d.displayName ?? d.fullName })) };
  }

  create(tenantId: string, actorId: string, dto: CreateIngredientDoseRuleRequest, meta: RequestMeta): Promise<IngredientDoseRuleItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertKnownIngredients(tx, tenantId, dto.names);
      await this.assertNoOverlap(tx, tenantId, dto, null);
      return this.createInTx(tx, tenantId, actorId, dto, meta);
    });
  }

  /** Dùng chung với nhập Excel; người gọi đã kiểm hoạt chất và chồng khoảng. */
  async createInTx(tx: Prisma.TransactionClient, tenantId: string, actorId: string, dto: CreateIngredientDoseRuleRequest, meta: RequestMeta): Promise<IngredientDoseRuleItem> {
    const created = await this.repository.create(tx, tenantId, actorId, dto);
    await this.audit(tx, tenantId, actorId, 'created', created.id, meta, { afterJson: snapshot(created) });
    return toIngredientDoseItem(created);
  }

  update(tenantId: string, actorId: string, id: string, { version, ...dto }: UpdateIngredientDoseRuleRequest, meta: RequestMeta): Promise<IngredientDoseRuleItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      // Hoạt chất đã ẩn khỏi danh mục sau khi lưu thì vẫn sửa được liều của quy tắc cũ.
      if (ingredientSetKey(existing.names) !== ingredientSetKey(dto.names)) await this.assertKnownIngredients(tx, tenantId, dto.names);
      await this.assertNoOverlap(tx, tenantId, dto, id);
      if ((await this.repository.update(tx, tenantId, id, version, actorId, dto)) === 0) throw new ConcurrentModificationError();
      const updated = await this.requireClinic(tx, tenantId, id);
      await this.audit(tx, tenantId, actorId, 'updated', id, meta, { beforeJson: snapshot(existing), afterJson: snapshot(updated) });
      return toIngredientDoseItem(updated);
    });
  }

  remove(tenantId: string, actorId: string, id: string, version: number, meta: RequestMeta): Promise<void> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireClinic(tx, tenantId, id);
      if ((await this.repository.softDelete(tx, tenantId, id, version, actorId)) === 0) throw new ConcurrentModificationError();
      await this.audit(tx, tenantId, actorId, 'deleted', id, meta, { beforeJson: snapshot(existing) });
    });
  }

  async approve(tenantId: string, branchId: string, actorId: string, dto: ApproveDefaultRulesRequest, meta: RequestMeta): Promise<{ approvedCount: number }> {
    const doctors = await this.doctorDirectory.listActiveDoctors(tenantId, branchId);
    if (!doctors.some((d) => d.id === dto.reviewerId)) throw new DefaultRuleReviewerInvalidError();
    const ids = [...new Set(dto.ids)];
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const approvedCount = await this.repository.approve(tx, tenantId, ids, actorId, dto.reviewerId, dto.note);
      if (approvedCount !== ids.length) throw new DefaultRuleApprovalStaleError();
      await this.audit(tx, tenantId, actorId, 'approved', tenantId, meta, { afterJson: { count: approvedCount, reviewerId: dto.reviewerId, note: dto.note, ids } });
      return { approvedCount };
    });
  }

  private async audit(tx: Prisma.TransactionClient, tenantId: string, actorId: string, action: string, entityId: string, meta: RequestMeta, json: { beforeJson?: Prisma.InputJsonValue; afterJson?: Prisma.InputJsonValue }): Promise<void> {
    await writeAuditLog(tx, tenantId, { actorId, action: `ingredient_dose_rule.${action}`, entityType: 'ingredient_dose_rule', entityId, ...json, ip: meta.ip, userAgent: meta.userAgent });
  }

  private async requireClinic(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<IngredientDoseRow> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException();
    if (row.tier !== 'CLINIC') throw new DefaultRuleReadOnlyError();
    return row;
  }

  private async assertKnownIngredients(tx: Prisma.TransactionClient, tenantId: string, names: readonly string[]): Promise<void> {
    const { ingredientByName } = await loadIngredientCatalog(tx, tenantId, this.referenceCatalogRepository);
    const unknown = names.filter((n) => !ingredientByName.has(normalizeImportName(n)));
    if (unknown.length > 0) throw new IngredientDoseRuleInvalidError(`Không còn hoạt chất ${unknown.join(', ')} trong danh mục. Vui lòng chọn lại.`);
  }

  /** Chỉ so với quy tắc phòng khám: quy tắc phòng khám được ưu tiên trước quy tắc mặc định nên chồng với mặc định là hợp lệ. */
  private async assertNoOverlap(tx: Prisma.TransactionClient, tenantId: string, dto: CreateIngredientDoseRuleRequest, selfId: string | null): Promise<void> {
    const clinic = (await this.repository.list(tx, tenantId)).filter((r) => r.tier === 'CLINIC' && r.id !== selfId).map(toIngredientDoseItem);
    const other = findOverlap(dto, clinic);
    if (other) throw new IngredientDoseRuleInvalidError(`Phòng khám đã có quy tắc cho ${joinIngredientNames(other.names)} ${describeRuleAge(other)}. Khoảng tuổi và cân nặng không được chồng nhau.`);
  }
}
