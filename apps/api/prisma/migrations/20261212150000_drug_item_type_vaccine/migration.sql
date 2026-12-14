-- Loại mặt hàng kho thứ 3 "Vắc-xin" (docs/DECISIONS.md #341, N4 Tiêm chủng lát 2b), bên cạnh Thuốc (MEDICINE) và Vật tư (SUPPLY).
-- Tách thành migration RIÊNG: Postgres không dùng được giá trị enum mới trong cùng transaction với lệnh ADD VALUE, nên bảng nối vắc-xin ↔ mặt hàng ở migration kế tiếp.
-- Bảng giá xếp vắc-xin chung nhóm "Thuốc" (itemKind DRUG), nên KHÔNG đổi ràng buộc nào của bảng giá. Viết tay, forward-only.

ALTER TYPE "drug_item_type" ADD VALUE IF NOT EXISTS 'VACCINE';
