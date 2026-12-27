import { Injectable } from '@nestjs/common';
import type { Prisma, UserAccount } from '@prisma/client';
import { userBranchWhere } from '../../infrastructure/persistence/branch-membership.helper';
import { escapeLikePattern } from '../../common/like-pattern';

export interface CreateUserAccountData {
  username: string;
  passwordHash: string;
  fullName: string;
  displayName: string;
  licenseNo: string | null;
  licenseIssuedAt: Date | null;
  licenseIssuedPlace: string | null;
  departmentId: string | null;
  defaultRoomId: string | null;
  employeeCode: string | null;
  phone: string | null;
  email: string | null;
  dob: Date | null;
  gender: string | null;
  academicTitleCode: string | null;
  positionCode: string | null;
  employmentStatusCode: string | null;
  employmentTypeCode: string | null;
  canSignMedicalRecord: boolean;
  mustChangePassword: boolean;
  isActive: boolean;
}

export interface UpdateUserAccountData {
  fullName?: string;
  displayName?: string;
  licenseNo?: string | null;
  licenseIssuedAt?: Date | null;
  licenseIssuedPlace?: string | null;
  departmentId?: string | null;
  defaultRoomId?: string | null;
  phone?: string | null;
  email?: string | null;
  dob?: Date | null;
  gender?: string | null;
  academicTitleCode?: string | null;
  positionCode?: string | null;
  employmentStatusCode?: string | null;
  employmentTypeCode?: string | null;
  canSignMedicalRecord?: boolean;
  mustChangePassword?: boolean;
  isActive?: boolean;
  passwordHash?: string;
  /** Chỉ `UserAccountService.uploadSignature()` gán field này — không đi qua `updateUserAccountRequestSchema` (đúng khuôn `patient.photoKey`). */
  signatureKey?: string | null;
  /** Chỉ `UserAccountService.resetPassword()` gán 3 field này — xoá khoá tạm khi admin đặt lại mật khẩu, xem `resetLoginAttempts()` (`@nexamed/core`). */
  failedLoginCount?: number;
  lastFailedLoginAt?: Date | null;
  lockedUntil?: Date | null;
  /** Khoá luỹ tiến → vĩnh viễn (#239) — gán cùng 3 field trên qua `resetStaffLoginAttempts()` (`@nexamed/core`). */
  lockoutLevel?: number;
  lockedPermanentlyAt?: Date | null;
  /** Khoá thông minh theo máy quen (#259) — xoá cùng lúc qua `resetFamiliarLoginAttempts()` (`@nexamed/core`). */
  familiarFailedLoginCount?: number;
  familiarLastFailedLoginAt?: Date | null;
  familiarLockedUntil?: Date | null;
}

/**
 * CRUD tài khoản + gán vai trò (S2-07, ADM-01) — chỗ DUY NHẤT gọi Prisma cho `user_account`
 * ngoài phần đăng nhập (đã có `UserAccountAuthRepository`, không lặp lại ở đây — xem
 * .claude/docs/coding-standards.md).
 */
