-- Gói Sản phụ khoa S4 (docs/DECISIONS.md #363): số đo siêu âm lưu ngay trên bản kết quả, xác nhận ảnh và tệp không ghi giới tính thai, mẫu kết quả có ô số. Forward-only.

ALTER TABLE "paraclinical_result"
  ADD COLUMN "measurement_kind" TEXT,
  ADD COLUMN "measurements" JSONB,
  ADD COLUMN "no_fetal_sex_confirmed_at" TIMESTAMPTZ(6),
  ADD COLUMN "no_fetal_sex_confirmed_by" UUID,
  ADD CONSTRAINT "paraclinical_result_measurement_kind_check" CHECK ("measurement_kind" IN ('EARLY_PREGNANCY', 'NUCHAL', 'MORPHOLOGY', 'FETAL_GROWTH', 'GYNECOLOGY', 'FOLLICLE')),
  ADD CONSTRAINT "paraclinical_result_measurements_check" CHECK (("measurement_kind" IS NULL) = ("measurements" IS NULL) AND ("measurements" IS NULL OR jsonb_typeof("measurements") = 'object')),
  ADD CONSTRAINT "paraclinical_result_no_fetal_sex_check" CHECK (("no_fetal_sex_confirmed_at" IS NULL) = ("no_fetal_sex_confirmed_by" IS NULL));

-- Bản đã ký: khoá thêm số đo và lời xác nhận, phần còn lại giữ nguyên như 20261008090100.
CREATE OR REPLACE FUNCTION nexamed_prevent_signed_paraclinical_result_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.clinical_order_item_id IS DISTINCT FROM OLD.clinical_order_item_id OR
    NEW.description_text IS DISTINCT FROM OLD.description_text OR
    NEW.conclusion_text IS DISTINCT FROM OLD.conclusion_text OR
    NEW.measurement_kind IS DISTINCT FROM OLD.measurement_kind OR
    NEW.measurements IS DISTINCT FROM OLD.measurements OR
    NEW.no_fetal_sex_confirmed_at IS DISTINCT FROM OLD.no_fetal_sex_confirmed_at OR
    NEW.no_fetal_sex_confirmed_by IS DISTINCT FROM OLD.no_fetal_sex_confirmed_by OR
    NEW.performed_by IS DISTINCT FROM OLD.performed_by OR
    NEW.resulted_at IS DISTINCT FROM OLD.resulted_at OR
    NEW.approver_id IS DISTINCT FROM OLD.approver_id OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.signature_payload IS DISTINCT FROM OLD.signature_payload OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason
  ) THEN
    RAISE EXCEPTION 'paraclinical_result % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Mẫu có ô số được nạp sẵn trước khi phòng khám chọn dịch vụ, nên dịch vụ có thể trống; mẫu chỉ có chữ thì vẫn bắt buộc.
ALTER TABLE "result_template"
  ALTER COLUMN "technical_service_id" DROP NOT NULL,
  ADD COLUMN "measure_kind" TEXT,
  ADD CONSTRAINT "result_template_measure_kind_check" CHECK ("measure_kind" IN ('EARLY_PREGNANCY', 'NUCHAL', 'MORPHOLOGY', 'FETAL_GROWTH', 'GYNECOLOGY', 'FOLLICLE')),
  ADD CONSTRAINT "result_template_service_check" CHECK ("technical_service_id" IS NOT NULL OR ("measure_kind" IS NOT NULL AND NOT "is_default"));
