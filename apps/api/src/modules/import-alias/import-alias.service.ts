import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ImportAliasRepository } from './import-alias.repository';

/** Chỗ nhập dùng danh mục dùng chung: `alias_key` = `<danh mục>|<tên chuẩn hoá>`, `target_ref` = mã mục danh mục. Chỗ nhập khác (mặt hàng, ca, nhân viên) thêm domain riêng. */
export const IMPORT_ALIAS_DOMAIN_CATALOG = 'catalog';

export interface CatalogAliasToSave {
  key: string;
  label: string;
  code: string;
}

/** "Nhớ" lựa chọn ghép tên của Nhập Excel (docs/DECISIONS.md #306 giai đoạn 3). Chạy trong transaction của người gọi — không mở transaction riêng. */
@Injectable()
export class ImportAliasService {
  constructor(private readonly repository: ImportAliasRepository) {}

  /** Khoá tên → mã mục danh mục đã được ghép trước đó (cả công ty). */
  async catalogAliases(tx: Prisma.TransactionClient, tenantId: string): Promise<Map<string, string>> {
    const rows = await this.repository.listByDomain(tx, tenantId, IMPORT_ALIAS_DOMAIN_CATALOG);
    return new Map(rows.map((r) => [r.aliasKey, r.targetRef]));
  }

  async saveCatalogAliases(tx: Prisma.TransactionClient, tenantId: string, actorId: string, items: readonly CatalogAliasToSave[]): Promise<void> {
    for (const item of items) await this.repository.upsert(tx, tenantId, actorId, IMPORT_ALIAS_DOMAIN_CATALOG, item.key, item.label.slice(0, 400), item.code);
  }
}
