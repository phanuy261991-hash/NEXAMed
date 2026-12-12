import { Global, Module } from '@nestjs/common';
import { ModulePackGuard } from './module-pack.guard';
import { TenantModuleController } from './tenant-module.controller';
import { TenantModuleService } from './tenant-module.service';

/**
 * "Gói chức năng bổ sung" theo công ty (docs/DECISIONS.md #341, N4 Tiêm chủng). `@Global()` + export service/guard để mọi module dùng `@RequireModulePack(...)` mà không tự import
 * (cùng lý do `IamModule` global cho `PermissionGuard`). Bật/tắt ở khu quản trị SaaS (`PlatformTenantService`) và script cài đặt, qua `infrastructure/persistence/tenant-module.helper.ts`.
 */
@Global()
@Module({
  controllers: [TenantModuleController],
  providers: [TenantModuleService, ModulePackGuard],
  exports: [TenantModuleService, ModulePackGuard],
})
export class TenantModuleModule {}
