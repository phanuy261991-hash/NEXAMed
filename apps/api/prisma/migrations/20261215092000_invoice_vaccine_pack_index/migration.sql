-- #341 lát 3b — danh sách Thu ngân theo ngày đọc hoá đơn "Gói tiêm" theo chi nhánh + trạng thái + ngày chốt (không qua lượt khám):
-- index riêng phần nhỏ để khỏi quét mọi hoá đơn của chi nhánh. Migration riêng vì dùng giá trị enum 'VACCINE_PACK' vừa thêm ở 20261215090000.
CREATE INDEX "invoice_vaccine_pack_branch_idx"
  ON "invoice" ("tenant_id", "branch_id", "status", "created_at")
  WHERE "invoice_type" = 'VACCINE_PACK' AND "deleted_at" IS NULL;
