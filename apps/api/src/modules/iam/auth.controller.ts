import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { TenantThrottlerGuard } from '../../common/tenant-throttler.guard';
import type { Request, Response } from 'express';
import { changePasswordRequestSchema, loginRequestSchema, switchBranchRequestSchema } from '@nexamed/shared';
import { RefreshTokenInvalidError } from '@nexamed/core';
import { AllowPasswordChange } from '../../common/allow-password-change.decorator';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { TenantHostService } from '../tenant-context/tenant-host.service';
import { AuthService, type RequestMeta } from './auth.service';
import { DEVICE_COOKIE_PATH } from './device-trust.service';

const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly tenantHost: TenantHostService,
  ) {}

  @Post('login')
  @UseGuards(TenantThrottlerGuard)
  @SkipThrottle({ 'patient-lookup': true })
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const dto = loginRequestSchema.parse(body);
    // Chế độ SaaS: tenantId gửi lên phải là công ty của tên miền phụ đang truy cập (#237).
    await this.tenantHost.assertRequestTenant(req, dto.tenantId);
    const result = await this.authService.login(dto, this.requestMeta(req), req.cookies as Record<string, string | undefined> | undefined);
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresIn);
    // "Máy quen" (#259): cookie ký gắn với tài khoản này, giúp chính chủ vẫn vào được khi người khác làm tài khoản bị khoá.
    res.cookie(result.deviceCookie.name, result.deviceCookie.value, {
      httpOnly: true,
      secure: this.isCookieSecure(),
      sameSite: 'lax',
      path: DEVICE_COOKIE_PATH,
      maxAge: result.deviceCookie.maxAgeMs,
    });
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.readRefreshCookie(req);
    if (!token) {
      throw new RefreshTokenInvalidError();
    }
    const result = await this.authService.refresh(token, this.requestMeta(req), await this.tenantHost.requireRequestTenantId(req));
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresIn);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.readRefreshCookie(req);
    await this.authService.logout(token, this.requestMeta(req));
    res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    return { success: true };
  }

  /**
   * Danh tính + vai trò của user đang đăng nhập — web gọi sau khi khôi phục phiên qua
   * `/auth/refresh` lúc reload trang (chỉ có access token mới, chưa có `user`/`roles` trong bộ
   * nhớ). Xem docs/DECISIONS.md #022.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @AllowPasswordChange()
  @HttpCode(200)
  async me(@Req() req: Request) {
    // req.user luôn có giá trị ở đây — JwtAuthGuard đã throw UnauthorizedException trước đó nếu thiếu.
    const { userId, tenantId, branchId } = req.user!;
    return this.authService.getCurrentUser(tenantId, userId, branchId);
  }

  /**
   * Đổi chi nhánh làm việc (docs/DECISIONS.md #231) — chỉ `JwtAuthGuard` (tự phục vụ, không cần quyền). Cần cookie refresh để biết phiên nào đang đổi
   * (cookie có `path=/api/v1/auth` nên route này nhận được).
   */
  @Post('switch-branch')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async switchBranch(@Body() body: unknown, @Req() req: Request) {
    const dto = switchBranchRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.authService.switchBranch(tenantId, userId, this.readRefreshCookie(req), dto, this.requestMeta(req));
  }

  /**
   * Tự đổi mật khẩu (mở rộng ADM-01) — chỉ `JwtAuthGuard`, KHÔNG `PermissionGuard`: tự đổi mật
   * khẩu của chính mình không phải thao tác quản trị, mọi vai trò đều tự phục vụ được (cùng
   * nguyên tắc `/auth/me`, khác `POST /users/:id/reset-password` — thao tác admin đổi hộ người
   * khác, bắt buộc `user_account.manage`).
   */
  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @AllowPasswordChange()
  @HttpCode(200)
  async changePassword(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const dto = changePasswordRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    const result = await this.authService.changePassword(tenantId, userId, dto, this.requestMeta(req));
    // Mọi phiên cũ đã bị thu hồi — thiết bị này nhận phiên mới (#305) để người dùng không bị đăng xuất giữa chừng.
    this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresIn);
    return { success: true, accessToken: result.accessToken, expiresIn: result.expiresIn };
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    return cookies?.[REFRESH_COOKIE_NAME];
  }

  private setRefreshCookie(res: Response, token: string, expiresInSeconds: number): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: this.isCookieSecure(),
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      maxAge: expiresInSeconds * 1000,
    });
  }

  /**
   * Cờ `Secure` KHÔNG suy ra thẳng từ `NODE_ENV` — trình duyệt âm thầm bỏ qua cookie `Secure`
   * trên origin `http://` (không báo lỗi), khiến refresh hỏng không dấu vết trên bản on-prem
   * PC/NAS mặc định chạy HTTP thuần (`docs/Deploy.md` Phần 0.2). `COOKIE_SECURE` cho phép chỉnh
   * tường minh độc lập với môi trường; không đặt thì giữ hành vi cũ (production → secure).
   */
  private isCookieSecure(): boolean {
    const override = this.configService.get<'true' | 'false' | undefined>('COOKIE_SECURE');
    if (override !== undefined) return override === 'true';
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  private requestMeta(req: Request): RequestMeta {
    return { ip: req.ip ?? null, userAgent: req.header('user-agent') ?? null };
  }
}
