-- Lịch hẹn Tiêm chủng (docs/DECISIONS.md #341 lát lịch hẹn): nguồn "Gói tiêm" cho lịch tự đặt từ gói. Viết tay, forward-only.
-- Migration RIÊNG chỉ thêm giá trị enum (Postgres không cho dùng giá trị enum vừa thêm trong cùng transaction); cột + ràng buộc ở migration kế tiếp.
ALTER TYPE "appointment_source" ADD VALUE IF NOT EXISTS 'vaccine_pack';