@Injectable()
export class UserAccountRepository {
  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateUserAccountData): Promise<UserAccount> {
    return tx.userAccount.create({
      data: {
        tenantId,
        username: data.username,
        passwordHash: data.passwordHash,
        fullName: data.fullName,
        displayName: data.displayName,
        licenseNo: data.licenseNo,
        licenseIssuedAt: data.licenseIssuedAt,
        licenseIssuedPlace: data.licenseIssuedPlace,
        departmentId: data.departmentId,
        defaultRoomId: data.defaultRoomId,
        employeeCode: data.employeeCode,
        phone: data.phone,
        email: data.email,
        dob: data.dob,
        gender: data.gender,
        academicTitleCode: data.academicTitleCode,
        positionCode: data.positionCode,
        employmentStatusCode: data.employmentStatusCode,
        employmentTypeCode: data.employmentTypeCode,
        canSignMedicalRecord: data.canSignMedicalRecord,
        mustChangePassword: data.mustChangePassword,
        isActive: data.isActive,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<UserAccount | null> {
    return tx.userAccount.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  list(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { cursor?: string; take: number; q?: string },
  ): Promise<UserAccount[]> {
    const q = params.q?.trim() ? escapeLikePattern(params.q.trim()) : undefined;
    return tx.userAccount.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { username: { contains: q, mode: 'insensitive' } },
                { employeeCode: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { id: 'asc' },
      take: params.take,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  /**
   * Tra nhiều tài khoản ACTIVE theo `employeeCode` cùng lúc — dùng cho Nhập Excel "Lịch làm việc
   * nhân viên" (chỉ khớp tài khoản còn hoạt động, đúng phạm vi trang chỉ liệt kê nhân viên active).
   * `employeeCode` không unique-index riêng nhưng `code_sequence` sinh ra thực tế luôn duy nhất
   * trong tenant (S2-07 mở rộng #063) — không cần xử lý trùng.
   */
  /** Nhân viên đang hoạt động được làm việc ở chi nhánh (#231) — để ghép TÊN trong file Excel lịch làm việc với tài khoản (#306 GĐ6). */
  async listActiveInBranch(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
  ): Promise<{ id: string; fullName: string; displayName: string | null; username: string; employeeCode: string | null }[]> {
    const branchWhere = await userBranchWhere(tx, tenantId, branchId);
    return tx.userAccount.findMany({
      where: { tenantId, deletedAt: null, isActive: true, ...branchWhere },
      select: { id: true, fullName: true, displayName: true, username: true, employeeCode: true },
      orderBy: { fullName: 'asc' },
    });
  }

  findActiveByEmployeeCodes(tx: Prisma.TransactionClient, tenantId: string, employeeCodes: string[]): Promise<UserAccount[]> {
    if (employeeCodes.length === 0) return Promise.resolve([]);
    return tx.userAccount.findMany({ where: { tenantId, employeeCode: { in: employeeCodes }, isActive: true, deletedAt: null } });
  }

  /** `updateMany` + kiểm `count` — cùng lý do `PatientRepository.updateIfVersionMatches`. */
  async updateIfVersionMatches(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    data: UpdateUserAccountData,
  ): Promise<number> {
    const result = await tx.userAccount.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  createUserRoles(tx: Prisma.TransactionClient, tenantId: string, actorId: string, userId: string, roleIds: readonly string[]): Promise<Prisma.BatchPayload> {
    return tx.userRole.createMany({
      data: roleIds.map((roleId) => ({ tenantId, userId, roleId, createdBy: actorId, updatedBy: actorId })),
    });
  }

  async findLicenseNo(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<string | null> {
    const row = await tx.userAccount.findFirst({ where: { tenantId, id, deletedAt: null }, select: { licenseNo: true } });
    return row?.licenseNo?.trim() || null;
  }

  /**
   * Bác sĩ đang active — phục vụ `DoctorDirectoryPort` (S2-09, cột bác sĩ trên màn hình Lịch
   * hẹn). Sắp theo `fullName` để cột trên lưới ổn định thứ tự (khác `list()` sắp theo `id`, mục
   * đích khác nhau — đây phục vụ hiển thị, không phải phân trang).
   */
  async listActiveDoctors(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
  ): Promise<{ id: string; fullName: string; displayName: string | null; departmentId: string | null; licenseNo: string | null }[]> {
    // Chỉ bác sĩ được làm việc ở chi nhánh đang chọn (docs/DECISIONS.md #231).
    const branchWhere = await userBranchWhere(tx, tenantId, branchId);
    const rows = await tx.userAccount.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isActive: true,
        userRoles: { some: { deletedAt: null, role: { tenantId, deletedAt: null, name: 'doctor' } } },
        ...branchWhere,
      },
      select: { id: true, fullName: true, displayName: true, departmentId: true, licenseNo: true },
      orderBy: { fullName: 'asc' },
    });
    return rows;
  }

  /**
   * Tài khoản đang hoạt động có quyền `<module>.<action>` qua BẤT KỲ vai trò nào (không xét data_scope) — phục vụ ô "Bác sĩ duyệt kết quả" của Cận lâm sàng GĐ4.
   * Cùng điều kiện lọc `deletedAt: null` ở cả 3 tầng như `findScopesForUserPermission` (quyền đã thu hồi không được tính).
   */
  async listActiveUsersWithPermission(
    tx: Prisma.TransactionClient,
    tenantId: string,
    module: string,
    action: string,
    /** Điều kiện bổ sung (vd lọc theo chi nhánh qua `userBranchWhere`). */
    extraWhere: Prisma.UserAccountWhereInput = {},
  ): Promise<{ id: string; fullName: string; displayName: string | null; licenseNo: string | null }[]> {
    return tx.userAccount.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isActive: true,
        ...extraWhere,
        userRoles: {
          some: {
            tenantId,
            deletedAt: null,
            role: { tenantId, deletedAt: null, rolePermissions: { some: { tenantId, deletedAt: null, permission: { module, action } } } },
          },
        },
      },
      select: { id: true, fullName: true, displayName: true, licenseNo: true },
      orderBy: { fullName: 'asc' },
    });
  }

  /** "Hàng đợi ảo" (#064) — Khoa của một bác sĩ cụ thể, phục vụ `DoctorDirectoryPort.getDoctorDepartmentId`. `null` nếu không tồn tại/không active hoặc chưa gán Khoa. */
  async findDepartmentId(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<string | null> {
    const row = await tx.userAccount.findFirst({
      where: { tenantId, id: userId, deletedAt: null, isActive: true },
      select: { departmentId: true },
    });
    return row?.departmentId ?? null;
  }

  /**
   * Tên hiển thị theo id, phục vụ `DoctorDirectoryPort.getUserFullNames` — không lọc `isActive`/
   * `deletedAt` (khác `findDepartmentId`) vì mục đích chỉ để hiển thị tên đã từng thao tác (ví dụ
   * "Người tiếp nhận"), kể cả tài khoản sau này bị vô hiệu hoá/xoá thì tên cũ vẫn nên hiện đúng.
   * Ưu tiên `displayName` (#082) nếu tài khoản đã có, `fullName` là fallback cho tài khoản cũ.
   */
  async findFullNamesByIds(tx: Prisma.TransactionClient, tenantId: string, userIds: readonly string[]): Promise<{ id: string; fullName: string }[]> {
    if (userIds.length === 0) return [];
    const rows = await tx.userAccount.findMany({
      where: { tenantId, id: { in: [...userIds] } },
      select: { id: true, fullName: true, displayName: true },
    });
    return rows.map((r) => ({ id: r.id, fullName: r.displayName ?? r.fullName }));
  }

  /**
   * Gỡ toàn bộ gán vai trò hiện có (soft-delete — .claude/docs/data-model.md cấm xoá cứng,
   * quyền DB `nexamed_app` cũng không có `DELETE`). UNIQUE(tenant_id, user_id, role_id) đã đổi
   * thành PARTIAL (`WHERE deleted_at IS NULL`, migration `*_user_role_partial_unique_s2_07`) nên
   * gán lại đúng vai trò vừa gỡ ở lần đổi sau không vi phạm constraint.
   */
  softDeleteAllUserRoles(tx: Prisma.TransactionClient, tenantId: string, actorId: string, userId: string): Promise<Prisma.BatchPayload> {
    return tx.userRole.updateMany({
      where: { tenantId, userId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'role_reassigned', updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
