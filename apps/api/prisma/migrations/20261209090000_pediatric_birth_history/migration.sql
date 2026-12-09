-- Gói Nhi khoa N1 (docs/DECISIONS.md #329, #330): vòng đầu trong sinh hiệu + tiền sử sinh theo bệnh nhân.

-- Vòng đầu (mm) — chỉ nhập ở chi nhánh loại Nhi cho bé dưới 6 tuổi; cột chung nên công ty khác loại vẫn đọc được dữ liệu đã có.
ALTER TABLE "vital_sign" ADD COLUMN "head_circumference_mm" INTEGER;
ALTER TABLE "vital_sign" ADD CONSTRAINT "vital_sign_head_circumference_check" CHECK ("head_circumference_mm" IS NULL OR "head_circumference_mm" BETWEEN 1 AND 800);

-- Tiền sử sinh: bảng 1–1 với bệnh nhân (tối đa một dòng chưa xoá), theo BỆNH NHÂN nên dùng chung cả công ty — không có branch_id.
-- Mọi trường đều tuỳ chọn: lễ tân nhập trước một phần, bác sĩ bổ sung sau. Cân nặng lưu gram, chiều dài/vòng đầu lưu mm (số nguyên, tránh số thực).
CREATE TABLE "patient_birth_history" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "gestational_age_weeks" SMALLINT,
  "delivery_method" TEXT,
  "birth_weight_gram" INTEGER,
  "birth_length_mm" INTEGER,
  "birth_head_circumference_mm" INTEGER,
  "apgar_1" SMALLINT,
  "apgar_5" SMALLINT,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "patient_birth_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_birth_history_version_check" CHECK ("version" >= 1),
  CONSTRAINT "patient_birth_history_gestational_age_check" CHECK ("gestational_age_weeks" IS NULL OR "gestational_age_weeks" BETWEEN 20 AND 45),
  CONSTRAINT "patient_birth_history_delivery_method_check" CHECK ("delivery_method" IS NULL OR "delivery_method" IN ('NORMAL', 'CESAREAN', 'ASSISTED')),
  CONSTRAINT "patient_birth_history_weight_check" CHECK ("birth_weight_gram" IS NULL OR "birth_weight_gram" BETWEEN 300 AND 8000),
  CONSTRAINT "patient_birth_history_length_check" CHECK ("birth_length_mm" IS NULL OR "birth_length_mm" BETWEEN 200 AND 700),
  CONSTRAINT "patient_birth_history_head_check" CHECK ("birth_head_circumference_mm" IS NULL OR "birth_head_circumference_mm" BETWEEN 150 AND 500),
  CONSTRAINT "patient_birth_history_apgar_1_check" CHECK ("apgar_1" IS NULL OR "apgar_1" BETWEEN 0 AND 10),
  CONSTRAINT "patient_birth_history_apgar_5_check" CHECK ("apgar_5" IS NULL OR "apgar_5" BETWEEN 0 AND 10),
  CONSTRAINT "patient_birth_history_note_check" CHECK ("note" IS NULL OR char_length("note") <= 500),
  CONSTRAINT "patient_birth_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_birth_history_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patient_birth_history_tenant_id_id_key" ON "patient_birth_history"("tenant_id", "id");
-- Một bệnh nhân một dòng tiền sử sinh còn hiệu lực.
CREATE UNIQUE INDEX "patient_birth_history_patient_key" ON "patient_birth_history"("tenant_id", "patient_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "patient_birth_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_birth_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_birth_history"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
