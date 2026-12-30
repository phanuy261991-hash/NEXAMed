-- Gói Sản phụ khoa S7 (docs/DECISIONS.md #368): loại dịch vụ Thủ thuật và hai mẫu in. Tách riêng vì giá trị enum mới không dùng được trong cùng transaction.
ALTER TYPE "technical_service_kind" ADD VALUE 'PROCEDURE';
ALTER TYPE "PrintDocumentType" ADD VALUE 'PROCEDURE_CONSENT';
ALTER TYPE "PrintDocumentType" ADD VALUE 'PROCEDURE_RECORD';
