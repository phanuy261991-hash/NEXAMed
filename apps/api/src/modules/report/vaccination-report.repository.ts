import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { allocateInvoiceDueToLines, type DiscountType, type VaccinationDoseCount, type VaccinationDoseKind, type VaccinationRefundCandidate } from '@nexamed/core';
import type { VaccinationDueFilter, VaccinationNotGivenReason, VaccinationReaction } from '@nexamed/shared';
import type { ReportCursor } from '../../common/report-cursor';

export interface VaccinationPeriod {
  tenantId: string;
  branchIds: string[];
  start: Date;
  end: Date;
  vaccineId: string | null;
}

export interface VaccinationRegisterFilter extends VaccinationPeriod {
  kind: VaccinationDoseKind | null;
  searchNormalized: string | null;
}

export interface VaccinationRegisterRaw {
  recordId: string;
  atText: string;
  administeredAt: Date;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientDob: string;
  vaccineName: string;
  doseNo: number;
  productName: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  kind: VaccinationDoseKind;
  nurseName: string | null;
  branchId: string;
  reaction: VaccinationReaction | null;
}

export interface VaccinationNotGivenRaw {
  orderItemId: string;
  date: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  vaccineName: string;
  doseNo: number;
  kind: VaccinationDoseKind;
  reason: VaccinationNotGivenReason;
  note: string | null;
  branchId: string;
}

export interface VaccinationReactionRaw {
  recordId: string;
  date: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  vaccineName: string;
  doseNo: number;
  batchNo: string | null;
  reaction: VaccinationReaction;
  note: string | null;
  branchId: string;
}

export interface VaccinationPackRaw {
  packId: string;
  name: string;
  totalAmount: number;
  doses: number;
  given: number;
}

export interface VaccinationDueRaw {
  packItemId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientDob: string;
  guardianName: string | null;
  phone: string;
  vaccineName: string;
  doseNo: number;
  packName: string;
  plannedDate: string;
  appointmentDate: string | null;
  branchId: string;
}

export type InvoiceLineMoney = Pick<VaccinationRefundCandidate, 'invoiceStatus' | 'lineNet' | 'refundedAmount'>;

