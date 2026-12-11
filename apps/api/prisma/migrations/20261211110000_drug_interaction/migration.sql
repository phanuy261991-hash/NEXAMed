-- Tương tác thuốc hai tầng (docs/DECISIONS.md #338): tầng 'BYT' (nạp từ QĐ 5948/QĐ-BYT, NEXA cập nhật theo bản nâng cấp; phòng khám chỉ TẠM TẮT/BẬT LẠI kèm lý do)
-- và tầng 'CLINIC' (phòng khám tự thêm, sửa/xoá tự do). Dữ liệu CHUNG cả công ty (không branch_id). Viết tay, forward-only.
-- Mỗi bên của một cặp = danh sách TÊN hoạt chất (so khớp theo tên/tên khác, không FK cứng vì hoạt chất BYT nhiều mục chưa có trong danh mục công ty)
-- + danh sách mã Nhóm dị ứng chéo (cặp phòng khám thêm có thể chọn cả nhóm).
CREATE TABLE "drug_interaction" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "tier" TEXT NOT NULL,
  "source_ref" TEXT,
  "source_version" TEXT,
  "side_a_label" TEXT NOT NULL,
  "side_a_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "side_a_group_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "side_b_label" TEXT NOT NULL,
  "side_b_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "side_b_group_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "severity" TEXT NOT NULL,
  "conditional" BOOLEAN NOT NULL DEFAULT false,
  "mechanism" TEXT,
  "consequence" TEXT,
  "management" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "disabled_reason" TEXT,
  "disabled_at" TIMESTAMPTZ(6),
  "disabled_by" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "drug_interaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "drug_interaction_version_check" CHECK ("version" >= 1),
  CONSTRAINT "drug_interaction_tier_check" CHECK ("tier" IN ('BYT', 'CLINIC')),
  CONSTRAINT "drug_interaction_severity_check" CHECK ("severity" IN ('CONTRAINDICATED', 'CAUTION')),
  -- Tầng Bộ Y tế luôn là mức Chống chỉ định và có mã nguồn; tầng phòng khám không có mã nguồn.
  CONSTRAINT "drug_interaction_tier_shape_check" CHECK (
    ("tier" = 'BYT' AND "severity" = 'CONTRAINDICATED' AND "source_ref" IS NOT NULL)
    OR ("tier" = 'CLINIC' AND "source_ref" IS NULL)
  ),
  CONSTRAINT "drug_interaction_sides_check" CHECK (
    (cardinality("side_a_names") + cardinality("side_a_group_codes")) > 0
    AND (cardinality("side_b_names") + cardinality("side_b_group_codes")) > 0
  ),
  -- Đang tắt thì phải có lý do + thời điểm; đang bật thì không còn dấu vết tắt.
  CONSTRAINT "drug_interaction_disabled_check" CHECK (
    ("is_active" AND "disabled_at" IS NULL AND "disabled_reason" IS NULL AND "disabled_by" IS NULL)
    OR (NOT "is_active" AND "disabled_at" IS NOT NULL AND "disabled_reason" IS NOT NULL AND char_length(btrim("disabled_reason")) > 0)
  ),
  CONSTRAINT "drug_interaction_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "drug_interaction_tenant_id_id_key" ON "drug_interaction"("tenant_id", "id");
-- Mỗi mã nguồn Bộ Y tế chỉ một dòng/công ty — seed "tạo nếu thiếu, cập nhật nội dung" dựa vào khoá này.
CREATE UNIQUE INDEX "drug_interaction_source_ref_key" ON "drug_interaction"("tenant_id", "source_ref") WHERE "source_ref" IS NOT NULL;
CREATE INDEX "drug_interaction_tenant_tier_idx" ON "drug_interaction"("tenant_id", "tier") WHERE "deleted_at" IS NULL;

ALTER TABLE "drug_interaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "drug_interaction" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "drug_interaction"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
