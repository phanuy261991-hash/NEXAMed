-- Ví tạm ứng: chuyển số dư giữa 2 ví khi gộp hồ sơ (docs/DECISIONS.md #343). Viết tay, forward-only.
--
-- `transfer_wallet_id` = ví BÊN KIA của một dòng chuyển: dòng TRANSFER_IN (ví hồ sơ giữ lại) trỏ về ví nguồn, dòng TRANSFER_OUT
-- (ví hồ sơ bị gộp) trỏ về ví đích. Chuyển giữa 2 ví KHÔNG đụng két nên dòng chuyển không có phiếu thu (`invoice_id`) hay phiếu quỹ
-- (`cash_voucher_id`) — không vào Sổ quỹ/Chốt ca/Báo cáo dòng tiền. Lịch sử ví đọc mã hồ sơ bên kia qua cột này.

ALTER TABLE "wallet_transaction" ADD COLUMN "transfer_wallet_id" UUID;

-- AddForeignKey — composite (tenant_id, transfer_wallet_id): chống trỏ chéo tenant.
ALTER TABLE "wallet_transaction" ADD CONSTRAINT "wallet_transaction_tenant_id_transfer_wallet_id_fkey" FOREIGN KEY ("tenant_id", "transfer_wallet_id") REFERENCES "patient_wallet"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Dòng chuyển (và CHỈ dòng chuyển) có ví bên kia; ví bên kia khác chính ví đó; dòng chuyển không gắn phiếu thu/phiếu quỹ.
ALTER TABLE "wallet_transaction" ADD CONSTRAINT "wallet_transaction_transfer_check" CHECK (
  ("type" IN ('TRANSFER_IN', 'TRANSFER_OUT')) = ("transfer_wallet_id" IS NOT NULL)
  AND ("transfer_wallet_id" IS NULL OR ("transfer_wallet_id" <> "wallet_id" AND "invoice_id" IS NULL AND "cash_voucher_id" IS NULL))
);
