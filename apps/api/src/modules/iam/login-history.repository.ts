import { Injectable } from '@nestjs/common';
import type { AuditLog, Prisma } from '@prisma/client';

/** Các hành động nhật ký kiểm toán thuộc lịch sử đăng nhập của MỘT tài khoản (`entity_type = user_account`, `entity_id` = id tài khoản). */
export const LOGIN_HISTORY_ACTIONS = ['auth.login_success', 'auth.login_failed', 'auth.account_locked_permanently', 'auth.account_unlocked_by_trusted_device'] as const;
/** "Thất bại" = sai mật khẩu và bị khoá. */
export const LOGIN_HISTORY_FAILED_ACTIONS = ['auth.login_failed', 'auth.account_locked_permanently'] as const;

/** Chỗ DUY NHẤT đọc lịch sử đăng nhập từ `audit_log` — mọi truy vấn lọc `tenant_id` tường minh (RLS là lớp thứ hai). */
@Injectable()
export class LoginHistoryRepository {
  private where(tenantId: string, userId: string, actions: readonly string[]): Prisma.AuditLogWhereInput {
    return { tenantId, entityType: 'user_account', entityId: userId, action: { in: [...actions] } };
  }

  /** Mới nhất trước; lấy dư một dòng để biết còn trang sau. */
  list(tx: Prisma.TransactionClient, tenantId: string, userId: string, params: { failedOnly: boolean; cursor?: string; limit: number }): Promise<AuditLog[]> {
    return tx.auditLog.findMany({
      where: this.where(tenantId, userId, params.failedOnly ? LOGIN_HISTORY_FAILED_ACTIONS : LOGIN_HISTORY_ACTIONS),
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  async counts(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<{ all: number; failed: number }> {
    const [all, failed] = await Promise.all([
      tx.auditLog.count({ where: this.where(tenantId, userId, LOGIN_HISTORY_ACTIONS) }),
      tx.auditLog.count({ where: this.where(tenantId, userId, LOGIN_HISTORY_FAILED_ACTIONS) }),
    ]);
    return { all, failed };
  }

  countFailedSince(tx: Prisma.TransactionClient, tenantId: string, userId: string, since: Date): Promise<number> {
    return tx.auditLog.count({ where: { ...this.where(tenantId, userId, LOGIN_HISTORY_FAILED_ACTIONS), occurredAt: { gte: since } } });
  }

  findLastSuccess(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<AuditLog | null> {
    return tx.auditLog.findFirst({ where: this.where(tenantId, userId, ['auth.login_success']), orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }] });
  }
}
