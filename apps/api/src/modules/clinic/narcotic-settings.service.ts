import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { NarcoticSettingsResponse, UpdateNarcoticSettingsRequest } from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { UserAccountRepository } from '../iam/user-account.repository';
import { ClinicSettingsRepository } from './clinic-settings.repository';
import { NarcoticSettingsRepository } from './narcotic-settings.repository';

/** Cấu hình đơn “N”: công tắc và danh sách người được kê (Thông tư 26/2025, docs/DECISIONS.md #356). Bước ký đọc lại cả hai mỗi lần nên có hiệu lực ngay sau khi lưu. */
@Injectable()
export class NarcoticSettingsService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly clinicSettingsRepository: ClinicSettingsRepository,
    private readonly repository: NarcoticSettingsRepository,
    private readonly userRepository: UserAccountRepository,
  ) {}

  get(tenantId: string): Promise<NarcoticSettingsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.load(tx, tenantId));
  }

  update(tenantId: string, actorId: string, dto: UpdateNarcoticSettingsRequest, meta: RequestMeta): Promise<NarcoticSettingsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const before = await this.load(tx, tenantId);
      const listed = new Set(before.prescribers.map((p) => p.userId));
      const allowed = new Set(before.candidates.map((c) => c.userId));
      const toAdd = [...new Set(dto.addUserIds)].filter((id) => !listed.has(id));
      if (toAdd.some((id) => !allowed.has(id))) throw new BadRequestException('Chỉ thêm được người đang hoạt động và có quyền ký đơn thuốc. Hãy tải lại trang rồi chọn lại.');

      if (dto.enabled !== before.enabled) await this.clinicSettingsRepository.upsertNarcoticPrescriptionEnabled(tx, tenantId, actorId, dto.enabled);
      if (toAdd.length > 0) await this.repository.addPrescribers(tx, tenantId, actorId, toAdd);
      if (dto.removeUserIds.length > 0) await this.repository.removePrescribers(tx, tenantId, actorId, dto.removeUserIds);

      const after = await this.load(tx, tenantId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'narcotic_settings.updated',
        entityType: 'tenant_setting',
        entityId: tenantId,
        beforeJson: { enabled: before.enabled, prescriberIds: before.prescribers.map((p) => p.userId) },
        afterJson: { enabled: after.enabled, prescriberIds: after.prescribers.map((p) => p.userId) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return after;
    });
  }

  private async load(tx: Prisma.TransactionClient, tenantId: string): Promise<NarcoticSettingsResponse> {
    const enabled = await this.clinicSettingsRepository.getNarcoticPrescriptionEnabled(tx, tenantId);
    const rows = await this.repository.listPrescribers(tx, tenantId);
    const listed = new Set(rows.map((r) => r.userId));
    const signers = await this.userRepository.listActiveUsersWithPermission(tx, tenantId, 'prescription', 'sign');
    return {
      enabled,
      prescribers: rows.map(({ userId, user }) => ({ userId, name: user.displayName ?? user.fullName, licenseNo: user.licenseNo, isActive: user.isActive && user.deletedAt === null })),
      candidates: signers.filter((u) => !listed.has(u.id)).map((u) => ({ userId: u.id, name: u.displayName ?? u.fullName, licenseNo: u.licenseNo })),
    };
  }
}
