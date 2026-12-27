import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** Danh sách người được kê đơn “N” (bảng `narcotic_prescriber`), chung cả công ty. */
@Injectable()
export class NarcoticSettingsRepository {
  listPrescribers(tx: Prisma.TransactionClient, tenantId: string) {
    return tx.narcoticPrescriber.findMany({
      where: { tenantId, deletedAt: null },
      select: { userId: true, user: { select: { fullName: true, displayName: true, licenseNo: true, isActive: true, deletedAt: true } } },
      orderBy: { user: { fullName: 'asc' } },
    });
  }

  /** Người đã có trong danh sách thì bỏ qua (hai người cùng thêm một lúc). */
  addPrescribers(tx: Prisma.TransactionClient, tenantId: string, actorId: string, userIds: readonly string[]) {
    return tx.narcoticPrescriber.createMany({ data: userIds.map((userId) => ({ tenantId, userId, createdBy: actorId, updatedBy: actorId })), skipDuplicates: true });
  }

  removePrescribers(tx: Prisma.TransactionClient, tenantId: string, actorId: string, userIds: readonly string[]) {
    return tx.narcoticPrescriber.updateMany({
      where: { tenantId, userId: { in: [...userIds] }, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'Bỏ khỏi danh sách người được kê đơn N', updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
