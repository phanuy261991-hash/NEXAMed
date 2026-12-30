import { Injectable } from '@nestjs/common';
import type { EncounterServiceItem, Prisma } from '@prisma/client';

export interface CreateEncounterServiceItemData {
  examTypeCode: string;
  examTypeName: string;
  priceTypeCode: string | null;
  unitCode: string | null;
  examTypePrice: bigint | null;
  quantity: number;
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `encounter_service_item` — module `reception` sở hữu hẳn bảng
 * này (khác `encounter`, chia sẻ qua `EncounterRepository`), cùng khuôn `VitalSignRepository`
 * (docs/DECISIONS.md #080).
 */
@Injectable()
export class EncounterServiceItemRepository {
  async createMany(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    encounterId: string,
    items: CreateEncounterServiceItemData[],
  ): Promise<Prisma.BatchPayload> {
    // Dịch vụ có tên hiển thị kín (#367) thì luôn lưu tên kín, không tin tên máy trạm gửi: tên này đi vào hàng đợi, hoá đơn, giấy in.
    const discreet = await tx.referenceCatalog.findMany({
      where: { tenantId, category: 'EXAM_TYPE', code: { in: items.map((i) => i.examTypeCode) }, discreetName: { not: null } },
      select: { code: true, discreetName: true },
    });
    const discreetNames = new Map(discreet.map((d) => [d.code, d.discreetName!]));
    return tx.encounterServiceItem.createMany({
      data: items.map((item) => ({
        tenantId,
        encounterId,
        examTypeCode: item.examTypeCode,
        examTypeName: discreetNames.get(item.examTypeCode) ?? item.examTypeName,
        priceTypeCode: item.priceTypeCode,
        unitCode: item.unitCode,
        examTypePrice: item.examTypePrice,
        quantity: item.quantity,
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }

  /**
   * Thu ngân cơ bản (Sprint 5/6) — đọc lại các dòng VỪA tạo (kèm `id` thật) ngay sau
   * `createMany()` (`createMany` không trả về bản ghi) để `InvoiceRepository.createFromServiceItems()`
   * biết `sourceServiceItemId`. Gọi trong CÙNG transaction với `createMany()` nên luôn thấy đủ.
   */
  findByEncounterId(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<EncounterServiceItem[]> {
    return tx.encounterServiceItem.findMany({
      where: { tenantId, encounterId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }
}
