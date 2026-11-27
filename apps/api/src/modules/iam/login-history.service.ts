import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuditLog } from '@prisma/client';
import { describeUserAgent } from '@nexamed/core';
import {
  LOGIN_HISTORY_ADMIN_PAGE_SIZE,
  LOGIN_HISTORY_OWN_LIMIT,
  type ListLoginHistoryQuery,
  type LoginHistoryItem,
  type LoginHistoryResponse,
  type LoginHistoryResult,
} from '@nexamed/shared';
import { resolveAuditIp } from '../../infrastructure/network/client-ip';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { LoginHistoryRepository } from './login-history.repository';
import { UserAccountAuthRepository } from './user-account-auth.repository';

const RESULT_BY_ACTION: Record<string, LoginHistoryResult> = {
  'auth.login_success': 'SUCCESS',
  'auth.login_failed': 'FAILED',
  'auth.account_locked_permanently': 'LOCKED',
  'auth.account_unlocked_by_trusted_device': 'UNLOCKED_TRUSTED_DEVICE',
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function toItem(row: AuditLog): LoginHistoryItem {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    result: RESULT_BY_ACTION[row.action] ?? 'FAILED',
    ip: resolveAuditIp(row.ip),
    browser: describeUserAgent(row.userAgent),
  };
}

/**
 * Lịch sử đăng nhập của một tài khoản (docs/DECISIONS.md #306 bổ sung): quản trị xem tài khoản khác (quyền `user_account.manage`, 50 dòng/trang) hoặc mỗi người xem CHÍNH MÌNH
 * (10 lần gần nhất). Tài khoản của công ty khác → 404. IP đã ghi từ trước là cổng Docker cũng hiện "không xác định" (`null`) vì cùng bộ nhận diện.
 */
@Injectable()
export class LoginHistoryService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: LoginHistoryRepository,
    private readonly userAccountAuthRepository: UserAccountAuthRepository,
  ) {}

  getForAdmin(tenantId: string, userId: string, query: ListLoginHistoryQuery): Promise<LoginHistoryResponse> {
    return this.load(tenantId, userId, { failedOnly: query.filter === 'failed', cursor: query.cursor, limit: query.limit ?? LOGIN_HISTORY_ADMIN_PAGE_SIZE });
  }

  /** Của chính mình: luôn 10 lần gần nhất, không phân trang, không lọc. */
  getOwn(tenantId: string, userId: string): Promise<LoginHistoryResponse> {
    return this.load(tenantId, userId, { failedOnly: false, limit: LOGIN_HISTORY_OWN_LIMIT });
  }

  private load(tenantId: string, userId: string, params: { failedOnly: boolean; cursor?: string; limit: number }): Promise<LoginHistoryResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const user = await this.userAccountAuthRepository.findById(tx, tenantId, userId);
      if (!user) throw new NotFoundException();
      const rows = await this.repository.list(tx, tenantId, userId, params);
      const hasMore = rows.length > params.limit;
      const page = hasMore ? rows.slice(0, params.limit) : rows;
      const [counts, failedLast7Days, lastSuccess] = await Promise.all([
        this.repository.counts(tx, tenantId, userId),
        this.repository.countFailedSince(tx, tenantId, userId, new Date(Date.now() - SEVEN_DAYS_MS)),
        this.repository.findLastSuccess(tx, tenantId, userId),
      ]);
      return {
        items: page.map(toItem),
        nextCursor: hasMore ? page[page.length - 1]!.id : null,
        counts,
        lastSuccess: lastSuccess ? { occurredAt: lastSuccess.occurredAt.toISOString(), ip: resolveAuditIp(lastSuccess.ip), browser: describeUserAgent(lastSuccess.userAgent) } : null,
        failedLast7Days,
      };
    });
  }
}
