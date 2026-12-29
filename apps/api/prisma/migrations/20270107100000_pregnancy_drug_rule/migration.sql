-- Thuốc cho thai phụ và người cho con bú (gói Sản phụ khoa S5, docs/DECISIONS.md #364).
-- `pregnancy_drug_rule`: quy tắc theo hoạt chất hoặc nhóm, CHUNG cả công ty (không branch_id). Tầng 'DEFAULT' do NEXA nạp sẵn, chưa duyệt thì chưa áp dụng, đã duyệt thì
-- không sửa, không tắt; tầng 'CLINIC' phòng khám tự thêm, sửa, xoá. Viết tay, forward-only.
CREATE TABLE "pregnancy_drug_rule" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "tier" TEXT NOT NULL,
  "source_ref" TEXT,
  "source_version" TEXT,
  "label" TEXT NOT NULL,
  "names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "group_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "trimester_1" TEXT,
  "trimester_2" TEXT,
  "trimester_3" TEXT,
  "breastfeeding" TEXT,
  "reason" TEXT,
  "alternative" TEXT,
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
  CONSTRAINT "pregnancy_drug_rule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pregnancy_drug_rule_version_check" CHECK ("version" >= 1),
  CONSTRAINT "pregnancy_drug_rule_level_check" CHECK (
    ("trimester_1" IS NULL OR "trimester_1" IN ('CAUTION', 'CONTRAINDICATED'))
    AND ("trimester_2" IS NULL OR "trimester_2" IN ('CAUTION', 'CONTRAINDICATED'))
    AND ("trimester_3" IS NULL OR "trimester_3" IN ('CAUTION', 'CONTRAINDICATED'))
    AND ("breastfeeding" IS NULL OR "breastfeeding" IN ('CAUTION', 'CONTRAINDICATED'))
    AND num_nonnulls("trimester_1", "trimester_2", "trimester_3", "breastfeeding") > 0
  ),
  CONSTRAINT "pregnancy_drug_rule_target_check" CHECK (cardinality("names") + cardinality("group_codes") > 0),
  CONSTRAINT "pregnancy_drug_rule_source_check" CHECK (char_length(btrim("source")) > 0),
  -- Quy tắc mặc định có mã và bản quy tắc; quy tắc phòng khám thì không, và không qua bước duyệt.
  CONSTRAINT "pregnancy_drug_rule_tier_check" CHECK (
    ("tier" = 'DEFAULT' AND "source_ref" IS NOT NULL AND "source_version" IS NOT NULL)
    OR ("tier" = 'CLINIC' AND "source_ref" IS NULL AND "source_version" IS NULL AND "approved_at" IS NULL)
  ),
  CONSTRAINT "pregnancy_drug_rule_approval_check" CHECK (
    num_nonnulls("approved_at", "approved_by", "reviewer_id") IN (0, 3) AND ("approved_at" IS NOT NULL OR "approval_note" IS NULL)
  ),
  CONSTRAINT "pregnancy_drug_rule_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "pregnancy_drug_rule_reviewer_fkey" FOREIGN KEY ("tenant_id", "reviewer_id") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "pregnancy_drug_rule_tenant_id_id_key" ON "pregnancy_drug_rule"("tenant_id", "id");
-- Mỗi quy tắc mặc định một dòng cho mỗi bản: bản mới đổi nội dung thì thêm dòng chờ duyệt, dòng đang áp dụng giữ nguyên tới khi duyệt bản mới.
CREATE UNIQUE INDEX "pregnancy_drug_rule_source_key" ON "pregnancy_drug_rule"("tenant_id", "source_ref", "source_version") WHERE "source_ref" IS NOT NULL;
CREATE INDEX "pregnancy_drug_rule_tenant_tier_idx" ON "pregnancy_drug_rule"("tenant_id", "tier") WHERE "deleted_at" IS NULL;

ALTER TABLE "pregnancy_drug_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregnancy_drug_rule" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "pregnancy_drug_rule"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Câu trả lời "đang mang thai hoặc cho con bú" của bác sĩ ở một lượt khám. Chi nhánh kế thừa từ `encounter`. Ngày dự sinh để trống khi chưa rõ tuổi thai.
CREATE TABLE "encounter_pregnancy_status" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "status" TEXT NOT NULL,
  "due_date" DATE,
  "answered_at" TIMESTAMPTZ(6) NOT NULL,
  "answered_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "encounter_pregnancy_status_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_pregnancy_status_version_check" CHECK ("version" >= 1),
  CONSTRAINT "encounter_pregnancy_status_status_check" CHECK ("status" IN ('NONE', 'PREGNANT', 'BREASTFEEDING')),
  CONSTRAINT "encounter_pregnancy_status_due_date_check" CHECK ("due_date" IS NULL OR "status" = 'PREGNANT'),
  CONSTRAINT "encounter_pregnancy_status_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_pregnancy_status_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_pregnancy_status_answered_by_fkey" FOREIGN KEY ("tenant_id", "answered_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_pregnancy_status_tenant_id_id_key" ON "encounter_pregnancy_status"("tenant_id", "id");
CREATE UNIQUE INDEX "encounter_pregnancy_status_encounter_key" ON "encounter_pregnancy_status"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "encounter_pregnancy_status" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encounter_pregnancy_status" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounter_pregnancy_status"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
