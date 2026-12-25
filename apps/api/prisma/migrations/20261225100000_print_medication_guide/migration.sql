-- "Phiếu hướng dẫn dùng thuốc" ở Quản lý mẫu in (docs/DECISIONS.md #351).
-- ALTER TYPE ... ADD VALUE không dùng được giá trị mới trong cùng transaction — migration này chưa có dòng nào dùng giá trị mới.
ALTER TYPE "PrintDocumentType" ADD VALUE 'MEDICATION_GUIDE';
