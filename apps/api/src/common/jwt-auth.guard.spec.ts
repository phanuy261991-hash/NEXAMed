import { describe, expect, it } from 'vitest';
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AllowPasswordChange } from './allow-password-change.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

const SECRET = 'test-secret-at-least-16-chars';
// UUID hợp lệ theo RFC 4122 (zod 4 kiểm nghiêm bit phiên bản/biến thể; `1111…` không còn được chấp nhận).
const USER_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';

function fakeConfigService(): ConfigService {
  return { getOrThrow: () => SECRET } as unknown as ConfigService;
}

/** Mutate thẳng `req` (không spread ra object mới) để test đọc lại được `req.user` sau khi guard set. */
/** Hai route giả để thử `@AllowPasswordChange()` — `allowed` có decorator, `blocked` thì không. */
class FakeController {
  @AllowPasswordChange()
  allowed(): void {}

  blocked(): void {}
}

function contextWithHeader(authorization: string | undefined, req: Partial<Request> = {}, handler: () => void = FakeController.prototype.blocked): ExecutionContext {
  const fakeReq = req as Request;
  fakeReq.header = ((name: string) =>
    name.toLowerCase() === 'authorization' ? authorization : undefined) as Request['header'];
  return { switchToHttp: () => ({ getRequest: () => fakeReq }), getHandler: () => handler, getClass: () => FakeController } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const jwtService = new JwtService({});
  const guard = new JwtAuthGuard(jwtService, fakeConfigService(), new Reflector());

  it('không có header Authorization → 401', () => {
    expect(() => guard.canActivate(contextWithHeader(undefined))).toThrow(UnauthorizedException);
  });

  it('token sai định dạng → 401', () => {
    expect(() => guard.canActivate(contextWithHeader('Bearer not-a-jwt'))).toThrow(UnauthorizedException);
  });

  it('token ký sai secret → 401', () => {
    const token = jwtService.sign({ sub: USER_ID, tenantId: TENANT_ID, typ: 'access' }, { secret: 'secret-khac' });
    expect(() => guard.canActivate(contextWithHeader(`Bearer ${token}`))).toThrow(UnauthorizedException);
  });

  it('token hợp lệ nhưng typ=refresh (không phải access) → 401', () => {
    const token = jwtService.sign({ sub: USER_ID, tenantId: TENANT_ID, typ: 'refresh' }, { secret: SECRET });
    expect(() => guard.canActivate(contextWithHeader(`Bearer ${token}`))).toThrow(UnauthorizedException);
  });

  it('access token hợp lệ → cho qua, set req.user', () => {
    const token = jwtService.sign({ sub: USER_ID, tenantId: TENANT_ID, typ: 'access' }, { secret: SECRET });
    const req: Partial<Request> = {};
    const context = contextWithHeader(`Bearer ${token}`, req);

    expect(guard.canActivate(context)).toBe(true);
    expect(req.user).toEqual({ userId: USER_ID, tenantId: TENANT_ID, branchId: null });
  });

  describe('tài khoản còn phải đổi mật khẩu (claim mcp, #305)', () => {
    const mustChangeToken = () => jwtService.sign({ sub: USER_ID, tenantId: TENANT_ID, typ: 'access', mcp: true }, { secret: SECRET });

    it('route thường → 403 PASSWORD_CHANGE_REQUIRED (không phải 401)', () => {
      let caught: unknown;
      try {
        guard.canActivate(contextWithHeader(`Bearer ${mustChangeToken()}`));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ForbiddenException);
      expect((caught as ForbiddenException).getResponse()).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    });

    it('route gắn @AllowPasswordChange() → cho qua', () => {
      const req: Partial<Request> = {};
      expect(guard.canActivate(contextWithHeader(`Bearer ${mustChangeToken()}`, req, FakeController.prototype.allowed))).toBe(true);
      expect(req.user).toEqual({ userId: USER_ID, tenantId: TENANT_ID, branchId: null });
    });

    it('mcp=false hoặc vắng → route thường vẫn chạy', () => {
      const token = jwtService.sign({ sub: USER_ID, tenantId: TENANT_ID, typ: 'access', mcp: false }, { secret: SECRET });
      expect(guard.canActivate(contextWithHeader(`Bearer ${token}`))).toBe(true);
    });
  });
});
