-- Gói Sản phụ khoa S9 (docs/DECISIONS.md #370): phiếu khám sau sinh, sàng lọc trầm cảm, hồ sơ sinh nơi khác, cuộc gọi sau sinh. Forward-only.

-- 1. Phiếu khám sau sinh của lượt khám: cùng khuôn encounter_antenatal_exam (ký lúc hoàn tất, đính chính bằng supersedes_id).
CREATE TABLE "encounter_postpartum_exam" (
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
  CONSTRAINT "encounter_postpartum_exam_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_postpartum_exam_version_check" CHECK ("version" >= 1),
  CONSTRAINT "encounter_postpartum_exam_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL)),
  CONSTRAINT "encounter_postpartum_exam_content_check" CHECK (jsonb_typeof("content") = 'object'),
  CONSTRAINT "encounter_postpartum_exam_amendment_check" CHECK (
    ("supersedes_id" IS NULL AND "amendment_reason" IS NULL)
    OR ("supersedes_id" IS NOT NULL AND "amendment_reason" IS NOT NULL AND btrim("amendment_reason") <> '')),
  CONSTRAINT "encounter_postpartum_exam_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_postpartum_exam_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_postpartum_exam_tenant_id_id_key" ON "encounter_postpartum_exam"("tenant_id", "id");
CREATE UNIQUE INDEX "encounter_postpartum_exam_encounter_key" ON "encounter_postpartum_exam"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "encounter_postpartum_exam_supersedes_idx" ON "encounter_postpartum_exam"("tenant_id", "supersedes_id") WHERE "supersedes_id" IS NOT NULL;
ALTER TABLE "encounter_postpartum_exam" ADD CONSTRAINT "encounter_postpartum_exam_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "encounter_postpartum_exam"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "encounter_postpartum_exam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encounter_postpartum_exam" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounter_postpartum_exam"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến sau khi ký: chỉ còn soft-delete (khi đính chính) và version/updated_*.
CREATE FUNCTION nexamed_prevent_signed_postpartum_exam_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'encounter_postpartum_exam % đã ký lúc %, không thể sửa nội dung đã ký', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER encounter_postpartum_exam_prevent_signed_update
  BEFORE UPDATE ON "encounter_postpartum_exam"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_postpartum_exam_update();

-- 2. Sàng lọc trầm cảm: bảng riêng vì là thông tin hạn chế, điều dưỡng ghi trước khi bác sĩ khám. Ký cùng lúc hoàn tất khám, sau đó không sửa.
CREATE TABLE "encounter_postpartum_screening" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "low_mood" TEXT,
  "low_interest" TEXT,
  -- Rỗng khi nhập tổng điểm từ bản giấy.
  "epds_answers" SMALLINT[] NOT NULL DEFAULT '{}',
  "epds_total" SMALLINT,
  "epds_item10" SMALLINT,
  "epds_document_id" UUID,
  -- Hai mốc điểm đang dùng lúc ghi: đổi cấu hình sau đó không làm đổi mức của phiếu cũ.
  "epds_watch_from" SMALLINT,
  "epds_high_from" SMALLINT,
  "notified_doctor_id" UUID,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recorded_by" UUID NOT NULL,
  "signed_at" TIMESTAMPTZ(6),
  "signed_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "encounter_postpartum_screening_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "encounter_postpartum_screening_version_check" CHECK ("version" >= 1),
  CONSTRAINT "encounter_postpartum_screening_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL)),
  CONSTRAINT "encounter_postpartum_screening_mood_check" CHECK (("low_mood" IS NULL OR "low_mood" IN ('NO', 'YES', 'DECLINED')) AND ("low_interest" IS NULL OR "low_interest" IN ('NO', 'YES', 'DECLINED'))),
  CONSTRAINT "encounter_postpartum_screening_epds_check" CHECK (
    ("epds_total" IS NULL) = ("epds_item10" IS NULL) AND ("epds_total" IS NULL) = ("epds_watch_from" IS NULL) AND ("epds_total" IS NULL) = ("epds_high_from" IS NULL)
    AND ("epds_total" IS NOT NULL OR (cardinality("epds_answers") = 0 AND "epds_document_id" IS NULL))
    AND ("epds_total" IS NULL OR ("epds_total" BETWEEN 0 AND 30 AND "epds_item10" BETWEEN 0 AND 3))
    AND cardinality("epds_answers") IN (0, 10)),
  CONSTRAINT "encounter_postpartum_screening_notified_check" CHECK (COALESCE("epds_item10", 0) = 0 OR "notified_doctor_id" IS NOT NULL),
  CONSTRAINT "encounter_postpartum_screening_notified_fkey" FOREIGN KEY ("tenant_id", "notified_doctor_id") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_postpartum_screening_recorded_by_fkey" FOREIGN KEY ("tenant_id", "recorded_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_postpartum_screening_document_fkey" FOREIGN KEY ("tenant_id", "epds_document_id") REFERENCES "patient_document"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_postpartum_screening_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "encounter_postpartum_screening_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "encounter_postpartum_screening_tenant_id_id_key" ON "encounter_postpartum_screening"("tenant_id", "id");
CREATE UNIQUE INDEX "encounter_postpartum_screening_encounter_key" ON "encounter_postpartum_screening"("tenant_id", "encounter_id") WHERE "deleted_at" IS NULL;
ALTER TABLE "encounter_postpartum_screening" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encounter_postpartum_screening" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounter_postpartum_screening"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE FUNCTION nexamed_prevent_signed_postpartum_screening_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.low_mood IS DISTINCT FROM OLD.low_mood OR
    NEW.low_interest IS DISTINCT FROM OLD.low_interest OR
    NEW.epds_answers IS DISTINCT FROM OLD.epds_answers OR
    NEW.epds_total IS DISTINCT FROM OLD.epds_total OR
    NEW.epds_item10 IS DISTINCT FROM OLD.epds_item10 OR
    NEW.epds_document_id IS DISTINCT FROM OLD.epds_document_id OR
    NEW.epds_watch_from IS DISTINCT FROM OLD.epds_watch_from OR
    NEW.epds_high_from IS DISTINCT FROM OLD.epds_high_from OR
    NEW.notified_doctor_id IS DISTINCT FROM OLD.notified_doctor_id OR
    NEW.recorded_at IS DISTINCT FROM OLD.recorded_at OR
    NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by
  ) THEN
    RAISE EXCEPTION 'encounter_postpartum_screening % đã ký lúc %, không thể sửa nội dung đã ký', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER encounter_postpartum_screening_prevent_signed_update
  BEFORE UPDATE ON "encounter_postpartum_screening"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_postpartum_screening_update();

-- 3. Sinh nơi khác: hồ sơ tạo sau khi sinh chỉ biết số tuần thai, không có ngày dự sinh.
ALTER TABLE "care_episode"
  ADD COLUMN "birth_weeks" SMALLINT,
  ADD CONSTRAINT "care_episode_birth_weeks_check" CHECK ("birth_weeks" IS NULL OR ("birth_weeks" BETWEEN 20 AND 45 AND "due_date" IS NULL AND ("outcome" IS NULL OR "outcome" IN ('TERM', 'PRETERM'))));

-- 4. Cuộc gọi ở tab "Sau sinh" có thêm ba kết quả.
ALTER TABLE "care_episode_contact" DROP CONSTRAINT "care_episode_contact_result_check";
ALTER TABLE "care_episode_contact" ADD CONSTRAINT "care_episode_contact_result_check" CHECK ("result" IN ('REACHED', 'NO_ANSWER', 'CALL_BACK', 'BOOKED', 'SEEN_ELSEWHERE', 'STOPPED'));
