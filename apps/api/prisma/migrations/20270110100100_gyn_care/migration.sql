-- Gói Sản phụ khoa S7 (docs/DECISIONS.md #368): tầm soát cổ tử cung, tránh thai, phiếu thủ thuật, cuộc gọi nhắc khám phụ khoa. Forward-only.

-- 1. Dịch vụ kỹ thuật: mẫu phiếu và câu chữ của Thủ thuật; phân loại tầm soát của Xét nghiệm.
ALTER TABLE "technical_service"
  ADD COLUMN "procedure_form" TEXT,
  ADD COLUMN "screening_kind" TEXT,
  ADD COLUMN "risk_text" TEXT,
  ADD COLUMN "advice_text" TEXT,
  ADD CONSTRAINT "technical_service_procedure_form_check" CHECK (("service_kind" = 'PROCEDURE') = ("procedure_form" IS NOT NULL) AND ("procedure_form" IS NULL OR "procedure_form" IN ('IUD', 'IMPLANT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER'))),
  ADD CONSTRAINT "technical_service_procedure_text_check" CHECK ("service_kind" = 'PROCEDURE' OR ("risk_text" IS NULL AND "advice_text" IS NULL)),
  ADD CONSTRAINT "technical_service_screening_kind_check" CHECK ("screening_kind" IS NULL OR ("service_kind" = 'LAB' AND "screening_kind" IN ('HPV', 'CYTOLOGY', 'VIA', 'HISTOLOGY')));

-- 2. Kết quả xét nghiệm: phân loại tầm soát, khoá cùng bản đã ký.
ALTER TABLE "paraclinical_result"
  ADD COLUMN "screening" JSONB,
  ADD CONSTRAINT "paraclinical_result_screening_check" CHECK ("screening" IS NULL OR jsonb_typeof("screening") = 'object');
CREATE OR REPLACE FUNCTION nexamed_prevent_signed_paraclinical_result_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.clinical_order_item_id IS DISTINCT FROM OLD.clinical_order_item_id OR
    NEW.description_text IS DISTINCT FROM OLD.description_text OR
    NEW.conclusion_text IS DISTINCT FROM OLD.conclusion_text OR
    NEW.measurement_kind IS DISTINCT FROM OLD.measurement_kind OR
    NEW.measurements IS DISTINCT FROM OLD.measurements OR
    NEW.screening IS DISTINCT FROM OLD.screening OR
    NEW.no_fetal_sex_confirmed_at IS DISTINCT FROM OLD.no_fetal_sex_confirmed_at OR
    NEW.no_fetal_sex_confirmed_by IS DISTINCT FROM OLD.no_fetal_sex_confirmed_by OR
    NEW.performed_by IS DISTINCT FROM OLD.performed_by OR
    NEW.resulted_at IS DISTINCT FROM OLD.resulted_at OR
    NEW.approver_id IS DISTINCT FROM OLD.approver_id OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.signature_payload IS DISTINCT FROM OLD.signature_payload OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'paraclinical_result % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Các lần tầm soát: từ kết quả đã duyệt, phiếu thủ thuật đã ký, hoặc bác sĩ ghi kết quả nơi khác.
CREATE TABLE "cervical_screening" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "encounter_id" UUID,
  "order_item_id" UUID,
  "source" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "hpv_types" TEXT[] NOT NULL DEFAULT '{}',
  "awaiting_histology" BOOLEAN NOT NULL DEFAULT false,
  "performed_on" DATE NOT NULL,
  "external_place" TEXT,
  "note" TEXT,
  "document_ids" UUID[] NOT NULL DEFAULT '{}',
  "next_action" TEXT,
  "next_due_on" DATE,
  "next_reason" TEXT,
  "confirmed_at" TIMESTAMPTZ(6),
  "confirmed_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "cervical_screening_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cervical_screening_version_check" CHECK ("version" >= 1),
  CONSTRAINT "cervical_screening_source_check" CHECK ("source" IN ('RESULT', 'PROCEDURE', 'EXTERNAL') AND ("source" = 'EXTERNAL') = ("order_item_id" IS NULL) AND ("source" = 'EXTERNAL') = ("external_place" IS NOT NULL)),
  CONSTRAINT "cervical_screening_method_check" CHECK ("method" IN ('HPV', 'CYTOLOGY', 'VIA', 'HISTOLOGY', 'COLPOSCOPY', 'TREATMENT')),
  CONSTRAINT "cervical_screening_hpv_types_check" CHECK (cardinality("hpv_types") = 0 OR ("method" = 'HPV' AND "outcome" = 'POSITIVE' AND "hpv_types" <@ ARRAY['16', '18', 'OTHER'])),
  CONSTRAINT "cervical_screening_awaiting_check" CHECK (NOT "awaiting_histology" OR "method" = 'COLPOSCOPY'),
  CONSTRAINT "cervical_screening_next_check" CHECK (("next_action" IS NULL) = ("confirmed_at" IS NULL) AND ("confirmed_at" IS NULL) = ("confirmed_by" IS NULL) AND ("next_action" IS NULL OR "next_action" IN ('COLPOSCOPY', 'TREATMENT', 'CYTOLOGY', 'HPV', 'VIA', 'TRANSFER', 'STOP')) AND ("next_due_on" IS NOT NULL) = ("next_action" IS NOT NULL AND "next_action" <> 'STOP')),
  CONSTRAINT "cervical_screening_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cervical_screening_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cervical_screening_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cervical_screening_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cervical_screening_order_item_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "clinical_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "cervical_screening_tenant_id_id_key" ON "cervical_screening"("tenant_id", "id");
CREATE UNIQUE INDEX "cervical_screening_order_item_key" ON "cervical_screening"("tenant_id", "order_item_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "cervical_screening_patient_idx" ON "cervical_screening"("tenant_id", "patient_id", "performed_on" DESC, "id" DESC) WHERE "deleted_at" IS NULL;
CREATE INDEX "cervical_screening_encounter_idx" ON "cervical_screening"("tenant_id", "encounter_id");
CREATE INDEX "cervical_screening_branch_idx" ON "cervical_screening"("tenant_id", "branch_id");
ALTER TABLE "cervical_screening" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cervical_screening" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cervical_screening"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 4. Loại tránh thai phòng khám thêm; loại mặc định nằm trong mã, chung cả công ty.
CREATE TABLE "contraceptive_type" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "method_group" TEXT NOT NULL,
  "months" INTEGER NOT NULL,
  "late_days" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "contraceptive_type_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contraceptive_type_version_check" CHECK ("version" >= 1),
  CONSTRAINT "contraceptive_type_name_check" CHECK (btrim("name") <> ''),
  CONSTRAINT "contraceptive_type_group_check" CHECK ("method_group" IN ('IUD', 'IMPLANT', 'INJECTION')),
  CONSTRAINT "contraceptive_type_months_check" CHECK ("months" BETWEEN 1 AND 240),
  CONSTRAINT "contraceptive_type_late_days_check" CHECK (("method_group" = 'INJECTION') = ("late_days" IS NOT NULL) AND ("late_days" IS NULL OR "late_days" BETWEEN 0 AND 60)),
  CONSTRAINT "contraceptive_type_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "contraceptive_type_tenant_id_id_key" ON "contraceptive_type"("tenant_id", "id");
CREATE UNIQUE INDEX "contraceptive_type_name_key" ON "contraceptive_type"("tenant_id", lower(btrim("name"))) WHERE "deleted_at" IS NULL;
ALTER TABLE "contraceptive_type" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contraceptive_type" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "contraceptive_type"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 5. Biện pháp tránh thai đã, đang dùng. Mỗi mũi tiêm là một dòng, mũi sau khép mũi trước.
CREATE TABLE "contraceptive_use" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "encounter_id" UUID,
  "order_item_id" UUID,
  "type_code" TEXT NOT NULL,
  "type_name" TEXT NOT NULL,
  "method_group" TEXT,
  "late_days" INTEGER,
  "started_on" DATE NOT NULL,
  "expires_on" DATE,
  "review_on" DATE,
  "ended_on" DATE,
  "end_reason" TEXT,
  "ended_by_id" UUID,
  "drug_id" UUID,
  "drug_name" TEXT,
  "lot_number" TEXT,
  "lot_expires_on" DATE,
  "site" TEXT,
  "external" BOOLEAN NOT NULL DEFAULT false,
  "external_place" TEXT,
  "performer_id" UUID,
  "injection" JSONB,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "contraceptive_use_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contraceptive_use_version_check" CHECK ("version" >= 1),
  CONSTRAINT "contraceptive_use_group_check" CHECK ("method_group" IS NULL OR "method_group" IN ('IUD', 'IMPLANT', 'INJECTION')),
  CONSTRAINT "contraceptive_use_expires_check" CHECK ("expires_on" IS NULL OR "expires_on" > "started_on"),
  CONSTRAINT "contraceptive_use_ended_check" CHECK ("ended_on" IS NULL OR "ended_on" >= "started_on"),
  CONSTRAINT "contraceptive_use_ended_by_check" CHECK ("ended_by_id" IS NULL OR "ended_on" IS NOT NULL),
  CONSTRAINT "contraceptive_use_injection_check" CHECK ("injection" IS NULL OR ("method_group" = 'INJECTION' AND jsonb_typeof("injection") = 'object')),
  CONSTRAINT "contraceptive_use_external_check" CHECK (NOT "external" OR ("order_item_id" IS NULL AND "injection" IS NULL)),
  CONSTRAINT "contraceptive_use_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contraceptive_use_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contraceptive_use_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contraceptive_use_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contraceptive_use_order_item_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "clinical_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contraceptive_use_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "contraceptive_use_tenant_id_id_key" ON "contraceptive_use"("tenant_id", "id");
CREATE UNIQUE INDEX "contraceptive_use_order_item_key" ON "contraceptive_use"("tenant_id", "order_item_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "contraceptive_use_patient_idx" ON "contraceptive_use"("tenant_id", "patient_id", "started_on" DESC) WHERE "deleted_at" IS NULL;
CREATE INDEX "contraceptive_use_expires_idx" ON "contraceptive_use"("tenant_id", "branch_id", "expires_on") WHERE "ended_on" IS NULL AND "deleted_at" IS NULL;
CREATE INDEX "contraceptive_use_encounter_idx" ON "contraceptive_use"("tenant_id", "encounter_id");
CREATE INDEX "contraceptive_use_drug_idx" ON "contraceptive_use"("tenant_id", "drug_id") WHERE "drug_id" IS NOT NULL;
CREATE INDEX "contraceptive_use_ended_by_idx" ON "contraceptive_use"("tenant_id", "ended_by_id") WHERE "ended_by_id" IS NOT NULL;
ALTER TABLE "contraceptive_use" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contraceptive_use" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "contraceptive_use"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 6. Phiếu thủ thuật, mỗi dòng chỉ định một phiếu còn hiệu lực.
CREATE TABLE "procedure_record" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "encounter_id" UUID NOT NULL,
  "order_item_id" UUID NOT NULL,
  "form" TEXT NOT NULL,
  "content" JSONB NOT NULL,
  "performed_on" DATE,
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
  CONSTRAINT "procedure_record_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "procedure_record_version_check" CHECK ("version" >= 1),
  CONSTRAINT "procedure_record_form_check" CHECK ("form" IN ('IUD', 'IMPLANT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER')),
  CONSTRAINT "procedure_record_content_check" CHECK (jsonb_typeof("content") = 'object'),
  CONSTRAINT "procedure_record_signed_check" CHECK (("signed_at" IS NULL) = ("signed_by" IS NULL) AND ("signed_at" IS NULL OR "performed_on" IS NOT NULL)),
  CONSTRAINT "procedure_record_amendment_check" CHECK (
    ("supersedes_id" IS NULL AND "amendment_reason" IS NULL)
    OR ("supersedes_id" IS NOT NULL AND "amendment_reason" IS NOT NULL AND btrim("amendment_reason") <> '')),
  CONSTRAINT "procedure_record_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "procedure_record_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "procedure_record_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "procedure_record_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id") REFERENCES "encounter"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "procedure_record_order_item_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "clinical_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "procedure_record_tenant_id_id_key" ON "procedure_record"("tenant_id", "id");
CREATE UNIQUE INDEX "procedure_record_order_item_key" ON "procedure_record"("tenant_id", "order_item_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "procedure_record_order_item_all_idx" ON "procedure_record"("tenant_id", "order_item_id");
CREATE INDEX "procedure_record_patient_idx" ON "procedure_record"("tenant_id", "patient_id");
CREATE INDEX "procedure_record_encounter_idx" ON "procedure_record"("tenant_id", "encounter_id");
CREATE INDEX "procedure_record_supersedes_idx" ON "procedure_record"("tenant_id", "supersedes_id") WHERE "supersedes_id" IS NOT NULL;
ALTER TABLE "procedure_record" ADD CONSTRAINT "procedure_record_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "procedure_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "procedure_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "procedure_record" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "procedure_record"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Bất biến sau khi ký: chỉ còn soft-delete (khi đính chính), version/updated_* và patient_id (gộp hồ sơ người bệnh).
CREATE FUNCTION nexamed_prevent_signed_procedure_record_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.branch_id IS DISTINCT FROM OLD.branch_id OR
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.order_item_id IS DISTINCT FROM OLD.order_item_id OR
    NEW.form IS DISTINCT FROM OLD.form OR
    NEW.content IS DISTINCT FROM OLD.content OR
    NEW.performed_on IS DISTINCT FROM OLD.performed_on OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'procedure_record % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER procedure_record_prevent_signed_update
  BEFORE UPDATE ON "procedure_record"
  FOR EACH ROW
  EXECUTE FUNCTION nexamed_prevent_signed_procedure_record_update();

-- 7. Theo dõi sau thủ thuật: tách khỏi phiếu vì điều dưỡng ghi, kể cả sau khi bác sĩ đã ký.
CREATE TABLE "procedure_observation" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "order_item_id" UUID NOT NULL,
  "observed_at" TIMESTAMPTZ(6) NOT NULL,
  "pulse" INTEGER,
  "bp_systolic" INTEGER,
  "bp_diastolic" INTEGER,
  "bleeding" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "procedure_observation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "procedure_observation_version_check" CHECK ("version" >= 1),
  CONSTRAINT "procedure_observation_pulse_check" CHECK ("pulse" IS NULL OR "pulse" BETWEEN 20 AND 250),
  CONSTRAINT "procedure_observation_bp_check" CHECK (("bp_systolic" IS NULL OR "bp_systolic" BETWEEN 40 AND 300) AND ("bp_diastolic" IS NULL OR "bp_diastolic" BETWEEN 20 AND 200)),
  CONSTRAINT "procedure_observation_bleeding_check" CHECK ("bleeding" IN ('NONE', 'LIGHT', 'MODERATE', 'HEAVY')),
  CONSTRAINT "procedure_observation_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "procedure_observation_order_item_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "clinical_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "procedure_observation_tenant_id_id_key" ON "procedure_observation"("tenant_id", "id");
CREATE INDEX "procedure_observation_item_idx" ON "procedure_observation"("tenant_id", "order_item_id", "observed_at");
ALTER TABLE "procedure_observation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "procedure_observation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "procedure_observation"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- 8. Cuộc gọi nhắc khám phụ khoa, theo người bệnh.
CREATE TABLE "gynecological_contact" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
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
  CONSTRAINT "gynecological_contact_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "gynecological_contact_version_check" CHECK ("version" >= 1),
  CONSTRAINT "gynecological_contact_result_check" CHECK ("result" IN ('REACHED', 'NO_ANSWER', 'CALL_BACK')),
  CONSTRAINT "gynecological_contact_call_back_check" CHECK (("result" = 'CALL_BACK') = ("call_back_on" IS NOT NULL)),
  CONSTRAINT "gynecological_contact_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "gynecological_contact_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "gynecological_contact_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "gynecological_contact_tenant_id_id_key" ON "gynecological_contact"("tenant_id", "id");
CREATE INDEX "gynecological_contact_patient_idx" ON "gynecological_contact"("tenant_id", "patient_id", "contacted_at" DESC);
CREATE INDEX "gynecological_contact_branch_idx" ON "gynecological_contact"("tenant_id", "branch_id");
ALTER TABLE "gynecological_contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gynecological_contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "gynecological_contact"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
