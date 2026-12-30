-- Liều trẻ em theo hoạt chất (docs/DECISIONS.md #366). Áp cho người dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng (`drug_dose_rule`).
-- CHUNG cả công ty (không branch_id). Tầng 'DEFAULT' do NEXA nạp sẵn, chưa duyệt thì chưa áp dụng, đã duyệt thì không sửa, không tắt; tầng 'CLINIC' phòng khám tự thêm, sửa, xoá.
-- Số liệu y tế lưu SỐ NGUYÊN như `drug_dose_rule`: liều và mức tối đa ×1000, cân nặng gram, giờ nguyên. Viết tay, forward-only.
CREATE TABLE "ingredient_dose_rule" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "tier" TEXT NOT NULL,
  "source_ref" TEXT,
  "source_version" TEXT,
  -- ĐÚNG bộ hoạt chất của thuốc; `basis_name` là hoạt chất dùng để tính liều, phải nằm trong bộ này.
  "names" TEXT[] NOT NULL,
  "basis_name" TEXT NOT NULL,
  "age_from_value" INTEGER,
  "age_from_unit" "dose_age_unit",
  "age_to_value" INTEGER NOT NULL,
  "age_to_unit" "dose_age_unit" NOT NULL,
  "weight_from_gram" INTEGER,
  "weight_to_gram" INTEGER,
  "kind" "drug_dose_rule_kind" NOT NULL,
  "dose_low" INTEGER,
  "dose_high" INTEGER,
  "doses_per_day_min" SMALLINT,
  "doses_per_day_max" SMALLINT,
  "min_interval_hours" SMALLINT,
  "max_per_dose" INTEGER,
  "max_per_day" INTEGER,
  "source" TEXT NOT NULL,
  "approved_at" TIMESTAMPTZ(6),
  "approved_by" UUID,
  "reviewer_id" UUID,
  "approval_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "ingredient_dose_rule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ingredient_dose_rule_version_check" CHECK ("version" >= 1),
  CONSTRAINT "ingredient_dose_rule_names_check" CHECK (cardinality("names") BETWEEN 1 AND 10 AND "basis_name" = ANY ("names")),
  CONSTRAINT "ingredient_dose_rule_source_check" CHECK (char_length(btrim("source")) > 0),
  CONSTRAINT "ingredient_dose_rule_age_check" CHECK (
    ("age_from_value" IS NULL) = ("age_from_unit" IS NULL) AND ("age_from_value" IS NULL OR "age_from_value" >= 0) AND "age_to_value" > 0
    -- Tối đa 16 tuổi.
    AND "age_to_value" <= CASE "age_to_unit" WHEN 'YEAR' THEN 16 WHEN 'MONTH' THEN 192 ELSE 5844 END
  ),
  CONSTRAINT "ingredient_dose_rule_weight_check" CHECK (
    ("weight_from_gram" IS NULL OR "weight_from_gram" > 0) AND ("weight_to_gram" IS NULL OR "weight_to_gram" > 0)
    AND ("weight_from_gram" IS NULL OR "weight_to_gram" IS NULL OR "weight_from_gram" < "weight_to_gram")
  ),
  CONSTRAINT "ingredient_dose_rule_amounts_check" CHECK (
    ("dose_low" IS NULL OR "dose_low" > 0) AND ("dose_high" IS NULL OR "dose_high" > 0)
    AND ("dose_low" IS NULL OR "dose_high" IS NULL OR "dose_low" <= "dose_high")
    AND ("max_per_dose" IS NULL OR "max_per_dose" > 0) AND ("max_per_day" IS NULL OR "max_per_day" > 0)
    AND ("doses_per_day_min" IS NULL OR "doses_per_day_min" BETWEEN 1 AND 24) AND ("doses_per_day_max" IS NULL OR "doses_per_day_max" BETWEEN 1 AND 24)
    AND ("doses_per_day_min" IS NULL OR "doses_per_day_max" IS NULL OR "doses_per_day_min" <= "doses_per_day_max")
    AND ("min_interval_hours" IS NULL OR "min_interval_hours" BETWEEN 1 AND 72)
  ),
  CONSTRAINT "ingredient_dose_rule_kind_check" CHECK (
    ("kind" = 'CONTRAINDICATED'
      AND "dose_low" IS NULL AND "dose_high" IS NULL AND "doses_per_day_min" IS NULL AND "doses_per_day_max" IS NULL
      AND "min_interval_hours" IS NULL AND "max_per_dose" IS NULL AND "max_per_day" IS NULL)
    OR ("kind" <> 'CONTRAINDICATED' AND "dose_low" IS NOT NULL AND "dose_high" IS NOT NULL)
  ),
  -- Quy tắc mặc định có mã và bản quy tắc; quy tắc phòng khám thì không, và không qua bước duyệt.
  CONSTRAINT "ingredient_dose_rule_tier_check" CHECK (
    ("tier" = 'DEFAULT' AND "source_ref" IS NOT NULL AND "source_version" IS NOT NULL)
    OR ("tier" = 'CLINIC' AND "source_ref" IS NULL AND "source_version" IS NULL AND "approved_at" IS NULL)
  ),
  CONSTRAINT "ingredient_dose_rule_approval_check" CHECK (
    num_nonnulls("approved_at", "approved_by", "reviewer_id") IN (0, 3) AND ("approved_at" IS NOT NULL OR "approval_note" IS NULL)
  ),
  CONSTRAINT "ingredient_dose_rule_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ingredient_dose_rule_reviewer_fkey" FOREIGN KEY ("tenant_id", "reviewer_id") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ingredient_dose_rule_tenant_id_id_key" ON "ingredient_dose_rule"("tenant_id", "id");
-- Mỗi quy tắc mặc định một dòng cho mỗi bản, cùng cách với `pregnancy_drug_rule`.
CREATE UNIQUE INDEX "ingredient_dose_rule_source_key" ON "ingredient_dose_rule"("tenant_id", "source_ref", "source_version") WHERE "source_ref" IS NOT NULL;
CREATE INDEX "ingredient_dose_rule_tenant_tier_idx" ON "ingredient_dose_rule"("tenant_id", "tier") WHERE "deleted_at" IS NULL;

ALTER TABLE "ingredient_dose_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ingredient_dose_rule" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ingredient_dose_rule"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
