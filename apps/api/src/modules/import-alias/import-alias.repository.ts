import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export interface ImportAliasRow {
  aliasKey: string;
  targetRef: string;
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `import_alias` (docs/DECISIONS.md #306 giai đoạn 3). Chung cả công ty (không `branch_id`); mọi truy vấn lọc `tenant_id` tường minh,
 * RLS là lớp thứ hai. Đây chỉ là sổ "nhớ lựa chọn" nên ghi kiểu upsert nguyên tử (lần chọn sau cùng thắng), không cần khoá lạc quan theo `version` như dữ liệu nghiệp vụ.
 */
@Injectable()
export class ImportAliasRepository {
  async listByDomain(tx: Prisma.TransactionClient, tenantId: string, domain: string): Promise<ImportAliasRow[]> {
    const rows = await tx.importAlias.findMany({ where: { tenantId, domain, deletedAt: null }, select: { aliasKey: true, targetRef: true } });
    return rows;
  }

  /** Thêm hoặc đổi mục được ghép của một tên; chạy song song hai lần nhập cùng tên không gây lỗi trùng khoá. */
  async upsert(tx: Prisma.TransactionClient, tenantId: string, actorId: string, domain: string, aliasKey: string, aliasLabel: string, targetRef: string): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO import_alias (tenant_id, domain, alias_key, alias_label, target_ref, created_by, updated_by)
      VALUES (${tenantId}::uuid, ${domain}, ${aliasKey}, ${aliasLabel}, ${targetRef}, ${actorId}::uuid, ${actorId}::uuid)
      ON CONFLICT (tenant_id, domain, alias_key) WHERE deleted_at IS NULL
      DO UPDATE SET target_ref = EXCLUDED.target_ref, alias_label = EXCLUDED.alias_label, updated_by = EXCLUDED.updated_by, updated_at = now(), version = import_alias.version + 1
      WHERE import_alias.target_ref <> EXCLUDED.target_ref`;
  }
}
