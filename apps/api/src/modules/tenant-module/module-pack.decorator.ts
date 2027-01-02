import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import type { ModulePackId } from '@nexamed/shared';
import { ModulePackGuard } from './module-pack.guard';

export const MODULE_PACK_METADATA_KEY = 'module_pack';

/**
 * Yêu cầu công ty đã BẬT gói chức năng bổ sung `packId` (docs/DECISIONS.md #341), không thì HTTP 409 `MODULE_NOT_ENABLED`.
 * Đặt trên controller hoặc route; tự gắn `ModulePackGuard`. PHẢI đứng cùng `JwtAuthGuard` (guard cấp controller chạy trước guard cấp route): không có `req.user` thì từ chối.
 * Đặt ở CONTROLLER thì phải nằm TRÊN dòng `@UseGuards(JwtAuthGuard, …)`: decorator dưới chạy trước, đặt ngược là mọi yêu cầu bị 401.
 */
export const RequireModulePack = (packId: ModulePackId) => applyDecorators(SetMetadata(MODULE_PACK_METADATA_KEY, packId), UseGuards(ModulePackGuard));
