import { Prisma } from '@prisma/client';

/**
 * Mốc ngày của hoá đơn cho các báo cáo tiền (docs/DECISIONS.md #287, #341). Hoá đơn có lượt khám xếp theo giờ tiếp nhận (`encounter.checked_in_at`); hoá đơn "Gói tiêm" và "Gói thai sản" (#369) không có
 * lượt khám nên ghi nhận LÚC THU (chủ dự án chốt 14/12/2026) và, khi chưa thu, xếp theo giờ chốt gói (giờ tạo hoá đơn). Mọi đoạn SQL ở đây trả `(id, at)` để báo cáo nối tiếp.
 */
export interface InvoiceDateRange {
  tenantId: string;
  branchIds: string[];
  start: Date;
  end: Date;
}

/**
 * Giờ THU của hoá đơn gói — biểu thức dùng với bí danh `i` cho `invoice`. Lần thu còn hiệu lực sớm nhất (thu bằng ví + phần còn lại có thể là hai dòng `payment` cùng lúc);
 * huỷ thu xoá mềm các dòng thu nên mốc biến mất theo.
 */
export const packInvoicePaidAt = Prisma.sql`(
  SELECT MIN(pp.paid_at) FROM payment pp
   WHERE pp.tenant_id = i.tenant_id AND pp.invoice_id = i.id AND pp.type = 'PAYMENT' AND pp.deleted_at IS NULL
)`;

const invoiceScope = (r: InvoiceDateRange) => Prisma.sql`i.tenant_id = ${r.tenantId}::uuid AND i.branch_id = ANY(${r.branchIds}::uuid[]) AND i.deleted_at IS NULL`;

/**
 * Phiếu GHI NHẬN doanh thu trong khoảng: phiếu chưa huỷ (chưa thu + đã thu) của lượt khám tiếp nhận trong khoảng; hoá đơn gói ĐÃ THU trong khoảng. Phiếu đã hoàn không ghi nhận
 * (như hoá đơn lượt khám) — tiền hoàn hiện ở Thực thu theo ngày hoàn.
 */
export function recognizedInvoiceDates(r: InvoiceDateRange): Prisma.Sql {
  return Prisma.sql`
    SELECT i.id, e.checked_in_at AS at
      FROM invoice i
      JOIN encounter e ON e.tenant_id = i.tenant_id AND e.id = i.encounter_id
     WHERE ${invoiceScope(r)} AND e.deleted_at IS NULL AND i.status::text IN ('UNPAID', 'PAID')
       AND e.checked_in_at >= ${r.start} AND e.checked_in_at < ${r.end}
    UNION ALL
    SELECT i.id, ${packInvoicePaidAt} AS at
      FROM invoice i
     WHERE ${invoiceScope(r)} AND i.invoice_type IN ('VACCINE_PACK', 'MATERNITY_PACK') AND i.status::text = 'PAID'
       AND ${packInvoicePaidAt} >= ${r.start} AND ${packInvoicePaidAt} < ${r.end}`;
}

/** Phiếu CHƯA THU trong khoảng: lượt khám theo giờ tiếp nhận; hoá đơn gói theo giờ chốt gói. */
export function unpaidInvoiceDates(r: InvoiceDateRange): Prisma.Sql {
  return Prisma.sql`
    SELECT i.id, e.checked_in_at AS at
      FROM invoice i
      JOIN encounter e ON e.tenant_id = i.tenant_id AND e.id = i.encounter_id
     WHERE ${invoiceScope(r)} AND i.status::text = 'UNPAID' AND e.deleted_at IS NULL
       AND e.checked_in_at >= ${r.start} AND e.checked_in_at < ${r.end}
    UNION ALL
    SELECT i.id, i.created_at AS at
      FROM invoice i
     WHERE ${invoiceScope(r)} AND i.status::text = 'UNPAID' AND i.invoice_type IN ('VACCINE_PACK', 'MATERNITY_PACK')
       AND i.created_at >= ${r.start} AND i.created_at < ${r.end}`;
}
