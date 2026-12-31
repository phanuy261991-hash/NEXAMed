-- Mã bệnh hạn chế xem do phòng khám thêm (docs/DECISIONS.md #373). Mã mặc định nằm trong mã nguồn. Chung cả công ty. Chỉ thêm, không đổi dữ liệu cũ.
CREATE TABLE "restricted_icd10_code" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "icd10_code" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "restricted_icd10_code_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "restricted_icd10_code_version_check" CHECK ("version" >= 1),
  CONSTRAINT "restricted_icd10_code_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "restricted_icd10_code_icd10_code_fkey" FOREIGN KEY ("icd10_code") REFERENCES "icd10_catalog"("code") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "restricted_icd10_code_active_key" ON "restricted_icd10_code"("tenant_id", "icd10_code") WHERE "deleted_at" IS NULL;
ALTER TABLE "restricted_icd10_code" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "restricted_icd10_code" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "restricted_icd10_code"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
