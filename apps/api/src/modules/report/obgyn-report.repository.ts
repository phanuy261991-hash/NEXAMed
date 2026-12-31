import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { LOW_BIRTH_WEIGHT_GRAM, type MaternityPackStatus, type ObgynProcedureKind, type ScreeningMethod } from '@nexamed/shared';
import { LAST_BRANCH, localDay, nextAppointment, OPEN_PREGNANCY, PLANNED_VISIT, sqlDay, VISITED } from '../../common/obgyn-sql';

interface PatientColumns {
  patientId: string;
  patientCode: string;
  patientName: string;
  phone: string;
  /** `null` = chưa có lượt khám nào. */
  branchId: string | null;
}
export interface OpenPregnancyRaw extends PatientColumns {
  id: string;
  dueDate: string | null;
  highRisk: boolean;
  /** Đã quá ngày hẹn, chưa quay lại và chưa đặt lịch khác thì nhỏ hơn hôm nay. */
  plannedOn: string | null;
}
export interface EndedPregnancyRaw {
  id: string;
  patientId: string;
  born: boolean;
  preterm: boolean;
  closedOn: string;
  dueDate: string | null;
  openedOn: string;
  deliveryMethod: string | null;
  lowBirthWeight: boolean;
  returned: boolean;
}
export interface ScreeningOverdueRaw extends PatientColumns {
  method: ScreeningMethod;
  performedOn: string;
  dueOn: string;
}
export interface PackRaw {
  id: string;
  name: string;
  status: MaternityPackStatus;
  paidOn: string;
  refundedOn: string | null;
  refundAmount: bigint | null;
  totalAmount: bigint;
  closedOn: string | null;
  delivered: boolean | null;
}

const PATIENT = Prisma.sql`pt.id AS "patientId", pt.patient_code AS "patientCode", pt.full_name AS "patientName", pt.phone`;
const inBranches = (branchIds: string[]) => Prisma.sql`ANY(${branchIds}::uuid[])`;

/**
 * Báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370). Hồ sơ thai kỳ chung cả công ty nên tính cho chi nhánh của lượt khám gần nhất, cùng cách với trang Theo dõi thai kỳ; tầm soát, thủ thuật, gói
 * theo chi nhánh đã làm hoặc đã bán.
 */
