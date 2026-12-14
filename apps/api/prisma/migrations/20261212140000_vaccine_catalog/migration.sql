-- Danh mục vắc-xin + lịch tiêm (docs/DECISIONS.md #341, N4 Tiêm chủng lát 2a). Dữ liệu CHUNG cả công ty (không branch_id): vắc-xin phòng bệnh và lịch mũi giống nhau ở mọi chi nhánh.
-- `vaccine` = vắc-xin PHÒNG BỆNH (vd "Viêm gan B"); sản phẩm theo hãng/nước sản xuất + mặt hàng kho đến ở lát 2b (`vaccine_product`).
-- `vaccine_dose` = lịch mũi của vắc-xin đó; quản lý bằng bulk-replace (xoá mềm cả lịch cũ rồi tạo lại trong cùng transaction), nên ràng buộc duy nhất chỉ tính dòng chưa xoá.
-- Số mũi cơ bản / nhắc lại KHÔNG lưu cột riêng: suy ra từ `vaccine_dose.is_booster` để không thể lệch với lịch.
-- Nguồn `BYT` (nạp theo chương trình Tiêm chủng mở rộng, bác sĩ đối chiếu; có `source_ref` để nạp lại không nhân đôi) hoặc `CUSTOM` (phòng khám tự thêm). Viết tay, forward-only.

CREATE TABLE "vaccine" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "disease" TEXT,
  "source" TEXT NOT NULL DEFAULT 'CUSTOM',
  "source_ref" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "vaccine_disease_check" CHECK ("disease" IS NULL OR char_length("disease") <= 300),
  CONSTRAINT "vaccine_source_check" CHECK ("source" IN ('BYT', 'CUSTOM')),
  -- Vắc-xin nguồn BYT có mã nguồn; vắc-xin phòng khám tự thêm thì không.
  CONSTRAINT "vaccine_source_shape_check" CHECK (("source" = 'BYT' AND "source_ref" IS NOT NULL) OR ("source" = 'CUSTOM' AND "source_ref" IS NULL)),
  CONSTRAINT "vaccine_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_tenant_id_id_key" ON "vaccine"("tenant_id", "id");
-- Tên không trùng (không phân biệt hoa/thường) trong công ty, chỉ tính dòng chưa xoá.
CREATE UNIQUE INDEX "vaccine_name_key" ON "vaccine"("tenant_id", lower("name")) WHERE "deleted_at" IS NULL;
-- Mỗi mã nguồn BYT chỉ một dòng/công ty — seed "tạo nếu thiếu, cập nhật nội dung" dựa vào khoá này.
CREATE UNIQUE INDEX "vaccine_source_ref_key" ON "vaccine"("tenant_id", "source_ref") WHERE "source_ref" IS NOT NULL AND "deleted_at" IS NULL;
CREATE INDEX "vaccine_tenant_active_idx" ON "vaccine"("tenant_id", "is_active") WHERE "deleted_at" IS NULL;

CREATE TABLE "vaccine_dose" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "vaccine_id" UUID NOT NULL,
  "dose_no" SMALLINT NOT NULL,
  "is_booster" BOOLEAN NOT NULL DEFAULT FALSE,
  "min_age_value" INTEGER NOT NULL,
  "min_age_unit" TEXT NOT NULL,
  "recommended_age_value" INTEGER,
  "recommended_age_unit" TEXT,
  "min_interval_value" INTEGER,
  "min_interval_unit" TEXT,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccine_dose_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccine_dose_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccine_dose_no_check" CHECK ("dose_no" BETWEEN 1 AND 20),
  -- Đơn vị tuổi cùng bộ với quy tắc liều (`dose_age_unit`): ngày / tháng / năm.
  CONSTRAINT "vaccine_dose_min_age_check" CHECK ("min_age_value" BETWEEN 0 AND 1200 AND "min_age_unit" IN ('DAY', 'MONTH', 'YEAR')),
  CONSTRAINT "vaccine_dose_recommended_age_check" CHECK (
    ("recommended_age_value" IS NULL AND "recommended_age_unit" IS NULL)
    OR ("recommended_age_value" BETWEEN 0 AND 1200 AND "recommended_age_unit" IN ('DAY', 'MONTH', 'YEAR'))
  ),
  -- Khoảng cách tối thiểu so với mũi trước: ngày / tuần / tháng; mũi 1 không có mũi trước.
  CONSTRAINT "vaccine_dose_interval_check" CHECK (
    ("min_interval_value" IS NULL AND "min_interval_unit" IS NULL)
    OR ("min_interval_value" BETWEEN 1 AND 1200 AND "min_interval_unit" IN ('DAY', 'WEEK', 'MONTH') AND "dose_no" > 1)
  ),
  CONSTRAINT "vaccine_dose_note_check" CHECK ("note" IS NULL OR char_length("note") <= 200),
  CONSTRAINT "vaccine_dose_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccine_dose_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccine_dose_tenant_id_id_key" ON "vaccine_dose"("tenant_id", "id");
-- Mỗi vắc-xin chỉ một mũi mang số thứ tự đó (lịch đang hiệu lực); bulk-replace xoá mềm lịch cũ trước nên không vướng.
CREATE UNIQUE INDEX "vaccine_dose_no_key" ON "vaccine_dose"("tenant_id", "vaccine_id", "dose_no") WHERE "deleted_at" IS NULL;

ALTER TABLE "vaccine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

ALTER TABLE "vaccine_dose" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccine_dose" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccine_dose"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
