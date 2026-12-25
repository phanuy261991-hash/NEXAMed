-- Liên thông Hệ thống tiêm chủng quốc gia (gói Nhi N9, docs/DECISIONS.md #353; Quyết định 96/QĐ-PB). Forward-only.
--
-- vaccine: hai ô phòng khám tự nhập để gửi đi (tên, kháng nguyên); trống = chưa nhập, phần mềm không đoán.
-- vaccination_interop_credential: tài khoản THEO CHI NHÁNH. Mật khẩu và token mã hoá AES-256-GCM, không trả về qua API.
-- patient_immunization_profile: thông tin bổ sung theo BỆNH NHÂN (chung công ty, mỗi bệnh nhân một dòng). Số định danh bố mẹ mã hoá.
-- vaccination_submission (outbox): THEO CHI NHÁNH, mỗi mũi còn hiệu lực một dòng. KHÔNG lưu gói dữ liệu bệnh nhân (dựng lại lúc gửi).

ALTER TABLE "vaccine" ADD COLUMN "interop_name" TEXT, ADD COLUMN "interop_antigen" TEXT;
ALTER TABLE "vaccine" ADD CONSTRAINT "vaccine_interop_name_check" CHECK ("interop_name" IS NULL OR length(btrim("interop_name")) BETWEEN 1 AND 150);
ALTER TABLE "vaccine" ADD CONSTRAINT "vaccine_interop_antigen_check" CHECK ("interop_antigen" IS NULL OR length(btrim("interop_antigen")) BETWEEN 1 AND 255);

CREATE TABLE "vaccination_interop_credential" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "facility_name" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "password_enc" BYTEA NOT NULL,
  "token_enc" BYTEA,
  "token_issued_at" TIMESTAMPTZ(6),
  "verified_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_interop_credential_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_interop_credential_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_interop_credential_facility_name_check" CHECK (length(btrim("facility_name")) BETWEEN 1 AND 255),
  CONSTRAINT "vaccination_interop_credential_username_check" CHECK (length(btrim("username")) BETWEEN 1 AND 100),
  CONSTRAINT "vaccination_interop_credential_token_check" CHECK (("token_enc" IS NULL) = ("token_issued_at" IS NULL)),
  CONSTRAINT "vaccination_interop_credential_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_interop_credential_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_interop_credential_tenant_id_id_key" ON "vaccination_interop_credential"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccination_interop_credential_branch_active_key" ON "vaccination_interop_credential"("tenant_id", "branch_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccination_interop_credential" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_interop_credential" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_interop_credential"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE TABLE "patient_immunization_profile" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "permanent_address" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "hometown" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "birth_place" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "birth_registration_place" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "father_name" TEXT,
  "father_birth_year" SMALLINT,
  "father_national_id_enc" BYTEA,
  "mother_name" TEXT,
  "mother_birth_year" SMALLINT,
  "mother_national_id_enc" BYTEA,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "patient_immunization_profile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_immunization_profile_version_check" CHECK ("version" >= 1),
  CONSTRAINT "patient_immunization_profile_father_name_check" CHECK ("father_name" IS NULL OR length("father_name") <= 255),
  CONSTRAINT "patient_immunization_profile_mother_name_check" CHECK ("mother_name" IS NULL OR length("mother_name") <= 255),
  CONSTRAINT "patient_immunization_profile_father_birth_year_check" CHECK ("father_birth_year" IS NULL OR "father_birth_year" BETWEEN 1900 AND 2100),
  CONSTRAINT "patient_immunization_profile_mother_birth_year_check" CHECK ("mother_birth_year" IS NULL OR "mother_birth_year" BETWEEN 1900 AND 2100),
  CONSTRAINT "patient_immunization_profile_tenant_id_patient_id_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_immunization_profile_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patient_immunization_profile_tenant_id_id_key" ON "patient_immunization_profile"("tenant_id", "id");
CREATE UNIQUE INDEX "patient_immunization_profile_patient_active_key" ON "patient_immunization_profile"("tenant_id", "patient_id") WHERE "deleted_at" IS NULL;

ALTER TABLE "patient_immunization_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_immunization_profile" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_immunization_profile"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

CREATE TABLE "vaccination_submission" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "record_id" UUID NOT NULL,
  "administered_at" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_attempt_at" TIMESTAMPTZ(6),
  "next_attempt_at" TIMESTAMPTZ(6),
  "locked_until" TIMESTAMPTZ(6),
  "last_http_status" INTEGER,
  "errors" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_submission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_submission_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_submission_status_check" CHECK ("status" IN ('PENDING', 'SENT', 'FAILED', 'AMENDED')),
  CONSTRAINT "vaccination_submission_attempts_check" CHECK ("attempts" >= 0),
  CONSTRAINT "vaccination_submission_sent_check" CHECK (("status" IN ('SENT', 'AMENDED')) = ("sent_at" IS NOT NULL)),
  CONSTRAINT "vaccination_submission_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_submission_tenant_id_record_id_fkey" FOREIGN KEY ("tenant_id", "record_id") REFERENCES "vaccination_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_submission_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_submission_tenant_id_id_key" ON "vaccination_submission"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccination_submission_record_active_key" ON "vaccination_submission"("tenant_id", "record_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "vaccination_submission_due_idx" ON "vaccination_submission"("tenant_id", "next_attempt_at") WHERE "deleted_at" IS NULL AND "status" = 'PENDING';
CREATE INDEX "vaccination_submission_branch_administered_idx" ON "vaccination_submission"("tenant_id", "branch_id", "administered_at") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccination_submission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_submission" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_submission"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
