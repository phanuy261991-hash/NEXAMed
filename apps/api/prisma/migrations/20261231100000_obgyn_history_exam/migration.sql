-- Gói Sản phụ khoa S1 (docs/DECISIONS.md #360): tiền sử sản phụ khoa, từng lần mang thai, phiếu khám phụ khoa. Forward-only.

-- 1. Tiền sử sản phụ khoa: theo BỆNH NHÂN, dùng chung cả công ty (không branch_id, cùng tiền lệ patient_birth_history).
CREATE TABLE "patient_obgyn_history" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "menarche_age" SMALLINT,
  "cycle_min_days" SMALLINT,
  "cycle_max_days" SMALLINT,
  "period_days" SMALLINT,
  "flow" TEXT,
  "dysmenorrhea" TEXT,
  "last_period_on" DATE,
  "last_period_unknown" BOOLEAN NOT NULL DEFAULT false,
  "menopausal" BOOLEAN NOT NULL DEFAULT false,
  "menopause_age" SMALLINT,
  "contraception_current" TEXT,
  "contraception_past" TEXT,
  "surgeries" TEXT,
  "gynecological_diseases" TEXT,
  "para_term" SMALLINT,
  "para_preterm" SMALLINT,
  "para_abortion" SMALLINT,
  "para_living" SMALLINT,
  "restricted_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "patient_obgyn_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_obgyn_history_version_check" CHECK ("version" >= 1),
  CONSTRAINT "patient_obgyn_history_menarche_check" CHECK ("menarche_age" BETWEEN 8 AND 20),
  CONSTRAINT "patient_obgyn_history_cycle_check" CHECK ("cycle_min_days" BETWEEN 10 AND 180 AND "cycle_max_days" BETWEEN 10 AND 180 AND "cycle_min_days" <= "cycle_max_days"),
  CONSTRAINT "patient_obgyn_history_period_check" CHECK ("period_days" BETWEEN 1 AND 30),
  CONSTRAINT "patient_obgyn_history_flow_check" CHECK ("flow" IN ('LIGHT', 'NORMAL', 'HEAVY')),
  CONSTRAINT "patient_obgyn_history_dysmenorrhea_check" CHECK ("dysmenorrhea" IN ('NONE', 'MILD', 'MODERATE', 'SEVERE')),
  CONSTRAINT "patient_obgyn_history_last_period_check" CHECK ("last_period_on" IS NULL OR (NOT "last_period_unknown" AND NOT "menopausal")),
  CONSTRAINT "patient_obgyn_history_menopause_check" CHECK ("menopause_age" IS NULL OR ("menopausal" AND "menopause_age" BETWEEN 30 AND 65)),
  CONSTRAINT "patient_obgyn_history_contraception_check" CHECK ("contraception_current" IN ('NONE', 'CONDOM', 'PILL', 'IUD', 'IMPLANT', 'INJECTION', 'STERILIZATION', 'NATURAL', 'OTHER')),
  CONSTRAINT "patient_obgyn_history_para_check" CHECK (
    num_nonnulls("para_term", "para_preterm", "para_abortion", "para_living") IN (0, 4)
    AND COALESCE("para_term", 0) BETWEEN 0 AND 30 AND COALESCE("para_preterm", 0) BETWEEN 0 AND 30 AND COALESCE("para_abortion", 0) BETWEEN 0 AND 30 AND COALESCE("para_living", 0) BETWEEN 0 AND 30),
  -- Ghi chú hạn chế ghi nối nhiều lần nên cho dài hơn một lần nhập.
  CONSTRAINT "patient_obgyn_history_text_check" CHECK (char_length(COALESCE("contraception_past", '')) <= 500 AND char_length(COALESCE("surgeries", '')) <= 500 AND char_length(COALESCE("gynecological_diseases", '')) <= 500 AND char_length(COALESCE("restricted_note", '')) <= 2000),
  CONSTRAINT "patient_obgyn_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_obgyn_history_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patient_obgyn_history_tenant_id_id_key" ON "patient_obgyn_history"("tenant_id", "id");
CREATE UNIQUE INDEX "patient_obgyn_history_patient_key" ON "patient_obgyn_history"("tenant_id", "patient_id") WHERE "deleted_at" IS NULL;
ALTER TABLE "patient_obgyn_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_obgyn_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_obgyn_history"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 2. Từng lần mang thai, bám dòng tiền sử.
CREATE TABLE "patient_pregnancy" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "history_id" UUID NOT NULL,
  "year" SMALLINT NOT NULL,
  "outcome" TEXT NOT NULL,
  "gestational_weeks" SMALLINT,
  "delivery_method" TEXT,
  "abortion_method" TEXT,
  "infant_count" SMALLINT,
  "infant_weight_gram" INTEGER,
  "living_count" SMALLINT,
  "note" TEXT,
  "restricted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "patient_pregnancy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_pregnancy_version_check" CHECK ("version" >= 1),
  CONSTRAINT "patient_pregnancy_outcome_check" CHECK ("outcome" IN ('TERM', 'PRETERM', 'MISCARRIAGE', 'ABORTION', 'ECTOPIC')),
  CONSTRAINT "patient_pregnancy_weeks_check" CHECK ("gestational_weeks" BETWEEN 1 AND 45),
  -- Phá thai luôn là thông tin hạn chế.
  CONSTRAINT "patient_pregnancy_restricted_check" CHECK ("outcome" <> 'ABORTION' OR "restricted"),
  CONSTRAINT "patient_pregnancy_abortion_check" CHECK ("abortion_method" IS NULL OR ("outcome" = 'ABORTION' AND "abortion_method" IN ('MEDICAL', 'SURGICAL'))),
  CONSTRAINT "patient_pregnancy_birth_check" CHECK (
    ("outcome" IN ('TERM', 'PRETERM') AND "infant_count" IS NOT NULL AND "infant_count" BETWEEN 1 AND 6 AND "living_count" IS NOT NULL AND "living_count" BETWEEN 0 AND "infant_count" AND ("infant_weight_gram" IS NULL OR "infant_weight_gram" BETWEEN 200 AND 8000))
    OR ("outcome" NOT IN ('TERM', 'PRETERM') AND "infant_count" IS NULL AND "living_count" IS NULL AND "infant_weight_gram" IS NULL AND "delivery_method" IS NULL)),
  CONSTRAINT "patient_pregnancy_note_check" CHECK (char_length(COALESCE("note", '')) <= 500),
  CONSTRAINT "patient_pregnancy_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_pregnancy_history_fkey" FOREIGN KEY ("tenant_id", "history_id") REFERENCES "patient_obgyn_history"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patient_pregnancy_tenant_id_id_key" ON "patient_pregnancy"("tenant_id", "id");
CREATE INDEX "patient_pregnancy_tenant_id_history_id_idx" ON "patient_pregnancy"("tenant_id", "history_id");
ALTER TABLE "patient_pregnancy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_pregnancy" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_pregnancy"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 3. Phiếu khám phụ khoa của lượt khám: cùng khuôn encounter_treatment_plan (ký lúc hoàn tất, đính chính bằng supersedes_id).
CREATE TABLE "encounter_gynecological_exam" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "content" JSONB NOT NULL,
  "signed_at" TIMESTAMPTZ(6),
  "signed_by" UUID,
  "supersedes_id" UUID,
  "amendment_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "encounter_gynecological_exam_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_gynecological_exam_version_check" CHECK ("version" >= 1),
  CONSTRAINT "encounter_gynecological_exam_content_check" CHECK (jsonb_typeof("content") = 'object'),
  CONSTRAINT "encounter_gynecological_exam_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL)),
  CONSTRAINT "encounter_gynecological_exam_amendment_check" CHECK (
    ("supersedes_id" IS NULL AND "amendment_reason" IS NULL)
    OR ("supersedes_id" IS NOT NULL AND "amendment_reason" IS NOT NULL AND btrim("amendment_reason") <> '')),
  CONSTRAINT "encounter_gynecological_exam_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_gynecological_exam_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_gynecological_exam_tenant_id_id_key" ON "encounter_gynecological_exam"("tenant_id", "id");
CREATE UNIQUE INDEX "encounter_gynecological_exam_encounter_key" ON "encounter_gynecological_exam"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "encounter_gynecological_exam_supersedes_idx" ON "encounter_gynecological_exam"("tenant_id", "supersedes_id") WHERE "supersedes_id" IS NOT NULL;
ALTER TABLE "encounter_gynecological_exam" ADD CONSTRAINT "encounter_gynecological_exam_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "encounter_gynecological_exam"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "encounter_gynecological_exam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encounter_gynecological_exam" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounter_gynecological_exam"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến sau khi ký: chỉ còn soft-delete (khi đính chính) và version/updated_*.
CREATE FUNCTION nexamed_prevent_signed_gynecological_exam_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'encounter_gynecological_exam % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER encounter_gynecological_exam_prevent_signed_update
  BEFORE UPDATE ON "encounter_gynecological_exam"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_gynecological_exam_update();
