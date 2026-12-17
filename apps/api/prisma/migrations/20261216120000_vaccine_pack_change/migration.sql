-- "Đổi sản phẩm" một mũi của gói tiêm ĐÃ THU (docs/DECISIONS.md #341 lát 3b mục 5c, mockup I2–I4). Viết tay, forward-only.
-- Câu 1 chi nhánh: phiếu đổi THEO CHI NHÁNH BÁN, kế thừa qua gói (`vaccine_pack.branch_id`); hoá đơn thu thêm cũng ở chi nhánh bán.
-- Mỗi dòng = một mũi đổi: sản phẩm cũ → mới, đơn giá đã chụp → giá lẻ hôm nay của sản phẩm mới, tiền chênh = mới − cũ (không áp chiết khấu gói).
--   Chênh > 0  → "Chờ thu thêm" (PENDING_PAYMENT), có dòng hoá đơn "Gói tiêm – thu thêm"; thu xong mới áp sản phẩm mới (APPLIED).
--   Chênh ≤ 0  → áp ngay (APPLIED), không thu, không hoàn.
--   Huỷ đổi (tay / tự huỷ sau 7 ngày / hoàn cả gói) → CANCELLED; hoàn cả gói thì dòng đã thu thêm → REFUNDED.

CREATE TABLE "vaccine_pack_change" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "pack_id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "from_drug_id" UUID NOT NULL,
  "to_drug_id" UUID NOT NULL,
  "from_unit_price" BIGINT NOT NULL,
  "to_unit_price" BIGINT NOT NULL,
  "diff_amount" BIGINT NOT NULL,
  "status" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "applied_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by" UUID,
  "cancel_source" TEXT,
  "cancel_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_pack_change_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_pack_change_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_pack_change_status_check" CHECK ("status" IN ('PENDING_PAYMENT', 'APPLIED', 'CANCELLED', 'REFUNDED')),
  CONSTRAINT "vaccine_pack_change_drug_check" CHECK ("from_drug_id" <> "to_drug_id"),
  CONSTRAINT "vaccine_pack_change_amount_check" CHECK ("from_unit_price" >= 0 AND "to_unit_price" >= 0 AND "diff_amount" = "to_unit_price" - "from_unit_price"),
  -- Chỉ đổi có tiền chênh dương mới chờ thu / được hoàn.
  CONSTRAINT "vaccine_pack_change_charge_check" CHECK ("status" NOT IN ('PENDING_PAYMENT', 'REFUNDED') OR "diff_amount" > 0),
  CONSTRAINT "vaccine_pack_change_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 1 AND 500),
  CONSTRAINT "vaccine_pack_change_applied_check" CHECK (("status" IN ('APPLIED', 'REFUNDED')) = ("applied_at" IS NOT NULL)),
  -- Huỷ tay / huỷ theo hoàn cả gói có người huỷ; tự huỷ (job) không có người huỷ nhưng vẫn ghi lý do.
  CONSTRAINT "vaccine_pack_change_cancel_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND char_length(btrim("cancel_reason")) BETWEEN 1 AND 500
      AND (("cancel_source" IN ('MANUAL', 'PACK_REFUND') AND "cancelled_by" IS NOT NULL) OR ("cancel_source" = 'AUTO' AND "cancelled_by" IS NULL)))
    OR ("status" <> 'CANCELLED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_source" IS NULL AND "cancel_reason" IS NULL)
  ),
  CONSTRAINT "vaccine_pack_change_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_change_pack_fkey" FOREIGN KEY ("tenant_id", "pack_id") REFERENCES "vaccine_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_change_item_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "vaccine_pack_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_change_from_drug_fkey" FOREIGN KEY ("tenant_id", "from_drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_change_to_drug_fkey" FOREIGN KEY ("tenant_id", "to_drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_pack_change_tenant_id_id_key" ON "vaccine_pack_change"("tenant_id", "id");
-- Thẻ gói ở hồ sơ + hoàn cả gói đọc mọi lần đổi của gói.
CREATE INDEX "vaccine_pack_change_tenant_id_pack_id_idx" ON "vaccine_pack_change"("tenant_id", "pack_id");
-- Một mũi chỉ một lần đổi đang chờ thu thêm; job tự huỷ quét theo trạng thái.
CREATE UNIQUE INDEX "vaccine_pack_change_pending_item_key" ON "vaccine_pack_change"("tenant_id", "item_id") WHERE "status" = 'PENDING_PAYMENT' AND "deleted_at" IS NULL;

ALTER TABLE "vaccine_pack_change" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_pack_change" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_pack_change"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Nguồn dòng hoá đơn mới: dòng "thu thêm đổi sản phẩm" trỏ về phiếu đổi; hoá đơn vẫn loại VACCINE_PACK (không lượt khám, chi nhánh bán).
ALTER TABLE "invoice_line" ADD COLUMN "source_vaccine_pack_change_id" UUID;
ALTER TABLE "invoice_line"
  ADD CONSTRAINT "invoice_line_tenant_id_source_vaccine_pack_change_id_fkey" FOREIGN KEY ("tenant_id", "source_vaccine_pack_change_id") REFERENCES "vaccine_pack_change"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_exactly_one_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_exactly_one_check" CHECK (
  (("source_service_item_id" IS NOT NULL)::int + ("source_stock_issue_line_id" IS NOT NULL)::int
    + ("source_order_item_id" IS NOT NULL)::int + ("source_order_package_id" IS NOT NULL)::int
    + ("source_vaccine_pack_id" IS NOT NULL)::int + ("source_vaccine_pack_change_id" IS NOT NULL)::int) = 1
);

-- Một phiếu đổi chỉ một dòng hoá đơn còn hiệu lực.
CREATE UNIQUE INDEX "invoice_line_source_vaccine_pack_change_key" ON "invoice_line"("tenant_id", "source_vaccine_pack_change_id") WHERE "source_vaccine_pack_change_id" IS NOT NULL AND "deleted_at" IS NULL;
