import { isSessionRejected } from '../../shared/api/client';
import { getMe, refresh } from './auth.api';
import { hasSessionHint, useAuthStore } from './auth.store';
import { markSessionExpiredNotice } from './session-expired-notice';

let running: Promise<void> | null = null;

/**
 * Khôi phục phiên từ cookie làm mới (mở/tải lại trang, hoặc "Thử lại"). Chỉ coi là hết phiên khi máy chủ từ chối rõ ràng; mất mạng, máy chủ đang
 * khởi động lại hay yêu cầu bị huỷ do chuyển trang thì GIỮ dấu hiệu đăng nhập và báo `unreachable` (docs/DECISIONS.md #371).
 */
export function restoreSession(): Promise<void> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

async function run(): Promise<void> {
  const { clear, setSession, markUnreachable } = useAuthStore.getState();
  if (!hasSessionHint()) {
    clear();
    return;
  }
  try {
    const token = await refresh();
    const user = await getMe();
    setSession(token.accessToken, user);
  } catch (error) {
    if (isSessionRejected(error)) {
      markSessionExpiredNotice();
      clear();
    } else {
      markUnreachable();
    }
  }
}
