import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ContraceptiveType, ContraceptiveUse as UseRow, Prisma } from '@prisma/client';
import { ObgynInvalidError, stripVietnameseDiacritics } from '@nexamed/core';
import { DEFAULT_CONTRACEPTIVE_TYPES, type ContraceptiveSupply, type ContraceptiveTypeView, type ContraceptiveUse, type GynStaff, type GynSupplyOptionsResponse } from '@nexamed/shared';
import { userBranchWhere } from '../../infrastructure/persistence/branch-membership.helper';
import { signFileToken } from '../../infrastructure/storage/signed-url';
import { UserAccountRepository } from '../iam/user-account.repository';
import { InventoryBatchRepository } from '../inventory/inventory-batch.repository';
import { PatientDocumentRepository } from '../patient-document/patient-document.repository';
import { ContraceptiveRepository } from './contraceptive.repository';
import { dayOrNull, toDate, toDay, type GynActor } from './gyn-care-actor';

type Tx = Prisma.TransactionClient;
/** Đường dẫn ảnh chỉ sống đủ để mở, giao diện hỏi lại mỗi lần tải màn hình. */
const FILE_URL_TTL_SECONDS = 15 * 60;

const toTypeView = (t: ContraceptiveType): ContraceptiveTypeView => ({ code: t.id, name: t.name, group: t.methodGroup as ContraceptiveTypeView['group'], months: t.months, lateDays: t.lateDays, isDefault: false, isActive: t.isActive, version: t.version });

/** Phần dùng chung của tầm soát, tránh thai và phiếu thủ thuật (#368): người làm, loại tránh thai, mặt hàng và lô, tài liệu, dựng biện pháp để trả về. */
@Injectable()
export class GynSupportService {
  constructor(
    private readonly userRepository: UserAccountRepository,
    private readonly contraceptiveRepository: ContraceptiveRepository,
    private readonly batchRepository: InventoryBatchRepository,
    private readonly documentRepository: PatientDocumentRepository,
    private readonly configService: ConfigService,
  ) {}

