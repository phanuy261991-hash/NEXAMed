-- "Cách sinh" của Tiền sử sinh thành danh mục quản lý được (docs/DECISIONS.md #331, chủ dự án yêu cầu 09/12/2026): có sẵn các loại, phòng khám thêm/sửa/ẩn được.
-- 1) Category mới `BIRTH_DELIVERY_METHOD`. Postgres KHÔNG cho dùng giá trị enum mới trong CÙNG transaction với `ADD VALUE`, nên 3 dòng mặc định (NORMAL/CESAREAN/ASSISTED)
--    được nạp bằng seed ứng dụng (`seedSystemReferenceDataForTenant`, chạy qua `db:seed` và lúc tạo công ty) chứ không INSERT ở đây.
-- 2) Bỏ CHECK danh sách cố định ở `patient_birth_history.delivery_method`: cột giờ lưu MÃ danh mục (không FK cứng — đúng khuôn `payment.method`), máy chủ kiểm mã có trong danh mục.
-- Viết tay, forward-only.

ALTER TYPE "reference_catalog_category" ADD VALUE 'BIRTH_DELIVERY_METHOD';

ALTER TABLE "patient_birth_history" DROP CONSTRAINT "patient_birth_history_delivery_method_check";
