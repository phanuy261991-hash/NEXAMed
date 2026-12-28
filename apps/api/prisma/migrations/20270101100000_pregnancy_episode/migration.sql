-- Gói Sản phụ khoa S2 (docs/DECISIONS.md #361): hồ sơ thai kỳ — ngày dự sinh, số thai, nguy cơ, kết quả, từng bé. Forward-only.

-- 1. Phần thai kỳ trên hồ sơ dài hạn. Hồ sơ mở từ S0 giữ nguyên: ngày dự sinh "chưa xác định", một thai, chưa đánh giá nguy cơ.
ALTER TABLE "care_episode"
  ADD COLUMN "due_date" DATE,
  ADD COLUMN "dating_method" TEXT NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "dating_reference_on" DATE,
  ADD COLUMN "fetus_count" SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN "fetus_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "chorionicity" TEXT,
  ADD COLUMN "risk_level" TEXT,
  ADD COLUMN "risk_factors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "risk_other" TEXT,
  ADD COLUMN "outcome" TEXT,
  ADD COLUMN "delivery_method" TEXT,
  ADD COLUMN "birth_place" TEXT,
  ADD COLUMN "abortion_method" TEXT,
  ADD COLUMN "transfer_to" TEXT,
  ADD CONSTRAINT "care_episode_dating_check" CHECK (
    "dating_method" IN ('LMP', 'ULTRASOUND', 'IUI', 'EMBRYO_TRANSFER', 'UNKNOWN')
    AND ("dating_method" = 'UNKNOWN') = ("due_date" IS NULL) AND ("due_date" IS NULL) = ("dating_reference_on" IS NULL)),
  ADD CONSTRAINT "care_episode_fetus_check" CHECK (
    "fetus_count" BETWEEN 1 AND 5 AND cardinality("fetus_names") = CASE WHEN "fetus_count" > 1 THEN "fetus_count" ELSE 0 END
    AND ("chorionicity" IS NULL OR ("fetus_count" > 1 AND "chorionicity" IN ('DCDA', 'MCDA', 'MCMA', 'OTHER')))),
  ADD CONSTRAINT "care_episode_risk_check" CHECK (
    "risk_level" IN ('NORMAL', 'HIGH')
    AND "risk_factors" <@ ARRAY['AGE_35', 'PRIOR_CESAREAN', 'HYPERTENSION', 'DIABETES', 'HEART_DISEASE', 'THYROID_DISEASE', 'RH_NEGATIVE', 'MULTIPLE', 'RECURRENT_MISCARRIAGE', 'PRIOR_PRETERM', 'PRIOR_STILLBIRTH', 'LOW_PLACENTA']::TEXT[]
    AND char_length(COALESCE("risk_other", '')) <= 500),
  ADD CONSTRAINT "care_episode_outcome_check" CHECK (
    ("outcome" IS NULL AND "delivery_method" IS NULL AND "birth_place" IS NULL AND "abortion_method" IS NULL AND "transfer_to" IS NULL)
    OR ("outcome" IS NOT NULL AND "closed_on" IS NOT NULL
      AND "outcome" IN ('TERM', 'PRETERM', 'MISCARRIAGE', 'ABORTION', 'ECTOPIC', 'TRANSFERRED', 'LOST')
      AND ("outcome" IN ('TERM', 'PRETERM') OR ("delivery_method" IS NULL AND "birth_place" IS NULL))
      AND ("abortion_method" IS NULL OR ("outcome" = 'ABORTION' AND "abortion_method" IN ('MEDICAL', 'SURGICAL')))
      AND ("transfer_to" IS NULL OR "outcome" = 'TRANSFERRED')
      AND char_length(COALESCE("birth_place", '')) <= 200 AND char_length(COALESCE("transfer_to", '')) <= 200));

-- 2. Từng lần chốt ngày dự sinh: chỉ thêm. Theo bệnh nhân (qua hồ sơ) nên không có branch_id.
CREATE TABLE "care_episode_dating" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "care_episode_id" UUID NOT NULL,
  "method" TEXT NOT NULL,
  "reference_on" DATE,
  "reference_days" SMALLINT,
  "embryo_day" SMALLINT,
  "due_date" DATE,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "care_episode_dating_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_episode_dating_version_check" CHECK ("version" >= 1),
  CONSTRAINT "care_episode_dating_method_check" CHECK (
    "method" IN ('LMP', 'ULTRASOUND', 'IUI', 'EMBRYO_TRANSFER', 'UNKNOWN')
    AND ("method" = 'UNKNOWN') = ("due_date" IS NULL) AND ("due_date" IS NULL) = ("reference_on" IS NULL)
    AND ("method" = 'ULTRASOUND') = ("reference_days" IS NOT NULL) AND ("reference_days" IS NULL OR "reference_days" BETWEEN 28 AND 294)
    AND ("method" = 'EMBRYO_TRANSFER') = ("embryo_day" IS NOT NULL) AND ("embryo_day" IS NULL OR "embryo_day" IN (3, 5))),
  CONSTRAINT "care_episode_dating_reason_check" CHECK (char_length(COALESCE("reason", '')) <= 500),
  CONSTRAINT "care_episode_dating_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_dating_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "care_episode_dating_tenant_id_id_key" ON "care_episode_dating"("tenant_id", "id");
CREATE INDEX "care_episode_dating_tenant_id_care_episode_id_idx" ON "care_episode_dating"("tenant_id", "care_episode_id");
ALTER TABLE "care_episode_dating" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "care_episode_dating" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "care_episode_dating"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 3. Từng bé của lần sinh, kèm liên kết tới hồ sơ bệnh nhân của bé.
CREATE TABLE "care_episode_infant" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "care_episode_id" UUID NOT NULL,
  "ordinal" SMALLINT NOT NULL,
  "weight_gram" INTEGER,
  "living" BOOLEAN NOT NULL,
  "patient_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "care_episode_infant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_episode_infant_version_check" CHECK ("version" >= 1),
  CONSTRAINT "care_episode_infant_value_check" CHECK ("ordinal" BETWEEN 1 AND 5 AND ("weight_gram" IS NULL OR "weight_gram" BETWEEN 200 AND 8000)),
  CONSTRAINT "care_episode_infant_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_infant_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_infant_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "care_episode_infant_tenant_id_id_key" ON "care_episode_infant"("tenant_id", "id");
CREATE UNIQUE INDEX "care_episode_infant_ordinal_key" ON "care_episode_infant"("tenant_id", "care_episode_id", "ordinal") WHERE "deleted_at" IS NULL;
CREATE INDEX "care_episode_infant_tenant_id_patient_id_idx" ON "care_episode_infant"("tenant_id", "patient_id");
ALTER TABLE "care_episode_infant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "care_episode_infant" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "care_episode_infant"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 4. Lần mang thai do hồ sơ thai kỳ tự ghi: mỗi hồ sơ tối đa một dòng còn hiệu lực, mở lại hồ sơ thì gỡ đúng dòng đó.
ALTER TABLE "patient_pregnancy"
  ADD COLUMN "care_episode_id" UUID,
  ADD CONSTRAINT "patient_pregnancy_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "patient_pregnancy_episode_key" ON "patient_pregnancy"("tenant_id", "care_episode_id") WHERE "care_episode_id" IS NOT NULL AND "deleted_at" IS NULL;
