import { SetMetadata } from '@nestjs/common';

export const ALLOW_PASSWORD_CHANGE_KEY = 'allowPasswordChange';

/**
 * Cho phép route chạy khi tài khoản còn phải đổi mật khẩu (access token mang claim `mcp`, docs/DECISIONS.md #305). `JwtAuthGuard` mặc định chặn MỌI route
 * với 403 `PASSWORD_CHANGE_REQUIRED` trong trường hợp đó — chỉ gắn decorator này cho route thật sự cần để hoàn tất việc đổi mật khẩu (xem thông tin phiên,
 * đổi mật khẩu). KHÔNG gắn cho route nghiệp vụ.
 */
export const AllowPasswordChange = (): MethodDecorator & ClassDecorator => SetMetadata(ALLOW_PASSWORD_CHANGE_KEY, true);
