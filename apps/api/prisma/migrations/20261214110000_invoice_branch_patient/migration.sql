-- #341 lát 3b (bước nền) — hoá đơn lưu thẳng chi nhánh THU và bệnh nhân. Trước đây mọi truy vấn lọc chi nhánh/bệnh nhân của hoá đơn, thanh toán,
-- sổ quỹ, báo cáo đều suy qua `encounter`, nên hoá đơn không có lượt khám (hoá đơn "Gói tiêm", bước sau) sẽ rơi khỏi sổ sách mà không báo lỗi.
-- Bước này KHÔNG đổi hành vi: mọi hoá đơn hiện có đều có lượt khám, 2 cột điền từ lượt khám và FK 4 cột bảo đảm luôn khớp.

ALTER TABLE "invoice" ADD COLUMN "branch_id" UUID, ADD COLUMN "patient_id" UUID;

UPDATE "invoice" i
   SET "branch_id" = e."branch_id", "patient_id" = e."patient_id"
  FROM "encounter" e
 WHERE e."tenant_id" = i."tenant_id" AND e."id" = i."encounter_id";

ALTER TABLE "invoice" ALTER COLUMN "branch_id" SET NOT NULL, ALTER COLUMN "patient_id" SET NOT NULL;

ALTER TABLE "invoice"
  ADD CONSTRAINT "invoice_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "invoice_tenant_id_patient_id_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hoá đơn của lượt khám: chi nhánh + bệnh nhân PHẢI là của lượt khám đó. Gộp hồ sơ đổi `encounter.patient_id` → CASCADE kéo theo hoá đơn.
-- `encounter_id` NULL (hoá đơn không có lượt khám, bước sau) thì FK không kiểm (MATCH SIMPLE).
CREATE UNIQUE INDEX "encounter_tenant_id_id_branch_id_patient_id_key" ON "encounter"("tenant_id", "id", "branch_id", "patient_id");
ALTER TABLE "invoice"
  ADD CONSTRAINT "invoice_encounter_branch_patient_fkey" FOREIGN KEY ("tenant_id", "encounter_id", "branch_id", "patient_id")
  REFERENCES "encounter"("tenant_id", "id", "branch_id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "invoice_tenant_id_branch_id_created_at_idx" ON "invoice"("tenant_id", "branch_id", "created_at");
CREATE INDEX "invoice_tenant_id_patient_id_idx" ON "invoice"("tenant_id", "patient_id");
