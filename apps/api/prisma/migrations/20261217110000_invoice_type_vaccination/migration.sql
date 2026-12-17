-- Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a): loại hoá đơn "Tiêm chủng" cho tiền mũi tiêm lẻ khi hoá đơn khám của lượt đã thu. Viết tay, forward-only.
-- Migration RIÊNG chỉ thêm giá trị enum (Postgres không cho dùng giá trị enum vừa thêm trong cùng transaction); bảng + nguồn dòng hoá đơn ở migration kế tiếp.
ALTER TYPE "invoice_type" ADD VALUE IF NOT EXISTS 'VACCINATION';