@Injectable()
export class ObgynReportRepository {
  listOpenPregnancies(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], today: string): Promise<OpenPregnancyRaw[]> {
    return tx.$queryRaw<OpenPregnancyRaw[]>`
      SELECT ce.id, ${PATIENT}, last.branch_id AS "branchId", ${sqlDay(Prisma.sql`ce.due_date`)} AS "dueDate", ce.risk_level IS NOT DISTINCT FROM 'HIGH' AS "highRisk",
             COALESCE(${sqlDay(localDay(Prisma.sql`appt.at`))}, ${sqlDay(Prisma.sql`plan.d`)}) AS "plannedOn"
        FROM care_episode ce
        JOIN patient pt ON pt.tenant_id = ce.tenant_id AND pt.id = ce.patient_id AND pt.deleted_at IS NULL
        ${LAST_BRANCH}
        ${PLANNED_VISIT}
        ${nextAppointment(today)}
       WHERE ce.tenant_id = ${tenantId}::uuid AND ${OPEN_PREGNANCY} AND (last.branch_id IS NULL OR last.branch_id = ${inBranches(branchIds)})
       ORDER BY ce.due_date NULLS LAST, ce.id`;
  }

  /** Không gồm hồ sơ lập sau khi sinh ở nơi khác và hồ sơ chưa có lượt khám nào: phòng khám không theo dõi thai kỳ đó. */
  listEndedPregnancies(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], from: string, to: string, returnDays: number): Promise<EndedPregnancyRaw[]> {
    return tx.$queryRaw<EndedPregnancyRaw[]>`
      SELECT ce.id, ce.patient_id AS "patientId", ce.outcome IN ('TERM', 'PRETERM') AS born, ce.outcome = 'PRETERM' AS preterm, ce.delivery_method AS "deliveryMethod",
             ${sqlDay(Prisma.sql`ce.closed_on`)} AS "closedOn", ${sqlDay(Prisma.sql`ce.due_date`)} AS "dueDate", ${sqlDay(Prisma.sql`ce.opened_on`)} AS "openedOn",
             EXISTS (SELECT 1 FROM care_episode_infant i WHERE i.tenant_id = ce.tenant_id AND i.care_episode_id = ce.id AND i.deleted_at IS NULL AND i.weight_gram < ${LOW_BIRTH_WEIGHT_GRAM}::int) AS "lowBirthWeight",
             EXISTS (SELECT 1 FROM encounter e WHERE e.tenant_id = ce.tenant_id AND e.care_episode_id = ce.id AND e.deleted_at IS NULL AND e.status::text IN ${VISITED}
                        AND ${localDay(Prisma.sql`e.checked_in_at`)} > ce.closed_on AND ${localDay(Prisma.sql`e.checked_in_at`)} <= ce.closed_on + ${returnDays}::int) AS returned
        FROM care_episode ce
        ${LAST_BRANCH}
       WHERE ce.tenant_id = ${tenantId}::uuid AND ce.kind = 'PREGNANCY' AND ce.deleted_at IS NULL AND ce.outcome IS NOT NULL AND ce.birth_weeks IS NULL
         AND ce.closed_on BETWEEN ${from}::date AND ${to}::date AND last.branch_id = ${inBranches(branchIds)}
       ORDER BY ce.closed_on, ce.id`;
  }

  listMilestoneMarks(tx: Prisma.TransactionClient, tenantId: string, careEpisodeIds: string[]) {
    return tx.careEpisodeMilestone.findMany({ where: { tenantId, careEpisodeId: { in: careEpisodeIds }, deletedAt: null }, select: { careEpisodeId: true, milestoneKey: true, status: true } });
  }

  /** Lần tầm soát làm tại phòng khám trong kỳ; kết quả người bệnh mang tới không tính. */
  countScreenings(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], from: string, to: string): Promise<{ method: ScreeningMethod; outcome: string; count: number }[]> {
    return tx.$queryRaw`
      SELECT s.method, s.outcome, COUNT(*)::int AS count FROM cervical_screening s
       WHERE s.tenant_id = ${tenantId}::uuid AND s.branch_id = ${inBranches(branchIds)} AND s.deleted_at IS NULL AND s.source <> 'EXTERNAL' AND s.performed_on BETWEEN ${from}::date AND ${to}::date
       GROUP BY s.method, s.outcome`;
  }

  /** Cùng cách xét với tab "Quá hạn" của trang Theo dõi phụ khoa (#368): lần mới nhất của mỗi người, đang mang thai thì thôi. */
  listOverdueScreenings(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], today: string): Promise<ScreeningOverdueRaw[]> {
    return tx.$queryRaw<ScreeningOverdueRaw[]>`
      SELECT ${PATIENT}, x.branch_id AS "branchId", x.method, ${sqlDay(Prisma.sql`x.performed_on`)} AS "performedOn", ${sqlDay(Prisma.sql`x.next_due_on`)} AS "dueOn"
        FROM (SELECT DISTINCT ON (s.patient_id) s.* FROM cervical_screening s WHERE s.tenant_id = ${tenantId}::uuid AND s.deleted_at IS NULL ORDER BY s.patient_id, s.performed_on DESC, s.id DESC) x
        JOIN patient pt ON pt.tenant_id = x.tenant_id AND pt.id = x.patient_id AND pt.deleted_at IS NULL
       WHERE x.branch_id = ${inBranches(branchIds)} AND x.next_action IS DISTINCT FROM 'STOP' AND x.next_due_on < ${today}::date
         AND NOT EXISTS (SELECT 1 FROM care_episode ce WHERE ce.tenant_id = x.tenant_id AND ce.patient_id = x.patient_id AND ce.kind = 'PREGNANCY' AND ce.closed_on IS NULL AND ce.deleted_at IS NULL)
       ORDER BY x.next_due_on, x.id`;
  }

  /** Phiếu thủ thuật đã ký (bản hiện hành) và mũi tiêm tránh thai. Tháo rồi đặt lại tính một lần tháo, một lần đặt. */
  countProcedures(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], from: string, to: string): Promise<{ kind: ObgynProcedureKind; count: number }[]> {
    return tx.$queryRaw`
      WITH signed AS (
        SELECT p.form, p.content #>> '{device,action}' AS action FROM procedure_record p
         WHERE p.tenant_id = ${tenantId}::uuid AND p.branch_id = ${inBranches(branchIds)} AND p.deleted_at IS NULL AND p.signed_at IS NOT NULL AND p.performed_on BETWEEN ${from}::date AND ${to}::date
      )
      SELECT kind, COUNT(*)::int AS count FROM (
        SELECT form || '_INSERT' AS kind FROM signed WHERE form IN ('IUD', 'IMPLANT') AND action IN ('NEW', 'REPLACE')
        UNION ALL SELECT form || '_REMOVE' FROM signed WHERE form IN ('IUD', 'IMPLANT') AND action IN ('REMOVE', 'REPLACE')
        UNION ALL SELECT form FROM signed WHERE form NOT IN ('IUD', 'IMPLANT')
        UNION ALL SELECT 'INJECTION' FROM contraceptive_use c
         WHERE c.tenant_id = ${tenantId}::uuid AND c.branch_id = ${inBranches(branchIds)} AND c.deleted_at IS NULL AND NOT c.external AND c.injection IS NOT NULL AND c.started_on BETWEEN ${from}::date AND ${to}::date
      ) k GROUP BY kind`;
  }

  listPacks(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], to: string): Promise<PackRaw[]> {
    return tx.$queryRaw<PackRaw[]>`
      SELECT k.id, k.name, k.status, ${sqlDay(localDay(Prisma.sql`k.paid_at`))} AS "paidOn", ${sqlDay(localDay(Prisma.sql`k.refunded_at`))} AS "refundedOn", k.refund_amount AS "refundAmount", k.total_amount AS "totalAmount",
             ${sqlDay(Prisma.sql`ce.closed_on`)} AS "closedOn", ce.outcome IN ('TERM', 'PRETERM') AS delivered
        FROM maternity_pack k LEFT JOIN care_episode ce ON ce.tenant_id = k.tenant_id AND ce.id = k.care_episode_id
       WHERE k.tenant_id = ${tenantId}::uuid AND k.branch_id = ${inBranches(branchIds)} AND k.deleted_at IS NULL AND k.status IN ('PAID', 'REFUNDED') AND ${localDay(Prisma.sql`k.paid_at`)} <= ${to}::date`;
  }

  /** Số lượt đã dùng của từng dòng tính đến hết ngày `to`; lượt được trả lại sau ngày đó vẫn tính là đã dùng. */
  listPackItems(tx: Prisma.TransactionClient, tenantId: string, packIds: string[], to: string): Promise<{ packId: string; quantity: number; used: number; packPrice: bigint | null }[]> {
    return tx.$queryRaw`
      SELECT it.pack_id AS "packId", it.quantity::int AS quantity, it.pack_price AS "packPrice",
             (SELECT COUNT(*)::int FROM maternity_pack_usage u WHERE u.tenant_id = it.tenant_id AND u.item_id = it.id AND u.deleted_at IS NULL
                 AND ${localDay(Prisma.sql`u.created_at`)} <= ${to}::date AND (u.released_at IS NULL OR ${localDay(Prisma.sql`u.released_at`)} > ${to}::date)) AS used
        FROM maternity_pack_item it WHERE it.tenant_id = ${tenantId}::uuid AND it.pack_id = ${inBranches(packIds)} AND it.deleted_at IS NULL`;
  }

  listPackCharges(tx: Prisma.TransactionClient, tenantId: string, packIds: string[]): Promise<{ packId: string; on: string; amount: bigint }[]> {
    return tx.$queryRaw`
      SELECT c.pack_id AS "packId", ${sqlDay(localDay(Prisma.sql`c.applied_at`))} AS "on", c.charge_amount AS amount
        FROM maternity_pack_change c WHERE c.tenant_id = ${tenantId}::uuid AND c.pack_id = ${inBranches(packIds)} AND c.deleted_at IS NULL AND c.status = 'APPLIED' AND c.charge_amount > 0`;
  }
}
