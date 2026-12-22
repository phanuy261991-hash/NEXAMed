import { Injectable } from '@nestjs/common';
import type { VaccineStockLot } from '@nexamed/core';
import { Prisma, type VaccineEstimate } from '@prisma/client';

export interface PlanProductRow {
  drugId: string;
  drugName: string;
  baseUnitCode: string | null;
  unitCost: number | null;
  vaccineId: string;
  vaccineName: string;
}
export interface PlanIncomingRow {
  drugId: string;
  unitCode: string;
  /** Còn phải nhận, theo đơn vị của dòng đơn. */
  quantity: number;
  date: string | null;
}
export interface PlanHeldRow {
  packItemId: string;
  patientName: string;
  patientCode: string;
  doseNo: number;
  packName: string;
  plannedDate: string;
  appointmentDate: string | null;
}
export interface EstimateLineData {
  vaccineId: string;
  drugId: string;
  sliceNeeds: number[];
  reserveQuantity: number;
  stockQuantity: number;
  incomingQuantity: number;
  orderQuantity: number;
  unitCost: bigint | null;
}

const ESTIMATE_INCLUDE = {
  lines: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' }, include: { vaccine: { select: { name: true } }, drug: { select: { name: true } } } },
} satisfies Prisma.VaccineEstimateInclude;
export type EstimateWithLines = Prisma.VaccineEstimateGetPayload<{ include: typeof ESTIMATE_INCLUDE }>;

/** Đơn đã gửi đi mà hàng chưa về đủ. Đơn NHÁP không tính (chưa chắc đặt); đơn chờ duyệt có tính để không đặt trùng. */
const OPEN_ORDER_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED'];

/**
 * SQL của "Kế hoạch vắc-xin" (docs/DECISIONS.md #345): đọc nhu cầu, tồn, hàng đang đặt của MỘT chi nhánh và lưu bảng dự toán. Mọi truy vấn lọc `tenant_id` + `branch_id`; công thức ở `@nexamed/core`.
 */
