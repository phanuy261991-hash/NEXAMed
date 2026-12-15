-- #341 lát 3b — hoá đơn loại "Gói tiêm" (gắn bệnh nhân, không lượt khám). Tách file riêng khỏi migration dùng giá trị này vì
-- ALTER TYPE ... ADD VALUE không dùng được giá trị mới trong cùng transaction (cùng lý do 20261007110000_clinical_order_invoice_type).
ALTER TYPE "invoice_type" ADD VALUE 'VACCINE_PACK';
