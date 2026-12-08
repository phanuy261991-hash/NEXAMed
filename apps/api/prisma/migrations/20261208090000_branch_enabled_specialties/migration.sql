-- Loại phòng khám theo từng chi nhánh (docs/DECISIONS.md #329, gói Nhi khoa GĐ N0).
-- Mọi chi nhánh hiện có mặc định là Đa khoa nên khách đang chạy không đổi gì. Danh sách ≥ 1 phần tử; mã hợp lệ do máy chủ kiểm (Zod), CSDL chỉ chặn danh sách rỗng.
ALTER TABLE "branch" ADD COLUMN "enabled_specialties" TEXT[] NOT NULL DEFAULT ARRAY['general']::TEXT[];
ALTER TABLE "branch" ADD CONSTRAINT "branch_enabled_specialties_not_empty" CHECK (cardinality("enabled_specialties") >= 1);
