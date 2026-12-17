-- Lịch hẹn Tiêm chủng cả ngày (docs/DECISIONS.md #341 lát lịch hẹn, ERD v2.20). Viết tay, forward-only.
-- Lịch cả ngày KHÔNG gán bác sĩ, không giờ (bác sĩ khám sàng lọc chọn lúc tiếp nhận): doctor_id cho NULL CHỈ với lịch cả ngày loại Tiêm chủng.
-- Exclusion constraint chống trùng giờ bác sĩ (appointment_doctor_slot_excl) bỏ qua dòng doctor_id NULL (NULL = NULL không đúng) — không cần sửa.
ALTER TABLE "appointment" ALTER COLUMN "doctor_id" DROP NOT NULL;
ALTER TABLE "appointment" ADD COLUMN "is_all_day" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_all_day_check" CHECK (
  ("is_all_day" = false AND "doctor_id" IS NOT NULL)
  OR ("is_all_day" = true AND "doctor_id" IS NULL AND "appointment_type_code" = 'TIEM_CHUNG')
);
-- Nguồn "Gói tiêm" chỉ dùng cho lịch cả ngày.
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_vaccine_pack_source_check" CHECK ("source" <> 'vaccine_pack' OR "is_all_day" = true);

-- Mũi trong gói → lịch hẹn tự đặt (mỗi bệnh nhân mỗi ngày một lịch, gom mọi mũi có ngày dự kiến hôm đó). Chi nhánh kế thừa qua gói.
ALTER TABLE "vaccine_pack_item" ADD COLUMN "appointment_id" UUID;
ALTER TABLE "vaccine_pack_item" ADD CONSTRAINT "vaccine_pack_item_tenant_id_appointment_id_fkey"
  FOREIGN KEY ("tenant_id", "appointment_id") REFERENCES "appointment"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "vaccine_pack_item_tenant_id_appointment_id_idx" ON "vaccine_pack_item" ("tenant_id", "appointment_id") WHERE "appointment_id" IS NOT NULL;
