-- Gói Sản phụ khoa S3 (docs/DECISIONS.md #362), phần 1: phiếu khám thai, số đo khám thai ở sinh hiệu, cân nặng trước mang thai. Forward-only.

-- 1. Số đo khám thai điều dưỡng ghi trước, cùng dòng sinh hiệu của lượt khám.
ALTER TABLE "vital_sign"
  ADD COLUMN "urine_protein" TEXT,
  ADD COLUMN "fundal_height_mm" INTEGER,
  ADD COLUMN "abdominal_girth_mm" INTEGER,
  ADD CONSTRAINT "vital_sign_urine_protein_check" CHECK ("urine_protein" IN ('NEGATIVE', 'TRACE', 'PLUS_1', 'PLUS_2', 'PLUS_3', 'PLUS_4')),
  ADD CONSTRAINT "vital_sign_fundal_height_check" CHECK ("fundal_height_mm" BETWEEN 10 AND 600),
  ADD CONSTRAINT "vital_sign_abdominal_girth_check" CHECK ("abdominal_girth_mm" BETWEEN 300 AND 2000);

-- 2. Cân nặng trước mang thai: một số cho cả thai kỳ.
ALTER TABLE "care_episode"
  ADD COLUMN "pre_pregnancy_weight_gram" INTEGER,
  ADD CONSTRAINT "care_episode_pre_pregnancy_weight_check" CHECK ("pre_pregnancy_weight_gram" BETWEEN 25000 AND 200000);

-- 3. Phiếu khám thai của lượt khám: cùng khuôn encounter_gynecological_exam (ký lúc hoàn tất, đính chính bằng supersedes_id).
CREATE TABLE "encounter_antenatal_exam" (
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
  CONSTRAINT "encounter_antenatal_exam_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_antenatal_exam_version_check" CHECK ("version" >= 1),
  CONSTRAINT "encounter_antenatal_exam_content_check" CHECK (jsonb_typeof("content") = 'object'),
  CONSTRAINT "encounter_antenatal_exam_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL)),
  CONSTRAINT "encounter_antenatal_exam_amendment_check" CHECK (
    ("supersedes_id" IS NULL AND "amendment_reason" IS NULL)
    OR ("supersedes_id" IS NOT NULL AND "amendment_reason" IS NOT NULL AND btrim("amendment_reason") <> '')),
  CONSTRAINT "encounter_antenatal_exam_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_antenatal_exam_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_antenatal_exam_tenant_id_id_key" ON "encounter_antenatal_exam"("tenant_id", "id");
CREATE UNIQUE INDEX "encounter_antenatal_exam_encounter_key" ON "encounter_antenatal_exam"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "encounter_antenatal_exam_supersedes_idx" ON "encounter_antenatal_exam"("tenant_id", "supersedes_id") WHERE "supersedes_id" IS NOT NULL;
ALTER TABLE "encounter_antenatal_exam" ADD CONSTRAINT "encounter_antenatal_exam_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "encounter_antenatal_exam"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "encounter_antenatal_exam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encounter_antenatal_exam" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounter_antenatal_exam"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến sau khi ký: chỉ còn soft-delete (khi đính chính) và version/updated_*.
CREATE FUNCTION nexamed_prevent_signed_antenatal_exam_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'encounter_antenatal_exam % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER encounter_antenatal_exam_prevent_signed_update
  BEFORE UPDATE ON "encounter_antenatal_exam"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_antenatal_exam_update();
