-- Gói tiêm ĐÃ BÁN (docs/DECISIONS.md #341, N4 Tiêm chủng lát 3b, mockup H/L/I). Viết tay, forward-only.
-- Câu 1 chi nhánh: gói bán THEO CHI NHÁNH BÁN (`branch_id`, tiền thuộc chi nhánh đó); mũi của gói tiêm được ở mọi chi nhánh (gói đi theo bệnh nhân).
-- `vaccine_pack` = một gói của một người mua: số phiếu GT-…, trạng thái, giá chụp lại lúc lưu (chiết khấu mẫu + hạ thêm), hạn dùng.
-- `vaccine_pack_item` = các mũi trong gói: (vắc-xin, số mũi) + sản phẩm đã chọn + đơn giá chụp lại + ngày dự kiến.
-- Nháp của KHÁCH MỚI chưa có hồ sơ: thông tin người mua nằm tạm ở các cột `buyer_*`, CHỈ tạo hồ sơ bệnh nhân lúc "Chốt gói" (chủ dự án chốt 14/12/2026).
-- "Hết hạn" KHÔNG lưu thành trạng thái: suy ra từ `expires_on` (gói đã thu) so với hôm nay, khỏi cần job.

CREATE TABLE "vaccine_pack" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "pack_no" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "patient_id" UUID,
  "buyer_full_name" TEXT,
  "buyer_dob" DATE,
  "buyer_gender" TEXT,
  "buyer_guardian_name" TEXT,
  "buyer_phone" TEXT,
  "template_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "is_customized" BOOLEAN NOT NULL DEFAULT FALSE,
  "pricing_mode" TEXT NOT NULL,
  "discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "max_extra_discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "extra_discount_percent" SMALLINT NOT NULL DEFAULT 0,
  "subtotal_amount" BIGINT NOT NULL DEFAULT 0,
  "base_price_amount" BIGINT NOT NULL DEFAULT 0,
  "extra_discount_amount" BIGINT NOT NULL DEFAULT 0,
  "total_amount" BIGINT NOT NULL DEFAULT 0,
  "validity_months" SMALLINT NOT NULL,
  "confirmed_at" TIMESTAMPTZ(6),
  "confirmed_by" UUID,
  "paid_at" TIMESTAMPTZ(6),
  "expires_on" DATE,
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
  CONSTRAINT "vaccine_pack_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_pack_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_pack_pack_no_check" CHECK (char_length(btrim("pack_no")) BETWEEN 1 AND 40),
  -- Nháp → Chờ thanh toán → Đã thanh toán; nhánh phụ Đã huỷ (tay/tự huỷ, từ Nháp hoặc Chờ thanh toán) và Đã hoàn tiền (gói đã thu, chưa tiêm mũi nào).
  CONSTRAINT "vaccine_pack_status_check" CHECK ("status" IN ('DRAFT', 'PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED')),
  -- Người mua: đã có hồ sơ (`patient_id`) HOẶC khách mới còn ở nháp (đủ 5 ô tạm). Gói đã chốt luôn có hồ sơ. Nháp khách mới bị huỷ thì giữ nguyên thông tin tạm.
  CONSTRAINT "vaccine_pack_buyer_check" CHECK (
    ("patient_id" IS NOT NULL AND "buyer_full_name" IS NULL AND "buyer_dob" IS NULL AND "buyer_gender" IS NULL AND "buyer_guardian_name" IS NULL AND "buyer_phone" IS NULL)
    OR (
      "patient_id" IS NULL AND "status" IN ('DRAFT', 'CANCELLED')
      AND char_length(btrim("buyer_full_name")) BETWEEN 1 AND 200
      AND "buyer_dob" IS NOT NULL
      AND "buyer_gender" IN ('male', 'female', 'other')
      AND char_length(btrim("buyer_guardian_name")) BETWEEN 1 AND 200
      AND char_length(btrim("buyer_phone")) BETWEEN 1 AND 20
    )
  ),
  CONSTRAINT "vaccine_pack_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "vaccine_pack_pricing_mode_check" CHECK ("pricing_mode" IN ('SUM_MINUS_DISCOUNT', 'FIXED')),
  -- Gói riêng khác gói mẫu luôn tính theo "Tổng các mũi trừ chiết khấu" (#341).
  CONSTRAINT "vaccine_pack_customized_pricing_check" CHECK (NOT "is_customized" OR "pricing_mode" = 'SUM_MINUS_DISCOUNT'),
  CONSTRAINT "vaccine_pack_discount_check" CHECK (
    "discount_percent" BETWEEN 0 AND 100
    AND "max_extra_discount_percent" BETWEEN 0 AND 100
    AND "extra_discount_percent" BETWEEN 0 AND "max_extra_discount_percent"
  ),
  -- Giá gói = giá trước hạ thêm (tổng trừ chiết khấu mẫu, hoặc giá cố định) − tiền hạ thêm.
  CONSTRAINT "vaccine_pack_amount_check" CHECK (
    "subtotal_amount" >= 0 AND "base_price_amount" >= 0
    AND "extra_discount_amount" BETWEEN 0 AND "base_price_amount"
    AND "total_amount" = "base_price_amount" - "extra_discount_amount"
  ),
  CONSTRAINT "vaccine_pack_validity_check" CHECK ("validity_months" BETWEEN 1 AND 120),
  -- Nháp chưa chốt; đã chốt trở đi có mốc chốt; Đã huỷ có thể huỷ từ nháp (chưa chốt) hoặc từ chờ thanh toán (đã chốt).
  CONSTRAINT "vaccine_pack_confirmed_check" CHECK (
    ("status" = 'DRAFT' AND "confirmed_at" IS NULL)
    OR ("status" IN ('PENDING_PAYMENT', 'PAID', 'REFUNDED') AND "confirmed_at" IS NOT NULL)
    OR "status" = 'CANCELLED'
  ),
  CONSTRAINT "vaccine_pack_confirmed_by_check" CHECK (("confirmed_at" IS NULL) = ("confirmed_by" IS NULL)),
  CONSTRAINT "vaccine_pack_paid_check" CHECK (
    ("status" IN ('PAID', 'REFUNDED')) = ("paid_at" IS NOT NULL)
    AND ("paid_at" IS NULL) = ("expires_on" IS NULL)
  ),
  -- Huỷ tay bắt buộc người huỷ + lý do; tự huỷ (job) không có người huỷ nhưng vẫn ghi lý do.
  CONSTRAINT "vaccine_pack_cancel_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND char_length(btrim("cancel_reason")) BETWEEN 1 AND 500
      AND (("cancel_source" = 'MANUAL' AND "cancelled_by" IS NOT NULL) OR ("cancel_source" = 'AUTO' AND "cancelled_by" IS NULL)))
    OR ("status" <> 'CANCELLED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_source" IS NULL AND "cancel_reason" IS NULL)
  ),
  CONSTRAINT "vaccine_pack_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_tenant_id_patient_id_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_template_fkey" FOREIGN KEY ("tenant_id", "template_id") REFERENCES "vaccine_pack_template"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_pack_tenant_id_id_key" ON "vaccine_pack"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccine_pack_tenant_id_pack_no_key" ON "vaccine_pack"("tenant_id", "pack_no");
-- Tab "Gói chờ thanh toán" (nháp + chờ thu) và job tự huỷ.
CREATE INDEX "vaccine_pack_tenant_id_branch_id_status_idx" ON "vaccine_pack"("tenant_id", "branch_id", "status") WHERE "deleted_at" IS NULL;
-- Tab "Gói đã bán hôm nay" (đã thu hôm nay tại chi nhánh).
CREATE INDEX "vaccine_pack_tenant_id_branch_id_paid_at_idx" ON "vaccine_pack"("tenant_id", "branch_id", "paid_at") WHERE "paid_at" IS NOT NULL;
-- Tab hồ sơ bệnh nhân "Gói tiêm đã mua" + cảnh báo trùng vắc-xin + gộp hồ sơ.
CREATE INDEX "vaccine_pack_tenant_id_patient_id_idx" ON "vaccine_pack"("tenant_id", "patient_id") WHERE "patient_id" IS NOT NULL;

CREATE TABLE "vaccine_pack_item" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "pack_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "dose_no" SMALLINT NOT NULL,
  "drug_id" UUID,
  "unit_price" BIGINT,
  "from_template" BOOLEAN NOT NULL,
  "template_drug_id" UUID,
  "planned_date" DATE,
  "planned_date_is_manual" BOOLEAN NOT NULL DEFAULT FALSE,
  "sort_order" SMALLINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_pack_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_pack_item_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_pack_item_dose_no_check" CHECK ("dose_no" BETWEEN 1 AND 20),
  CONSTRAINT "vaccine_pack_item_sort_order_check" CHECK ("sort_order" BETWEEN 0 AND 999),
  -- Nháp được để "Chọn khi bán" (chưa có sản phẩm/giá); có giá thì phải có sản phẩm. Chốt gói thì máy chủ bắt buộc đủ cả hai.
  CONSTRAINT "vaccine_pack_item_price_check" CHECK ("unit_price" IS NULL OR ("unit_price" >= 0 AND "drug_id" IS NOT NULL)),
  -- Sản phẩm mặc định của gói mẫu lúc lấy dòng (để tô vàng "đổi từ mẫu"); dòng thêm ngoài mẫu không có.
  CONSTRAINT "vaccine_pack_item_template_drug_check" CHECK ("from_template" OR "template_drug_id" IS NULL),
  CONSTRAINT "vaccine_pack_item_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_item_pack_fkey" FOREIGN KEY ("tenant_id", "pack_id") REFERENCES "vaccine_pack"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_item_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_item_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_pack_item_template_drug_fkey" FOREIGN KEY ("tenant_id", "template_drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_pack_item_tenant_id_id_key" ON "vaccine_pack_item"("tenant_id", "id");
-- Một mũi (vắc-xin + số mũi) chỉ một lần trong gói (đang hiệu lực); lưu lại nháp xoá mềm các mũi cũ trước nên không vướng.
CREATE UNIQUE INDEX "vaccine_pack_item_dose_key" ON "vaccine_pack_item"("tenant_id", "pack_id", "vaccine_id", "dose_no") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccine_pack" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_pack" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_pack"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

ALTER TABLE "vaccine_pack_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_pack_item" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_pack_item"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
