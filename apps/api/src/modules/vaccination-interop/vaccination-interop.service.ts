import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import {
  BRANCH_DIRECTORY_PORT,
  ENCRYPTION_KEY_GUARD_PORT,
  IMMUNIZATION_GATEWAY_PORT,
  immunizationNextLoginAt,
  immunizationTokenUsable,
  VaccinationInteropPasswordRequiredError,
  VaccinationInteropSendLockedError,
  type BranchDirectoryPort,
  type EncryptionKeyGuardPort,
  type EPrescriptionGatewayEndpoint,
  type ImmunizationGatewayPort,
} from '@nexamed/core';
import type {
  InteropActionResult,
  ListVaccinationInteropAccountsResponse,
  SaveVaccinationInteropAccountRequest,
  UpdateVaccinationInteropSettingsRequest,
  VaccinationInteropSettings,
  VaccinationInteropSettingsResponse,
  VaccinationInteropStatus,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { encryptPii, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { VaccinationInteropRepository, type InteropAccountSecret } from './vaccination-interop.repository';

const TIMEOUT_MS = 20_000;
const KEY_MISMATCH = 'Không đọc được mật khẩu đã lưu (khoá mã hoá của máy chủ đã đổi). Nhập lại mật khẩu ở Cấu hình hệ thống, mục "Liên thông tiêm chủng".';

/** Token để gửi, hoặc lý do chưa có. `WAIT`: vừa lấy token chưa đủ 15 phút nên chưa được lấy lại. */
export type ImmunizationTokenResult =
  | { kind: 'ok'; token: string; facilityName: string }
  | { kind: 'fail'; outcome: 'NOT_CONFIGURED' | 'REJECTED' | 'UNREACHABLE'; message: string; errors: string[] }
  | { kind: 'wait'; until: Date };

export const immunizationEndpoint = (settings: VaccinationInteropSettings): EPrescriptionGatewayEndpoint => ({ baseUrl: settings.gatewayUrl, timeoutMs: TIMEOUT_MS });

const vnTime = (d: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(d);

/**
 * Cấu hình liên thông tiêm chủng quốc gia (docs/DECISIONS.md #353). Công tắc và địa chỉ máy chủ CHUNG công ty; tài khoản THEO CHI NHÁNH (chi nhánh lạ → 404). Mật khẩu và token mã
 * hoá, không trả về, không vào nhật ký. Gửi thật chỉ bật được khi có tài khoản đã đăng nhập thử thành công. KHÔNG gọi hệ thống quốc gia trong transaction.
 */
@Injectable()
export class VaccinationInteropService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinationInteropRepository,
    private readonly configService: ConfigService,
    @Inject(BRANCH_DIRECTORY_PORT) private readonly branchDirectory: BranchDirectoryPort,
    @Inject(IMMUNIZATION_GATEWAY_PORT) private readonly gateway: ImmunizationGatewayPort,
    @Inject(ENCRYPTION_KEY_GUARD_PORT) private readonly encryptionKeyGuard: EncryptionKeyGuardPort,
  ) {}

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }

  getRawSettings(tenantId: string): Promise<VaccinationInteropSettings> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.getSettings(tx, tenantId));
  }

  async getStatus(tenantId: string): Promise<VaccinationInteropStatus> {
    return { enabled: (await this.getRawSettings(tenantId)).enabled };
  }

  getSettings(tenantId: string): Promise<VaccinationInteropSettingsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      ...(await this.repository.getSettings(tx, tenantId)),
      canEnableSend: await this.repository.hasVerifiedAccount(tx, tenantId),
    }));
  }

  updateSettings(tenantId: string, actorId: string, dto: UpdateVaccinationInteropSettingsRequest, meta: RequestMeta): Promise<VaccinationInteropSettingsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const before = await this.repository.getSettings(tx, tenantId);
      // Đổi địa chỉ: mọi tài khoản phải kiểm tra kết nối lại với máy chủ mới, nên tắt gửi.
      const urlChanged = before.gatewayUrl !== dto.gatewayUrl;
      if (urlChanged) await this.repository.clearLogin(tx, tenantId, actorId);
      const canEnableSend = await this.repository.hasVerifiedAccount(tx, tenantId);
      const sendEnabled = dto.enabled && dto.sendEnabled && !urlChanged;
      if (sendEnabled && !before.sendEnabled && !canEnableSend) throw new VaccinationInteropSendLockedError();
      const next: VaccinationInteropSettings = { enabled: dto.enabled, sendEnabled, gatewayUrl: dto.gatewayUrl };
      await this.repository.upsertSettings(tx, tenantId, actorId, next);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccination_interop.settings_updated',
        entityType: 'tenant_setting',
        entityId: tenantId,
        beforeJson: before as unknown as Prisma.InputJsonValue,
        afterJson: next as unknown as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { ...next, canEnableSend };
    });
  }

  async listAccounts(tenantId: string): Promise<ListVaccinationInteropAccountsResponse> {
    const branches = await this.branchDirectory.listActiveBranchFacilityInfo(tenantId);
    const saved = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.listAccounts(tx, tenantId));
    return {
      items: branches.map((b) => {
        const account = saved.get(b.id);
        return {
          branchId: b.id,
          branchName: b.name,
          isDefault: b.isDefault,
          facilityName: account?.facilityName ?? null,
          username: account?.username ?? null,
          hasPassword: account !== undefined,
          verifiedAt: account?.verifiedAt?.toISOString() ?? null,
        };
      }),
    };
  }

  async saveAccount(tenantId: string, actorId: string, branchId: string, dto: SaveVaccinationInteropAccountRequest, meta: RequestMeta): Promise<ListVaccinationInteropAccountsResponse> {
    await this.assertBranch(tenantId, branchId);
    if (dto.password) await this.encryptionKeyGuard.assertWritable(tenantId);
    const passwordEnc = dto.password ? encryptPii(dto.password, this.encryptionKey()) : undefined;
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.repository.findAccountSecret(tx, tenantId, branchId);
      const data = { facilityName: dto.facilityName, username: dto.username };
      if (existing) {
        await this.repository.updateAccount(tx, tenantId, actorId, branchId, { ...data, ...(passwordEnc ? { passwordEnc } : {}) }, Boolean(passwordEnc) || existing.username !== dto.username);
      } else {
        if (!passwordEnc) throw new VaccinationInteropPasswordRequiredError();
        await this.repository.createAccount(tx, tenantId, actorId, branchId, { ...data, passwordEnc });
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccination_interop.account_saved',
        entityType: 'vaccination_interop_credential',
        entityId: branchId,
        beforeJson: { facilityName: existing?.facilityName ?? null, username: existing?.username ?? null },
        afterJson: { ...data, passwordChanged: Boolean(passwordEnc) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
    return this.listAccounts(tenantId);
  }

  /** "Kiểm tra kết nối": đăng nhập thật. Trả 200 cả khi hệ thống quốc gia từ chối, kết quả nằm ở `outcome`. */
  async testConnection(tenantId: string, actorId: string, branchId: string, meta: RequestMeta): Promise<InteropActionResult> {
    await this.assertBranch(tenantId, branchId);
    const settings = await this.getRawSettings(tenantId);
    const account = await this.findAccount(tenantId, branchId);
    const result = await this.testAccount(tenantId, actorId, account, settings);
    await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccination_interop.login',
        entityType: 'vaccination_interop_credential',
        entityId: branchId,
        afterJson: { outcome: result.outcome },
        ip: meta.ip,
        userAgent: meta.userAgent,
      }),
    );
    return result;
  }

  private async testAccount(tenantId: string, actorId: string, account: InteropAccountSecret | null, settings: VaccinationInteropSettings): Promise<InteropActionResult> {
    if (!account) return { outcome: 'NOT_CONFIGURED', message: 'Chưa nhập tài khoản của chi nhánh này.', errors: [] };
    const now = new Date();
    const next = immunizationNextLoginAt(account.tokenIssuedAt, now);
    if (next && account.verifiedAt) {
      return { outcome: 'OK', message: `Đã kết nối lúc ${vnTime(account.verifiedAt)}. Hệ thống quốc gia chỉ cho đăng nhập lại sau 15 phút, thử lại từ ${vnTime(next)}.`, errors: [] };
    }
    const login = await this.login(tenantId, actorId, account, settings);
    if (login.kind === 'ok') return { outcome: 'OK', message: `Đã đăng nhập được bằng tài khoản ${account.username}. Chưa gửi mũi tiêm nào.`, errors: [] };
    return { outcome: login.outcome, message: login.message, errors: login.errors };
  }

  /** Token để gửi mũi tiêm của chi nhánh. Chỉ dùng tài khoản đã kiểm tra kết nối thành công. `refresh`: token đang lưu vừa bị từ chối (401). */
  async ensureToken(tenantId: string, actorId: string, branchId: string, settings: VaccinationInteropSettings, refresh = false): Promise<ImmunizationTokenResult> {
    const account = await this.findAccount(tenantId, branchId);
    if (!account) return { kind: 'fail', outcome: 'NOT_CONFIGURED', message: 'Chi nhánh chưa nhập tài khoản tiêm chủng quốc gia.', errors: [] };
    if (!account.verifiedAt) return { kind: 'fail', outcome: 'NOT_CONFIGURED', message: 'Tài khoản tiêm chủng quốc gia của chi nhánh chưa kiểm tra kết nối thành công.', errors: [] };
    const now = new Date();
    if (!refresh && account.tokenEnc && immunizationTokenUsable(account.tokenIssuedAt, now)) {
      const token = tryDecryptPii(account.tokenEnc, this.encryptionKey());
      return token ? { kind: 'ok', token, facilityName: account.facilityName } : { kind: 'fail', outcome: 'NOT_CONFIGURED', message: KEY_MISMATCH, errors: [] };
    }
    const until = immunizationNextLoginAt(account.tokenIssuedAt, now);
    return until ? { kind: 'wait', until } : this.login(tenantId, actorId, account, settings);
  }

  private async login(tenantId: string, actorId: string, account: InteropAccountSecret, settings: VaccinationInteropSettings): Promise<Exclude<ImmunizationTokenResult, { kind: 'wait' }>> {
    const password = tryDecryptPii(account.passwordEnc, this.encryptionKey());
    if (password === null) return { kind: 'fail', outcome: 'NOT_CONFIGURED', message: KEY_MISMATCH, errors: [] };
    const res = await this.gateway.login(immunizationEndpoint(settings), { username: account.username, password });
    if (res.kind === 'unreachable') {
      return { kind: 'fail', outcome: 'UNREACHABLE', message: `Không kết nối được tới ${settings.gatewayUrl} (${res.message}). Kiểm tra mạng của máy chủ rồi thử lại.`, errors: [] };
    }
    if (res.kind === 'ok') {
      const tokenEnc = encryptPii(res.data.token, this.encryptionKey());
      await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.setToken(tx, tenantId, actorId, account, tokenEnc, new Date()));
      return { kind: 'ok', token: res.data.token, facilityName: account.facilityName };
    }
    await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.clearLogin(tx, tenantId, actorId, account));
    return { kind: 'fail', outcome: 'REJECTED', message: 'Hệ thống tiêm chủng quốc gia từ chối đăng nhập. Kiểm tra lại tài khoản và mật khẩu của chi nhánh.', errors: res.errors };
  }

  private findAccount(tenantId: string, branchId: string): Promise<InteropAccountSecret | null> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.findAccountSecret(tx, tenantId, branchId));
  }

  private async assertBranch(tenantId: string, branchId: string): Promise<void> {
    if (!(await this.branchDirectory.listActiveBranchFacilityInfo(tenantId)).some((b) => b.id === branchId)) throw new NotFoundException();
  }
}
