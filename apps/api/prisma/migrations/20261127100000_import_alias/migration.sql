-- Nhập Excel: bước "Ghép tên" có nhớ (docs/DECISIONS.md #306 giai đoạn 3). Tên trong file chưa khớp danh mục thì người dùng chọn một mục có sẵn; lựa chọn được nhớ
-- để lần nhập sau tự ghép. Chung cả CÔNG TY (danh mục dùng chung không theo chi nhánh), không gắn branch_id.
-- `domain` cho phép các chỗ nhập sau (mặt hàng, ca, nhân viên) dùng lại bảng; hiện chỉ có 'catalog' (alias_key = '<danh mục>|<tên chuẩn hoá>', target_ref = mã mục danh mục).

CREATE TABLE "import_alias" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "domain" TEXT NOT NULL,
  "alias_key" TEXT NOT NULL,
  "alias_label" TEXT NOT NULL,
  "target_ref" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "import_alias_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "import_alias_version_check" CHECK ("version" >= 1),
  CONSTRAINT "import_alias_domain_check" CHECK (char_length("domain") BETWEEN 1 AND 40),
  CONSTRAINT "import_alias_key_check" CHECK (char_length("alias_key") BETWEEN 1 AND 400),
  CONSTRAINT "import_alias_label_check" CHECK (char_length("alias_label") BETWEEN 1 AND 400),
  CONSTRAINT "import_alias_target_check" CHECK (char_length("target_ref") BETWEEN 1 AND 100),
  CONSTRAINT "import_alias_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "import_alias_tenant_id_id_key" ON "import_alias"("tenant_id", "id");
-- Một tên chỉ ghép với MỘT mục trong cùng chỗ nhập (đổi lựa chọn = cập nhật dòng này, không thêm dòng).
CREATE UNIQUE INDEX "import_alias_key" ON "import_alias"("tenant_id", "domain", "alias_key") WHERE "deleted_at" IS NULL;

ALTER TABLE "import_alias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_alias" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "import_alias"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
