-- Lưới liều 1/20 đơn vị liều (docs/DECISIONS.md #334): mở bước 0,1 mL cho thuốc nước.
--
-- Liều Sáng/Trưa/Chiều/Tối, liều mỗi lần "Khi cần" và liều mẫu trước đây phải là bội của 0,25 (CHECK `* 4`). 0,1 không nằm trên lưới ¼, nên nới CHECK sang bội của 0,05
-- (bội chung nhỏ nhất của 0,25 và 0,1). Cột NUMERIC(5,2) đã đủ chỗ cho 0,05, không đổi kiểu cột. Mọi dòng cũ (bội của 0,25) vẫn hợp lệ.
-- Bước liều thật của từng thuốc (¼ / 0,5 / 0,1) do máy chủ kiểm (`isDoseOnDrugGrid` ở packages/shared): CHECK ở đây chỉ là chốt chặn thô nhất.

-- ============ prescription_item ============
ALTER TABLE "prescription_item" DROP CONSTRAINT "prescription_item_dose_quarter_check";
ALTER TABLE "prescription_item" ADD CONSTRAINT "prescription_item_dose_grid_check" CHECK (
  "dose_morning" >= 0 AND "dose_noon" >= 0 AND "dose_afternoon" >= 0 AND "dose_evening" >= 0
  AND ("dose_morning" * 20) = trunc("dose_morning" * 20)
  AND ("dose_noon" * 20) = trunc("dose_noon" * 20)
  AND ("dose_afternoon" * 20) = trunc("dose_afternoon" * 20)
  AND ("dose_evening" * 20) = trunc("dose_evening" * 20)
);
ALTER TABLE "prescription_item" DROP CONSTRAINT "prescription_item_dose_mode_check";
ALTER TABLE "prescription_item" ADD CONSTRAINT "prescription_item_dose_mode_check" CHECK (
  (dose_mode = 'SCHEDULED' AND duration_days IS NOT NULL AND single_dose IS NULL)
  OR (
    dose_mode = 'AS_NEEDED' AND duration_days IS NULL
    AND dose_morning = 0 AND dose_noon = 0 AND dose_afternoon = 0 AND dose_evening = 0
    AND (single_dose IS NULL OR (single_dose >= 0 AND (single_dose * 20) = trunc(single_dose * 20)))
  )
);

-- ============ prescription_template_item ============
ALTER TABLE "prescription_template_item" DROP CONSTRAINT "prescription_template_item_dose_quarter_check";
ALTER TABLE "prescription_template_item" ADD CONSTRAINT "prescription_template_item_dose_grid_check" CHECK (
  "dose_morning" >= 0 AND "dose_noon" >= 0 AND "dose_afternoon" >= 0 AND "dose_evening" >= 0
  AND ("dose_morning" * 20) = trunc("dose_morning" * 20)
  AND ("dose_noon" * 20) = trunc("dose_noon" * 20)
  AND ("dose_afternoon" * 20) = trunc("dose_afternoon" * 20)
  AND ("dose_evening" * 20) = trunc("dose_evening" * 20)
);
ALTER TABLE "prescription_template_item" DROP CONSTRAINT "prescription_template_item_dose_mode_check";
ALTER TABLE "prescription_template_item" ADD CONSTRAINT "prescription_template_item_dose_mode_check" CHECK (
  (dose_mode = 'SCHEDULED' AND duration_days IS NOT NULL AND duration_days > 0 AND single_dose IS NULL)
  OR (
    dose_mode = 'AS_NEEDED' AND duration_days IS NULL
    AND dose_morning = 0 AND dose_noon = 0 AND dose_afternoon = 0 AND dose_evening = 0
    AND (single_dose IS NULL OR (single_dose >= 0 AND (single_dose * 20) = trunc(single_dose * 20)))
  )
);

-- ============ drug_dose_preset ============
ALTER TABLE "drug_dose_preset" DROP CONSTRAINT "drug_dose_preset_dose_check";
ALTER TABLE "drug_dose_preset" ADD CONSTRAINT "drug_dose_preset_dose_check" CHECK (
  dose_morning >= 0 AND dose_noon >= 0 AND dose_afternoon >= 0 AND dose_evening >= 0
  AND (dose_morning * 20) = ROUND(dose_morning * 20) AND (dose_noon * 20) = ROUND(dose_noon * 20)
  AND (dose_afternoon * 20) = ROUND(dose_afternoon * 20) AND (dose_evening * 20) = ROUND(dose_evening * 20)
  AND (dose_morning + dose_noon + dose_afternoon + dose_evening) > 0
);
