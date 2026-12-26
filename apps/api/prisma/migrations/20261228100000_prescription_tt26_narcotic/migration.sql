-- Đơn thuốc "N", "H" theo Thông tư 26/2025/TT-BYT, Đợt 3 (docs/product/prescription-tt26-plan.md mục 6). Forward-only, chỉ thêm.
--
-- 1. prescription.narcotic_start_date: ngày bắt đầu đơn "N"; các đợt điều trị tính từ ngày này và số ngày của từng thuốc (packages/core), không có bảng đợt.
-- 2. narcotic_prescriber: người được kê đơn "N", CHUNG cả công ty.
-- 3. narcotic_commitment: bản cam kết của người bệnh, mỗi đơn một bản (theo chi nhánh của lượt khám). Số giấy tờ mã hoá AES-256-GCM.
-- 4. stock_issue: phát theo đợt, người nhận thuốc, lý do phát ngoài ngày được lĩnh.
-- 5. controlled_drug_return, controlled_drug_return_line: thuốc người bệnh nộp lại, THEO CHI NHÁNH, tách khỏi tồn kho.
-- 6. Công ty từng ký đơn có thuốc gây nghiện: tự bật kê đơn "N" và đưa người đã ký vào danh sách, để không bị chặn sau khi nâng cấp.

-- ============ 1. prescription ============
ALTER TABLE "prescription" ADD COLUMN "narcotic_start_date" DATE;

CREATE OR REPLACE FUNCTION nexamed_prevent_signed_prescription_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.signature_payload IS DISTINCT FROM OLD.signature_payload OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason OR
    NEW.acknowledged_warnings IS DISTINCT FROM OLD.acknowledged_warnings OR
    NEW.doctor_advice IS DISTINCT FROM OLD.doctor_advice OR
    NEW.escort_name IS DISTINCT FROM OLD.escort_name OR
    NEW.escort_relation IS DISTINCT FROM OLD.escort_relation OR
    NEW.stable_confirmed IS DISTINCT FROM OLD.stable_confirmed OR
    NEW.treatment_term_n IS DISTINCT FROM OLD.treatment_term_n OR
    NEW.treatment_term_h IS DISTINCT FROM OLD.treatment_term_h OR
    NEW.narcotic_start_date IS DISTINCT FROM OLD.narcotic_start_date
  ) THEN
    RAISE EXCEPTION 'prescription % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============ 2. narcotic_prescriber ============
CREATE TABLE "narcotic_prescriber" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "narcotic_prescriber_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "narcotic_prescriber_version_check" CHECK ("version" >= 1),
  CONSTRAINT "narcotic_prescriber_tenant_id_user_id_fkey" FOREIGN KEY ("tenant_id", "user_id") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "narcotic_prescriber_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "narcotic_prescriber_tenant_id_id_key" ON "narcotic_prescriber"("tenant_id", "id");
