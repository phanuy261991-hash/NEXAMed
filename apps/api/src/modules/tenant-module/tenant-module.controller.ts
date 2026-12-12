import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { TenantModuleService } from './tenant-module.service';

@Controller('clinic/modules')
@UseGuards(JwtAuthGuard)
export class TenantModuleController {
  constructor(private readonly modules: TenantModuleService) {}

  /** Tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn `GET /clinic-settings/deferred-payment-enabled`): mọi nhân viên cần biết gói nào bật để ẩn/hiện menu và tab. */
  @Get()
  get(@Req() req: Request) {
    return this.modules.getEnabled(req.user!.tenantId);
  }
}
