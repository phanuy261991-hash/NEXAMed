-- #341 lát 4a (chủ dự án đổi 17/12/2026): ký chỉ định tiêm tách khỏi Hoàn tất khám; phiếu đã ký bất biến, thêm mũi = phiếu bổ sung mới.
-- Một lượt khám có thể NHIỀU phiếu, nhưng tối đa MỘT phiếu nháp.
DROP INDEX IF EXISTS "vaccination_order_encounter_key";
CREATE UNIQUE INDEX "vaccination_order_encounter_draft_key" ON "vaccination_order"("tenant_id", "encounter_id") WHERE "status" = 'DRAFT' AND "deleted_at" IS NULL;
CREATE INDEX "vaccination_order_tenant_id_encounter_id_idx" ON "vaccination_order"("tenant_id", "encounter_id");
