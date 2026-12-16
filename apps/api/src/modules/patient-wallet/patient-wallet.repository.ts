import { Injectable } from '@nestjs/common';
import type { PatientWallet, PatientWalletStatus, Prisma, WalletTransaction, WalletTransactionType } from '@prisma/client';

export interface CreateWalletTransactionData {
  walletId: string;
  type: WalletTransactionType;
  amount: bigint;
  balanceAfter: bigint;
  invoiceId?: string | null;
  cashVoucherId?: string | null;
  /** Ví bên kia của dòng chuyển khi gộp hồ sơ (TRANSFER_IN/TRANSFER_OUT, #343). */
  transferWalletId?: string | null;
  note?: string | null;
}

/** Đổi trạng thái ví cùng lúc cập nhật số dư: khoá khi tất toán / gộp hồ sơ chuyển hết số dư đi, hoặc mở lại ví đã khoá (#343). */
export type WalletStatusChange = { closedAt: Date } | 'REOPEN';

export type WalletActivityRow = { id: string; action: string; actorId: string | null; beforeJson: Prisma.JsonValue; afterJson: Prisma.JsonValue; occurredAt: Date };

export interface WalletTotals {
  totalToppedUp: bigint;
  totalUsed: bigint;
  topUpCount: number;
  deductCount: number;
}

export interface WalletTransactionRow extends WalletTransaction {
  invoice: { invoiceNo: string; encounterId: string | null; branchId: string; branch: { name: string } } | null;
  cashVoucher: { voucherNo: string; cashAccount: { branchId: string; branch: { name: string } } } | null;
  transferWallet: { patient: { patientCode: string } } | null;
}

export interface WalletListRow extends PatientWallet {
  patient: { patientCode: string; fullName: string; phone: string };
}

export interface WalletOverallStats {
  totalHeldBalance: bigint;
  activeWalletCount: number;
  toppedUpToday: bigint;
  deductedToday: bigint;
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `patient_wallet`/`wallet_transaction` — module `patient-wallet`.
 * `wallet_transaction` là sổ ghi APPEND-ONLY (CLAUDE.md) — không có method sửa/xoá dòng nào ở đây.
 */
@Injectable()
export class PatientWalletRepository {
  findByPatientId(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<PatientWallet | null> {
    return tx.patientWallet.findFirst({ where: { tenantId, patientId, deletedAt: null } });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<PatientWallet | null> {
    return tx.patientWallet.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, patientId: string): Promise<PatientWallet> {
    return tx.patientWallet.create({
      data: { tenantId, patientId, balance: 0n, status: 'ACTIVE', createdBy: actorId, updatedBy: actorId },
    });
  }

  /** `updateMany` + kiểm `count` cho optimistic locking (.claude/docs/data-model.md). */
  async updateBalance(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    newBalance: bigint,
    statusChange?: WalletStatusChange,
  ): Promise<number> {
    const statusData =
      statusChange === 'REOPEN'
        ? { status: 'ACTIVE' as PatientWalletStatus, closedAt: null }
        : statusChange
          ? { status: 'CLOSED' as PatientWalletStatus, closedAt: statusChange.closedAt }
          : {};
    const result = await tx.patientWallet.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: {
        balance: newBalance,
        ...statusData,
        updatedBy: actorId,
        version: { increment: 1 },
      },
    });
    return result.count;
  }

