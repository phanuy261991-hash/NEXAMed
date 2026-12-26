-- Kê đơn theo Thông tư 26/2025/TT-BYT, Đợt 1 (docs/product/prescription-tt26-plan.md).
--
-- 1. Dòng "Khi cần" được ghi số ngày dùng tối đa (trước đây CHECK bắt buộc NULL). Dòng cũ để NULL vẫn hợp lệ; thiếu số ngày bị chặn ở bước ký, không ở CSDL.
-- 2. `prescription`: người đưa trẻ dưới 72 tháng, xác nhận bệnh ổn định khi kê trên 30 ngày, đơn "N"/"H" điều trị cấp tính hay dài ngày. Đơn cũ để trống.
-- 3. Các cột mới bất biến sau khi ký.

-- ============ prescription_item ============
ALTER TABLE "prescription_item" DROP CONSTRAINT "prescription_item_dose_mode_check";
ALTER TABLE "prescription_item" ADD CONSTRAINT "prescription_item_dose_mode_check" CHECK (
  (dose_mode = 'SCHEDULED' AND duration_days IS NOT NULL AND single_dose IS NULL)
  OR (
    dose_mode = 'AS_NEEDED' AND (duration_days IS NULL OR duration_days > 0)
    AND dose_morning = 0 AND dose_noon = 0 AND dose_afternoon = 0 AND dose_evening = 0
    AND (single_dose IS NULL OR (single_dose >= 0 AND (single_dose * 20) = trunc(single_dose * 20)))
  )
);

-- ============ prescription_template_item ============
ALTER TABLE "prescription_template_item" DROP CONSTRAINT "prescription_template_item_dose_mode_check";
ALTER TABLE "prescription_template_item" ADD CONSTRAINT "prescription_template_item_dose_mode_check" CHECK (
  (dose_mode = 'SCHEDULED' AND duration_days IS NOT NULL AND duration_days > 0 AND single_dose IS NULL)
  OR (
    dose_mode = 'AS_NEEDED' AND (duration_days IS NULL OR duration_days > 0)
    AND dose_morning = 0 AND dose_noon = 0 AND dose_afternoon = 0 AND dose_evening = 0
    AND (single_dose IS NULL OR (single_dose >= 0 AND (single_dose * 20) = trunc(single_dose * 20)))
  )
);

-- ============ prescription ============
ALTER TABLE "prescription"
  ADD COLUMN "escort_name" TEXT,
  ADD COLUMN "escort_relation" TEXT,
  ADD COLUMN "stable_confirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "treatment_term_n" TEXT,
  ADD COLUMN "treatment_term_h" TEXT;
ALTER TABLE "prescription" ADD CONSTRAINT "prescription_treatment_term_check" CHECK (
  ("treatment_term_n" IS NULL OR "treatment_term_n" IN ('ACUTE', 'LONG_TERM'))
  AND ("treatment_term_h" IS NULL OR "treatment_term_h" IN ('ACUTE', 'LONG_TERM'))
);

CREATE OR REPLACE FUNCTION nexamed_prevent_signed_prescription_update() RETURNS trigger AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (
    NEW.encounter_id IS DISTINCT FROM OLD.encounter_id OR
    NEW.signed_at IS DISTINCT FROM OLD.signed_at OR
    NEW.signed_by IS DISTINCT FROM OLD.signed_by OR
    NEW.signature_payload IS DISTINCT FROM OLD.signature_payload OR
    NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id OR
    NEW.amendment_reason IS DISTINCT FROM OLD.amendment_reason OR
    NEW.acknowledged_warnings IS DISTINCT FROM OLD.acknowledged_warnings OR
    NEW.doctor_advice IS DISTINCT FROM OLD.doctor_advice OR
    NEW.escort_name IS DISTINCT FROM OLD.escort_name OR
    NEW.escort_relation IS DISTINCT FROM OLD.escort_relation OR
    NEW.stable_confirmed IS DISTINCT FROM OLD.stable_confirmed OR
    NEW.treatment_term_n IS DISTINCT FROM OLD.treatment_term_n OR
    NEW.treatment_term_h IS DISTINCT FROM OLD.treatment_term_h
  ) THEN
    RAISE EXCEPTION 'prescription % đã ký lúc %, không thể sửa nội dung đã ký — dùng luồng đính chính (supersedes_id)', OLD.id, OLD.signed_at
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
