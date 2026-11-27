import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { z } from 'zod';
import {
  createUserAccountRequestSchema,
  listLoginHistoryQuerySchema,
  listUserAccountsQuerySchema,
  resetUserPasswordRequestSchema,
  unlockUserAccountRequestSchema,
  updateOwnProfileRequestSchema,
  updateUserAccountRequestSchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { LoginHistoryService } from './login-history.service';
import { MAX_SIGNATURE_SIZE_BYTES, UserAccountService } from './user-account.service';

/** `version` đến từ multipart field dạng text (multer đặt vào `req.body` như mọi field không phải file), cùng khuôn `uploadPatientPhotoFormSchema`. */
const uploadSignatureFormSchema = z.object({ version: z.coerce.number().int().positive() });

/** S2-07, ADM-01 — module `iam` sở hữu tài khoản/vai trò (.claude/docs/architecture.md). */
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class UserAccountController {
  constructor(
    private readonly userAccountService: UserAccountService,
    private readonly loginHistoryService: LoginHistoryService,
  ) {}

  @Post()
  @RequirePermission('user_account', 'manage')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createUserAccountRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.createUserAccount(tenantId, userId, req.user!.branchId, dto, extractRequestMeta(req));
  }

  @Get()
  @RequirePermission('user_account', 'read')
  async list(@Query() query: unknown, @Req() req: Request) {
    const dto = listUserAccountsQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.userAccountService.listUserAccounts(tenantId, dto);
  }

  /**
   * Hồ sơ CỦA CHÍNH MÌNH (menu avatar "Thông tin tài khoản") — id lấy thẳng từ token, không qua
   * `PermissionGuard` (không gắn `@RequirePermission`, guard tự cho qua đúng thiết kế — xem
   * docstring `permission.guard.ts`), vì mọi vai trò đều được xem hồ sơ chính mình, kể cả vai trò
   * không có `user_account.read` (bác sĩ/điều dưỡng). Khai TRƯỚC `:id` — NestJS khớp route theo
   * thứ tự khai báo, cùng bài học `check-duplicate` (S2-03).
   */
  @Get('me')
  async getMyProfile(@Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.userAccountService.getUserAccount(tenantId, userId);
  }

  /** 10 lần đăng nhập gần nhất CỦA CHÍNH MÌNH (hộp "Thông tin tài khoản") — mọi vai trò xem được, id lấy từ token. Khai TRƯỚC `:id/...`. */
  @Get('me/login-history')
  async getMyLoginHistory(@Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.loginHistoryService.getOwn(tenantId, userId);
  }

  /** Tự sửa 4 trường liên hệ của chính mình — xem docstring `updateOwnProfileRequestSchema`. */
  @Patch('me')
  async updateMyProfile(@Body() body: unknown, @Req() req: Request) {
    const dto = updateOwnProfileRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.updateOwnProfile(tenantId, userId, dto, extractRequestMeta(req));
  }

  @Get(':id')
  @RequirePermission('user_account', 'read', { entityIdParam: 'id' })
  async getById(@Param('id') id: string, @Req() req: Request) {
    const { tenantId } = req.user!;
    return this.userAccountService.getUserAccount(tenantId, id);
  }

  /** Lịch sử đăng nhập của MỘT tài khoản (tab "Lịch sử đăng nhập" ở Sửa tài khoản) — cần quyền sửa tài khoản đó; 50 dòng/trang, lọc "Thất bại". */
  @Get(':id/login-history')
  @RequirePermission('user_account', 'manage', { entityIdParam: 'id' })
  async getLoginHistory(@Param('id') id: string, @Query() query: unknown, @Req() req: Request) {
    const dto = listLoginHistoryQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.loginHistoryService.getForAdmin(tenantId, id, dto);
  }

  @Patch(':id')
  @RequirePermission('user_account', 'manage', { entityIdParam: 'id' })
  async update(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updateUserAccountRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.updateUserAccount(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /** Mở khoá tài khoản bị khoá do đăng nhập sai (#239) — quyền riêng `user_account.unlock`, phạm vi theo chi nhánh kiểm ở service. */
  @Post(':id/unlock')
  @RequirePermission('user_account', 'unlock', { entityIdParam: 'id' })
  @HttpCode(200)
  async unlock(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = unlockUserAccountRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.unlockAccount(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  @Post(':id/reset-password')
  @RequirePermission('user_account', 'manage', { entityIdParam: 'id' })
  @HttpCode(200)
  async resetPassword(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = resetUserPasswordRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.resetPassword(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /**
   * Upload/thay ảnh chữ ký (redesign 3-tab, #082) — tái dùng quyền `user_account.manage`. Magic-
   * byte/kích thước kiểm ở `UserAccountService.uploadSignature` (không tin `Content-Type` multer
   * đọc từ header — .claude/docs/security-audit.md), cùng khuôn `PatientController.uploadPhoto`.
   */
  @Post(':id/signature')
  @RequirePermission('user_account', 'manage', { entityIdParam: 'id' })
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIGNATURE_SIZE_BYTES } }))
  async uploadSignature(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException('Thiếu file ảnh chữ ký.');
    }
    const { version } = uploadSignatureFormSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.userAccountService.uploadSignature(tenantId, userId, id, version, file.buffer, extractRequestMeta(req));
  }
}
