import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RESTRICTED_ICD10_DEFAULTS, RestrictedIcd10InvalidError, isRestrictedIcd10, restrictedIcd10Prefixes, type RestrictedIcd10Group } from '@nexamed/core';
import { RESTRICTED_INFO_ENTITY, RESTRICTED_INFO_NOTICE, type ListRestrictedIcd10Response, type PrintDiagnosis } from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import type { RequestMeta } from '../iam/auth.service';
import { BreakGlassService } from '../iam/break-glass.service';
import { PatientObgynHistoryRepository } from '../patient/patient-obgyn-history.repository';
import { RestrictedDiagnosisRepository } from './restricted-diagnosis.repository';

type Tx = Prisma.TransactionClient;
export interface DiagnosisViewer {
  tenantId: string;
  userId: string;
  meta?: RequestMeta;
}
/** Mã nào của người bệnh nào phải che với người đang xem. */
export type HidesDiagnosis = (patientId: string, code: string) => boolean;
type DiagnosisRow = { icd10Code: string; type: PrintDiagnosis['type']; note: string | null; icd10: { nameVi: string } };
export type DiagnosisEntry = { patientId: string; code: string };

/**
 * Che mã bệnh nhạy cảm trong chẩn đoán, bệnh nền, tiền sử gia đình (docs/DECISIONS.md #373). Ai xem được: cùng luật "thông tin hạn chế" (#360), tức bác sĩ từng khám người bệnh,
 * người có quyền `restricted_info.read`, người đang mở khẩn. Mọi nơi trả tên bệnh kèm tên người phải đi qua đây.
 */
