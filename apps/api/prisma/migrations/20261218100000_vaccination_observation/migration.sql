-- Theo dõi sau tiêm + sổ tiêm ở hồ sơ (docs/DECISIONS.md #341 lát 4c, mockup D/M/1/5).
-- 1) Dặn dò sau tiêm riêng từng vắc-xin (in thêm dưới đoạn chung ở Cấu hình › Tiêm chủng).
-- 2) vaccination_record: số phút theo dõi chụp lúc ghi mũi (CLINIC), nơi tiêm + ghi chú của mũi tiêm nơi khác (EXTERNAL), mọi dòng sổ đều đã ký.
-- 3) vaccination_observation: kết quả theo dõi sau tiêm của một mũi tại phòng khám — bản ghi riêng (dòng sổ đã ký thì bất biến), cũng đã ký, đính chính = bản mới.

ALTER TABLE "vaccine" ADD COLUMN "post_vaccination_advice" TEXT;
ALTER TABLE "vaccine" ADD CONSTRAINT "vaccine_post_vaccination_advice_check" CHECK ("post_vaccination_advice" IS NULL OR char_length("post_vaccination_advice") BETWEEN 1 AND 2000);

-- Mũi đã ghi ở lát 4b lấy 30 phút (mặc định); dòng mới luôn ghi số phút theo cấu hình lúc tiêm.
ALTER TABLE "vaccination_record" ADD COLUMN "observation_minutes" SMALLINT DEFAULT 30;
UPDATE "vaccination_record" SET "observation_minutes" = NULL WHERE "source" <> 'CLINIC';
ALTER TABLE "vaccination_record" ALTER COLUMN "observation_minutes" DROP DEFAULT;
ALTER TABLE "vaccination_record" ADD COLUMN "external_place" TEXT;
ALTER TABLE "vaccination_record" ADD COLUMN "note" TEXT;

ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_observation_minutes_check" CHECK (
  ("source" = 'CLINIC') = ("observation_minutes" IS NOT NULL) AND ("observation_minutes" IS NULL OR "observation_minutes" BETWEEN 15 AND 120)
);
ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_external_check" CHECK (
  "source" <> 'EXTERNAL' OR (
    char_length(btrim("external_place")) BETWEEN 1 AND 200
    AND "encounter_id" IS NULL AND "order_item_id" IS NULL AND "drug_id" IS NULL AND "batch_id" IS NULL AND "stock_issue_id" IS NULL
  )
);
ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_external_place_check" CHECK ("source" = 'EXTERNAL' OR "external_place" IS NULL);
ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_note_check" CHECK ("note" IS NULL OR char_length("note") BETWEEN 1 AND 500);
ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_signed_check" CHECK ("signed_at" IS NOT NULL AND "signed_by" IS NOT NULL);
ALTER TABLE "vaccination_record" ADD CONSTRAINT "vaccination_record_amendment_reason_check" CHECK ("amendment_reason" IS NULL OR char_length(btrim("amendment_reason")) BETWEEN 1 AND 500);

-- Màn Theo dõi: mũi tại phòng khám chưa có kết quả theo dõi, theo chi nhánh.
CREATE INDEX "vaccination_record_tenant_id_branch_id_source_idx" ON "vaccination_record"("tenant_id", "branch_id", "source") WHERE "deleted_at" IS NULL;

CREATE TABLE "vaccination_observation" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "record_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "confirm_no" TEXT NOT NULL,
  "observed_at" TIMESTAMPTZ(6) NOT NULL,
  "observed_by" UUID NOT NULL,
  "reaction" TEXT NOT NULL,
  "reaction_note" TEXT,
  "early_leave_reason" TEXT,
  "signed_at" TIMESTAMPTZ(6) NOT NULL,
  "signed_by" UUID NOT NULL,
  "supersedes_id" UUID,
  "amendment_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_observation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_observation_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_observation_reaction_check" CHECK ("reaction" IN ('NORMAL', 'MILD', 'SEVERE')),
  CONSTRAINT "vaccination_observation_reaction_note_check" CHECK (
    ("reaction" = 'NORMAL' OR char_length(btrim("reaction_note")) BETWEEN 1 AND 1000) AND ("reaction_note" IS NULL OR char_length("reaction_note") <= 1000)
  ),
  CONSTRAINT "vaccination_observation_early_leave_check" CHECK ("early_leave_reason" IS NULL OR char_length(btrim("early_leave_reason")) BETWEEN 1 AND 500),
  CONSTRAINT "vaccination_observation_confirm_no_check" CHECK (char_length("confirm_no") BETWEEN 1 AND 50),
  CONSTRAINT "vaccination_observation_amendment_check" CHECK (("supersedes_id" IS NULL) = ("amendment_reason" IS NULL)),
  CONSTRAINT "vaccination_observation_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_observation_record_fkey" FOREIGN KEY ("tenant_id", "record_id") REFERENCES "vaccination_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_observation_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_observation_observed_by_fkey" FOREIGN KEY ("tenant_id", "observed_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_observation_signed_by_fkey" FOREIGN KEY ("tenant_id", "signed_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "vaccination_observation_tenant_id_id_key" ON "vaccination_observation"("tenant_id", "id");
ALTER TABLE "vaccination_observation"
  ADD CONSTRAINT "vaccination_observation_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "vaccination_observation"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Một mũi một kết quả theo dõi còn hiệu lực; số phiếu xác nhận duy nhất trong công ty (bản đính chính giữ số cũ, bản cũ đã soft-delete).
CREATE UNIQUE INDEX "vaccination_observation_record_key" ON "vaccination_observation"("tenant_id", "record_id") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "vaccination_observation_confirm_no_key" ON "vaccination_observation"("tenant_id", "confirm_no") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccination_observation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_observation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_observation"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
