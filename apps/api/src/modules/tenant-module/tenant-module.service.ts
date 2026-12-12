import { Injectable } from '@nestjs/common';
import type { ClinicModulesResponse, ModulePackId } from '@nexamed/shared';
import { readEnabledModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';

/** Đọc "gói chức năng bổ sung" đang bật của công ty (docs/DECISIONS.md #341). Bật/tắt do nhà vận hành SaaS hoặc trình cài đặt on-prem — KHÔNG có đường tự bật trong ứng dụng của phòng khám. */
@Injectable()
export class TenantModuleService {
  constructor(private readonly unitOfWork: UnitOfWorkService) {}

  async getEnabled(tenantId: string): Promise<ClinicModulesResponse> {
    const enabled = await this.unitOfWork.runInTenantScope(tenantId, (tx) => readEnabledModulePacks(tx, tenantId));
    return { enabled };
  }

  async isEnabled(tenantId: string, packId: ModulePackId): Promise<boolean> {
    return (await this.getEnabled(tenantId)).enabled.includes(packId);
  }
}
