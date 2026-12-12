-- Lớp "gói chức năng bổ sung" theo CÔNG TY (docs/DECISIONS.md #341, N4 Tiêm chủng): mỗi dòng = một mô-đun (mã trong `packages/shared/src/module-pack.ts`) đang BẬT/TẮT cho công ty.
-- Gói tắt thì ẩn menu/tab và API trả 409. Công ty chưa có dòng nào = mọi gói bổ sung đang tắt (khách đang chạy không đổi gì).
-- On-prem chọn lúc cài (trình cài đặt), SaaS do nhà vận hành bật. Theo CÔNG TY, không có branch_id. Mã mô-đun do máy chủ kiểm (Zod); CSDL chỉ chặn chuỗi rỗng/quá dài để thêm gói mới không phải đổi ràng buộc.
CREATE TABLE "tenant_module" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "module_code" TEXT NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "tenant_module_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tenant_module_version_check" CHECK ("version" >= 1),
  CONSTRAINT "tenant_module_code_check" CHECK (char_length("module_code") BETWEEN 1 AND 40),
  CONSTRAINT "tenant_module_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "tenant_module_tenant_id_id_key" ON "tenant_module"("tenant_id", "id");
-- Mỗi công ty một dòng cho mỗi mô-đun còn hiệu lực.
CREATE UNIQUE INDEX "tenant_module_code_key" ON "tenant_module"("tenant_id", "module_code") WHERE "deleted_at" IS NULL;

ALTER TABLE "tenant_module" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_module" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant_module"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
