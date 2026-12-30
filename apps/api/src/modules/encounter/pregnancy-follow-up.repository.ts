import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PregnancyContactResult } from '@nexamed/shared';

export interface PregnancyFollowUpRow {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  searchKey: string | null;
  phone: string;
  dueDate: string | null;
  openedOn: string;
  fetusCount: number;
  riskLevel: string | null;
  /** Ngày hẹn khám ghi ở lần khám gần nhất có hẹn mà người bệnh chưa quay lại. */
  plannedOn: string | null;
  /** Lịch hẹn đang chờ gần nhất từ hôm nay; lịch đặt qua điện thoại chưa gắn hồ sơ thì khớp tên và số điện thoại. */
  appointmentOn: string | null;
  contactedAt: Date | null;
  contactResult: PregnancyContactResult | null;
  callBackOn: string | null;
  contactBy: string | null;
}

const VISITED = Prisma.sql`('CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED')`;
const day = (column: Prisma.Sql) => Prisma.sql`to_char(${column}, 'YYYY-MM-DD')`;

/**
 * Danh sách theo dõi thai kỳ (docs/DECISIONS.md #362). Hồ sơ thai kỳ CHUNG cả công ty, nhưng mỗi thai phụ chỉ nằm ở danh sách của MỘT chi nhánh để không hai nơi cùng gọi: chi nhánh
 * của lần khám thai gần nhất (chưa có thì lượt khám gần nhất). Người chưa có lượt khám nào thì hiện ở mọi chi nhánh.
 */
@Injectable()
export class PregnancyFollowUpRepository {
  async listOpen(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, careEpisodeId?: string): Promise<PregnancyFollowUpRow[]> {
    const only = careEpisodeId ? Prisma.sql`AND ce.id = ${careEpisodeId}::uuid` : Prisma.empty;
    return tx.$queryRaw<PregnancyFollowUpRow[]>`
      SELECT ce.id, ce.patient_id AS "patientId", pt.patient_code AS "patientCode", pt.full_name AS "patientName", pt.search_key AS "searchKey", pt.phone,
             ${day(Prisma.sql`ce.due_date`)} AS "dueDate", ${day(Prisma.sql`ce.opened_on`)} AS "openedOn", ce.fetus_count::int AS "fetusCount", ce.risk_level AS "riskLevel",
             ${day(Prisma.sql`plan.d`)} AS "plannedOn", ${day(Prisma.sql`(appt.at AT TIME ZONE 'Asia/Ho_Chi_Minh')`)} AS "appointmentOn",
             c.contacted_at AS "contactedAt", c.result AS "contactResult", ${day(Prisma.sql`c.call_back_on`)} AS "callBackOn", COALESCE(u.display_name, u.full_name) AS "contactBy"
        FROM care_episode ce
        JOIN patient pt ON pt.tenant_id = ce.tenant_id AND pt.id = ce.patient_id AND pt.deleted_at IS NULL
        LEFT JOIN LATERAL (
          SELECT e.branch_id FROM encounter e
           WHERE e.tenant_id = ce.tenant_id AND e.patient_id = ce.patient_id AND e.deleted_at IS NULL AND e.status::text IN ${VISITED}
           ORDER BY (e.care_episode_id IS NOT DISTINCT FROM ce.id) DESC, e.checked_in_at DESC LIMIT 1
        ) last ON TRUE
        LEFT JOIN LATERAL (
          SELECT p.follow_up_date AS d, e.checked_in_at AS at FROM encounter_treatment_plan p JOIN encounter e ON e.tenant_id = p.tenant_id AND e.id = p.encounter_id
           WHERE e.tenant_id = ce.tenant_id AND e.care_episode_id = ce.id AND e.deleted_at IS NULL AND e.status = 'COMPLETED'
             AND p.deleted_at IS NULL AND p.signed_at IS NOT NULL AND 'FOLLOW_UP' = ANY(p.directions::text[]) AND p.follow_up_date IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM encounter n WHERE n.tenant_id = e.tenant_id AND n.patient_id = e.patient_id AND n.deleted_at IS NULL AND n.id <> e.id
                  AND n.status::text IN ${VISITED} AND n.checked_in_at > e.checked_in_at)
           ORDER BY e.checked_in_at DESC LIMIT 1
        ) plan ON TRUE
        LEFT JOIN LATERAL (
          SELECT a.scheduled_at AS at FROM appointment a
           WHERE a.tenant_id = ce.tenant_id AND (a.patient_id = ce.patient_id OR (a.patient_id IS NULL AND a.phone = pt.phone AND lower(a.full_name) = lower(pt.full_name))) AND a.deleted_at IS NULL AND a.status = 'SCHEDULED'
             AND a.scheduled_at >= (${today}::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
           ORDER BY a.scheduled_at LIMIT 1
        ) appt ON TRUE
        LEFT JOIN LATERAL (
          SELECT x.* FROM care_episode_contact x WHERE x.tenant_id = ce.tenant_id AND x.care_episode_id = ce.id AND x.deleted_at IS NULL ORDER BY x.contacted_at DESC, x.id DESC LIMIT 1
        ) c ON TRUE
        LEFT JOIN user_account u ON u.tenant_id = c.tenant_id AND u.id = c.created_by
       WHERE ce.tenant_id = ${tenantId}::uuid AND ce.kind = 'PREGNANCY' AND ce.closed_on IS NULL AND ce.deleted_at IS NULL
         -- Đã thực hiện phá thai và đang chờ khám lại (#367): theo dõi ở danh sách riêng, không để ai gọi nhắc khám thai.
         AND NOT EXISTS (SELECT 1 FROM abortion_record ab WHERE ab.tenant_id = ce.tenant_id AND ab.patient_id = ce.patient_id AND ab.status = 'OPEN' AND ab.performed_on IS NOT NULL AND ab.deleted_at IS NULL)
         AND (last.branch_id IS NULL OR last.branch_id = ${branchId}::uuid) ${only}
       ORDER BY ce.id`;
  }

  listContacts(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string) {
    return tx.$queryRaw<{ id: string; contactedAt: Date; result: PregnancyContactResult; callBackOn: string | null; note: string | null; byName: string }[]>`
      SELECT c.id, c.contacted_at AS "contactedAt", c.result, ${day(Prisma.sql`c.call_back_on`)} AS "callBackOn", c.note, COALESCE(u.display_name, u.full_name) AS "byName"
        FROM care_episode_contact c JOIN user_account u ON u.tenant_id = c.tenant_id AND u.id = c.created_by
       WHERE c.tenant_id = ${tenantId}::uuid AND c.care_episode_id = ${careEpisodeId}::uuid AND c.deleted_at IS NULL
       ORDER BY c.contacted_at DESC, c.id DESC`;
  }

  async addContact(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, actorId: string, data: { result: PregnancyContactResult; callBackOn: string | null; note: string | null }): Promise<void> {
    await tx.careEpisodeContact.create({
      data: { tenantId, careEpisodeId, result: data.result, callBackOn: data.callBackOn ? new Date(data.callBackOn) : null, note: data.note || null, createdBy: actorId, updatedBy: actorId },
    });
  }
}
