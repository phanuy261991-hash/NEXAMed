-- Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b): loại phiếu xuất kho "Xuất tiêm chủng" + lý do thẻ kho tương ứng. Viết tay, forward-only.
-- Migration RIÊNG chỉ thêm giá trị enum (Postgres không cho dùng giá trị enum vừa thêm trong cùng transaction); ràng buộc dùng nó ở migration kế tiếp.
ALTER TYPE "stock_issue_type" ADD VALUE IF NOT EXISTS 'VACCINATION';
ALTER TYPE "stock_ledger_reason" ADD VALUE IF NOT EXISTS 'ISSUE_VACCINATION';
