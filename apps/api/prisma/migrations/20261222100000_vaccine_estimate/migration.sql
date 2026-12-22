-- Bảng dự toán vắc-xin (docs/DECISIONS.md #345, mockup duyệt 22/12/2026). Theo CHI NHÁNH. Số lượng là liều (đơn vị cơ sở), tiền là đồng.
-- Dòng dự toán chụp lại nhu cầu, tồn, hàng đang đặt và giá lúc lập; người dùng chỉ sửa số cần đặt khi còn Nháp.

CREATE TABLE "vaccine_estimate" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "estimate_no" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "period_from" DATE NOT NULL,
  "period_to" DATE NOT NULL,
  "slice_days" SMALLINT NOT NULL,
  "include_single" BOOLEAN NOT NULL,
  "reserve_percent" SMALLINT NOT NULL,
  "ordered_at" TIMESTAMPTZ(6),
  "ordered_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_estimate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_estimate_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_estimate_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "vaccine_estimate_note_check" CHECK ("note" IS NULL OR char_length("note") <= 1000),
  CONSTRAINT "vaccine_estimate_status_check" CHECK ("status" IN ('DRAFT', 'ORDERED') AND ("status" = 'ORDERED') = ("ordered_at" IS NOT NULL) AND ("ordered_at" IS NULL) = ("ordered_by" IS NULL)),
  CONSTRAINT "vaccine_estimate_period_check" CHECK ("period_to" >= "period_from" AND "slice_days" BETWEEN 1 AND 366),
  CONSTRAINT "vaccine_estimate_reserve_check" CHECK ("reserve_percent" BETWEEN 0 AND 100),
  CONSTRAINT "vaccine_estimate_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_estimate_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_estimate_tenant_id_id_key" ON "vaccine_estimate"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccine_estimate_tenant_id_estimate_no_key" ON "vaccine_estimate"("tenant_id", "estimate_no");
CREATE INDEX "vaccine_estimate_tenant_id_branch_id_idx" ON "vaccine_estimate"("tenant_id", "branch_id", "id" DESC) WHERE "deleted_at" IS NULL;

CREATE TABLE "vaccine_estimate_line" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "estimate_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "drug_id" UUID NOT NULL,
  "slice_needs" INTEGER[] NOT NULL,
  "reserve_quantity" INTEGER NOT NULL,
  "stock_quantity" INTEGER NOT NULL,
  "incoming_quantity" INTEGER NOT NULL,
  "order_quantity" INTEGER NOT NULL,
  "unit_cost" BIGINT,
  "sort_order" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_estimate_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_estimate_line_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_estimate_line_quantity_check" CHECK ("reserve_quantity" >= 0 AND "stock_quantity" >= 0 AND "incoming_quantity" >= 0 AND "order_quantity" >= 0 AND cardinality("slice_needs") >= 1 AND 0 <= ALL ("slice_needs")),
  CONSTRAINT "vaccine_estimate_line_unit_cost_check" CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0),
  CONSTRAINT "vaccine_estimate_line_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_estimate_line_estimate_fkey" FOREIGN KEY ("tenant_id", "estimate_id") REFERENCES "vaccine_estimate"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_estimate_line_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_estimate_line_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_estimate_line_tenant_id_id_key" ON "vaccine_estimate_line"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccine_estimate_line_drug_key" ON "vaccine_estimate_line"("tenant_id", "estimate_id", "drug_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccine_estimate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_estimate" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_estimate"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
ALTER TABLE "vaccine_estimate_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_estimate_line" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_estimate_line"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
