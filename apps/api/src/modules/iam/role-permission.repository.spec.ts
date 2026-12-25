import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import type { DataScope } from '@nexamed/shared';
import { RolePermissionRepository } from './role-permission.repository';

/** Số truy vấn khi lưu ma trận không được tăng theo số quyền: ghi từng dòng làm máy chậm vượt hạn 5 giây của transaction (docs/DECISIONS.md #350). */
describe('RolePermissionRepository.replaceMatrix', () => {
  const entry = (n: number, dataScope: DataScope) => ({ permissionId: `p${n}`, dataScope });

  function fakeTx(existing: { id: string; permissionId: string; dataScope: DataScope; deletedAt: Date | null }[]) {
    const rolePermission = {
      findMany: vi.fn().mockResolvedValue(existing),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    };
    return { rolePermission, tx: { rolePermission } as unknown as Prisma.TransactionClient };
  }

  it('200 quyền mới → một lần ghi', async () => {
    const { tx, rolePermission } = fakeTx([]);
    await new RolePermissionRepository().replaceMatrix(tx, 't', 'r', 'a', Array.from({ length: 200 }, (_, i) => entry(i, 'global')));
    expect(rolePermission.createMany).toHaveBeenCalledTimes(1);
    expect(rolePermission.createMany.mock.calls[0]![0].data).toHaveLength(200);
    expect(rolePermission.updateMany).not.toHaveBeenCalled();
  });

  it('thu hồi, đổi phạm vi, hồi sinh gom theo nhóm; dòng không đổi thì không đụng', async () => {
    const live = (n: number, dataScope: DataScope) => ({ id: `id${n}`, permissionId: `p${n}`, dataScope, deletedAt: null });
    const { tx, rolePermission } = fakeTx([live(1, 'global'), live(2, 'global'), live(3, 'global'), { ...live(4, 'personal'), deletedAt: new Date() }]);
    await new RolePermissionRepository().replaceMatrix(tx, 't', 'r', 'a', [entry(1, 'none'), entry(2, 'global'), entry(3, 'personal'), entry(4, 'personal')]);

    const calls = rolePermission.updateMany.mock.calls.map(([arg]) => ({ ids: arg.where.id.in, tenantId: arg.where.tenantId, scope: arg.data.dataScope, revoked: arg.data.deletedAt !== null }));
    expect(calls).toEqual([
      { ids: ['id1'], tenantId: 't', scope: undefined, revoked: true },
      { ids: ['id3', 'id4'], tenantId: 't', scope: 'personal', revoked: false },
    ]);
    expect(rolePermission.createMany).not.toHaveBeenCalled();
  });
});
