-- Kê đơn theo Thông tư 26/2025/TT-BYT, Đợt 2 (docs/product/prescription-tt26-plan.md).
--
-- 1. Dòng đơn: thứ tự in, đường dùng (mã + tên chụp lúc lưu), thời điểm dùng, tên thuốc chụp lúc ký.
-- 2. Dòng đơn mẫu: cùng ba cột nhập để áp đơn mẫu không phải chọn lại.
-- Dòng cũ để trống; đơn đã ký không bị sửa. Thiếu đường dùng hoặc thời điểm dùng bị chặn ở bước ký, không ở CSDL.

ALTER TABLE "prescription_item"
  ADD COLUMN "sort_order" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "print_name" TEXT,
  ADD COLUMN "route_code" TEXT,
  ADD COLUMN "route_name" TEXT,
  ADD COLUMN "usage_timing" TEXT;
ALTER TABLE "prescription_item" ADD CONSTRAINT "prescription_item_usage_timing_check"
  CHECK ("usage_timing" IS NULL OR "usage_timing" IN ('BEFORE_MEAL', 'WITH_MEAL', 'AFTER_MEAL', 'BEFORE_SLEEP', 'ANY_TIME'));

ALTER TABLE "prescription_template_item"
  ADD COLUMN "sort_order" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "route_code" TEXT,
  ADD COLUMN "usage_timing" TEXT;
ALTER TABLE "prescription_template_item" ADD CONSTRAINT "prescription_template_item_usage_timing_check"
  CHECK ("usage_timing" IS NULL OR "usage_timing" IN ('BEFORE_MEAL', 'WITH_MEAL', 'AFTER_MEAL', 'BEFORE_SLEEP', 'ANY_TIME'));
