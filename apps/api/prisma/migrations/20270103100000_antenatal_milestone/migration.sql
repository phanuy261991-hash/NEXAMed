-- Gói Sản phụ khoa S3 (docs/DECISIONS.md #362), phần 2: mốc sàng lọc đánh dấu tay ("Làm nơi khác", "Người bệnh từ chối") theo hồ sơ thai kỳ. Forward-only.
-- Danh mục mốc, lịch khám, dấu hiệu nguy hiểm nằm ở tenant_setting khoá antenatal_schedule. Mốc có kết quả tại phòng khám thì tính ra lúc đọc, không lưu ở đây.
CREATE TABLE "care_episode_milestone" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "care_episode_id" UUID NOT NULL,
  "milestone_key" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "done_on" DATE,
  "place" TEXT,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "care_episode_milestone_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_episode_milestone_version_check" CHECK ("version" >= 1),
  CONSTRAINT "care_episode_milestone_status_check" CHECK ("status" IN ('ELSEWHERE', 'DECLINED')),
  CONSTRAINT "care_episode_milestone_done_on_check" CHECK ("status" <> 'ELSEWHERE' OR "done_on" IS NOT NULL),
  CONSTRAINT "care_episode_milestone_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_milestone_episode_fkey" FOREIGN KEY ("tenant_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "care_episode_milestone_tenant_id_id_key" ON "care_episode_milestone"("tenant_id", "id");
CREATE UNIQUE INDEX "care_episode_milestone_key" ON "care_episode_milestone"("tenant_id", "care_episode_id", "milestone_key") WHERE "deleted_at" IS NULL;
ALTER TABLE "care_episode_milestone" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "care_episode_milestone" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "care_episode_milestone"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
