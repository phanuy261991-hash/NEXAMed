import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { DEFAULT_VACCINATION_INTEROP_SETTINGS, vaccinationInteropSettingsSchema, type VaccinationInteropSettings } from '@nexamed/shared';

const SETTINGS_KEY = 'vaccination_interop';

export interface InteropAccountSummary {
  facilityName: string;
  username: string;
  verifiedAt: Date | null;
}

/** Bản CÓ mật khẩu/token mã hoá: chỉ dùng trong dịch vụ gọi hệ thống quốc gia, không đi ra API. */
export interface InteropAccountSecret extends InteropAccountSummary {
  id: string;
  passwordEnc: Buffer;
  tokenEnc: Buffer | null;
  tokenIssuedAt: Date | null;
}

const CLEAR_LOGIN = { tokenEnc: null, tokenIssuedAt: null, verifiedAt: null } as const;

/** Cấu hình liên thông tiêm chủng (`tenant_setting`, chung công ty) và tài khoản theo chi nhánh (`vaccination_interop_credential`), docs/DECISIONS.md #353. */
@Injectable()
export class VaccinationInteropRepository {
  async getSettings(tx: Prisma.TransactionClient, tenantId: string): Promise<VaccinationInteropSettings> {
    const row = await tx.tenantSetting.findFirst({ where: { tenantId, key: SETTINGS_KEY } });
    const parsed = vaccinationInteropSettingsSchema.partial().safeParse(row?.valueJson ?? {});
    return { ...DEFAULT_VACCINATION_INTEROP_SETTINGS, ...(parsed.success ? parsed.data : {}) };
  }

  upsertSettings(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: VaccinationInteropSettings) {
    return tx.tenantSetting.upsert({
      where: { tenantId_key: { tenantId, key: SETTINGS_KEY } },
      create: { tenantId, key: SETTINGS_KEY, valueJson: value, createdBy: actorId, updatedBy: actorId },
      update: { valueJson: value, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  async listAccounts(tx: Prisma.TransactionClient, tenantId: string): Promise<Map<string, InteropAccountSummary>> {
    const rows = await tx.vaccinationInteropCredential.findMany({
      where: { tenantId, deletedAt: null },
      select: { branchId: true, facilityName: true, username: true, verifiedAt: true },
    });
    return new Map(rows.map(({ branchId, ...account }) => [branchId, account]));
  }

  async hasVerifiedAccount(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    return (await tx.vaccinationInteropCredential.count({ where: { tenantId, deletedAt: null, verifiedAt: { not: null } } })) > 0;
  }

  async findAccountSecret(tx: Prisma.TransactionClient, tenantId: string, branchId: string): Promise<InteropAccountSecret | null> {
    const row = await tx.vaccinationInteropCredential.findFirst({ where: { tenantId, branchId, deletedAt: null } });
    if (!row) return null;
    return {
      id: row.id,
      facilityName: row.facilityName,
      username: row.username,
      verifiedAt: row.verifiedAt,
      passwordEnc: Buffer.from(row.passwordEnc),
      tokenEnc: row.tokenEnc ? Buffer.from(row.tokenEnc) : null,
      tokenIssuedAt: row.tokenIssuedAt,
    };
  }

  createAccount(tx: Prisma.TransactionClient, tenantId: string, actorId: string, branchId: string, data: { facilityName: string; username: string; passwordEnc: Buffer }) {
    return tx.vaccinationInteropCredential.create({ data: { tenantId, branchId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  /** `clearLogin`: tài khoản hoặc mật khẩu đổi nên token và lần kết nối thành công cũ không còn đúng. */
  updateAccount(tx: Prisma.TransactionClient, tenantId: string, actorId: string, branchId: string, data: { facilityName: string; username: string; passwordEnc?: Buffer }, clearLogin: boolean) {
    return tx.vaccinationInteropCredential.updateMany({
      where: { tenantId, branchId, deletedAt: null },
      data: { ...data, ...(clearLogin ? CLEAR_LOGIN : {}), updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Lưu token vừa nhận. Khớp `passwordEnc` của lần đăng nhập: tài khoản bị đổi trong lúc chờ mạng thì không ghi đè. */
  setToken(tx: Prisma.TransactionClient, tenantId: string, actorId: string, account: InteropAccountSecret, tokenEnc: Buffer, at: Date) {
    return tx.vaccinationInteropCredential.updateMany({
      where: { tenantId, id: account.id, username: account.username, passwordEnc: account.passwordEnc, deletedAt: null },
      data: { tokenEnc, tokenIssuedAt: at, verifiedAt: at, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Bỏ token và dấu "đã kết nối" của một tài khoản (bị từ chối đăng nhập) hoặc của mọi chi nhánh (đổi địa chỉ máy chủ). */
  clearLogin(tx: Prisma.TransactionClient, tenantId: string, actorId: string, account?: InteropAccountSecret) {
    return tx.vaccinationInteropCredential.updateMany({
      where: { tenantId, deletedAt: null, ...(account ? { id: account.id, username: account.username, passwordEnc: account.passwordEnc } : {}) },
      data: { ...CLEAR_LOGIN, updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
