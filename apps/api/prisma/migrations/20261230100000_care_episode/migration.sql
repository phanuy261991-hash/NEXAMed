-- Gói Sản phụ khoa S0 (docs/DECISIONS.md #359): hồ sơ quản lý dài hạn gom nhiều lượt khám (loại đầu tiên: thai kỳ) và mã mẫu bệnh án lưu lúc ký. Forward-only.
--
-- Dữ liệu theo BỆNH NHÂN nên dùng chung cả công ty: không có branch_id (cùng tiền lệ patient_birth_history).
CREATE TABLE "care_episode" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "opened_on" DATE NOT NULL,
  "note" TEXT,
  "closed_on" DATE,
  "closed_by" UUID,
  "close_note" TEXT,
  "reopen_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "care_episode_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "care_episode_version_check" CHECK ("version" >= 1),
  CONSTRAINT "care_episode_kind_check" CHECK ("kind" IN ('PREGNANCY')),
  CONSTRAINT "care_episode_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 100),
  CONSTRAINT "care_episode_text_check" CHECK (char_length(COALESCE("note", '')) <= 500 AND char_length(COALESCE("close_note", '')) <= 500 AND char_length(COALESCE("reopen_reason", '')) <= 500),
  CONSTRAINT "care_episode_closed_check" CHECK (("closed_on" IS NULL) = ("closed_by" IS NULL) AND ("closed_on" IS NULL OR "closed_on" >= "opened_on")),
  CONSTRAINT "care_episode_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "care_episode_closed_by_fkey" FOREIGN KEY ("tenant_id", "closed_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "care_episode_tenant_id_id_key" ON "care_episode"("tenant_id", "id");
-- Đích của khoá ngoại 3 cột từ encounter: lượt khám chỉ gắn được vào hồ sơ của chính người bệnh đó.
CREATE UNIQUE INDEX "care_episode_tenant_id_patient_id_id_key" ON "care_episode"("tenant_id", "patient_id", "id");
-- Mỗi người bệnh tối đa một hồ sơ đang mở cho mỗi loại.
CREATE UNIQUE INDEX "care_episode_open_key" ON "care_episode"("tenant_id", "patient_id", "kind") WHERE "closed_on" IS NULL AND "deleted_at" IS NULL;

ALTER TABLE "care_episode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "care_episode" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "care_episode"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- Gộp hồ sơ bệnh nhân: chuyển care_episode sang người bệnh khác kéo theo lượt khám đang gắn (ON UPDATE CASCADE).
ALTER TABLE "encounter" ADD COLUMN "care_episode_id" UUID;
ALTER TABLE "encounter" ADD CONSTRAINT "encounter_care_episode_fkey" FOREIGN KEY ("tenant_id", "patient_id", "care_episode_id") REFERENCES "care_episode"("tenant_id", "patient_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "encounter_tenant_id_care_episode_id_idx" ON "encounter"("tenant_id", "care_episode_id");

-- Mã mẫu bệnh án chốt lúc "Hoàn tất khám" để in lại sau này vẫn đúng mẫu cũ. NULL = lượt hoàn tất trước khi có cột (đều là 15/BV-01).
ALTER TABLE "encounter" ADD COLUMN "record_form_code" TEXT;
