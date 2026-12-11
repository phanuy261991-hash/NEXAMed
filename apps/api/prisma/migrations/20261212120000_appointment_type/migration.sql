-- "Loại lịch hẹn" (gói Nhi N-HT, docs/DECISIONS.md #339): danh mục quản lý được gắn vào lịch hẹn, áp dụng mọi công ty.
-- 1) Category mới `APPOINTMENT_TYPE`. Postgres KHÔNG cho dùng giá trị enum mới trong CÙNG transaction với `ADD VALUE`, nên 5 dòng mặc định
--    (KHAM_BENH/TAI_KHAM/DINH_DUONG/TIEM_CHUNG/KHAC) được nạp bằng seed ứng dụng (`seedSystemReferenceDataForTenant`) chứ không INSERT ở đây.
-- 2) `appointment.appointment_type_code`: lưu MÃ danh mục (không FK cứng — đúng khuôn `payment.method`/`patient_birth_history.delivery_method`);
--    NULL = lịch cũ/không chọn, hiển thị như "Khám bệnh". Máy chủ kiểm mã có trong danh mục và đang hoạt động lúc đặt lịch.
-- Viết tay, forward-only.

ALTER TYPE "reference_catalog_category" ADD VALUE 'APPOINTMENT_TYPE';

ALTER TABLE "appointment" ADD COLUMN "appointment_type_code" TEXT;
