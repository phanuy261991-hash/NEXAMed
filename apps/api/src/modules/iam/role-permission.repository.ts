import { Injectable } from '@nestjs/common';
import type { Permission, Prisma, RolePermission } from '@prisma/client';
import { PERMISSIONS, permissionKey } from '@nexamed/core';
import type { DataScope } from '@nexamed/shared';

const KNOWN_PERMISSION_KEYS: ReadonlySet<string> = new Set(PERMISSIONS.map((p) => permissionKey(p)));

/**
 * Ma trận `role_permission` cho MỘT vai trò (ADM-07). Tách khỏi `RoleRepository` vì đọc/ghi bảng
 * khác (`role_permission` + `permission`), cùng tinh thần `PatientRepository` vs
 * `code-sequence.repository.ts` tách theo bảng — .claude/docs/coding-standards.md.
 */
@Injectable()
export class RolePermissionRepository {
  /**
   * Danh mục `permission` — không `tenant_id` (toàn hệ thống, giống `icd10_catalog`). Chỉ trả quyền CÒN được khai báo trong code: quyền đã bỏ (vd. `paraclinical_result.*`
   * sau khi tách 2 menu, #215) vẫn nằm lại trong bảng nhưng không còn hiện ở màn phân quyền.
   */
  async listCatalog(tx: Prisma.TransactionClient): Promise<Permission[]> {
    const all = await tx.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
    return all.filter((p) => KNOWN_PERMISSION_KEYS.has(permissionKey(p)));
  }

  listForRole(tx: Prisma.TransactionClient, tenantId: string, roleId: string): Promise<RolePermission[]> {
    return tx.rolePermission.findMany({ where: { tenantId, roleId, deletedAt: null } });
  }

  /**
   * Ghi đè toàn bộ ma trận của một vai trò trong MỘT transaction: `dataScope='none'` thì soft-delete dòng
   * đang hiệu lực (nếu có); ngược lại cấp/đổi scope. Unique `(tenant_id, role_id, permission_id)` KHÔNG
   * phải partial nên dòng đã thu hồi (soft-delete) vẫn chiếm khoá — cấp LẠI một quyền từng thu hồi phải
   * HỒI SINH dòng cũ (`deleted_at = NULL`) chứ không `create` dòng mới (trước đây vỡ unique → 500
   * INTERNAL_ERROR, phát hiện qua test quét toàn bộ ma trận, docs/DECISIONS.md #207). Không dùng optimistic
   * lock theo `version` từng dòng — khoá lạc quan nằm ở `role.version` (xem `RoleService.updateRoleMatrix`).
   *
   * Ghi theo NHÓM (tối đa vài truy vấn), không ghi từng dòng: ma trận hơn 100 quyền ghi nối tiếp thì máy chậm vượt hạn 5 giây của transaction, cả lần lưu bị huỷ với lỗi 500 (docs/DECISIONS.md #350).
   */
  async replaceMatrix(
    tx: Prisma.TransactionClient,
    tenantId: string,
    roleId: string,
    actorId: string,
    entries: readonly { permissionId: string; dataScope: DataScope }[],
  ): Promise<void> {
    // Lấy CẢ dòng đã soft-delete (khác `listForRole`) để biết dòng nào đang chiếm khoá unique.
    const existing = await tx.rolePermission.findMany({ where: { tenantId, roleId } });
    const existingByPermissionId = new Map(existing.map((rp) => [rp.permissionId, rp]));

    const revokedIds: string[] = [];
    const idsByNewScope = new Map<DataScope, string[]>();
    const created: Prisma.RolePermissionCreateManyInput[] = [];
    // Gửi trùng một quyền thì lấy phạm vi cuối cùng.
    for (const [permissionId, dataScope] of new Map(entries.map((e) => [e.permissionId, e.dataScope]))) {
      const current = existingByPermissionId.get(permissionId);
      if (dataScope === 'none') {
        if (current && current.deletedAt === null) revokedIds.push(current.id);
      } else if (!current) {
        created.push({ tenantId, roleId, permissionId, dataScope, createdBy: actorId, updatedBy: actorId });
      } else if (current.deletedAt !== null || current.dataScope !== dataScope) {
        // Đổi phạm vi, hoặc hồi sinh dòng đã thu hồi trước đó.
        idsByNewScope.set(dataScope, [...(idsByNewScope.get(dataScope) ?? []), current.id]);
      }
    }

    if (revokedIds.length > 0) {
      await tx.rolePermission.updateMany({
        where: { tenantId, id: { in: revokedIds } },
        data: { deletedAt: new Date(), deletedReason: 'matrix_updated', updatedBy: actorId, version: { increment: 1 } },
      });
    }
    for (const [dataScope, ids] of idsByNewScope) {
      await tx.rolePermission.updateMany({
        where: { tenantId, id: { in: ids } },
        data: { dataScope, deletedAt: null, deletedReason: null, updatedBy: actorId, version: { increment: 1 } },
      });
    }
    if (created.length > 0) await tx.rolePermission.createMany({ data: created });
  }
}
