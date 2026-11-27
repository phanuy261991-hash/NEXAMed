-- "Mã hồ sơ cũ" của bệnh nhân (docs/DECISIONS.md #308, Nhập Excel Bệnh nhân): mã trong sổ/phần mềm cũ của phòng khám, lưu để tra cứu và đối chiếu sau khi chuyển dữ liệu sang.
-- `patient_code` vẫn do hệ thống cấp (bộ đếm theo công ty) — cột này KHÔNG thay thế và KHÔNG bắt buộc duy nhất: hai lần nhập có thể gặp cùng mã cũ, hệ thống chỉ cảnh báo nghi trùng.
-- Bệnh nhân dùng chung cả công ty (không theo chi nhánh) nên không có branch_id; RLS của bảng `patient` đã áp sẵn cho cột mới.

ALTER TABLE "patient" ADD COLUMN "legacy_code" TEXT;
ALTER TABLE "patient" ADD CONSTRAINT "patient_legacy_code_check" CHECK ("legacy_code" IS NULL OR char_length("legacy_code") BETWEEN 1 AND 50);
CREATE INDEX "patient_tenant_id_legacy_code_idx" ON "patient"("tenant_id", "legacy_code");
