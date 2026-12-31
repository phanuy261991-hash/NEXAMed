import { Prisma } from '@prisma/client';

/**
 * Mảnh SQL dùng chung của danh sách "Theo dõi thai kỳ", tab "Sau sinh" và báo cáo Sản phụ khoa (docs/DECISIONS.md #362, #370), để ba nơi luôn ra cùng một con số. Bảng ngoài phải đặt tên `ce`
 * (care_episode) và `pt` (patient).
 */
export const VISITED = Prisma.sql`('CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED')`;
export const sqlDay = (column: Prisma.Sql) => Prisma.sql`to_char(${column}, 'YYYY-MM-DD')`;
export const localDay = (column: Prisma.Sql) => Prisma.sql`(${column} AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

/** `last.branch_id`: chi nhánh theo dõi hồ sơ, là nơi của lượt khám gần nhất gắn hồ sơ (chưa có thì lượt gần nhất của người đó); `NULL` = chưa có lượt nào. */
export const LAST_BRANCH = Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT e.branch_id FROM encounter e
           WHERE e.tenant_id = ce.tenant_id AND e.patient_id = ce.patient_id AND e.deleted_at IS NULL AND e.status::text IN ${VISITED}
           ORDER BY (e.care_episode_id IS NOT DISTINCT FROM ce.id) DESC, e.checked_in_at DESC LIMIT 1
        ) last ON TRUE`;

/** `plan.d`: ngày hẹn khám ghi ở lần khám gần nhất có hẹn mà người bệnh chưa quay lại. */
export const PLANNED_VISIT = Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT p.follow_up_date AS d, e.checked_in_at AS at FROM encounter_treatment_plan p JOIN encounter e ON e.tenant_id = p.tenant_id AND e.id = p.encounter_id
           WHERE e.tenant_id = ce.tenant_id AND e.care_episode_id = ce.id AND e.deleted_at IS NULL AND e.status = 'COMPLETED'
             AND p.deleted_at IS NULL AND p.signed_at IS NOT NULL AND 'FOLLOW_UP' = ANY(p.directions::text[]) AND p.follow_up_date IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM encounter n WHERE n.tenant_id = e.tenant_id AND n.patient_id = e.patient_id AND n.deleted_at IS NULL AND n.id <> e.id
                  AND n.status::text IN ${VISITED} AND n.checked_in_at > e.checked_in_at)
           ORDER BY e.checked_in_at DESC LIMIT 1
        ) plan ON TRUE`;

/** `appt.at`: lịch hẹn đang chờ gần nhất từ hôm nay; lịch đặt qua điện thoại chưa gắn hồ sơ thì khớp tên và số điện thoại. */
export const nextAppointment = (today: string) => Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT a.scheduled_at AS at FROM appointment a
           WHERE a.tenant_id = ce.tenant_id AND (a.patient_id = ce.patient_id OR (a.patient_id IS NULL AND a.phone = pt.phone AND lower(a.full_name) = lower(pt.full_name))) AND a.deleted_at IS NULL AND a.status = 'SCHEDULED'
             AND a.scheduled_at >= (${today}::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
           ORDER BY a.scheduled_at LIMIT 1
        ) appt ON TRUE`;

/** Thai kỳ đang theo dõi. Đã thực hiện phá thai và đang chờ khám lại (#367) thì ở danh sách riêng, không để ai gọi nhắc khám thai. */
export const OPEN_PREGNANCY = Prisma.sql`ce.kind = 'PREGNANCY' AND ce.closed_on IS NULL AND ce.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM abortion_record ab WHERE ab.tenant_id = ce.tenant_id AND ab.patient_id = ce.patient_id AND ab.status = 'OPEN' AND ab.performed_on IS NOT NULL AND ab.deleted_at IS NULL)`;
