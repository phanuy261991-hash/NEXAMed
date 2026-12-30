-- Gói Sản phụ khoa S6 (docs/DECISIONS.md #367): hồ sơ phá thai an toàn, cuộc gọi nhắc khám lại, công tắc theo chi nhánh, tên hiển thị kín của dịch vụ, tệp hạn chế xem. Forward-only.

-- 1. Công tắc theo chi nhánh (mặc định tắt), tên hiển thị kín, tệp chỉ người xem được thông tin hạn chế mới thấy.
ALTER TABLE "branch" ADD COLUMN "abortion_care_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "reference_catalog"
  ADD COLUMN "discreet_name" TEXT,
  ADD CONSTRAINT "reference_catalog_discreet_name_check" CHECK ("discreet_name" IS NULL OR ("category" = 'EXAM_TYPE' AND btrim("discreet_name") <> ''));
ALTER TABLE "patient_document" ADD COLUMN "restricted" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "patient_document_restricted_idx" ON "patient_document"("tenant_id", "patient_id") WHERE "restricted";

-- 2. Hồ sơ: nội dung từng bước ở `content`; các cột riêng chỉ để lọc và ràng buộc.
CREATE TABLE "abortion_record" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "last_encounter_id" UUID NOT NULL,
  "care_episode_id" UUID,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "method" TEXT NOT NULL,
  "content" JSONB NOT NULL,
  "performed_on" DATE,
  "follow_up_on" DATE,
  "cancel_reason" TEXT,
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
  CONSTRAINT "abortion_record_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "abortion_record_version_check" CHECK ("version" >= 1),
  CONSTRAINT "abortion_record_status_check" CHECK ("status" IN ('OPEN', 'COMPLETED', 'TRANSFERRED', 'CANCELLED')),
  CONSTRAINT "abortion_record_method_check" CHECK ("method" IN ('MEDICAL', 'VACUUM', 'TRANSFER')),
  CONSTRAINT "abortion_record_content_check" CHECK (jsonb_typeof("content") = 'object'),
  CONSTRAINT "abortion_record_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL)),
  -- Chỉ hồ sơ còn mở là chưa ký.
  CONSTRAINT "abortion_record_closed_signed_check" CHECK (("status" = 'OPEN') = ("signed_at" IS NULL)),
  CONSTRAINT "abortion_record_cancel_check" CHECK (("status" = 'CANCELLED') = ("cancel_reason" IS NOT NULL AND btrim("cancel_reason") <> '')),
  CONSTRAINT "abortion_record_amendment_check" CHECK (
    ("supersedes_id" IS NULL AND "amendment_reason" IS NULL)
    OR ("supersedes_id" IS NOT NULL AND "amendment_reason" IS NOT NULL AND btrim("amendment_reason") <> '')),
  CONSTRAINT "abortion_record_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_last_encounter_fkey" FOREIGN KEY ("tenant_id", "last_encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_care_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "abortion_record_tenant_id_id_key" ON "abortion_record"("tenant_id", "id");
-- Mỗi người bệnh tối đa một hồ sơ đang mở; mỗi lượt khám mở tối đa một hồ sơ còn hiệu lực (đã dừng thì mở lại được).
CREATE UNIQUE INDEX "abortion_record_open_key" ON "abortion_record"("tenant_id", "patient_id") WHERE "status" = 'OPEN' AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "abortion_record_encounter_key" ON "abortion_record"("tenant_id", "encounter_id") WHERE "status" <> 'CANCELLED' AND "deleted_at" IS NULL;
CREATE INDEX "abortion_record_patient_idx" ON "abortion_record"("tenant_id", "patient_id");
CREATE INDEX "abortion_record_last_encounter_idx" ON "abortion_record"("tenant_id", "last_encounter_id");
CREATE INDEX "abortion_record_care_episode_idx" ON "abortion_record"("tenant_id", "care_episode_id") WHERE "care_episode_id" IS NOT NULL;
CREATE INDEX "abortion_record_follow_up_idx" ON "abortion_record"("tenant_id", "branch_id", "follow_up_on") WHERE "status" = 'OPEN' AND "deleted_at" IS NULL;
CREATE INDEX "abortion_record_supersedes_idx" ON "abortion_record"("tenant_id", "supersedes_id") WHERE "supersedes_id" IS NOT NULL;
ALTER TABLE "abortion_record" ADD CONSTRAINT "abortion_record_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "abortion_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "abortion_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "abortion_record" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "abortion_record"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến sau khi ký: chỉ còn soft-delete (khi đính chính), version/updated_* và patient_id (gộp hồ sơ người bệnh).
CREATE FUNCTION nexamed_prevent_signed_abortion_record_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.branch_id IS DISTINCT FROM OLD.branch_id OR
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.last_encounter_id IS DISTINCT FROM OLD.last_encounter_id OR
    NEW.status IS DISTINCT FROM OLD.status OR
    NEW.method IS DISTINCT FROM OLD.method OR
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.performed_on IS DISTINCT FROM OLD.performed_on OR
    NEW.follow_up_on IS DISTINCT FROM OLD.follow_up_on OR
    NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'abortion_record % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER abortion_record_prevent_signed_update
  BEFORE UPDATE ON "abortion_record"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_abortion_record_update();

-- 3. Cuộc gọi nhắc khám lại: tách khỏi care_episode_contact vì trang theo dõi thai kỳ cho cả lễ tân xem.
CREATE TABLE "abortion_record_contact" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "abortion_record_id" UUID NOT NULL,
  "contacted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "result" TEXT NOT NULL,
  "call_back_on" DATE,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "abortion_record_contact_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "abortion_record_contact_version_check" CHECK ("version" >= 1),
  CONSTRAINT "abortion_record_contact_result_check" CHECK ("result" IN ('REACHED', 'NO_ANSWER', 'CALL_BACK')),
  CONSTRAINT "abortion_record_contact_call_back_check" CHECK (("result" = 'CALL_BACK') = ("call_back_on" IS NOT NULL)),
  CONSTRAINT "abortion_record_contact_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "abortion_record_contact_record_fkey" FOREIGN KEY ("tenant_id", "abortion_record_id") REFERENCES "abortion_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "abortion_record_contact_tenant_id_id_key" ON "abortion_record_contact"("tenant_id", "id");
CREATE INDEX "abortion_record_contact_record_idx" ON "abortion_record_contact"("tenant_id", "abortion_record_id", "contacted_at" DESC);
ALTER TABLE "abortion_record_contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "abortion_record_contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "abortion_record_contact"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
