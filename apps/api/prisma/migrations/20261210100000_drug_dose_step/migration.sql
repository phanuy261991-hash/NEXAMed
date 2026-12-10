-- Bước liều của thuốc (docs/DECISIONS.md #334): nấc nhỏ nhất ở các ô liều trên đơn — ¼ (mặc định, như mọi thuốc cũ), 0,5 hoặc 0,1 (thuốc nước tính theo mL).
-- Lưu ×1000 (250 / 500 / 100), số nguyên như hàm lượng. Bước 0,1 cần lưới liều của dòng đơn mịn hơn ¼ — xem migration dòng đơn đi kèm.
ALTER TABLE "drug" ADD COLUMN "dose_step_milli" INTEGER NOT NULL DEFAULT 250;
ALTER TABLE "drug" ADD CONSTRAINT "drug_dose_step_check" CHECK ("dose_step_milli" IN (100, 250, 500));