CREATE UNIQUE INDEX "narcotic_prescriber_user_active_key" ON "narcotic_prescriber"("tenant_id", "user_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "narcotic_prescriber" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "narcotic_prescriber" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "narcotic_prescriber"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- ============ 3. narcotic_commitment ============
CREATE TABLE "narcotic_commitment" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "prescription_id" UUID NOT NULL,
  "signer_type" TEXT NOT NULL,
  "signer_name" TEXT NOT NULL,
  "signer_id_no_enc" BYTEA NOT NULL,
  "signer_address" TEXT,
  "signer_phone" TEXT,
  "signed_date" DATE NOT NULL,
  "signed_copy_received" BOOLEAN NOT NULL DEFAULT false,
  "patient_document_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "narcotic_commitment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "narcotic_commitment_version_check" CHECK ("version" >= 1),
  CONSTRAINT "narcotic_commitment_signer_type_check" CHECK ("signer_type" IN ('PATIENT', 'REPRESENTATIVE')),
  CONSTRAINT "narcotic_commitment_signer_name_check" CHECK (length(btrim("signer_name")) BETWEEN 1 AND 200),
  CONSTRAINT "narcotic_commitment_signer_address_check" CHECK ("signer_address" IS NULL OR length("signer_address") <= 500),
  CONSTRAINT "narcotic_commitment_signer_phone_check" CHECK ("signer_phone" IS NULL OR length("signer_phone") <= 20),
  CONSTRAINT "narcotic_commitment_tenant_id_prescription_id_fkey" FOREIGN KEY ("tenant_id", "prescription_id") REFERENCES "prescription"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "narcotic_commitment_tenant_id_patient_document_id_fkey" FOREIGN KEY ("tenant_id", "patient_document_id") REFERENCES "patient_document"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "narcotic_commitment_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "narcotic_commitment_tenant_id_id_key" ON "narcotic_commitment"("tenant_id", "id");
CREATE UNIQUE INDEX "narcotic_commitment_prescription_active_key" ON "narcotic_commitment"("tenant_id", "prescription_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "narcotic_commitment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "narcotic_commitment" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "narcotic_commitment"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến khi đơn đã ký. Không chặn hai cột: signer_id_no_enc (script xoay khoá phải mã hoá lại) và patient_document_id (bản chụp có thể đính kèm sau).
CREATE FUNCTION nexamed_prevent_signed_commitment_update() RETURNS trigger AS $$
BEGIN
  IF (
    NEW.prescription_id IS DISTINCT FROM OLD.prescription_id OR
    NEW.signer_type IS DISTINCT FROM OLD.signer_type OR
    NEW.signer_name IS DISTINCT FROM OLD.signer_name OR
    NEW.signer_address IS DISTINCT FROM OLD.signer_address OR
    NEW.signer_phone IS DISTINCT FROM OLD.signer_phone OR
    NEW.signed_date IS DISTINCT FROM OLD.signed_date OR
    NEW.signed_copy_received IS DISTINCT FROM OLD.signed_copy_received OR
    NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
  ) AND EXISTS (SELECT 1 FROM prescription p WHERE p.tenant_id = OLD.tenant_id AND p.id = OLD.prescription_id AND p.signed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'narcotic_commitment % thuộc đơn đã ký, không thể sửa', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER narcotic_commitment_prevent_signed_update BEFORE UPDATE ON "narcotic_commitment"
  FOR EACH ROW EXECUTE FUNCTION nexamed_prevent_signed_commitment_update();

-- ============ 4. stock_issue ============
ALTER TABLE "stock_issue"
  ADD COLUMN "narcotic_course_no" SMALLINT,
  ADD COLUMN "recipient_name" TEXT,
  ADD COLUMN "recipient_id_no_enc" BYTEA,
  ADD COLUMN "recipient_relation" TEXT,
  ADD COLUMN "off_schedule_reason" TEXT;
ALTER TABLE "stock_issue" ADD CONSTRAINT "stock_issue_recipient_by_type_check" CHECK (
  "issue_type" = 'RETAIL_SALE'
  OR ("narcotic_course_no" IS NULL AND "recipient_name" IS NULL AND "recipient_id_no_enc" IS NULL AND "recipient_relation" IS NULL AND "off_schedule_reason" IS NULL)
);
-- Phát đơn "N" theo đợt thì bắt buộc có người nhận và số giấy tờ; lý do ngoài ngày chỉ có khi phát theo đợt.
ALTER TABLE "stock_issue" ADD CONSTRAINT "stock_issue_narcotic_course_check" CHECK (
  ("narcotic_course_no" IS NULL AND "off_schedule_reason" IS NULL)
  OR ("narcotic_course_no" BETWEEN 1 AND 3 AND length(btrim("recipient_name")) > 0 AND "recipient_id_no_enc" IS NOT NULL)
);

-- ============ 5. controlled_drug_return ============
CREATE TABLE "controlled_drug_return" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "return_no" TEXT NOT NULL,
  "prescription_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "returner_type" TEXT NOT NULL,
  "returner_name" TEXT NOT NULL,
  "returner_id_no_enc" BYTEA NOT NULL,
  "returner_address" TEXT,
  "received_at" TIMESTAMPTZ(6) NOT NULL,
  "received_by" UUID NOT NULL,
  "received_place" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_DESTRUCTION',
  "destroyed_at" TIMESTAMPTZ(6),
  "destroyed_by" UUID,
  "destruction_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "controlled_drug_return_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "controlled_drug_return_version_check" CHECK ("version" >= 1),
  CONSTRAINT "controlled_drug_return_reason_check" CHECK ("reason" IN ('UNUSED', 'DECEASED')),
  CONSTRAINT "controlled_drug_return_returner_type_check" CHECK ("returner_type" IN ('PATIENT', 'REPRESENTATIVE')),
  CONSTRAINT "controlled_drug_return_returner_name_check" CHECK (length(btrim("returner_name")) BETWEEN 1 AND 200),
  CONSTRAINT "controlled_drug_return_returner_address_check" CHECK ("returner_address" IS NULL OR length("returner_address") <= 500),
  CONSTRAINT "controlled_drug_return_received_place_check" CHECK ("received_place" IS NULL OR length("received_place") <= 500),
  CONSTRAINT "controlled_drug_return_destruction_note_check" CHECK ("destruction_note" IS NULL OR length("destruction_note") <= 500),
  CONSTRAINT "controlled_drug_return_status_check" CHECK (("status" = 'PENDING_DESTRUCTION' AND "destroyed_at" IS NULL AND "destroyed_by" IS NULL AND "destruction_note" IS NULL) OR ("status" = 'DESTROYED' AND "destroyed_at" IS NOT NULL AND "destroyed_by" IS NOT NULL)),
  CONSTRAINT "controlled_drug_return_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_tenant_id_prescription_id_fkey" FOREIGN KEY ("tenant_id", "prescription_id") REFERENCES "prescription"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_tenant_id_received_by_fkey" FOREIGN KEY ("tenant_id", "received_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_tenant_id_destroyed_by_fkey" FOREIGN KEY ("tenant_id", "destroyed_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "controlled_drug_return_tenant_id_id_key" ON "controlled_drug_return"("tenant_id", "id");
CREATE UNIQUE INDEX "controlled_drug_return_tenant_id_return_no_key" ON "controlled_drug_return"("tenant_id", "return_no");
CREATE INDEX "controlled_drug_return_tenant_id_branch_id_received_at_idx" ON "controlled_drug_return"("tenant_id", "branch_id", "received_at");
CREATE INDEX "controlled_drug_return_tenant_id_prescription_id_idx" ON "controlled_drug_return"("tenant_id", "prescription_id");

ALTER TABLE "controlled_drug_return" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "controlled_drug_return" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "controlled_drug_return"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Dòng thuốc nộp lại trỏ về đúng dòng đã phát (thuốc, lô, hạn dùng lấy từ đó); control_type chụp lúc nhận.
CREATE TABLE "controlled_drug_return_line" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "return_id" UUID NOT NULL,
  "stock_issue_line_id" UUID NOT NULL,
  "control_type" "drug_control_type" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "condition_note" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "controlled_drug_return_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "controlled_drug_return_line_version_check" CHECK ("version" >= 1),
  CONSTRAINT "controlled_drug_return_line_control_type_check" CHECK ("control_type" IN ('NARCOTIC', 'PSYCHOTROPIC', 'PRECURSOR')),
  CONSTRAINT "controlled_drug_return_line_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "controlled_drug_return_line_condition_note_check" CHECK (length(btrim("condition_note")) BETWEEN 1 AND 500),
  CONSTRAINT "controlled_drug_return_line_tenant_id_return_id_fkey" FOREIGN KEY ("tenant_id", "return_id") REFERENCES "controlled_drug_return"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_line_tenant_id_stock_issue_line_id_fkey" FOREIGN KEY ("tenant_id", "stock_issue_line_id") REFERENCES "stock_issue_line"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "controlled_drug_return_line_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "controlled_drug_return_line_tenant_id_id_key" ON "controlled_drug_return_line"("tenant_id", "id");
CREATE INDEX "controlled_drug_return_line_tenant_id_return_id_idx" ON "controlled_drug_return_line"("tenant_id", "return_id");
CREATE INDEX "controlled_drug_return_line_tenant_id_stock_issue_line_id_idx" ON "controlled_drug_return_line"("tenant_id", "stock_issue_line_id");

ALTER TABLE "controlled_drug_return_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "controlled_drug_return_line" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "controlled_drug_return_line"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- ============ 6. Công ty đang kê đơn "N" ============
CREATE TEMP TABLE "_narcotic_signer" AS
SELECT DISTINCT p."tenant_id", p."signed_by" AS "user_id"
FROM "prescription" p
WHERE p."signed_at" IS NOT NULL AND (
  EXISTS (
    SELECT 1 FROM "prescription_item" i JOIN "drug" d ON d."tenant_id" = i."tenant_id" AND d."id" = i."drug_id"
    WHERE i."tenant_id" = p."tenant_id" AND i."prescription_id" = p."id" AND i."deleted_at" IS NULL AND d."control_type" = 'NARCOTIC'
  )
  OR EXISTS (SELECT 1 FROM "prescription_document" x WHERE x."tenant_id" = p."tenant_id" AND x."prescription_id" = p."id" AND x."kind" = 'N')
);

INSERT INTO "tenant_setting" ("tenant_id", "key", "value_json", "created_by", "updated_by")
SELECT DISTINCT s."tenant_id", 'narcotic_prescription_enabled', 'true'::jsonb, '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid
FROM "_narcotic_signer" s
ON CONFLICT ("tenant_id", "key") DO NOTHING;

INSERT INTO "narcotic_prescriber" ("tenant_id", "user_id", "created_by", "updated_by")
SELECT s."tenant_id", s."user_id", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid
FROM "_narcotic_signer" s
JOIN "user_account" u ON u."tenant_id" = s."tenant_id" AND u."id" = s."user_id"
WHERE u."deleted_at" IS NULL;

DROP TABLE "_narcotic_signer";
