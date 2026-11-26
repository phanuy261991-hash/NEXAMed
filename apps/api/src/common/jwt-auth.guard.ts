import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { jwtPayloadSchema } from '@nexamed/shared';
import { ALLOW_PASSWORD_CHANGE_KEY } from './allow-password-change.decorator';

/**
 * Guard xác thực tối thiểu: có access token hợp lệ hay không. Chưa kiểm data_scope/permission
 * (đó là guard riêng của S2, đọc role_permission — xem docs/CURRENT.md). Chưa áp vào controller
 * nghiệp vụ nào ở S1-04 (chưa có controller nào cần) — viết + test sẵn cho S2 dùng ngay, giống
 * cách các adapter no-op được chuẩn bị trước trong .claude/docs/project-structure.md.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;

    if (!token) {
      throw new UnauthorizedException();
    }

    let mustChangePassword = false;
    try {
      const decoded: unknown = this.jwtService.verify(token, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      });
      const parsed = jwtPayloadSchema.safeParse(decoded);
      if (!parsed.success || parsed.data.typ !== 'access' || request.tenantRejected) {
        throw new UnauthorizedException();
      }
      request.user = { userId: parsed.data.sub, tenantId: parsed.data.tenantId, branchId: parsed.data.bid ?? null };
      mustChangePassword = parsed.data.mcp === true;
    } catch {
      throw new UnauthorizedException();
    }

    // Tài khoản còn phải đổi mật khẩu (#305): chặn ở MÁY CHỦ mọi route trừ route gắn `@AllowPasswordChange()` — không chỉ chuyển hướng ở giao diện.
    // Nằm NGOÀI `try` để 403 không bị đổi thành 401.
    if (mustChangePassword && !this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_PASSWORD_CHANGE_KEY, [context.getHandler(), context.getClass()])) {
      throw new ForbiddenException({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'Bạn cần đổi mật khẩu trước khi tiếp tục.' });
    }
    return true;
  }
}