@Injectable()
export class RestrictedDiagnosisService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: RestrictedDiagnosisRepository,
    private readonly historyRepository: PatientObgynHistoryRepository,
    private readonly breakGlass: BreakGlassService,
  ) {}

  /** Đưa trước mọi mã sắp trả về: không có mã hạn chế thì không tra quyền, và chỉ ghi nhật ký mở khẩn khi phiên đó thật sự làm lộ thêm. */
  async hidesFor(tx: Tx, viewer: DiagnosisViewer, entries: readonly DiagnosisEntry[]): Promise<HidesDiagnosis> {
    const clinicCodes = await this.repository.codes(tx, viewer.tenantId);
    const patientIds = [...new Set(entries.filter((e) => isRestrictedIcd10(e.code, clinicCodes)).map((e) => e.patientId))];
    if (patientIds.length === 0) return () => false;
    const allowed = await this.historyRepository.findStandingRestrictedAccess(tx, viewer.tenantId, viewer.userId, patientIds);
    const opened = await this.breakGlass.findActiveEntityIds(tx, viewer.tenantId, viewer.userId, RESTRICTED_INFO_ENTITY, patientIds.filter((id) => !allowed.has(id)));
    for (const id of opened) {
      allowed.add(id);
      await writeAuditLog(tx, viewer.tenantId, { actorId: viewer.userId, action: 'break_glass.access', entityType: RESTRICTED_INFO_ENTITY, entityId: id, ip: viewer.meta?.ip, userAgent: viewer.meta?.userAgent });
    }
    return (patientId, code) => !allowed.has(patientId) && isRestrictedIcd10(code, clinicCodes);
  }

  /** Chẩn đoán cho giấy của người bệnh. `full` (bấm In) thì ghi đủ và để lại nhật ký riêng khi người in không xem được mã; không thì che như trên màn hình. */
  async printDiagnoses(tx: Tx, viewer: DiagnosisViewer, encounter: { id: string; patientId: string }, rows: readonly DiagnosisRow[], full: boolean): Promise<PrintDiagnosis[]> {
    const hides = await this.hidesFor(tx, viewer, rows.map((d) => ({ patientId: encounter.patientId, code: d.icd10Code })));
    const hidden = (d: DiagnosisRow) => hides(encounter.patientId, d.icd10Code);
    if (full && rows.some(hidden)) {
      await writeAuditLog(tx, viewer.tenantId, { actorId: viewer.userId, action: 'encounter.restricted_diagnosis_printed', entityType: 'encounter', entityId: encounter.id, ip: viewer.meta?.ip, userAgent: viewer.meta?.userAgent });
    }
    return rows.map((d) => (!full && hidden(d) ? { icd10Code: '', icd10Name: RESTRICTED_INFO_NOTICE, type: d.type, note: null } : { icd10Code: d.icd10Code, icd10Name: d.icd10.nameVi, type: d.type, note: d.note }));
  }

  /** Kiểm theo mã, không xét người xem: dùng khi phải GIỮ dòng hạn chế mà người lưu không thấy. */
  async restrictedMatcher(tx: Tx, tenantId: string): Promise<(code: string) => boolean> {
    const clinicCodes = await this.repository.codes(tx, tenantId);
    return (code) => isRestrictedIcd10(code, clinicCodes);
  }

  /** Chữ thay cho mã hạn chế khi ghi nhật ký: màn nhật ký không có luật che riêng. */
  async auditCode(tx: Tx, tenantId: string): Promise<(code: string) => string> {
    const isRestricted = await this.restrictedMatcher(tx, tenantId);
    return (code) => (isRestricted(code) ? RESTRICTED_INFO_NOTICE : code);
  }

  /** Mẫu `LIKE` để loại lượt bị che khi LỌC theo mã; `null` = người này xem được hết. Không tính phiên mở khẩn. */
  async filterPatterns(tx: Tx, viewer: DiagnosisViewer): Promise<string[] | null> {
    if (await this.historyRepository.hasRestrictedInfoPermission(tx, viewer.tenantId, viewer.userId)) return null;
    return restrictedIcd10Prefixes(await this.repository.codes(tx, viewer.tenantId)).map((c) => `${c}%`);
  }

  // ---- danh mục ----

  list(tenantId: string): Promise<ListRestrictedIcd10Response> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.readList(tx, tenantId));
  }

  async add(viewer: DiagnosisViewer, rawCode: string): Promise<ListRestrictedIcd10Response> {
    const { tenantId, userId, meta } = viewer;
    const code = rawCode.toUpperCase();
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        if (!(await this.repository.namesOf(tx, [code])).has(code)) throw new RestrictedIcd10InvalidError('Mã này không có trong danh mục ICD-10.');
        if (isRestrictedIcd10(code, await this.repository.codes(tx, tenantId))) throw new RestrictedIcd10InvalidError('Mã này đã hạn chế xem rồi.');
        const id = await this.repository.create(tx, tenantId, userId, code);
        await writeAuditLog(tx, tenantId, { actorId: userId, action: 'restricted_icd10_code.created', entityType: 'restricted_icd10_code', entityId: id, afterJson: { icd10Code: code }, ip: meta?.ip, userAgent: meta?.userAgent });
        return this.readList(tx, tenantId);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new RestrictedIcd10InvalidError('Mã này đã hạn chế xem rồi.');
      throw err;
    }
  }

  remove(viewer: DiagnosisViewer, id: string): Promise<ListRestrictedIcd10Response> {
    const { tenantId, userId, meta } = viewer;
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const code = await this.repository.remove(tx, tenantId, id, userId);
      if (code === null) throw new NotFoundException();
      await writeAuditLog(tx, tenantId, { actorId: userId, action: 'restricted_icd10_code.removed', entityType: 'restricted_icd10_code', entityId: id, beforeJson: { icd10Code: code }, ip: meta?.ip, userAgent: meta?.userAgent });
      return this.readList(tx, tenantId);
    });
  }

  private async readList(tx: Tx, tenantId: string): Promise<ListRestrictedIcd10Response> {
    const groups = Object.entries(RESTRICTED_ICD10_DEFAULTS) as [RestrictedIcd10Group, readonly string[]][];
    const names = await this.repository.namesOf(tx, groups.flatMap(([, codes]) => codes));
    const defaults = groups.flatMap(([source, codes]) => codes.map((code) => ({ id: null, code, name: names.get(code) ?? code, source })));
    return { items: [...(await this.repository.list(tx, tenantId)).map((r) => ({ ...r, source: 'CLINIC' as const })), ...defaults] };
  }
}
