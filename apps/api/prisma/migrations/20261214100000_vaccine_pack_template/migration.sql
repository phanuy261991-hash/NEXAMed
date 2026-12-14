-- Gói tiêm MẪU (docs/DECISIONS.md #341, N4 Tiêm chủng lát 3a, mockup màn G). Dữ liệu CHUNG cả công ty (không branch_id): gói mẫu theo độ tuổi dùng ở mọi chi nhánh;
-- gói BÁN cho từng người mua (theo chi nhánh) đến ở lát 3b.
-- `vaccine_pack_template` = thông tin gói: khoảng tuổi gợi ý, cách tính giá (tổng các mũi trừ chiết khấu % / giá cố định), mức người bán được hạ thêm, hạn dùng (tháng từ ngày thanh toán).
-- `vaccine_pack_template_item` = các mũi trong gói: (vắc-xin, số mũi trong lịch) + sản phẩm mặc định (NULL = "Chọn khi bán"). Trỏ số mũi chứ không trỏ `vaccine_dose.id`
-- vì lịch mũi lưu kiểu bulk-replace (id đổi mỗi lần sửa lịch). Mũi phải có trong lịch và sản phẩm phải đã nối với vắc-xin — máy chủ kiểm lúc lưu.
-- Giá KHÔNG lưu ở gói mẫu: đơn giá lấy từ mặt hàng kho lúc xem/bán. Các mũi lưu kiểu bulk-replace cùng lần lưu gói. Viết tay, forward-only.

CREATE TABLE "vaccine_pack_template" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "from_age_value" INTEGER NOT NULL,
  "from_age_unit" TEXT NOT NULL,
  "to_age_value" INTEGER,
  "to_age_unit" TEXT,
  "pricing_mode" TEXT NOT NULL DEFAULT 'SUM_MINUS_DISCOUNT',
  "discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "fixed_price" BIGINT,
  "max_extra_discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "validity_months" SMALLINT NOT NULL DEFAULT 12,
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_pack_template_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_pack_template_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_pack_template_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  -- Đơn vị tuổi cùng bộ với lịch mũi (`vaccine_dose`): ngày / tháng / năm. "Đến tuổi" để trống = không giới hạn trên.
  CONSTRAINT "vaccine_pack_template_from_age_check" CHECK ("from_age_value" BETWEEN 0 AND 1200 AND "from_age_unit" IN ('DAY', 'MONTH', 'YEAR')),
  CONSTRAINT "vaccine_pack_template_to_age_check" CHECK (
    ("to_age_value" IS NULL AND "to_age_unit" IS NULL)
    OR ("to_age_value" BETWEEN 0 AND 1200 AND "to_age_unit" IN ('DAY', 'MONTH', 'YEAR'))
  ),
  -- Giá cố định có số tiền; cách tổng trừ chiết khấu thì không.
  CONSTRAINT "vaccine_pack_template_pricing_check" CHECK (
    ("pricing_mode" = 'FIXED' AND "fixed_price" IS NOT NULL AND "fixed_price" >= 0)
    OR ("pricing_mode" = 'SUM_MINUS_DISCOUNT' AND "fixed_price" IS NULL)
  ),
  CONSTRAINT "vaccine_pack_template_discount_check" CHECK ("discount_percent" BETWEEN 0 AND 100 AND "max_extra_discount_percent" BETWEEN 0 AND 100),
  CONSTRAINT "vaccine_pack_template_validity_check" CHECK ("validity_months" BETWEEN 1 AND 120),
  CONSTRAINT "vaccine_pack_template_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_pack_template_tenant_id_id_key" ON "vaccine_pack_template"("tenant_id", "id");
-- Tên không trùng (không phân biệt hoa/thường) trong công ty, chỉ tính dòng chưa xoá.
CREATE UNIQUE INDEX "vaccine_pack_template_name_key" ON "vaccine_pack_template"("tenant_id", lower("name")) WHERE "deleted_at" IS NULL;

CREATE TABLE "vaccine_pack_template_item" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "template_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "dose_no" SMALLINT NOT NULL,
  "default_drug_id" UUID,
  "sort_order" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_pack_template_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_pack_template_item_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_pack_template_item_dose_no_check" CHECK ("dose_no" BETWEEN 1 AND 20),
  CONSTRAINT "vaccine_pack_template_item_sort_order_check" CHECK ("sort_order" BETWEEN 0 AND 999),
  CONSTRAINT "vaccine_pack_template_item_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_template_item_template_fkey" FOREIGN KEY ("tenant_id", "template_id") REFERENCES "vaccine_pack_template"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_template_item_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_template_item_drug_fkey" FOREIGN KEY ("tenant_id", "default_drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_pack_template_item_tenant_id_id_key" ON "vaccine_pack_template_item"("tenant_id", "id");
-- Một mũi (vắc-xin + số mũi) chỉ một lần trong gói (đang hiệu lực); lưu lại gói xoá mềm các mũi cũ trước nên không vướng.
CREATE UNIQUE INDEX "vaccine_pack_template_item_dose_key" ON "vaccine_pack_template_item"("tenant_id", "template_id", "vaccine_id", "dose_no") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccine_pack_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_pack_template" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_pack_template"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

ALTER TABLE "vaccine_pack_template_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_pack_template_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_pack_template_item"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
