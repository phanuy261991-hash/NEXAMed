import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '@nexamed/core';
import { jwtPayloadSchema, type JwtPayload } from '@nexamed/shared';

export interface IssuedToken {
  token: string;
  expiresIn: number;
}

/**
 * Ký/verify access + refresh JWT. Dùng chung một JWT_SECRET cho cả hai loại, phân biệt bằng
 * claim `typ` — đơn giản hơn quản lý hai secret, có thể tách sau mà không đổi kiến trúc. Xem
 * docs/DECISIONS.md #019.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private get secret(): string {
    return this.configService.getOrThrow<string>('JWT_SECRET');
  }

  /** `branchId` = chi nhánh đang làm việc của phiên (docs/DECISIONS.md #231); `null` = chưa chọn (được gán nhiều chi nhánh) → không có claim `bid`. */
  signAccessToken(userId: string, tenantId: string, branchId: string | null = null, mustChangePassword = false): IssuedToken {
    // `mcp` (#305): tài khoản còn phải đổi mật khẩu → `JwtAuthGuard` chặn mọi route khác ngoài `/auth/me` + `/auth/change-password`.
    const payload: JwtPayload = { sub: userId, tenantId, typ: 'access', ...(branchId ? { bid: branchId } : {}), ...(mustChangePassword ? { mcp: true } : {}) };
    const token = this.jwtService.sign(payload, { secret: this.secret, expiresIn: ACCESS_TOKEN_TTL_SECONDS });
    return { token, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }

  /**
   * `previousHash` (khi xoay vòng, #371): `jti` suy ra từ hash token cũ bằng HMAC, nên cùng token cũ + cùng `issuedAt` luôn dựng lại
   * được đúng token kế nhiệm mà không phải lưu token gốc. Người chỉ có token cũ không tự tính được vì thiếu JWT_SECRET.
   */
  signRefreshToken(userId: string, tenantId: string, issuedAt: Date, previousHash?: string): IssuedToken {
    const jti = previousHash ? this.successorId(previousHash) : randomUUID();
    const payload: JwtPayload & { iat: number } = { sub: userId, tenantId, typ: 'refresh', jti, iat: Math.floor(issuedAt.getTime() / 1000) };
    const token = this.jwtService.sign(payload, { secret: this.secret, expiresIn: REFRESH_TOKEN_TTL_SECONDS });
    return { token, expiresIn: REFRESH_TOKEN_TTL_SECONDS };
  }

  /** HMAC viết theo dạng UUID (phiên bản 8) vì claim `jti` khai là UUID. */
  private successorId(previousHash: string): string {
    const h = createHmac('sha256', this.secret).update(`refresh-successor:${previousHash}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }

  /**
   * Trả `null` thay vì ném lỗi khi token sai/hết hạn/sai định dạng claim — nơi gọi tự quyết
   * định lỗi nghiệp vụ nào phù hợp (InvalidCredentials, RefreshTokenInvalid...), token verify
   * tự nó không biết ngữ cảnh gọi là gì.
   */
  verify(token: string): JwtPayload | null {
    try {
      const decoded: unknown = this.jwtService.verify(token, { secret: this.secret });
      const parsed = jwtPayloadSchema.safeParse(decoded);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  hashRefreshToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }
}