  /** Người ghi được ở chi nhánh; `doctor` = ký được phiếu thủ thuật. */
  async listStaff(tx: Tx, actor: GynActor): Promise<GynStaff[]> {
    const where = await userBranchWhere(tx, actor.tenantId, actor.branchId);
    const doctors = await this.userRepository.listActiveUsersWithPermission(tx, actor.tenantId, 'procedure_record', 'update', where);
    const nurses = await this.userRepository.listActiveUsersWithPermission(tx, actor.tenantId, 'gyn_care', 'support', where);
    const signers = new Set(doctors.map((u) => u.id));
    const all = new Map([...doctors, ...nurses].map((u) => [u.id, { id: u.id, name: u.displayName ?? u.fullName, doctor: signers.has(u.id) }]));
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  async requireStaff(tx: Tx, actor: GynActor, userId: string, need: 'DOCTOR' | 'ANY'): Promise<GynStaff> {
    const staff = (await this.listStaff(tx, actor)).find((s) => s.id === userId && (need === 'ANY' || s.doctor));
    if (!staff) throw new ObgynInvalidError(need === 'DOCTOR' ? 'Bác sĩ thực hiện không còn trong danh sách.' : 'Người tiêm không còn trong danh sách.');
    return staff;
  }

  async names(tx: Tx, tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const known = [...new Set(ids.filter((id): id is string => id !== null))];
    return new Map((await this.userRepository.findFullNamesByIds(tx, tenantId, known)).map((u) => [u.id, u.fullName]));
  }

  async listTypes(tx: Tx, tenantId: string): Promise<ContraceptiveTypeView[]> {
    return [...DEFAULT_CONTRACEPTIVE_TYPES.map((t) => ({ ...t, version: null })), ...(await this.contraceptiveRepository.listTypes(tx, tenantId)).map(toTypeView)];
  }

  /** Mặt hàng chọn từ kho phải là thuốc, vật tư của công ty; lô đã hết hạn vào ngày dùng thì chặn. */
  async resolveSupply(tx: Tx, tenantId: string, supply: ContraceptiveSupply, usedOn: string): Promise<{ drugId: string | null; drugName: string | null; lotNumber: string | null; lotExpiresOn: Date | null }> {
    if (supply.lotExpiresOn !== null && supply.lotExpiresOn < usedOn) throw new ObgynInvalidError('Lô đã hết hạn vào ngày làm. Chọn lô khác.');
    let { drugName } = supply;
    if (supply.drugId) {
      const name = await this.batchRepository.findDrugName(tx, tenantId, supply.drugId);
      if (name === null) throw new ObgynInvalidError('Mặt hàng không còn trong danh mục.');
      drugName = name;
    }
    return { drugId: supply.drugId, drugName: drugName || null, lotNumber: supply.lotNumber || null, lotExpiresOn: supply.lotExpiresOn ? toDate(supply.lotExpiresOn) : null };
  }

  async searchSupplies(tx: Tx, actor: GynActor, q: string, today: string): Promise<GynSupplyOptionsResponse> {
    const rows = await this.batchRepository.searchInStock(tx, actor.tenantId, actor.branchId, stripVietnameseDiacritics(q).toLowerCase());
    return {
      items: rows.map((r) => ({
        drugId: r.drugId,
        name: r.name,
        lots: r.lots.map((l) => ({ lotNumber: l.batchNo, expiresOn: dayOrNull(l.expiryDate), expired: l.expiryDate !== null && toDay(l.expiryDate) < today })),
      })),
    };
  }

  /** Tệp của đúng người bệnh, không lấy tệp hạn chế xem. */
  async documents(tx: Tx, tenantId: string, patientId: string, ids: readonly string[]): Promise<{ id: string; name: string; url: string }[]> {
    if (ids.length === 0) return [];
    const rows = await this.documentRepository.findOpenByIds(tx, tenantId, patientId, ids);
    const exp = Math.floor(Date.now() / 1000) + FILE_URL_TTL_SECONDS;
    const key = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    return rows.map((d) => ({ id: d.id, name: d.displayName, url: `/api/v1/files/${signFileToken({ tenantId, key: d.storageKey, exp }, key)}` }));
  }

  async assertDocuments(tx: Tx, tenantId: string, patientId: string, ids: readonly string[]): Promise<void> {
    if (new Set(ids).size !== ids.length || (await this.documents(tx, tenantId, patientId, ids)).length !== ids.length) throw new ObgynInvalidError('Có tệp đính kèm không còn, hãy tải lại tệp.');
  }

  toUse(row: UseRow, names: Map<string, string>): ContraceptiveUse {
    const injection = row.injection as unknown as ContraceptiveUse['injection'];
    return {
      id: row.id,
      version: row.version,
      typeCode: row.typeCode,
      typeName: row.typeName,
      group: row.methodGroup as ContraceptiveUse['group'],
      startedOn: toDay(row.startedOn),
      expiresOn: dayOrNull(row.expiresOn),
      reviewOn: dayOrNull(row.reviewOn),
      endedOn: dayOrNull(row.endedOn),
      endReason: row.endReason ?? '',
      drugName: row.drugName ?? '',
      lotNumber: row.lotNumber ?? '',
      site: row.site ?? '',
      place: row.externalPlace ?? '',
      external: row.external,
      byName: names.get(row.performerId ?? row.createdBy) ?? '',
      note: row.note ?? '',
      lateDays: row.lateDays,
      orderItemId: row.orderItemId,
      injection: injection && { injectedAt: injection.injectedAt, observed: injection.observed, lateBy: injection.lateBy, exclusion: injection.exclusion },
    };
  }

  /** Đang dùng: dòng mới nhất chưa ngừng. */
  async currentUse(tx: Tx, tenantId: string, patientId: string): Promise<ContraceptiveUse | null> {
    const row = (await this.contraceptiveRepository.listUses(tx, tenantId, patientId)).find((u) => u.endedOn === null);
    return row ? this.toUse(row, await this.names(tx, tenantId, [row.performerId ?? row.createdBy])) : null;
  }
}
