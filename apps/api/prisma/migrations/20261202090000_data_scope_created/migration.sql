-- Phạm vi dữ liệu mới `created` (docs/DECISIONS.md #323): chỉ xem chi tiết lịch hẹn do chính mình tạo.
-- Chỉ thêm giá trị enum; không đổi dữ liệu hiện có, không dùng giá trị mới trong cùng migration.
ALTER TYPE "data_scope" ADD VALUE IF NOT EXISTS 'created';