@Injectable()
export class VaccinePlanRepository {
  /** Mặt hàng đang nối với một vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin), thêm mặt hàng của mũi gói còn nợ dù đã gỡ nối. */
  async listProducts(tx: Prisma.TransactionClient, tenantId: string): Promise<PlanProductRow[]> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; drug_name: string; base_unit_code: string | null; cost: bigint | null; vaccine_id: string; vaccine_name: string }>>`
      SELECT DISTINCT ON (x.drug_id) x.drug_id, d.name AS drug_name, d.base_unit_code, d.last_purchase_unit_cost AS cost, v.id AS vaccine_id, v.name AS vaccine_name
        FROM (
          SELECT vp.drug_id, vp.vaccine_id, 0 AS rank FROM vaccine_product vp WHERE vp.tenant_id = ${tenantId}::uuid AND vp.deleted_at IS NULL
          UNION ALL
          SELECT it.drug_id, it.vaccine_id, 1 FROM vaccine_pack_item it JOIN vaccine_pack k ON k.tenant_id = it.tenant_id AND k.id = it.pack_id AND k.deleted_at IS NULL AND k.status = 'PAID'
           WHERE it.tenant_id = ${tenantId}::uuid AND it.deleted_at IS NULL AND it.drug_id IS NOT NULL
        ) x
        JOIN drug d ON d.tenant_id = ${tenantId}::uuid AND d.id = x.drug_id AND d.deleted_at IS NULL
        JOIN vaccine v ON v.tenant_id = ${tenantId}::uuid AND v.id = x.vaccine_id
       ORDER BY x.drug_id, x.rank`;
    return rows.map((r) => ({ drugId: r.drug_id, drugName: r.drug_name, baseUnitCode: r.base_unit_code, unitCost: r.cost === null ? null : Number(r.cost), vaccineId: r.vaccine_id, vaccineName: r.vaccine_name }));
  }

  private drugFilter(column: string, drugIds: readonly string[] | null): Prisma.Sql {
    return drugIds === null ? Prisma.empty : Prisma.sql`AND ${Prisma.raw(column)} = ANY(${drugIds as string[]}::uuid[])`;
  }

  /** Tồn dùng được = lô còn hàng, chưa hết hạn, ở kho đang dùng của chi nhánh — đúng điều kiện chọn lô lúc tiêm. */
  private stockFrom(tenantId: string, branchId: string, today: string): Prisma.Sql {
    return Prisma.sql`
        FROM stock_balance sb
        JOIN warehouse w ON w.tenant_id = sb.tenant_id AND w.id = sb.warehouse_id AND w.deleted_at IS NULL AND w.is_active AND w.branch_id = ${branchId}::uuid
        JOIN inventory_batch b ON b.tenant_id = sb.tenant_id AND b.id = sb.batch_id AND b.deleted_at IS NULL AND (b.expiry_date IS NULL OR b.expiry_date >= ${today}::date)
       WHERE sb.tenant_id = ${tenantId}::uuid AND sb.deleted_at IS NULL AND sb.quantity_on_hand > 0`;
  }

  /** Tồn dùng được của từng mặt hàng, gộp theo hạn dùng. */
  async usableLots(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, drugIds: readonly string[] | null = null): Promise<Map<string, VaccineStockLot[]>> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; expiry: string | null; n: number }>>`
      SELECT sb.drug_id, to_char(b.expiry_date, 'YYYY-MM-DD') AS expiry, SUM(sb.quantity_on_hand)::int AS n ${this.stockFrom(tenantId, branchId, today)} ${this.drugFilter('sb.drug_id', drugIds)} GROUP BY 1, 2`;
    const result = new Map<string, VaccineStockLot[]>();
    for (const r of rows) result.set(r.drug_id, [...(result.get(r.drug_id) ?? []), { expiryDate: r.expiry, quantity: r.n }]);
    return result;
  }

  async listLots(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, drugId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; batch_no: string; warehouse_name: string; expiry: string | null; n: number }>>`
      SELECT b.id, b.batch_no, w.name AS warehouse_name, to_char(b.expiry_date, 'YYYY-MM-DD') AS expiry, sb.quantity_on_hand::int AS n
      ${this.stockFrom(tenantId, branchId, today)} AND sb.drug_id = ${drugId}::uuid ORDER BY b.expiry_date ASC NULLS LAST, b.batch_no ASC`;
    return rows.map((r) => ({ batchId: r.id, batchNo: r.batch_no, warehouseName: r.warehouse_name, expiryDate: r.expiry, quantity: r.n }));
  }

  /** Phần chưa nhận của các dòng đơn đặt hàng còn mở (kho nhận thuộc chi nhánh). */
  async listIncoming(tx: Prisma.TransactionClient, tenantId: string, branchId: string, drugIds: readonly string[] | null = null): Promise<PlanIncomingRow[]> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; unit_code: string; n: number; d: string | null }>>`
      SELECT * FROM (
        SELECT l.drug_id, l.unit_code, to_char(o.expected_date, 'YYYY-MM-DD') AS d,
               (l.quantity - COALESCE((SELECT SUM(rl.quantity) FROM stock_receipt_line rl JOIN stock_receipt r ON r.tenant_id = rl.tenant_id AND r.id = rl.receipt_id AND r.deleted_at IS NULL AND r.status::text = 'POSTED'
                                        WHERE rl.tenant_id = l.tenant_id AND rl.purchase_order_line_id = l.id AND rl.deleted_at IS NULL), 0))::int AS n
          FROM purchase_order_line l
          JOIN purchase_order o ON o.tenant_id = l.tenant_id AND o.id = l.order_id AND o.deleted_at IS NULL AND o.status::text = ANY(${OPEN_ORDER_STATUSES})
          JOIN warehouse w ON w.tenant_id = o.tenant_id AND w.id = o.warehouse_id AND w.branch_id = ${branchId}::uuid
         WHERE l.tenant_id = ${tenantId}::uuid AND l.deleted_at IS NULL ${this.drugFilter('l.drug_id', drugIds)}
           AND (EXISTS (SELECT 1 FROM vaccine_product vp WHERE vp.tenant_id = l.tenant_id AND vp.drug_id = l.drug_id AND vp.deleted_at IS NULL)
             OR EXISTS (SELECT 1 FROM vaccine_pack_item it WHERE it.tenant_id = l.tenant_id AND it.drug_id = l.drug_id AND it.deleted_at IS NULL))
      ) t WHERE t.n > 0`;
    return rows.map((r) => ({ drugId: r.drug_id, unitCode: r.unit_code, quantity: r.n, date: r.d }));
  }

  async listUnits(tx: Prisma.TransactionClient, tenantId: string, drugIds: readonly string[]) {
    if (drugIds.length === 0) return [];
    return tx.drugUnit.findMany({ where: { tenantId, drugId: { in: [...drugIds] }, deletedAt: null }, select: { drugId: true, unitCode: true, sortOrder: true, factorToUnitBelow: true } });
  }

  /**
   * Mũi của gói đã thu tiền, còn hạn, chưa tiêm, ngày dự kiến tới `until` (kể cả quá hạn và mũi đã chỉ định đang chờ tiêm). Chi nhánh của mũi = nơi đã đặt lịch hẹn, chưa có lịch thì nơi bán gói.
   */
  private heldFrom(tenantId: string, branchId: string, today: string, until: string): Prisma.Sql {
    return Prisma.sql`
        FROM vaccine_pack_item it
        JOIN vaccine_pack k ON k.tenant_id = it.tenant_id AND k.id = it.pack_id AND k.deleted_at IS NULL AND k.status = 'PAID' AND (k.expires_on IS NULL OR k.expires_on >= ${today}::date)
        LEFT JOIN appointment a ON a.tenant_id = it.tenant_id AND a.id = it.appointment_id AND a.deleted_at IS NULL AND a.status::text = 'SCHEDULED'
       WHERE it.tenant_id = ${tenantId}::uuid AND it.deleted_at IS NULL AND it.drug_id IS NOT NULL AND it.planned_date <= ${until}::date AND COALESCE(a.branch_id, k.branch_id) = ${branchId}::uuid
         AND NOT EXISTS (SELECT 1 FROM vaccination_order_item oi WHERE oi.tenant_id = it.tenant_id AND oi.pack_item_id = it.id AND oi.deleted_at IS NULL AND oi.status = 'ADMINISTERED')`;
  }

  async packDemand(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, until: string, drugIds: readonly string[] | null = null): Promise<{ drugId: string; date: string; count: number }[]> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; d: string; n: number }>>`
      SELECT it.drug_id, to_char(it.planned_date, 'YYYY-MM-DD') AS d, COUNT(*)::int AS n ${this.heldFrom(tenantId, branchId, today, until)} ${this.drugFilter('it.drug_id', drugIds)} GROUP BY 1, 2`;
    return rows.map((r) => ({ drugId: r.drug_id, date: r.d, count: r.n }));
  }

  async listHeld(tx: Prisma.TransactionClient, tenantId: string, branchId: string, today: string, until: string, drugId: string, limit: number): Promise<PlanHeldRow[]> {
    const rows = await tx.$queryRaw<Array<{ id: string; full_name: string; patient_code: string; dose_no: number; pack_name: string; planned: string; appt: string | null }>>`
      SELECT h.id, pt.full_name, pt.patient_code, h.dose_no, h.pack_name, h.planned, h.appt
        FROM (SELECT it.id, it.tenant_id, k.patient_id, it.dose_no::int AS dose_no, k.name AS pack_name, to_char(it.planned_date, 'YYYY-MM-DD') AS planned,
                     CASE WHEN (a.scheduled_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ${today}::date THEN to_char(a.scheduled_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') END AS appt
              ${this.heldFrom(tenantId, branchId, today, until)} AND it.drug_id = ${drugId}::uuid) h
        JOIN patient pt ON pt.tenant_id = h.tenant_id AND pt.id = h.patient_id
       ORDER BY h.planned ASC, pt.full_name ASC, h.id ASC LIMIT ${limit}`;
    return rows.map((r) => ({ packItemId: r.id, patientName: r.full_name, patientCode: r.patient_code, doseNo: r.dose_no, packName: r.pack_name, plannedDate: r.planned, appointmentDate: r.appt }));
  }

  /** Số mũi tiêm lẻ tại chi nhánh từ `since`. */
  async singleCounts(tx: Prisma.TransactionClient, tenantId: string, branchId: string, since: Date, drugIds: readonly string[] | null = null): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; n: number }>>`
      SELECT r.drug_id, COUNT(*)::int AS n FROM vaccination_record r
       WHERE r.tenant_id = ${tenantId}::uuid AND r.branch_id = ${branchId}::uuid AND r.deleted_at IS NULL AND r.source = 'CLINIC' AND COALESCE(r.kind, 'SINGLE') = 'SINGLE' AND r.drug_id IS NOT NULL
         AND r.administered_at >= ${since} ${this.drugFilter('r.drug_id', drugIds)} GROUP BY 1`;
    return new Map(rows.map((r) => [r.drug_id, r.n]));
  }

  /** Mũi lẻ đã ký chỉ định, đang chờ tiêm. */
  async openSingleOrders(tx: Prisma.TransactionClient, tenantId: string, branchId: string, drugIds: readonly string[]): Promise<Map<string, number>> {
    const rows = await tx.$queryRaw<Array<{ drug_id: string; n: number }>>`
      SELECT oi.drug_id, COUNT(*)::int AS n FROM vaccination_order_item oi
        JOIN vaccination_order o ON o.tenant_id = oi.tenant_id AND o.id = oi.order_id AND o.deleted_at IS NULL AND o.signed_at IS NOT NULL AND o.branch_id = ${branchId}::uuid
       WHERE oi.tenant_id = ${tenantId}::uuid AND oi.deleted_at IS NULL AND oi.kind = 'SINGLE' AND oi.status = 'ORDERED' ${this.drugFilter('oi.drug_id', drugIds)} GROUP BY 1`;
    return new Map(rows.map((r) => [r.drug_id, r.n]));
  }

  /** Nhà cung cấp gần nhất của từng mặt hàng (phiếu nhập mua đã duyệt hoặc đơn đặt hàng), chỉ nhà cung cấp còn dùng. */
  async lastSuppliers(tx: Prisma.TransactionClient, tenantId: string, drugIds: readonly string[]): Promise<Map<string, string>> {
    if (drugIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<Array<{ drug_id: string; supplier_id: string }>>`
      SELECT DISTINCT ON (x.drug_id) x.drug_id, x.supplier_id FROM (
        SELECT rl.drug_id, r.supplier_id, r.occurred_at AS at FROM stock_receipt_line rl
          JOIN stock_receipt r ON r.tenant_id = rl.tenant_id AND r.id = rl.receipt_id AND r.deleted_at IS NULL AND r.status::text = 'POSTED' AND r.receipt_type::text = 'PURCHASE' AND r.supplier_id IS NOT NULL
         WHERE rl.tenant_id = ${tenantId}::uuid AND rl.deleted_at IS NULL AND rl.drug_id = ANY(${drugIds as string[]}::uuid[])
        UNION ALL
        SELECT l.drug_id, o.supplier_id, o.created_at FROM purchase_order_line l
          JOIN purchase_order o ON o.tenant_id = l.tenant_id AND o.id = l.order_id AND o.deleted_at IS NULL AND o.status::text NOT IN ('REJECTED', 'CANCELLED')
         WHERE l.tenant_id = ${tenantId}::uuid AND l.deleted_at IS NULL AND l.drug_id = ANY(${drugIds as string[]}::uuid[])
      ) x JOIN supplier s ON s.tenant_id = ${tenantId}::uuid AND s.id = x.supplier_id AND s.deleted_at IS NULL AND s.is_active
      ORDER BY x.drug_id, x.at DESC`;
    return new Map(rows.map((r) => [r.drug_id, r.supplier_id]));
  }

  // ---- Bảng dự toán ----

  async createEstimate(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    data: Pick<VaccineEstimate, 'branchId' | 'estimateNo' | 'name' | 'periodFrom' | 'periodTo' | 'sliceDays' | 'includeSingle' | 'reservePercent'>,
    lines: readonly EstimateLineData[],
  ): Promise<string> {
    const row = await tx.vaccineEstimate.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
    await tx.vaccineEstimateLine.createMany({ data: lines.map((l, sortOrder) => ({ ...l, sortOrder, tenantId, estimateId: row.id, createdBy: actorId, updatedBy: actorId })) });
    return row.id;
  }

  findEstimate(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<EstimateWithLines | null> {
    return tx.vaccineEstimate.findFirst({ where: { tenantId, id, deletedAt: null }, include: ESTIMATE_INCLUDE });
  }

  async listEstimates(tx: Prisma.TransactionClient, tenantId: string, branchId: string, status: string | undefined, take: number) {
    const where = { tenantId, branchId, status, deletedAt: null };
    const [total, items] = [await tx.vaccineEstimate.count({ where }), await tx.vaccineEstimate.findMany({ where, orderBy: { id: 'desc' }, take, include: { lines: { where: { deletedAt: null }, select: { orderQuantity: true, unitCost: true } } } })];
    return { total, items };
  }

  /** Khoá lạc quan + chỉ khi còn Nháp; trả số dòng khớp. */
  async updateDraft(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, data: { name: string; note: string | null } | { status: 'ORDERED'; orderedAt: Date; orderedBy: string }): Promise<number> {
    const r = await tx.vaccineEstimate.updateMany({ where: { tenantId, id, version, status: 'DRAFT', deletedAt: null }, data: { ...data, version: { increment: 1 }, updatedBy: actorId } });
    return r.count;
  }

  async setOrderQuantity(tx: Prisma.TransactionClient, tenantId: string, estimateId: string, lineId: string, actorId: string, orderQuantity: number): Promise<void> {
    await tx.vaccineEstimateLine.updateMany({ where: { tenantId, estimateId, id: lineId, deletedAt: null }, data: { orderQuantity, version: { increment: 1 }, updatedBy: actorId } });
  }
}