  /**
   * Gộp hồ sơ: chuyển nguyên ví (số dư + lịch sử) sang bệnh nhân khác (`newPatientId`), hoặc chỉ "chạm" ví (`newPatientId`
   * null) — cả hai đều tăng `version` theo đúng `expectedVersion` để một lượt nạp/trừ chạy song song (đã đọc version cũ)
   * bị từ chối thay vì ghi tiền vào ví vừa đổi chủ / ví của hồ sơ vừa gộp.
   */
  async lockForMerge(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, newPatientId: string | null): Promise<number> {
    const result = await tx.patientWallet.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...(newPatientId ? { patientId: newPatientId } : {}), updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  createTransaction(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateWalletTransactionData): Promise<WalletTransaction> {
    return tx.walletTransaction.create({
      data: {
        tenantId,
        walletId: data.walletId,
        type: data.type,
        amount: data.amount,
        balanceAfter: data.balanceAfter,
        invoiceId: data.invoiceId ?? null,
        cashVoucherId: data.cashVoucherId ?? null,
        transferWalletId: data.transferWalletId ?? null,
        note: data.note ?? null,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
  }

  /** SUM theo `type` của MỘT ví — TOPUP (đã nạp)/DEDUCT (đã dùng), phục vụ `GET /wallet` (2 ô tile). */
  async getTotals(tx: Prisma.TransactionClient, tenantId: string, walletId: string): Promise<WalletTotals> {
    const map = await this.getTotalsForWallets(tx, tenantId, [walletId]);
    return map.get(walletId) ?? { totalToppedUp: 0n, totalUsed: 0n, topUpCount: 0, deductCount: 0 };
  }

  /** Cùng `getTotals()` nhưng cho NHIỀU ví trong 1 câu truy vấn (`GET /wallet/list` — tránh N+1). */
  async getTotalsForWallets(tx: Prisma.TransactionClient, tenantId: string, walletIds: string[]): Promise<Map<string, WalletTotals>> {
    const map = new Map<string, WalletTotals>();
    for (const id of walletIds) map.set(id, { totalToppedUp: 0n, totalUsed: 0n, topUpCount: 0, deductCount: 0 });
    if (walletIds.length === 0) return map;
    const rows = await tx.walletTransaction.groupBy({
      by: ['walletId', 'type'],
      where: { tenantId, walletId: { in: walletIds }, deletedAt: null },
      _sum: { amount: true },
      _count: { _all: true },
    });
    for (const row of rows) {
      const entry = map.get(row.walletId);
      if (!entry) continue;
      const sum = row._sum.amount ?? 0n;
      if (row.type === 'TOPUP') {
        entry.totalToppedUp += sum;
        entry.topUpCount += row._count._all;
      } else if (row.type === 'DEDUCT') {
        entry.totalUsed += sum;
        entry.deductCount += row._count._all;
      }
    }
    return map;
  }

  /** `id` là UUIDv7 (time-ordered) — sắp `desc` = mới nhất trước, cùng khuôn `PatientRepository.list()`. */
  listTransactions(
    tx: Prisma.TransactionClient,
    tenantId: string,
    walletId: string,
    params: { cursor?: string; take: number },
  ): Promise<WalletTransactionRow[]> {
    return tx.walletTransaction.findMany({
      where: { tenantId, walletId },
      include: {
        invoice: { select: { invoiceNo: true, encounterId: true, branchId: true, branch: { select: { name: true } } } },
        cashVoucher: { select: { voucherNo: true, cashAccount: { select: { branchId: true, branch: { select: { name: true } } } } } },
        transferWallet: { select: { patient: { select: { patientCode: true } } } },
      },
      orderBy: { id: 'desc' },
      take: params.take,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  /**
   * "Lịch sử thao tác ví" (#343 (d)) — đọc nhật ký `audit_log` của đúng ví, chỉ các hành động ví hiện
   * trên tab Ví (không gồm xuất Excel...). Dùng index `(tenant_id, entity_type, entity_id, occurred_at)`.
   */
  listActivity(
    tx: Prisma.TransactionClient,
    tenantId: string,
    walletId: string,
    actions: readonly string[],
    params: { cursor?: string; take: number },
  ): Promise<WalletActivityRow[]> {
    return tx.auditLog.findMany({
      where: { tenantId, entityType: 'patient_wallet', entityId: walletId, action: { in: [...actions] } },
      select: { id: true, action: true, actorId: true, beforeJson: true, afterJson: true, occurredAt: true },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: params.take,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  /** Số hoá đơn cho dòng "Trừ ví"/"Hoàn lại ví" của lịch sử thao tác — nhật ký chỉ lưu `invoiceId`. */
  async invoiceNumbers(tx: Prisma.TransactionClient, tenantId: string, invoiceIds: string[]): Promise<Map<string, string>> {
    if (invoiceIds.length === 0) return new Map();
    const rows = await tx.invoice.findMany({ where: { tenantId, id: { in: invoiceIds } }, select: { id: true, invoiceNo: true } });
    return new Map(rows.map((r) => [r.id, r.invoiceNo]));
  }

  /** Trang "Ví tạm ứng" tổng hợp — `q` khớp `patientCode`/`phone` (startsWith, `qRaw`) hoặc tên đã
   * bỏ dấu (`qNormalized`, cùng cơ chế PAT-02). */
  listWallets(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { qRaw?: string; qNormalized?: string; status?: PatientWalletStatus; cursor?: string; take: number },
  ): Promise<WalletListRow[]> {
    const where: Prisma.PatientWalletWhereInput = { tenantId, deletedAt: null };
    if (params.status) where.status = params.status;
    if (params.qRaw) {
      where.patient = {
        OR: [
          { patientCode: { startsWith: params.qRaw, mode: 'insensitive' } },
          { phone: { startsWith: params.qRaw } },
          { searchKey: { contains: params.qNormalized } },
        ],
      };
    }
    return tx.patientWallet.findMany({
      where,
      include: { patient: { select: { patientCode: true, fullName: true, phone: true } } },
      orderBy: { id: 'desc' },
      take: params.take,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  /** KPI trang "Ví tạm ứng" — tính trên TOÀN BỘ dữ liệu, không phụ thuộc bộ lọc/phân trang của `listWallets()`. */
  async getOverallStats(tx: Prisma.TransactionClient, tenantId: string, todayStartUtc: Date, todayEndUtc: Date): Promise<WalletOverallStats> {
    const [balanceAgg, activeWalletCount, toppedUpAgg, deductedAgg] = await Promise.all([
      tx.patientWallet.aggregate({ where: { tenantId, deletedAt: null, status: 'ACTIVE' }, _sum: { balance: true } }),
      tx.patientWallet.count({ where: { tenantId, deletedAt: null, status: 'ACTIVE' } }),
      tx.walletTransaction.aggregate({
        where: { tenantId, deletedAt: null, type: 'TOPUP', createdAt: { gte: todayStartUtc, lt: todayEndUtc } },
        _sum: { amount: true },
      }),
      tx.walletTransaction.aggregate({
        where: { tenantId, deletedAt: null, type: 'DEDUCT', createdAt: { gte: todayStartUtc, lt: todayEndUtc } },
        _sum: { amount: true },
      }),
    ]);
    return {
      totalHeldBalance: balanceAgg._sum.balance ?? 0n,
      activeWalletCount,
      toppedUpToday: toppedUpAgg._sum.amount ?? 0n,
      deductedToday: deductedAgg._sum.amount ?? 0n,
    };
  }
}
