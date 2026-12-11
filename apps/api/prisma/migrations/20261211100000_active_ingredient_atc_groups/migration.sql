-- Kho dữ liệu hoạt chất + Nhóm dị ứng chéo (docs/DECISIONS.md #338, chủ dự án duyệt 11/12/2026). Viết tay, forward-only.
-- 1) Category mới `CROSS_ALLERGY_GROUP`. Postgres KHÔNG cho dùng giá trị enum mới trong CÙNG transaction với `ADD VALUE`, nên các nhóm
--    mặc định được nạp bằng seed ứng dụng (`seedTenantDefaultCatalogs`, chạy qua `db:seed`) chứ không INSERT ở đây.
-- 2) 3 cột trên `reference_catalog`, chỉ có ý nghĩa với ACTIVE_INGREDIENT / CROSS_ALLERGY_GROUP (cùng khuôn price/unit/cap_color):
--    atc_code (KHÔNG bắt buộc, CHECK 7 ký tự khi có), cross_allergy_group_code (mã nhóm, text không FK), alt_names (tên gọi khác).

ALTER TYPE "reference_catalog_category" ADD VALUE 'CROSS_ALLERGY_GROUP';

ALTER TABLE "reference_catalog"
  ADD COLUMN "atc_code" TEXT,
  ADD COLUMN "cross_allergy_group_code" TEXT,
  ADD COLUMN "alt_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "reference_catalog"
  ADD CONSTRAINT "reference_catalog_atc_code_chk" CHECK ("atc_code" IS NULL OR "atc_code" ~ '^[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$');
