-- N-HT (docs/DECISIONS.md #339): khoảng tham chiếu xét nghiệm theo NGÀY / THÁNG / NĂM tuổi.
-- Hai cột giá trị `age_from_years`/`age_to_years` GIỮ NGUYÊN TÊN (tên cũ, không đổi để không vỡ ảnh chụp tham chiếu đã lưu trong kết quả); từ nay giá trị đọc theo đơn vị đi kèm,
-- dòng cũ mặc định 'YEAR' nên giữ đúng nghĩa. Forward-only.

ALTER TABLE "lab_indicator_reference"
  ADD COLUMN "age_from_unit" TEXT NOT NULL DEFAULT 'YEAR',
  ADD COLUMN "age_to_unit" TEXT NOT NULL DEFAULT 'YEAR';

-- 150 tuổi = 54.787 ngày: SMALLINT (tối đa 32.767) không đủ cho đơn vị ngày.
ALTER TABLE "lab_indicator_reference"
  ALTER COLUMN "age_from_years" TYPE INTEGER,
  ALTER COLUMN "age_to_years" TYPE INTEGER;

-- Ràng buộc cũ so thẳng hai giá trị (chỉ đúng khi cùng đơn vị năm): thay bằng kiểm không âm + đơn vị hợp lệ; thứ tự "đến ≥ từ" quy về ngày được kiểm ở tầng ứng dụng.
ALTER TABLE "lab_indicator_reference" DROP CONSTRAINT "lab_indicator_reference_age_check";
ALTER TABLE "lab_indicator_reference" ADD CONSTRAINT "lab_indicator_reference_age_check" CHECK (age_from_years >= 0 AND (age_to_years IS NULL OR age_to_years >= 0));
ALTER TABLE "lab_indicator_reference" ADD CONSTRAINT "lab_indicator_reference_age_unit_check" CHECK (age_from_unit IN ('DAY', 'MONTH', 'YEAR') AND age_to_unit IN ('DAY', 'MONTH', 'YEAR'));
