import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ModuleNotEnabledError } from '@nexamed/core';
import { modulePackLabel, type ModulePackId } from '@nexamed/shared';
import { MODULE_PACK_METADATA_KEY } from './module-pack.decorator';
import { TenantModuleService } from './tenant-module.service';

/** Chốt chặn "gói chức năng bổ sung" theo công ty — xem `RequireModulePack`. Đọc theo `tenantId` của PHIÊN, không tin giá trị client gửi. */
@Injectable()
export class ModulePackGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly modules: TenantModuleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const packId = this.reflector.getAllAndOverride<ModulePackId | undefined>(MODULE_PACK_METADATA_KEY, [context.getHandler(), context.getClass()]);
    if (!packId) return true;
    const req = context.switchToHttp().getRequest<Request>();
    // Fail closed nếu ai đó quên `JwtAuthGuard`.
    if (!req.user) throw new UnauthorizedException();
    if (!(await this.modules.isEnabled(req.user.tenantId, packId))) throw new ModuleNotEnabledError(modulePackLabel(packId));
    return true;
  }
}
