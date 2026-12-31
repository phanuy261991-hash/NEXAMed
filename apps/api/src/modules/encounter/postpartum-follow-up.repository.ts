import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PostpartumContactResult } from '@nexamed/shared';
import { LAST_BRANCH, localDay, nextAppointment, sqlDay as day, VISITED } from '../../common/obgyn-sql';

export interface PostpartumFollowUpRow {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  searchKey: string | null;
  phone: string;
  deliveredOn: string;
  deliveryMethod: string | null;
  /** Ngày các lượt khám sau sinh đã tới, và ngày báo đã khám nơi khác. */
  visitDays: string[];
  elsewhereDays: string[];
  stopped: boolean;
  nextVisitOn: string | null;
  contactedAt: Date | null;
  contactResult: PostpartumContactResult | null;
  contactBy: string | null;
}

/**
 * Danh sách "Sau sinh" (docs/DECISIONS.md #370): hồ sơ đã SINH trong 12 tuần. Sẩy, phá thai, thai ngoài tử cung và lần sinh không còn bé nào sống không vào danh sách. Mỗi người chỉ nằm ở danh
 * sách của MỘT chi nhánh, chi nhánh của lượt khám gần nhất, như Theo dõi thai kỳ (#362).
 */
@Injectable()
export class PostpartumFollowUpRepository {
  async list(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, since: string, careEpisodeId?: string): Promise<PostpartumFollowUpRow[]> {
    const only = careEpisodeId ? Prisma.sql`AND ce.id = ${careEpisodeId}::uuid` : Prisma.empty;
    return tx.$queryRaw<PostpartumFollowUpRow[]>`
      SELECT ce.id, ce.patient_id AS "patientId", pt.patient_code AS "patientCode", pt.full_name AS "patientName", pt.search_key AS "searchKey", pt.phone,
             ${day(Prisma.sql`ce.closed_on`)} AS "deliveredOn", ce.delivery_method AS "deliveryMethod",
             COALESCE(v.days, '{}') AS "visitDays", COALESCE(k.elsewhere, '{}') AS "elsewhereDays", COALESCE(k.stopped, FALSE) AS stopped,
             ${day(localDay(Prisma.sql`appt.at`))} AS "nextVisitOn",
             c.contacted_at AS "contactedAt", c.result AS "contactResult", COALESCE(u.display_name, u.full_name) AS "contactBy"
        FROM care_episode ce
        JOIN patient pt ON pt.tenant_id = ce.tenant_id AND pt.id = ce.patient_id AND pt.deleted_at IS NULL
        ${LAST_BRANCH}
        LEFT JOIN LATERAL (
          SELECT array_agg(${day(localDay(Prisma.sql`e.checked_in_at`))}) AS days FROM encounter e
           WHERE e.tenant_id = ce.tenant_id AND e.care_episode_id = ce.id AND e.deleted_at IS NULL AND e.status::text IN ${VISITED} AND ${localDay(Prisma.sql`e.checked_in_at`)} > ce.closed_on
        ) v ON TRUE
        LEFT JOIN LATERAL (
          SELECT array_agg(${day(localDay(Prisma.sql`x.contacted_at`))}) FILTER (WHERE x.result = 'SEEN_ELSEWHERE') AS elsewhere, bool_or(x.result = 'STOPPED') AS stopped FROM care_episode_contact x
           WHERE x.tenant_id = ce.tenant_id AND x.care_episode_id = ce.id AND x.deleted_at IS NULL AND x.result IN ('SEEN_ELSEWHERE', 'STOPPED')
        ) k ON TRUE
        ${nextAppointment(today)}
        LEFT JOIN LATERAL (
          SELECT x.* FROM care_episode_contact x WHERE x.tenant_id = ce.tenant_id AND x.care_episode_id = ce.id AND x.deleted_at IS NULL AND ${POSTPARTUM_CONTACT} ORDER BY x.contacted_at DESC, x.id DESC LIMIT 1
        ) c ON TRUE
        LEFT JOIN user_account u ON u.tenant_id = c.tenant_id AND u.id = c.created_by
       WHERE ce.tenant_id = ${tenantId}::uuid AND ce.kind = 'PREGNANCY' AND ce.outcome IN ('TERM', 'PRETERM') AND ce.closed_on BETWEEN ${since}::date AND ${today}::date AND ce.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM care_episode_infant i WHERE i.tenant_id = ce.tenant_id AND i.care_episode_id = ce.id AND i.living AND i.deleted_at IS NULL)
         -- Đã mang thai lại: theo dõi ở danh sách thai kỳ.
         AND NOT EXISTS (SELECT 1 FROM care_episode o WHERE o.tenant_id = ce.tenant_id AND o.patient_id = ce.patient_id AND o.kind = 'PREGNANCY' AND o.closed_on IS NULL AND o.deleted_at IS NULL)
         AND (last.branch_id IS NULL OR last.branch_id = ${branchId}::uuid) ${only}
       ORDER BY ce.id`;
  }

  /** Chỉ các cuộc gọi từ tab "Sau sinh"; cuộc gọi lúc còn mang thai nằm ở lịch sử thai kỳ. */
  listContacts(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string) {
    return tx.$queryRaw<{ id: string; contactedAt: Date; result: PostpartumContactResult; note: string | null; byName: string }[]>`
      SELECT x.id, x.contacted_at AS "contactedAt", x.result, x.note, COALESCE(u.display_name, u.full_name) AS "byName"
        FROM care_episode_contact x
        JOIN care_episode ce ON ce.tenant_id = x.tenant_id AND ce.id = x.care_episode_id
        JOIN user_account u ON u.tenant_id = x.tenant_id AND u.id = x.created_by
       WHERE x.tenant_id = ${tenantId}::uuid AND x.care_episode_id = ${careEpisodeId}::uuid AND x.deleted_at IS NULL AND ${POSTPARTUM_CONTACT}
       ORDER BY x.contacted_at DESC, x.id DESC`;
  }

  async addContact(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, actorId: string, data: { result: PostpartumContactResult; note: string | null }): Promise<void> {
    await tx.careEpisodeContact.create({ data: { tenantId, careEpisodeId, result: data.result, note: data.note || null, createdBy: actorId, updatedBy: actorId } });
  }
}

/** Kết quả "Không nghe máy" dùng chung hai danh sách nên phân biệt thêm bằng ngày gọi. Phải là hằng dựng một lần: tên bảng cố định `x`, `ce`. */
const POSTPARTUM_CONTACT = Prisma.sql`(x.result IN ('BOOKED', 'SEEN_ELSEWHERE', 'STOPPED') OR (x.result = 'NO_ANSWER' AND ${localDay(Prisma.sql`x.contacted_at`)} > ce.closed_on))`;
