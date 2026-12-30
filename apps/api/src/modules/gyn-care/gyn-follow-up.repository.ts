import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ContraceptiveGroup, CreatePregnancyContactRequest, HpvType, PregnancyContactResult, ScreeningAction, ScreeningMethod } from '@nexamed/shared';

interface PatientColumns {
  patientId: string;
  patientCode: string;
  patientName: string;
  searchKey: string | null;
  phone: string;
  pregnant: boolean;
  contactedAt: Date | null;
  contactResult: PregnancyContactResult | null;
  callBackOn: string | null;
  contactNote: string | null;
  contactById: string | null;
  contactBy: string | null;
}
export interface ScreeningFollowUpRow extends PatientColumns {
  method: ScreeningMethod;
  outcome: string;
  hpvTypes: HpvType[];
  performedOn: string;
  nextAction: ScreeningAction | null;
  nextDueOn: string | null;
}
export interface ContraceptionFollowUpRow extends PatientColumns {
  group: ContraceptiveGroup;
  typeName: string;
  startedOn: string;
  expiresOn: string;
  lateDays: number | null;
}

const day = (column: Prisma.Sql) => Prisma.sql`to_char(${column}, 'YYYY-MM-DD')`;
/** Cột chung và phép nối: người bệnh, thai kỳ đang mở, cuộc gọi gần nhất. `x` là dòng nguồn. */
const PATIENT = Prisma.sql`pt.id AS "patientId", pt.patient_code AS "patientCode", pt.full_name AS "patientName", pt.search_key AS "searchKey", pt.phone,
             EXISTS (SELECT 1 FROM care_episode ce WHERE ce.tenant_id = x.tenant_id AND ce.patient_id = x.patient_id AND ce.kind = 'PREGNANCY' AND ce.closed_on IS NULL AND ce.deleted_at IS NULL) AS pregnant,
             c.contacted_at AS "contactedAt", c.result AS "contactResult", ${day(Prisma.sql`c.call_back_on`)} AS "callBackOn", c.note AS "contactNote", c.created_by AS "contactById", COALESCE(u.display_name, u.full_name) AS "contactBy"`;
const JOINS = Prisma.sql`JOIN patient pt ON pt.tenant_id = x.tenant_id AND pt.id = x.patient_id AND pt.deleted_at IS NULL
        LEFT JOIN LATERAL (
          SELECT g.* FROM gynecological_contact g WHERE g.tenant_id = x.tenant_id AND g.patient_id = x.patient_id AND g.deleted_at IS NULL ORDER BY g.contacted_at DESC, g.id DESC LIMIT 1
        ) c ON TRUE
        LEFT JOIN user_account u ON u.tenant_id = c.tenant_id AND u.id = c.created_by`;

/**
 * Danh sách theo dõi phụ khoa và chỗ DUY NHẤT gọi Prisma cho `gynecological_contact` (docs/DECISIONS.md #368). Xét lần mới nhất của mỗi người ở mọi chi nhánh, nhưng người đó chỉ hiện ở
 * chi nhánh đã ghi lần ấy để không hai nơi cùng gọi.
 */
@Injectable()
export class GynFollowUpRepository {
  listScreenings(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId?: string): Promise<ScreeningFollowUpRow[]> {
    const only = patientId ? Prisma.sql`AND s.patient_id = ${patientId}::uuid` : Prisma.empty;
    return tx.$queryRaw<ScreeningFollowUpRow[]>`
      SELECT ${PATIENT}, x.method, x.outcome, x.hpv_types AS "hpvTypes", ${day(Prisma.sql`x.performed_on`)} AS "performedOn", x.next_action AS "nextAction", ${day(Prisma.sql`x.next_due_on`)} AS "nextDueOn"
        FROM (
          SELECT DISTINCT ON (s.patient_id) s.* FROM cervical_screening s
           WHERE s.tenant_id = ${tenantId}::uuid AND s.deleted_at IS NULL ${only}
           ORDER BY s.patient_id, s.performed_on DESC, s.id DESC
        ) x
        ${JOINS}
       WHERE x.branch_id = ${branchId}::uuid AND x.next_action IS DISTINCT FROM 'STOP'`;
  }

  listContraceptions(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId?: string): Promise<ContraceptionFollowUpRow[]> {
    const only = patientId ? Prisma.sql`AND s.patient_id = ${patientId}::uuid` : Prisma.empty;
    return tx.$queryRaw<ContraceptionFollowUpRow[]>`
      SELECT ${PATIENT}, x.method_group AS "group", x.type_name AS "typeName", ${day(Prisma.sql`x.started_on`)} AS "startedOn", ${day(Prisma.sql`x.expires_on`)} AS "expiresOn", x.late_days AS "lateDays"
        FROM (
          SELECT DISTINCT ON (s.patient_id) s.* FROM contraceptive_use s
           WHERE s.tenant_id = ${tenantId}::uuid AND s.ended_on IS NULL AND s.deleted_at IS NULL ${only}
           ORDER BY s.patient_id, s.started_on DESC, s.id DESC
        ) x
        ${JOINS}
       WHERE x.branch_id = ${branchId}::uuid AND x.expires_on IS NOT NULL AND x.method_group IS NOT NULL`;
  }

  listContacts(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    return tx.gynecologicalContact.findMany({ where: { tenantId, patientId, deletedAt: null }, orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }] });
  }

  async addContact(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId: string, actorId: string, data: CreatePregnancyContactRequest): Promise<string> {
    const row = await tx.gynecologicalContact.create({
      data: { tenantId, branchId, patientId, result: data.result, callBackOn: data.callBackOn ? new Date(data.callBackOn) : null, note: data.note || null, createdBy: actorId, updatedBy: actorId },
      select: { id: true },
    });
    return row.id;
  }

  /** Gộp hồ sơ (PAT-04). */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<void> {
    await tx.gynecologicalContact.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
  }
}
