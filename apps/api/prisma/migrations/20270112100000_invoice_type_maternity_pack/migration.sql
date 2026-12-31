-- Gói thai sản trả trước (gói Sản phụ khoa S8, docs/DECISIONS.md #369): loại hoá đơn "Gói thai sản", gắn bệnh nhân + chi nhánh bán, không có lượt khám.
-- Tách file vì ALTER TYPE ... ADD VALUE không dùng được giá trị mới trong cùng transaction.
ALTER TYPE "invoice_type" ADD VALUE IF NOT EXISTS 'MATERNITY_PACK';
