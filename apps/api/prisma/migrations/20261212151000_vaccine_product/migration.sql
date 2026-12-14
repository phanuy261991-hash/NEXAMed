-- Sản phẩm vắc-xin = nối một vắc-xin phòng bệnh (`vaccine`) với một MẶT HÀNG KHO loại Vắc-xin (`drug.item_type = 'VACCINE'`)
-- (docs/DECISIONS.md #341, N4 Tiêm chủng lát 2b). Một vắc-xin có nhiều sản phẩm (hãng/nước sản xuất khác nhau); mỗi mặt hàng kho chỉ thuộc MỘT vắc-xin.
-- Tên thương mại, hãng, nước sản xuất, đơn vị, giá, lô/hạn dùng nằm ở mặt hàng kho — bảng này KHÔNG lặp lại. KHÔNG có "dịch vụ tính tiền" (tiền mũi tiêm thu theo chỉ định tiêm, trừ kho lúc tiêm).
-- Loại của mặt hàng (phải là VACCINE) do máy chủ kiểm lúc nối vì CHECK không so sánh được sang bảng khác. Dữ liệu CHUNG cả công ty (không branch_id), cùng `vaccine` và `drug`. Viết tay, forward-only.

CREATE TABLE "vaccine_product" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "drug_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_product_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_product_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_product_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_product_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_product_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_product_tenant_id_id_key" ON "vaccine_product"("tenant_id", "id");
-- Mỗi mặt hàng kho chỉ nối với MỘT vắc-xin (đang hiệu lực); gỡ nối = xoá mềm nên nối lại được.
CREATE UNIQUE INDEX "vaccine_product_drug_key" ON "vaccine_product"("tenant_id", "drug_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "vaccine_product_vaccine_idx" ON "vaccine_product"("tenant_id", "vaccine_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccine_product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_product" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_product"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
