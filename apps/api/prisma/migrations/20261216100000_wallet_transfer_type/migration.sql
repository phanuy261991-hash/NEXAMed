-- Ví tạm ứng: chuyển số dư giữa 2 ví khi gộp hồ sơ (docs/DECISIONS.md #343). Viết tay, forward-only.
-- Migration RIÊNG chỉ thêm giá trị enum: Postgres không cho dùng giá trị enum vừa thêm trong cùng transaction
-- (cùng lý do tách `drug_item_type` VACCINE ở 20261212150000). Cột + ràng buộc ở migration kế tiếp.
ALTER TYPE "wallet_transaction_type" ADD VALUE IF NOT EXISTS 'TRANSFER_IN';
ALTER TYPE "wallet_transaction_type" ADD VALUE IF NOT EXISTS 'TRANSFER_OUT';
