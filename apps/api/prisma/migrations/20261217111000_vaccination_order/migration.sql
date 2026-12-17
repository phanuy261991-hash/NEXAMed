-- Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a, mockup A/J/F/K, ERD v2.21). Viết tay, forward-only.
-- Câu 1 chi nhánh: phiếu chỉ định THEO CHI NHÁNH của lượt khám (FK 4 cột về encounter như hoá đơn — gộp hồ sơ đổi patient_id theo ON UPDATE CASCADE).
-- Mỗi lượt khám tối đa một phiếu: NHÁP ("Lưu nháp") → ĐÃ KÝ ("In & ký phiếu chỉ định tiêm" = Hoàn tất khám). Đã ký thì dòng bất biến, chỉ "Huỷ chỉ định" từng dòng có lý do.

CREATE TABLE "vaccination_order" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "order_no" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "signed_at" TIMESTAMPTZ(6),
  "signed_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_order_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_order_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_order_status_check" CHECK ("status" IN ('DRAFT', 'SIGNED')),
  CONSTRAINT "vaccination_order_signed_check" CHECK (("status" = 'SIGNED') = ("signed_at" IS NOT NULL AND "signed_by" IS NOT NULL)),
  CONSTRAINT "vaccination_order_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id", "branch_id", "patient_id")
    REFERENCES "encounter"("tenant_id", "id", "branch_id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_order_tenant_id_id_key" ON "vaccination_order"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccination_order_tenant_id_order_no_key" ON "vaccination_order"("tenant_id", "order_no");
CREATE UNIQUE INDEX "vaccination_order_encounter_key" ON "vaccination_order"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;
-- Lịch sử tiêm của bệnh nhân (mũi thứ mấy của tiêm lẻ) đọc theo bệnh nhân.
CREATE INDEX "vaccination_order_tenant_id_patient_id_idx" ON "vaccination_order"("tenant_id", "patient_id");

ALTER TABLE "vaccination_order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_order" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_order"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Một dòng = một mũi: "Trong gói" (trỏ mũi của gói đã mua, 0 đ) hoặc "Tiêm lẻ" (đơn giá chốt lúc ký, thu ở Thu ngân).
-- Nhãn "Trong gói"/"Tiêm lẻ" đi theo dòng tới phiếu in, hàng đợi, hộp ghi mũi, theo dõi sau tiêm.
CREATE TABLE "vaccination_order_item" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "drug_id" UUID NOT NULL,
  "dose_no" SMALLINT NOT NULL,
  "kind" TEXT NOT NULL,
  "pack_item_id" UUID,
  "unit_price" BIGINT,
  "single_reason" TEXT,
  "note" TEXT,
  "sort_order" SMALLINT NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'ORDERED',
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by" UUID,
  "cancel_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_order_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_order_item_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_order_item_dose_check" CHECK ("dose_no" >= 1),
  CONSTRAINT "vaccination_order_item_kind_check" CHECK (
    ("kind" = 'PACK' AND "pack_item_id" IS NOT NULL AND "unit_price" IS NULL AND "single_reason" IS NULL)
    OR ("kind" = 'SINGLE' AND "pack_item_id" IS NULL)
  ),
  CONSTRAINT "vaccination_order_item_price_check" CHECK ("unit_price" IS NULL OR "unit_price" >= 0),
  CONSTRAINT "vaccination_order_item_reason_check" CHECK ("single_reason" IS NULL OR char_length(btrim("single_reason")) BETWEEN 1 AND 500),
  CONSTRAINT "vaccination_order_item_note_check" CHECK ("note" IS NULL OR char_length("note") <= 500),
  CONSTRAINT "vaccination_order_item_status_check" CHECK ("status" IN ('ORDERED', 'CANCELLED')),
  CONSTRAINT "vaccination_order_item_cancel_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL AND char_length(btrim("cancel_reason")) BETWEEN 1 AND 500)
    OR ("status" = 'ORDERED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_reason" IS NULL)
  ),
  CONSTRAINT "vaccination_order_item_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_item_order_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "vaccination_order"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_item_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_item_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_order_item_pack_item_fkey" FOREIGN KEY ("tenant_id", "pack_item_id") REFERENCES "vaccine_pack_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_order_item_tenant_id_id_key" ON "vaccination_order_item"("tenant_id", "id");
CREATE INDEX "vaccination_order_item_tenant_id_order_id_idx" ON "vaccination_order_item"("tenant_id", "order_id");
-- Một mũi của gói chỉ nằm ở MỘT dòng chỉ định còn hiệu lực (kể cả nháp) — chống chỉ định trùng từ 2 lượt khám.
CREATE UNIQUE INDEX "vaccination_order_item_pack_item_key" ON "vaccination_order_item"("tenant_id", "pack_item_id")
  WHERE "pack_item_id" IS NOT NULL AND "status" = 'ORDERED' AND "deleted_at" IS NULL;

ALTER TABLE "vaccination_order_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_order_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_order_item"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Nguồn dòng hoá đơn thứ 7: tiền mũi tiêm lẻ (chốt giá lúc ký). Hoá đơn khám còn chờ thu thì cộng vào đó, không thì hoá đơn loại VACCINATION của lượt khám.
ALTER TABLE "invoice_line" ADD COLUMN "source_vaccination_order_item_id" UUID;
ALTER TABLE "invoice_line"
  ADD CONSTRAINT "invoice_line_tenant_id_source_vaccination_order_item_id_fkey" FOREIGN KEY ("tenant_id", "source_vaccination_order_item_id") REFERENCES "vaccination_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_exactly_one_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_exactly_one_check" CHECK (
  (("source_service_item_id" IS NOT NULL)::int + ("source_stock_issue_line_id" IS NOT NULL)::int
    + ("source_order_item_id" IS NOT NULL)::int + ("source_order_package_id" IS NOT NULL)::int
    + ("source_vaccine_pack_id" IS NOT NULL)::int + ("source_vaccine_pack_change_id" IS NOT NULL)::int
    + ("source_vaccination_order_item_id" IS NOT NULL)::int) = 1
);

-- Một dòng chỉ định tiêm lẻ chỉ một dòng hoá đơn còn hiệu lực.
CREATE UNIQUE INDEX "invoice_line_source_vaccination_order_item_key" ON "invoice_line"("tenant_id", "source_vaccination_order_item_id")
  WHERE "source_vaccination_order_item_id" IS NOT NULL AND "deleted_at" IS NULL;
