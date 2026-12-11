-- Thuốc bệnh nhân đang dùng NGOÀI phòng khám (docs/DECISIONS.md #338): điều dưỡng/bác sĩ nhập tay, dùng để kiểm tương tác khi kê đơn. Viết tay, forward-only.
-- Dữ liệu theo BỆNH NHÂN nên dùng chung cả công ty — không có branch_id (cùng tiền lệ patient_birth_history, #330).
-- Chọn đúng MỘT trong hai: một thuốc trong danh mục (drug_id) hoặc một hoạt chất (active_ingredient_code, mã ở reference_catalog ACTIVE_INGREDIENT); display_name chụp lại tên lúc nhập.
-- "Dùng lâu dài" = until_date NULL; "Đến hết ngày" = until_date (tính hết ngày đó). "Ngừng dùng" = stopped_at (giữ lại làm lịch sử, KHÔNG xoá).
CREATE TABLE "patient_external_medication" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "drug_id" UUID,
  "active_ingredient_code" TEXT,
  "display_name" TEXT NOT NULL,
  "until_date" DATE,
  "note" TEXT,
  "stopped_at" TIMESTAMPTZ(6),
  "stopped_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "patient_external_medication_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_external_medication_version_check" CHECK ("version" >= 1),
  CONSTRAINT "patient_external_medication_target_check" CHECK (("drug_id" IS NOT NULL) <> ("active_ingredient_code" IS NOT NULL)),
  CONSTRAINT "patient_external_medication_name_check" CHECK (char_length(btrim("display_name")) BETWEEN 1 AND 200),
  CONSTRAINT "patient_external_medication_note_check" CHECK ("note" IS NULL OR char_length("note") <= 300),
  CONSTRAINT "patient_external_medication_stopped_check" CHECK (("stopped_at" IS NULL) = ("stopped_by" IS NULL)),
  CONSTRAINT "patient_external_medication_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_external_medication_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_external_medication_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patient_external_medication_tenant_id_id_key" ON "patient_external_medication"("tenant_id", "id");
-- Danh sách theo bệnh nhân (hộp "Thuốc đang dùng" và kiểm tương tác khi kê đơn).
CREATE INDEX "patient_external_medication_patient_idx" ON "patient_external_medication"("tenant_id", "patient_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "patient_external_medication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_external_medication" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_external_medication"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