const VN = (column: string) => Prisma.raw(`(${column} AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
const VN_DATE = (column: string) => Prisma.raw(`to_char(${column} AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`);

/**
 * Đọc số liệu của trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344) bằng SQL phẳng, chỉ ĐỌC; mọi công thức ở `@nexamed/core`. Mọi truy vấn lọc `tenant_id` và `branch_id` thuộc phạm vi đã
 * giải quyết. `vaccination_record`/`vaccination_observation`: bản đính chính thay bản gốc (bản gốc soft-delete) nên `deleted_at IS NULL` = bản hiện hành.
 */
@Injectable()
export class VaccinationReportRepository {
  /** Mũi tiêm TẠI phòng khám trong kỳ (alias `r`). */
  private recordWhere(p: VaccinationPeriod): Prisma.Sql {
    const vaccine = p.vaccineId ? Prisma.sql`AND r.vaccine_id = ${p.vaccineId}::uuid` : Prisma.empty;
    return Prisma.sql`r.tenant_id = ${p.tenantId}::uuid AND r.branch_id = ANY(${p.branchIds}::uuid[]) AND r.deleted_at IS NULL AND r.source = 'CLINIC'
      AND r.administered_at >= ${p.start} AND r.administered_at < ${p.end} ${vaccine}`;
  }

  async listVaccines(tx: Prisma.TransactionClient, tenantId: string): Promise<{ id: string; name: string }[]> {
    return tx.vaccine.findMany({ where: { tenantId, deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  // ---- Mũi đã tiêm ----

  async doseCounts(tx: Prisma.TransactionClient, p: VaccinationPeriod): Promise<VaccinationDoseCount[]> {
    const rows = await tx.$queryRaw<Array<{ vaccine_id: string; name: string; dose_no: number; kind: VaccinationDoseKind; branch_id: string; n: number }>>`
      SELECT r.vaccine_id, v.name, r.dose_no::int AS dose_no, COALESCE(r.kind, 'SINGLE') AS kind, r.branch_id, COUNT(*)::int AS n
        FROM vaccination_record r JOIN vaccine v ON v.tenant_id = r.tenant_id AND v.id = r.vaccine_id
       WHERE ${this.recordWhere(p)}
       GROUP BY 1, 2, 3, 4, 5`;
    return rows.map((r) => ({ vaccineId: r.vaccine_id, vaccineName: r.name, doseNo: r.dose_no, kind: r.kind, branchId: r.branch_id, count: r.n }));
  }

  async doseTotals(tx: Prisma.TransactionClient, p: VaccinationPeriod): Promise<{ doses: number; patients: number }> {
    const rows = await tx.$queryRaw<Array<{ doses: number; patients: number }>>`
      SELECT COUNT(*)::int AS doses, COUNT(DISTINCT r.patient_id)::int AS patients FROM vaccination_record r WHERE ${this.recordWhere(p)}`;
    return rows[0] ?? { doses: 0, patients: 0 };
  }

  /** Nhóm theo tuổi TẠI NGÀY TIÊM (giờ Việt Nam): cộng tháng vào ngày sinh rồi so ngày, không quy đổi số ngày. */
  async doseAgeGroups(tx: Prisma.TransactionClient, p: VaccinationPeriod): Promise<{ group: string; patients: number; doses: number }[]> {
    const day = Prisma.sql`${VN('r.administered_at')}::date`;
    return tx.$queryRaw<Array<{ group: string; patients: number; doses: number }>>`
      SELECT CASE WHEN ${day} < pt.dob + interval '2 months' THEN 'UNDER_2M'
                  WHEN ${day} < pt.dob + interval '12 months' THEN 'M2_TO_12M'
                  WHEN ${day} < pt.dob + interval '24 months' THEN 'M12_TO_24M'
                  WHEN ${day} < pt.dob + interval '6 years' THEN 'Y2_TO_5Y'
                  WHEN ${day} < pt.dob + interval '18 years' THEN 'Y6_TO_17Y'
                  ELSE 'FROM_18Y' END AS "group",
             COUNT(DISTINCT r.patient_id)::int AS patients, COUNT(*)::int AS doses
        FROM vaccination_record r JOIN patient pt ON pt.tenant_id = r.tenant_id AND pt.id = r.patient_id
       WHERE ${this.recordWhere(p)}
       GROUP BY 1`;
  }

  // ---- Sổ tiêm chi tiết ----

  private registerWhere(f: VaccinationRegisterFilter): Prisma.Sql {
    const kind = f.kind ? Prisma.sql`AND COALESCE(r.kind, 'SINGLE') = ${f.kind}` : Prisma.empty;
    const like = `%${(f.searchNormalized ?? '').replace(/[\\%_]/g, '\\$&')}%`;
    const search = f.searchNormalized ? Prisma.sql`AND (pt.search_key LIKE ${like} OR lower(pt.patient_code) LIKE ${like} OR lower(r.batch_no) LIKE ${like})` : Prisma.empty;
    return Prisma.sql`${this.recordWhere(f)} ${kind} ${search}`;
  }

  async countRegister(tx: Prisma.TransactionClient, f: VaccinationRegisterFilter): Promise<number> {
    const rows = await tx.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM vaccination_record r JOIN patient pt ON pt.tenant_id = r.tenant_id AND pt.id = r.patient_id WHERE ${this.registerWhere(f)}`;
    return rows[0]?.n ?? 0;
  }

  /** Một trang sổ tiêm, mới nhất trước; khoá phân trang `(giờ tiêm, id)`. Lấy `limit + 1` dòng để biết còn trang sau. */
  async listRegister(tx: Prisma.TransactionClient, f: VaccinationRegisterFilter, cursor: ReportCursor | null, limit: number): Promise<VaccinationRegisterRaw[]> {
    const after = cursor ? Prisma.sql`AND (r.administered_at, r.id) < (${cursor.at}::timestamp AT TIME ZONE 'UTC', ${cursor.id}::uuid)` : Prisma.empty;
    const rows = await tx.$queryRaw<
      Array<{ id: string; at_text: string; administered_at: Date; patient_id: string; patient_code: string; full_name: string; dob: string; vaccine_name: string; dose_no: number; product_name: string | null; batch_no: string | null; expiry: string | null; kind: VaccinationDoseKind; nurse_name: string | null; branch_id: string; reaction: VaccinationReaction | null }>
    >`
      SELECT r.id, to_char(r.administered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS at_text, r.administered_at, r.patient_id, pt.patient_code, pt.full_name, to_char(pt.dob, 'YYYY-MM-DD') AS dob,
             v.name AS vaccine_name, r.dose_no::int AS dose_no, d.name AS product_name, r.batch_no, to_char(r.expiry_date, 'YYYY-MM-DD') AS expiry, COALESCE(r.kind, 'SINGLE') AS kind,
             COALESCE(u.display_name, u.full_name) AS nurse_name, r.branch_id, o.reaction
        FROM vaccination_record r
        JOIN patient pt ON pt.tenant_id = r.tenant_id AND pt.id = r.patient_id
        JOIN vaccine v ON v.tenant_id = r.tenant_id AND v.id = r.vaccine_id
        LEFT JOIN drug d ON d.tenant_id = r.tenant_id AND d.id = r.drug_id
        LEFT JOIN user_account u ON u.tenant_id = r.tenant_id AND u.id = r.administered_by
        LEFT JOIN vaccination_observation o ON o.tenant_id = r.tenant_id AND o.record_id = r.id AND o.deleted_at IS NULL
       WHERE ${this.registerWhere(f)} ${after}
       ORDER BY r.administered_at DESC, r.id DESC
       LIMIT ${limit + 1}`;
    return rows.map((r) => ({
      recordId: r.id,
      atText: r.at_text,
      administeredAt: r.administered_at,
      patientId: r.patient_id,
      patientCode: r.patient_code,
      patientName: r.full_name,
      patientDob: r.dob,
      vaccineName: r.vaccine_name,
      doseNo: r.dose_no,
      productName: r.product_name,
      batchNo: r.batch_no,
      expiryDate: r.expiry,
      kind: r.kind,
      nurseName: r.nurse_name,
      branchId: r.branch_id,
      reaction: r.reaction,
    }));
  }

  // ---- Không tiêm và phản ứng ----

  /** Mọi mũi điều dưỡng ghi "Không tiêm được" trong kỳ (theo ngày ghi), mới nhất trước. */
  async listNotGiven(tx: Prisma.TransactionClient, p: VaccinationPeriod): Promise<VaccinationNotGivenRaw[]> {
    const vaccine = p.vaccineId ? Prisma.sql`AND i.vaccine_id = ${p.vaccineId}::uuid` : Prisma.empty;
    const rows = await tx.$queryRaw<
      Array<{ id: string; d: string; patient_id: string; patient_code: string; full_name: string; vaccine_name: string; dose_no: number; kind: VaccinationDoseKind; reason: VaccinationNotGivenReason; note: string | null; branch_id: string }>
    >`
      SELECT i.id, ${VN_DATE('i.not_given_at')} AS d, o.patient_id, pt.patient_code, pt.full_name, v.name AS vaccine_name, i.dose_no::int AS dose_no, i.kind, i.not_given_reason AS reason, i.not_given_note AS note, o.branch_id
        FROM vaccination_order_item i
        JOIN vaccination_order o ON o.tenant_id = i.tenant_id AND o.id = i.order_id AND o.deleted_at IS NULL
        JOIN patient pt ON pt.tenant_id = o.tenant_id AND pt.id = o.patient_id
        JOIN vaccine v ON v.tenant_id = i.tenant_id AND v.id = i.vaccine_id
       WHERE i.tenant_id = ${p.tenantId}::uuid AND o.branch_id = ANY(${p.branchIds}::uuid[]) AND i.deleted_at IS NULL AND i.status = 'NOT_GIVEN'
         AND i.not_given_at >= ${p.start} AND i.not_given_at < ${p.end} ${vaccine}
       ORDER BY i.not_given_at DESC, i.id DESC`;
    return rows.map((r) => ({ orderItemId: r.id, date: r.d, patientId: r.patient_id, patientCode: r.patient_code, patientName: r.full_name, vaccineName: r.vaccine_name, doseNo: r.dose_no, kind: r.kind, reason: r.reason, note: r.note, branchId: r.branch_id }));
  }

  /** Số mũi đã tiêm trong kỳ theo tình trạng (`null` = đang theo dõi) và số người về sớm hơn giờ theo dõi. */
  async reactionCounts(tx: Prisma.TransactionClient, p: VaccinationPeriod): Promise<{ counts: { reaction: VaccinationReaction | null; doses: number }[]; earlyLeave: number }> {
    const counts = await tx.$queryRaw<Array<{ reaction: VaccinationReaction | null; doses: number }>>`
      SELECT o.reaction, COUNT(*)::int AS doses
        FROM vaccination_record r LEFT JOIN vaccination_observation o ON o.tenant_id = r.tenant_id AND o.record_id = r.id AND o.deleted_at IS NULL
       WHERE ${this.recordWhere(p)} GROUP BY 1`;
    const early = await tx.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(DISTINCT r.patient_id)::int AS n
        FROM vaccination_record r JOIN vaccination_observation o ON o.tenant_id = r.tenant_id AND o.record_id = r.id AND o.deleted_at IS NULL AND o.early_leave_reason IS NOT NULL
       WHERE ${this.recordWhere(p)}`;
    return { counts, earlyLeave: early[0]?.n ?? 0 };
  }

  async listReactions(tx: Prisma.TransactionClient, p: VaccinationPeriod, limit: number): Promise<VaccinationReactionRaw[]> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; d: string; patient_id: string; patient_code: string; full_name: string; vaccine_name: string; dose_no: number; batch_no: string | null; reaction: VaccinationReaction; note: string | null; branch_id: string }>
    >`
      SELECT r.id, ${VN_DATE('r.administered_at')} AS d, r.patient_id, pt.patient_code, pt.full_name, v.name AS vaccine_name, r.dose_no::int AS dose_no, r.batch_no, o.reaction, o.reaction_note AS note, r.branch_id
        FROM vaccination_record r
        JOIN vaccination_observation o ON o.tenant_id = r.tenant_id AND o.record_id = r.id AND o.deleted_at IS NULL AND o.reaction IN ('MILD', 'SEVERE')
        JOIN patient pt ON pt.tenant_id = r.tenant_id AND pt.id = r.patient_id
        JOIN vaccine v ON v.tenant_id = r.tenant_id AND v.id = r.vaccine_id
       WHERE ${this.recordWhere(p)}
       ORDER BY r.administered_at DESC, r.id DESC
       LIMIT ${limit}`;
    return rows.map((r) => ({ recordId: r.id, date: r.d, patientId: r.patient_id, patientCode: r.patient_code, patientName: r.full_name, vaccineName: r.vaccine_name, doseNo: r.dose_no, batchNo: r.batch_no, reaction: r.reaction, note: r.note, branchId: r.branch_id }));
  }

  /**
   * Tiền THẬT (sau chiết khấu) và tiền đã hoàn của dòng hoá đơn ứng với từng mũi lẻ / từng gói. Chiết khấu cấp hoá đơn phải chia trên MỌI dòng của hoá đơn nên đọc cả các dòng khác. Một nguồn có
   * nhiều dòng (hoá đơn cũ đã huỷ rồi lập lại) thì lấy dòng của hoá đơn còn hiệu lực, mới nhất.
   */
  async lineMoneyBySource(tx: Prisma.TransactionClient, tenantId: string, source: 'DOSE' | 'PACK', ids: readonly string[]): Promise<Map<string, InvoiceLineMoney>> {
    const result = new Map<string, InvoiceLineMoney>();
    if (ids.length === 0) return result;
    const column = Prisma.raw(source === 'DOSE' ? 'source_vaccination_order_item_id' : 'source_vaccine_pack_id');
    const rows = await tx.$queryRaw<
      Array<{
        invoice_id: string;
        status: InvoiceLineMoney['invoiceStatus'];
        total_amount: bigint;
        inv_discount_type: DiscountType | null;
        inv_discount_value: bigint | null;
        source_id: string | null;
        line_total: bigint;
        discount_type: DiscountType | null;
        discount_value: bigint | null;
        refunded: bigint;
      }>
    >`
      SELECT i.id AS invoice_id, i.status::text AS status, i.total_amount, i.discount_type AS inv_discount_type, i.discount_value AS inv_discount_value,
             l.${column} AS source_id, l.line_total, l.discount_type, l.discount_value,
             COALESCE((SELECT SUM(rl.amount) FROM invoice_refund_line rl WHERE rl.tenant_id = l.tenant_id AND rl.invoice_line_id = l.id AND rl.deleted_at IS NULL), 0)::bigint AS refunded
        FROM invoice i JOIN invoice_line l ON l.tenant_id = i.tenant_id AND l.invoice_id = i.id AND l.deleted_at IS NULL
       WHERE i.tenant_id = ${tenantId}::uuid AND i.deleted_at IS NULL
         AND i.id IN (SELECT x.invoice_id FROM invoice_line x WHERE x.tenant_id = ${tenantId}::uuid AND x.deleted_at IS NULL AND x.${column} = ANY(${ids as string[]}::uuid[]))
       ORDER BY (i.status::text <> 'CANCELLED') ASC, i.created_at ASC, i.id ASC, l.created_at ASC, l.id ASC`;
    const byInvoice = new Map<string, typeof rows>();
    for (const r of rows) byInvoice.set(r.invoice_id, [...(byInvoice.get(r.invoice_id) ?? []), r]);
    for (const lines of byInvoice.values()) {
      const inv = lines[0]!;
      const nets = allocateInvoiceDueToLines({
        totalAmount: Number(inv.total_amount),
        discountType: inv.inv_discount_type,
        discountValue: inv.inv_discount_value === null ? null : Number(inv.inv_discount_value),
        lines: lines.map((l) => ({ lineTotal: Number(l.line_total), discountType: l.discount_type, discountValue: l.discount_value === null ? null : Number(l.discount_value) })),
      });
      lines.forEach((l, index) => {
        if (l.source_id) result.set(l.source_id, { invoiceStatus: inv.status, lineNet: nets[index] ?? 0, refundedAmount: Number(l.refunded) });
      });
    }
    return result;
  }

  // ---- Gói và mũi đến hạn ----

  /** Gói đã thu tiền trong kỳ và chưa hoàn, kèm tổng số mũi và số mũi đã tiêm. */
  async listPaidPacks(tx: Prisma.TransactionClient, p: Omit<VaccinationPeriod, 'vaccineId'>): Promise<VaccinationPackRaw[]> {
    const rows = await tx.$queryRaw<Array<{ id: string; name: string; total_amount: bigint; doses: number; given: number }>>`
      SELECT k.id, k.name, k.total_amount, COUNT(it.id)::int AS doses,
             COUNT(it.id) FILTER (WHERE EXISTS (SELECT 1 FROM vaccination_order_item oi WHERE oi.tenant_id = it.tenant_id AND oi.pack_item_id = it.id AND oi.deleted_at IS NULL AND oi.status = 'ADMINISTERED'))::int AS given
        FROM vaccine_pack k LEFT JOIN vaccine_pack_item it ON it.tenant_id = k.tenant_id AND it.pack_id = k.id AND it.deleted_at IS NULL
       WHERE k.tenant_id = ${p.tenantId}::uuid AND k.branch_id = ANY(${p.branchIds}::uuid[]) AND k.deleted_at IS NULL AND k.status = 'PAID' AND k.paid_at >= ${p.start} AND k.paid_at < ${p.end}
       GROUP BY k.id, k.name, k.total_amount`;
    return rows.map((r) => ({ packId: r.id, name: r.name, totalAmount: Number(r.total_amount), doses: r.doses, given: r.given }));
  }

  /**
   * Mũi của gói đã thu tiền còn hạn, chưa tiêm và chưa nằm trong phiếu chỉ định nào, có ngày dự kiến tới `until`. Chi nhánh của mũi = nơi đã đặt lịch hẹn, chưa có lịch thì nơi bán gói (#344).
   */
  private dueFrom(tenantId: string, branchIds: string[], today: string, until: string): Prisma.Sql {
    return Prisma.sql`
        FROM vaccine_pack_item it
        JOIN vaccine_pack k ON k.tenant_id = it.tenant_id AND k.id = it.pack_id AND k.deleted_at IS NULL AND k.status = 'PAID' AND (k.expires_on IS NULL OR k.expires_on >= ${today}::date)
        JOIN patient pt ON pt.tenant_id = k.tenant_id AND pt.id = k.patient_id
        JOIN vaccine v ON v.tenant_id = it.tenant_id AND v.id = it.vaccine_id
        LEFT JOIN appointment a ON a.tenant_id = it.tenant_id AND a.id = it.appointment_id AND a.deleted_at IS NULL AND a.status::text = 'SCHEDULED'
       WHERE it.tenant_id = ${tenantId}::uuid AND it.deleted_at IS NULL AND it.planned_date <= ${until}::date AND COALESCE(a.branch_id, k.branch_id) = ANY(${branchIds}::uuid[])
         AND NOT EXISTS (SELECT 1 FROM vaccination_order_item oi WHERE oi.tenant_id = it.tenant_id AND oi.pack_item_id = it.id AND oi.deleted_at IS NULL AND oi.status IN ('ORDERED', 'ADMINISTERED'))`;
  }

  async countDue(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], today: string, until: string): Promise<{ overdue: number; upcoming: number }> {
    const rows = await tx.$queryRaw<Array<{ overdue: number; upcoming: number }>>`
      SELECT COUNT(*) FILTER (WHERE it.planned_date < ${today}::date)::int AS overdue, COUNT(*) FILTER (WHERE it.planned_date >= ${today}::date)::int AS upcoming
      ${this.dueFrom(tenantId, branchIds, today, until)}`;
    return rows[0] ?? { overdue: 0, upcoming: 0 };
  }

  async listDue(tx: Prisma.TransactionClient, tenantId: string, branchIds: string[], today: string, until: string, due: VaccinationDueFilter, limit: number): Promise<VaccinationDueRaw[]> {
    const only = due === 'OVERDUE' ? Prisma.sql`AND it.planned_date < ${today}::date` : due === 'UPCOMING' ? Prisma.sql`AND it.planned_date >= ${today}::date` : Prisma.empty;
    const rows = await tx.$queryRaw<
      Array<{ id: string; patient_id: string; patient_code: string; full_name: string; dob: string; guardian: string | null; phone: string; vaccine_name: string; dose_no: number; pack_name: string; planned: string; appt: string | null; branch_id: string }>
    >`
      SELECT it.id, pt.id AS patient_id, pt.patient_code, pt.full_name, to_char(pt.dob, 'YYYY-MM-DD') AS dob, NULLIF(btrim(pt.relative_full_name), '') AS guardian,
             COALESCE(NULLIF(btrim(pt.relative_phone), ''), pt.phone) AS phone, v.name AS vaccine_name, it.dose_no::int AS dose_no, k.name AS pack_name, to_char(it.planned_date, 'YYYY-MM-DD') AS planned,
             CASE WHEN ${VN('a.scheduled_at')}::date >= ${today}::date THEN ${VN_DATE('a.scheduled_at')} END AS appt, COALESCE(a.branch_id, k.branch_id) AS branch_id
      ${this.dueFrom(tenantId, branchIds, today, until)} ${only}
       ORDER BY it.planned_date ASC, pt.full_name ASC, it.id ASC
       LIMIT ${limit}`;
    return rows.map((r) => ({ packItemId: r.id, patientId: r.patient_id, patientCode: r.patient_code, patientName: r.full_name, patientDob: r.dob, guardianName: r.guardian, phone: r.phone, vaccineName: r.vaccine_name, doseNo: r.dose_no, packName: r.pack_name, plannedDate: r.planned, appointmentDate: r.appt, branchId: r.branch_id }));
  }
}
