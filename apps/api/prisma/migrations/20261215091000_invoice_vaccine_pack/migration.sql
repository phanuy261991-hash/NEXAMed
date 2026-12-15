-- #341 lát 3b — hoá đơn "Gói tiêm": gắn bệnh nhân + chi nhánh bán (cột đã có từ 20261214110000_invoice_branch_patient), KHÔNG có lượt khám.
-- (1) `invoice.encounter_id` cho NULL, CHỈ với loại VACCINE_PACK (CHECK hai chiều: loại khác vẫn bắt buộc lượt khám). Composite FK và FK 4 cột
--     tới `encounter` sẵn có tự bỏ qua khi `encounter_id` NULL (MATCH SIMPLE).
-- (2) Nguồn dòng hoá đơn mới `source_vaccine_pack_id` → `vaccine_pack` (cả gói là MỘT dòng); ràng buộc "đúng 1 trong N nguồn" mở thêm nguồn này.
-- (3) Một gói chỉ có một dòng hoá đơn gói còn hiệu lực. Viết tay, forward-only.

ALTER TABLE "invoice" ALTER COLUMN "encounter_id" DROP NOT NULL;
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_encounter_by_type_check" CHECK (("invoice_type" = 'VACCINE_PACK') = ("encounter_id" IS NULL));

ALTER TABLE "invoice_line" ADD COLUMN "source_vaccine_pack_id" UUID;
ALTER TABLE "invoice_line"
  ADD CONSTRAINT "invoice_line_tenant_id_source_vaccine_pack_id_fkey" FOREIGN KEY ("tenant_id", "source_vaccine_pack_id") REFERENCES "vaccine_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_exactly_one_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_exactly_one_check" CHECK (
  (("source_service_item_id" IS NOT NULL)::int + ("source_stock_issue_line_id" IS NOT NULL)::int
    + ("source_order_item_id" IS NOT NULL)::int + ("source_order_package_id" IS NOT NULL)::int
    + ("source_vaccine_pack_id" IS NOT NULL)::int) = 1
);

CREATE UNIQUE INDEX "invoice_line_source_vaccine_pack_key" ON "invoice_line"("tenant_id", "source_vaccine_pack_id") WHERE "source_vaccine_pack_id" IS NOT NULL AND "deleted_at" IS NULL;
