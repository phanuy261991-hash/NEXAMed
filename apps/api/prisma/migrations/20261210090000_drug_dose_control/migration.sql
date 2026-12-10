-- Kiểm soát liều khi kê đơn (docs/DECISIONS.md #334): hàm lượng có cấu trúc của thuốc + bảng quy tắc liều theo khoảng tuổi/cân nặng.
-- Dữ liệu CHUNG cả công ty (thuộc danh mục thuốc, không có branch_id). Hệ thống KHÔNG nạp sẵn quy tắc nào: phòng khám tự nhập.
-- Số liệu y tế lưu SỐ NGUYÊN (đúng tiền lệ drug_ingredient.strength_value, vital_sign): liều/hàm lượng ×1000, cân nặng gram, giờ nguyên.

CREATE TYPE "drug_dose_rule_kind" AS ENUM ('PER_KG_PER_DAY', 'PER_KG_PER_DOSE', 'FIXED_PER_DOSE', 'CONTRAINDICATED');
CREATE TYPE "dose_age_unit" AS ENUM ('DAY', 'MONTH', 'YEAR');

-- Hàm lượng dùng để đổi mg ↔ đơn vị liều (viên, mL...): "dose_strength_mg mg trong mỗi dose_strength_per đơn vị liều", cả hai ×1000, CÙNG có hoặc CÙNG không.
ALTER TABLE "drug" ADD COLUMN "dose_strength_mg" INTEGER;
ALTER TABLE "drug" ADD COLUMN "dose_strength_per" INTEGER;
ALTER TABLE "drug" ADD CONSTRAINT "drug_dose_strength_pair_check" CHECK (
  ("dose_strength_mg" IS NULL AND "dose_strength_per" IS NULL)
  OR ("dose_strength_mg" IS NOT NULL AND "dose_strength_per" IS NOT NULL AND "dose_strength_mg" > 0 AND "dose_strength_per" > 0)
);

CREATE TABLE "drug_dose_rule" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "drug_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "label" TEXT,
  -- Khoảng tuổi nửa mở [từ, đến); giá trị và đơn vị CÙNG có hoặc CÙNG không.
  "age_from_value" INTEGER,
  "age_from_unit" "dose_age_unit",
  "age_to_value" INTEGER,
  "age_to_unit" "dose_age_unit",
  "weight_from_gram" INTEGER,
  "weight_to_gram" INTEGER,
  "kind" "drug_dose_rule_kind" NOT NULL,
  -- mg/kg/ngày, mg/kg/lần hoặc mg/lần tuỳ kind, ×1000.
  "dose_low" INTEGER,
  "dose_high" INTEGER,
  "doses_per_day_min" SMALLINT,
  "doses_per_day_max" SMALLINT,
  "min_interval_hours" SMALLINT,
  -- Trần mỗi lần (mg ×1000) và trần mỗi ngày (mg/kg ×1000 với hai kiểu theo cân nặng, mg ×1000 với liều cố định).
  "max_per_dose" INTEGER,
  "max_per_day" INTEGER,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "drug_dose_rule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "drug_dose_rule_version_check" CHECK ("version" >= 1),
  CONSTRAINT "drug_dose_rule_age_from_pair_check" CHECK (("age_from_value" IS NULL) = ("age_from_unit" IS NULL) AND ("age_from_value" IS NULL OR "age_from_value" >= 0)),
  CONSTRAINT "drug_dose_rule_age_to_pair_check" CHECK (("age_to_value" IS NULL) = ("age_to_unit" IS NULL) AND ("age_to_value" IS NULL OR "age_to_value" > 0)),
  CONSTRAINT "drug_dose_rule_weight_check" CHECK (
    ("weight_from_gram" IS NULL OR "weight_from_gram" >= 0) AND ("weight_to_gram" IS NULL OR "weight_to_gram" > 0)
    AND ("weight_from_gram" IS NULL OR "weight_to_gram" IS NULL OR "weight_from_gram" < "weight_to_gram")
  ),
  CONSTRAINT "drug_dose_rule_amounts_check" CHECK (
    ("dose_low" IS NULL OR "dose_low" > 0) AND ("dose_high" IS NULL OR "dose_high" > 0)
    AND ("dose_low" IS NULL OR "dose_high" IS NULL OR "dose_low" <= "dose_high")
    AND ("max_per_dose" IS NULL OR "max_per_dose" > 0) AND ("max_per_day" IS NULL OR "max_per_day" > 0)
    AND ("doses_per_day_min" IS NULL OR "doses_per_day_min" BETWEEN 1 AND 24) AND ("doses_per_day_max" IS NULL OR "doses_per_day_max" BETWEEN 1 AND 24)
    AND ("doses_per_day_min" IS NULL OR "doses_per_day_max" IS NULL OR "doses_per_day_min" <= "doses_per_day_max")
    AND ("min_interval_hours" IS NULL OR "min_interval_hours" BETWEEN 1 AND 72)
  ),
  -- "Không dùng" (chống chỉ định) chỉ cần khoảng tuổi và KHÔNG có liều/trần; ba kiểu còn lại bắt buộc có liều thấp + cao.
  CONSTRAINT "drug_dose_rule_kind_check" CHECK (
    ("kind" = 'CONTRAINDICATED'
      AND ("age_from_value" IS NOT NULL OR "age_to_value" IS NOT NULL)
      AND "dose_low" IS NULL AND "dose_high" IS NULL AND "doses_per_day_min" IS NULL AND "doses_per_day_max" IS NULL
      AND "min_interval_hours" IS NULL AND "max_per_dose" IS NULL AND "max_per_day" IS NULL)
    OR ("kind" <> 'CONTRAINDICATED' AND "dose_low" IS NOT NULL AND "dose_high" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "drug_dose_rule_tenant_id_id_key" ON "drug_dose_rule"("tenant_id", "id");
CREATE INDEX "drug_dose_rule_tenant_drug_idx" ON "drug_dose_rule"("tenant_id", "drug_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "drug_dose_rule" ADD CONSTRAINT "drug_dose_rule_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "drug_dose_rule" ADD CONSTRAINT "drug_dose_rule_tenant_id_drug_id_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "drug_dose_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "drug_dose_rule" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "drug_dose_rule"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
