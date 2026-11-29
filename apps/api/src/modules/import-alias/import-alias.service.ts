import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ImportAliasRepository } from './import-alias.repository';

/** Nhập mặt hàng vào Bảng giá (#306 GĐ5): `alias_key` = `<loại mặt hàng>|<tên chuẩn hoá>`, `target_ref` = mã mặt hàng. */
export const IMPORT_ALIAS_DOMAIN_PRICE_ITEM = 'price_item';

/** Nhập Lịch làm việc (#306 GĐ6): ký hiệu ca (`alias_key` = `WORK_SHIFT|<ký hiệu chuẩn hoá>`, `target_ref` = id ca) và tên nhân viên (`STAFF|<tên chuẩn hoá>`, `target_ref` = id tài khoản). */
export const IMPORT_ALIAS_DOMAIN_WORK_SHIFT = 'work_shift_symbol';
export const IMPORT_ALIAS_DOMAIN_WORK_STAFF = 'work_staff_name';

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

  /** Khoá tên → mã đã được ghép trước đó (cả công ty) của một chỗ nhập. */
  async aliasesOf(tx: Prisma.TransactionClient, tenantId: string, domain: string): Promise<Map<string, string>> {
    const rows = await this.repository.listByDomain(tx, tenantId, domain);
    return new Map(rows.map((r) => [r.aliasKey, r.targetRef]));
  }

  async saveAliases(tx: Prisma.TransactionClient, tenantId: string, actorId: string, domain: string, items: readonly CatalogAliasToSave[]): Promise<void> {
    for (const item of items) await this.repository.upsert(tx, tenantId, actorId, domain, item.key, item.label.slice(0, 400), item.code);
  }

  catalogAliases(tx: Prisma.TransactionClient, tenantId: string): Promise<Map<string, string>> {
    return this.aliasesOf(tx, tenantId, IMPORT_ALIAS_DOMAIN_CATALOG);
  }

  saveCatalogAliases(tx: Prisma.TransactionClient, tenantId: string, actorId: string, items: readonly CatalogAliasToSave[]): Promise<void> {
    return this.saveAliases(tx, tenantId, actorId, IMPORT_ALIAS_DOMAIN_CATALOG, items);
  }
}
