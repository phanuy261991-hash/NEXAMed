-- Gói thai sản trả trước (gói Sản phụ khoa S8, docs/DECISIONS.md #369). Viết tay, forward-only.
-- Câu 1 chi nhánh: gói MẪU chung cả công ty; gói ĐÃ BÁN theo chi nhánh bán (`branch_id`, tiền thuộc chi nhánh đó), lượt dùng được ở mọi chi nhánh vì gói đi theo thai kỳ.
-- "Hết hạn" và "cần hoàn tiền" KHÔNG lưu: suy ra từ hồ sơ thai kỳ (còn mở; đã sinh thì tới hết 6 tuần sau sinh; kết thúc khác thì cần hoàn).

CREATE TABLE "maternity_pack_template" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "pricing_mode" TEXT NOT NULL DEFAULT 'SUM_MINUS_DISCOUNT',
  "discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "fixed_price" BIGINT,
  "max_extra_discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT FALSE,
  "is_preset" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_template_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_template_version_check" CHECK ("version" >= 1),
  CONSTRAINT "maternity_pack_template_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "maternity_pack_template_pricing_check" CHECK (
    ("pricing_mode" = 'FIXED' AND "fixed_price" IS NOT NULL AND "fixed_price" >= 0)
    OR ("pricing_mode" = 'SUM_MINUS_DISCOUNT' AND "fixed_price" IS NULL)
  ),
  CONSTRAINT "maternity_pack_template_discount_check" CHECK ("discount_percent" BETWEEN 0 AND 100 AND "max_extra_discount_percent" BETWEEN 0 AND 100),
  CONSTRAINT "maternity_pack_template_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_template_tenant_id_id_key" ON "maternity_pack_template"("tenant_id", "id");
CREATE UNIQUE INDEX "maternity_pack_template_name_key" ON "maternity_pack_template"("tenant_id", lower("name")) WHERE "deleted_at" IS NULL;
-- Gói kèm phần mềm: mỗi công ty một bản, kể cả khi đã xoá mềm, để nạp lại không sinh trùng.
CREATE UNIQUE INDEX "maternity_pack_template_preset_key" ON "maternity_pack_template"("tenant_id") WHERE "is_preset";

ALTER TABLE "maternity_pack_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack_template" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack_template"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE TABLE "maternity_pack_template_item" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "item_kind" TEXT NOT NULL,
  "exam_type_code" TEXT,
  "technical_service_id" UUID,
  "label" TEXT NOT NULL,
  "from_week" SMALLINT,
  "to_week" SMALLINT,
  "is_postpartum" BOOLEAN NOT NULL DEFAULT FALSE,
  "quantity" SMALLINT NOT NULL,
  "sort_order" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_template_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_template_item_version_check" CHECK ("version" >= 1),
  -- Dòng của gói kèm phần mềm có thể chưa gắn dịch vụ (chỉ có `label`); máy chủ bắt gắn đủ trước khi bật bán.
  CONSTRAINT "maternity_pack_template_item_kind_check" CHECK (
    ("item_kind" = 'EXAM_TYPE' AND "technical_service_id" IS NULL)
    OR ("item_kind" = 'TECHNICAL_SERVICE' AND "exam_type_code" IS NULL)
  ),
  -- Tuần thai (trọn tuần, gồm cả hai đầu); dòng "sau sinh" không có tuần.
  CONSTRAINT "maternity_pack_template_item_weeks_check" CHECK (
    ("is_postpartum" AND "from_week" IS NULL AND "to_week" IS NULL)
    OR (NOT "is_postpartum" AND "from_week" BETWEEN 0 AND 42 AND "to_week" BETWEEN "from_week" AND 42)
  ),
  CONSTRAINT "maternity_pack_template_item_quantity_check" CHECK ("quantity" BETWEEN 1 AND 50),
  CONSTRAINT "maternity_pack_template_item_label_check" CHECK (char_length(btrim("label")) BETWEEN 1 AND 300),
  CONSTRAINT "maternity_pack_template_item_template_fkey" FOREIGN KEY ("tenant_id", "template_id") REFERENCES "maternity_pack_template"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_template_item_service_fkey" FOREIGN KEY ("tenant_id", "technical_service_id") REFERENCES "technical_service"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_template_item_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_template_item_tenant_id_id_key" ON "maternity_pack_template_item"("tenant_id", "id");
