-- Gói Sản phụ khoa S3 (docs/DECISIONS.md #362), phần 4: chỉ số xét nghiệm nào là HIV, giang mai, viêm gan B, đường huyết của sổ khám thai.
-- HIV và giang mai là thông tin hạn chế: nơi đọc kết quả dựa vào cột này để che. Forward-only.
ALTER TABLE "lab_indicator"
  ADD COLUMN "antenatal_use" TEXT,
  ADD CONSTRAINT "lab_indicator_antenatal_use_check" CHECK ("antenatal_use" IN ('HIV', 'SYPHILIS', 'HBSAG', 'GLUCOSE'));
