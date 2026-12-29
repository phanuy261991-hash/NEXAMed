-- Gói Sản phụ khoa S3 (docs/DECISIONS.md #362), phần 3: nhật ký cuộc gọi theo hồ sơ thai kỳ ở trang "Theo dõi thai kỳ". Chỉ thêm dòng. Forward-only.
CREATE TABLE "care_episode_contact" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "care_episode_id" UUID NOT NULL,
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
  CONSTRAINT "care_episode_contact_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_episode_contact_version_check" CHECK ("version" >= 1),
  CONSTRAINT "care_episode_contact_result_check" CHECK ("result" IN ('REACHED', 'NO_ANSWER', 'CALL_BACK')),
  CONSTRAINT "care_episode_contact_call_back_check" CHECK (("result" = 'CALL_BACK') = ("call_back_on" IS NOT NULL)),
  CONSTRAINT "care_episode_contact_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_contact_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "care_episode_contact_tenant_id_id_key" ON "care_episode_contact"("tenant_id", "id");
CREATE INDEX "care_episode_contact_episode_idx" ON "care_episode_contact"("tenant_id", "care_episode_id", "contacted_at" DESC);
ALTER TABLE "care_episode_contact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "care_episode_contact" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "care_episode_contact"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