CREATE INDEX "maternity_pack_template_item_template_idx" ON "maternity_pack_template_item"("tenant_id", "template_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "maternity_pack_template_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack_template_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack_template_item"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE TABLE "maternity_pack" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "pack_no" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "patient_id" UUID NOT NULL,
  "care_episode_id" UUID,
  "template_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "is_customized" BOOLEAN NOT NULL DEFAULT FALSE,
  "pricing_mode" TEXT NOT NULL,
  "discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "extra_discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "subtotal_amount" BIGINT NOT NULL DEFAULT 0,
  "base_price_amount" BIGINT NOT NULL DEFAULT 0,
  "extra_discount_amount" BIGINT NOT NULL DEFAULT 0,
  "adjustment_amount" BIGINT NOT NULL DEFAULT 0,
  "total_amount" BIGINT NOT NULL DEFAULT 0,
  "confirmed_at" TIMESTAMPTZ(6),
  "confirmed_by" UUID,
  "paid_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by" UUID,
  "cancel_source" TEXT,
  "cancel_reason" TEXT,
  "refunded_at" TIMESTAMPTZ(6),
  "refunded_by" UUID,
  "used_amount" BIGINT,
  "refund_amount" BIGINT,
  "refund_method" TEXT,
  "refund_reason" TEXT,
  "refund_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_version_check" CHECK ("version" >= 1),
  CONSTRAINT "maternity_pack_pack_no_check" CHECK (char_length(btrim("pack_no")) BETWEEN 1 AND 40),
  CONSTRAINT "maternity_pack_status_check" CHECK ("status" IN ('DRAFT', 'PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED')),
  -- Gói phải gắn một thai kỳ; chỉ nháp (hoặc nháp đã huỷ) được để trống.
  CONSTRAINT "maternity_pack_episode_check" CHECK ("care_episode_id" IS NOT NULL OR "status" IN ('DRAFT', 'CANCELLED')),
  CONSTRAINT "maternity_pack_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "maternity_pack_pricing_mode_check" CHECK ("pricing_mode" IN ('SUM_MINUS_DISCOUNT', 'FIXED')),
  CONSTRAINT "maternity_pack_discount_check" CHECK ("discount_percent" BETWEEN 0 AND 100 AND "extra_discount_percent" BETWEEN 0 AND 100),
  -- `total_amount` là số người mua phải trả / đã trả: giá gói − giảm thêm + phần thu thêm khi đổi (hoặc phần giữ lại khi đổi sang rẻ hơn).
  CONSTRAINT "maternity_pack_amount_check" CHECK (
    "subtotal_amount" >= 0 AND "base_price_amount" >= 0 AND "adjustment_amount" >= 0
    AND "extra_discount_amount" BETWEEN 0 AND "base_price_amount"
    AND "total_amount" = "base_price_amount" - "extra_discount_amount" + "adjustment_amount"
  ),
  CONSTRAINT "maternity_pack_confirmed_check" CHECK (
    (("status" = 'DRAFT' AND "confirmed_at" IS NULL) OR ("status" IN ('PENDING_PAYMENT', 'PAID', 'REFUNDED') AND "confirmed_at" IS NOT NULL) OR "status" = 'CANCELLED')
    AND ("confirmed_at" IS NULL) = ("confirmed_by" IS NULL)
  ),
  CONSTRAINT "maternity_pack_paid_check" CHECK (("status" IN ('PAID', 'REFUNDED')) = ("paid_at" IS NOT NULL)),
  CONSTRAINT "maternity_pack_cancel_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND char_length(btrim("cancel_reason")) BETWEEN 1 AND 500
      AND (("cancel_source" = 'MANUAL' AND "cancelled_by" IS NOT NULL) OR ("cancel_source" = 'AUTO' AND "cancelled_by" IS NULL)))
    OR ("status" <> 'CANCELLED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_source" IS NULL AND "cancel_reason" IS NULL)
  ),
  -- Hoàn = đã trả − phần đã dùng (giá trong gói).
  CONSTRAINT "maternity_pack_refund_check" CHECK (
    ("status" = 'REFUNDED' AND "refunded_at" IS NOT NULL AND "refunded_by" IS NOT NULL AND char_length(btrim("refund_reason")) BETWEEN 1 AND 500
      AND "used_amount" IS NOT NULL AND "used_amount" >= 0 AND "refund_amount" IS NOT NULL AND "refund_amount" >= 0
      AND "used_amount" + "refund_amount" = "total_amount" AND ("refund_amount" = 0 OR "refund_method" IS NOT NULL))
    OR ("status" <> 'REFUNDED' AND "refunded_at" IS NULL AND "refunded_by" IS NULL AND "used_amount" IS NULL AND "refund_amount" IS NULL AND "refund_method" IS NULL AND "refund_reason" IS NULL AND "refund_note" IS NULL)
  ),
  CONSTRAINT "maternity_pack_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  -- Khoá 3 cột: hồ sơ thai kỳ phải của đúng người mua; gộp hồ sơ chuyển thai kỳ thì gói đi theo.
  CONSTRAINT "maternity_pack_episode_fkey" FOREIGN KEY ("tenant_id", "patient_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "patient_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_template_fkey" FOREIGN KEY ("tenant_id", "template_id") REFERENCES "maternity_pack_template"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_tenant_id_id_key" ON "maternity_pack"("tenant_id", "id");
CREATE UNIQUE INDEX "maternity_pack_tenant_id_pack_no_key" ON "maternity_pack"("tenant_id", "pack_no");
-- Một thai kỳ một gói (đã chốt hoặc đang dùng).
CREATE UNIQUE INDEX "maternity_pack_episode_key" ON "maternity_pack"("tenant_id", "care_episode_id") WHERE "status" IN ('PENDING_PAYMENT', 'PAID') AND "deleted_at" IS NULL;
CREATE INDEX "maternity_pack_branch_status_idx" ON "maternity_pack"("tenant_id", "branch_id", "status") WHERE "deleted_at" IS NULL;
CREATE INDEX "maternity_pack_patient_idx" ON "maternity_pack"("tenant_id", "patient_id");

ALTER TABLE "maternity_pack" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE TABLE "maternity_pack_item" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "pack_id" UUID NOT NULL,
  "item_kind" TEXT NOT NULL,
  "exam_type_code" TEXT,
  "technical_service_id" UUID,
  "code" TEXT,
  "name" TEXT NOT NULL,
  "from_week" SMALLINT,
  "to_week" SMALLINT,
  "is_postpartum" BOOLEAN NOT NULL DEFAULT FALSE,
  "quantity" SMALLINT NOT NULL,
  "list_price" BIGINT,
  "pack_price" BIGINT,
  "sort_order" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_item_version_check" CHECK ("version" >= 1),
  CONSTRAINT "maternity_pack_item_kind_check" CHECK (
    ("item_kind" = 'EXAM_TYPE' AND "technical_service_id" IS NULL AND "exam_type_code" IS NOT NULL)
    OR ("item_kind" = 'TECHNICAL_SERVICE' AND "exam_type_code" IS NULL AND "technical_service_id" IS NOT NULL)
  ),
  -- Tuần thai (trọn tuần, gồm cả hai đầu); dòng "sau sinh" không có tuần.
  CONSTRAINT "maternity_pack_item_weeks_check" CHECK (
    ("is_postpartum" AND "from_week" IS NULL AND "to_week" IS NULL)
    OR (NOT "is_postpartum" AND "from_week" BETWEEN 0 AND 42 AND "to_week" BETWEEN "from_week" AND 42)
  ),
  CONSTRAINT "maternity_pack_item_quantity_check" CHECK ("quantity" BETWEEN 1 AND 100),
  -- Giá lẻ và giá trong gói của MỘT lượt, chụp lại lúc lưu; nháp được để trống khi dịch vụ chưa có giá.
  CONSTRAINT "maternity_pack_item_price_check" CHECK (("list_price" IS NULL) = ("pack_price" IS NULL) AND ("list_price" IS NULL OR ("list_price" >= 0 AND "pack_price" >= 0))),
  CONSTRAINT "maternity_pack_item_pack_fkey" FOREIGN KEY ("tenant_id", "pack_id") REFERENCES "maternity_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_item_service_fkey" FOREIGN KEY ("tenant_id", "technical_service_id") REFERENCES "technical_service"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_item_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_item_tenant_id_id_key" ON "maternity_pack_item"("tenant_id", "id");
CREATE INDEX "maternity_pack_item_pack_idx" ON "maternity_pack_item"("tenant_id", "pack_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "maternity_pack_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack_item"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Lượt đã dùng: MỖI LƯỢT MỘT DÒNG (dòng chỉ định số lượng 2 thì hai dòng), gắn ĐÚNG một dịch vụ khám hoặc một dòng chỉ định. Lượt được trả lại hoặc chuyển thu lẻ thì đánh dấu `released_*`, không xoá.
CREATE TABLE "maternity_pack_usage" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "pack_id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "source_service_item_id" UUID,
  "source_order_item_id" UUID,
  "list_price" BIGINT,
  "released_at" TIMESTAMPTZ(6),
  "released_by" UUID,
  "release_kind" TEXT,
  "release_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_usage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_usage_version_check" CHECK ("version" >= 1),
  CONSTRAINT "maternity_pack_usage_source_check" CHECK ((("source_service_item_id" IS NOT NULL)::int + ("source_order_item_id" IS NOT NULL)::int) = 1),
  -- CHARGED = chuyển thu lẻ (bắt buộc lý do), CANCELLED = bỏ chỉ định / huỷ lượt khám, RETURNED = khách không làm.
  CONSTRAINT "maternity_pack_usage_release_check" CHECK (
    ("released_at" IS NULL AND "released_by" IS NULL AND "release_kind" IS NULL AND "release_reason" IS NULL)
    OR ("released_at" IS NOT NULL AND "released_by" IS NOT NULL AND "release_kind" IN ('CHARGED', 'CANCELLED', 'RETURNED')
      AND ("release_kind" = 'CANCELLED' OR char_length(btrim("release_reason")) BETWEEN 1 AND 500))
  ),
  CONSTRAINT "maternity_pack_usage_pack_fkey" FOREIGN KEY ("tenant_id", "pack_id") REFERENCES "maternity_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_usage_item_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "maternity_pack_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_usage_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_usage_service_item_fkey" FOREIGN KEY ("tenant_id", "source_service_item_id") REFERENCES "encounter_service_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_usage_order_item_fkey" FOREIGN KEY ("tenant_id", "source_order_item_id") REFERENCES "clinical_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_usage_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_usage_tenant_id_id_key" ON "maternity_pack_usage"("tenant_id", "id");
CREATE INDEX "maternity_pack_usage_pack_idx" ON "maternity_pack_usage"("tenant_id", "pack_id");
CREATE INDEX "maternity_pack_usage_encounter_idx" ON "maternity_pack_usage"("tenant_id", "encounter_id");
CREATE INDEX "maternity_pack_usage_order_item_idx" ON "maternity_pack_usage"("tenant_id", "source_order_item_id") WHERE "source_order_item_id" IS NOT NULL;

ALTER TABLE "maternity_pack_usage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack_usage" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack_usage"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Đổi gói / đổi dịch vụ của lượt chưa dùng. `plan_json` = gói sau khi đổi, `before_json` = gói trước khi áp (để huỷ thu thì trả về đúng như cũ).
-- Có tiền chênh: chờ thu xong mới áp; không có: áp ngay, không hoàn.
CREATE TABLE "maternity_pack_change" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "pack_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "charge_amount" BIGINT NOT NULL,
  "plan_json" JSONB NOT NULL,
  "before_json" JSONB,
  "reason" TEXT NOT NULL,
  "applied_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by" UUID,
  "cancel_source" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "maternity_pack_change_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maternity_pack_change_version_check" CHECK ("version" >= 1),
  CONSTRAINT "maternity_pack_change_kind_check" CHECK ("kind" IN ('ITEM', 'PACK')),
  CONSTRAINT "maternity_pack_change_status_check" CHECK ("status" IN ('PENDING_PAYMENT', 'APPLIED', 'CANCELLED')),
  CONSTRAINT "maternity_pack_change_charge_check" CHECK ("charge_amount" >= 0 AND ("status" <> 'PENDING_PAYMENT' OR "charge_amount" > 0)),
  CONSTRAINT "maternity_pack_change_summary_check" CHECK (char_length(btrim("summary")) BETWEEN 1 AND 700),
  CONSTRAINT "maternity_pack_change_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 1 AND 500),
  CONSTRAINT "maternity_pack_change_applied_check" CHECK (("status" = 'APPLIED') = ("applied_at" IS NOT NULL) AND ("status" <> 'APPLIED' OR "before_json" IS NOT NULL)),
  CONSTRAINT "maternity_pack_change_cancel_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND (("cancel_source" IN ('MANUAL', 'PACK_REFUND') AND "cancelled_by" IS NOT NULL) OR ("cancel_source" = 'AUTO' AND "cancelled_by" IS NULL)))
    OR ("status" <> 'CANCELLED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_source" IS NULL)
  ),
  CONSTRAINT "maternity_pack_change_pack_fkey" FOREIGN KEY ("tenant_id", "pack_id") REFERENCES "maternity_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maternity_pack_change_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maternity_pack_change_tenant_id_id_key" ON "maternity_pack_change"("tenant_id", "id");
CREATE INDEX "maternity_pack_change_pack_idx" ON "maternity_pack_change"("tenant_id", "pack_id");
-- Mỗi gói một lần đổi chờ thu.
CREATE UNIQUE INDEX "maternity_pack_change_pending_key" ON "maternity_pack_change"("tenant_id", "pack_id") WHERE "status" = 'PENDING_PAYMENT' AND "deleted_at" IS NULL;

ALTER TABLE "maternity_pack_change" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "maternity_pack_change" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "maternity_pack_change"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Hoá đơn "Gói thai sản": không lượt khám, cả gói một dòng; phiếu thu thêm khi đổi trỏ về lần đổi.
ALTER TABLE "invoice" DROP CONSTRAINT "invoice_encounter_by_type_check";
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_encounter_by_type_check" CHECK (("invoice_type" IN ('VACCINE_PACK', 'MATERNITY_PACK')) = ("encounter_id" IS NULL));

ALTER TABLE "invoice_line" ADD COLUMN "source_maternity_pack_id" UUID, ADD COLUMN "source_maternity_pack_change_id" UUID;
ALTER TABLE "invoice_line"
  ADD CONSTRAINT "invoice_line_source_maternity_pack_fkey" FOREIGN KEY ("tenant_id", "source_maternity_pack_id") REFERENCES "maternity_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "invoice_line_source_maternity_pack_change_fkey" FOREIGN KEY ("tenant_id", "source_maternity_pack_change_id") REFERENCES "maternity_pack_change"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoice_line" DROP CONSTRAINT "invoice_line_source_exactly_one_check";
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_source_exactly_one_check" CHECK (
  num_nonnulls("source_service_item_id", "source_stock_issue_line_id", "source_order_item_id", "source_order_package_id", "source_vaccine_pack_id",
    "source_vaccine_pack_change_id", "source_vaccination_order_item_id", "source_maternity_pack_id", "source_maternity_pack_change_id") = 1
);
CREATE UNIQUE INDEX "invoice_line_source_maternity_pack_key" ON "invoice_line"("tenant_id", "source_maternity_pack_id") WHERE "source_maternity_pack_id" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "invoice_line_source_maternity_pack_change_key" ON "invoice_line"("tenant_id", "source_maternity_pack_change_id") WHERE "source_maternity_pack_change_id" IS NOT NULL AND "deleted_at" IS NULL;
-- Danh sách Thu ngân theo ngày đọc hoá đơn gói theo chi nhánh, không qua lượt khám.
CREATE INDEX "invoice_maternity_pack_branch_idx" ON "invoice"("tenant_id", "branch_id", "status", "created_at") WHERE "invoice_type" = 'MATERNITY_PACK' AND "deleted_at" IS NULL;
