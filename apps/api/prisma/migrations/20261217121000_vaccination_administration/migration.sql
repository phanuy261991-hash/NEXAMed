-- Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b, mockup B/C/2, ERD v2.22). Viết tay, forward-only.
-- Câu 1 chi nhánh: phòng tiêm/bàn/phiên trực THEO CHI NHÁNH; sổ tiêm (`vaccination_record`) THEO BỆNH NHÂN (chung công ty), ghi kèm chi nhánh nơi tiêm;
-- phiếu xuất "Xuất tiêm chủng" theo kho của chi nhánh.

-- ============ room: loại phòng ============
ALTER TABLE "room" ADD COLUMN "room_kind" TEXT NOT NULL DEFAULT 'EXAM';
ALTER TABLE "room" ADD CONSTRAINT "room_kind_check" CHECK ("room_kind" IN ('EXAM', 'VACCINATION'));

-- Đích FK 3 cột cho phiên trực: bàn phải thuộc đúng phòng đã chọn.
CREATE UNIQUE INDEX "exam_station_tenant_id_id_key" ON "exam_station"("tenant_id", "id");
CREATE UNIQUE INDEX "exam_station_tenant_id_room_id_id_key" ON "exam_station"("tenant_id", "room_id", "id");

-- ============ vaccination_station_session: điều dưỡng trực bàn tiêm trong ngày (mockup B) ============
-- Một bàn một người mỗi ngày; một người một bàn mỗi ngày. "Đổi phòng" = xoá mềm phiên cũ rồi tạo phiên mới.
CREATE TABLE "vaccination_station_session" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "room_id" UUID NOT NULL,
  "station_id" UUID NOT NULL,
  "work_date" DATE NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_station_session_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_station_session_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_station_session_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_station_session_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_station_session_user_fkey" FOREIGN KEY ("tenant_id", "user_id") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_station_session_room_fkey" FOREIGN KEY ("tenant_id", "room_id") REFERENCES "room"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_station_session_station_fkey" FOREIGN KEY ("tenant_id", "room_id", "station_id") REFERENCES "exam_station"("tenant_id", "room_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_station_session_tenant_id_id_key" ON "vaccination_station_session"("tenant_id", "id");
CREATE UNIQUE INDEX "vaccination_station_session_station_day_key" ON "vaccination_station_session"("tenant_id", "station_id", "work_date") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "vaccination_station_session_user_day_key" ON "vaccination_station_session"("tenant_id", "user_id", "work_date") WHERE "deleted_at" IS NULL;
CREATE INDEX "vaccination_station_session_tenant_id_branch_id_work_date_idx" ON "vaccination_station_session"("tenant_id", "branch_id", "work_date");

ALTER TABLE "vaccination_station_session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_station_session" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_station_session"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- ============ vaccination_order_item: nhận ca + kết quả tiêm ============
-- ORDERED → ADMINISTERED (đã tiêm, có dòng sổ tiêm) | NOT_GIVEN (không tiêm được, có lý do) | CANCELLED (bác sĩ huỷ chỉ định).
ALTER TABLE "vaccination_order_item" ADD COLUMN "claimed_session_id" UUID;
ALTER TABLE "vaccination_order_item" ADD COLUMN "claimed_at" TIMESTAMPTZ(6);
ALTER TABLE "vaccination_order_item" ADD COLUMN "not_given_reason" TEXT;
ALTER TABLE "vaccination_order_item" ADD COLUMN "not_given_note" TEXT;
ALTER TABLE "vaccination_order_item" ADD COLUMN "not_given_at" TIMESTAMPTZ(6);
ALTER TABLE "vaccination_order_item" ADD COLUMN "not_given_by" UUID;
ALTER TABLE "vaccination_order_item"
  ADD CONSTRAINT "vaccination_order_item_claimed_session_fkey" FOREIGN KEY ("tenant_id", "claimed_session_id") REFERENCES "vaccination_station_session"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vaccination_order_item" DROP CONSTRAINT "vaccination_order_item_status_check";
ALTER TABLE "vaccination_order_item" ADD CONSTRAINT "vaccination_order_item_status_check" CHECK ("status" IN ('ORDERED', 'CANCELLED', 'ADMINISTERED', 'NOT_GIVEN'));
ALTER TABLE "vaccination_order_item" DROP CONSTRAINT "vaccination_order_item_cancel_check";
ALTER TABLE "vaccination_order_item" ADD CONSTRAINT "vaccination_order_item_cancel_check" CHECK (
  ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL AND char_length(btrim("cancel_reason")) BETWEEN 1 AND 500)
  OR ("status" <> 'CANCELLED' AND "cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_reason" IS NULL)
);
ALTER TABLE "vaccination_order_item" ADD CONSTRAINT "vaccination_order_item_not_given_check" CHECK (
  ("status" = 'NOT_GIVEN' AND "not_given_at" IS NOT NULL AND "not_given_by" IS NOT NULL AND "not_given_reason" IN ('FEVER', 'REFUSED', 'POSTPONED', 'OTHER')
    AND ("not_given_reason" <> 'OTHER' OR char_length(btrim("not_given_note")) BETWEEN 1 AND 500)
    AND ("not_given_note" IS NULL OR char_length("not_given_note") <= 500))
  OR ("status" <> 'NOT_GIVEN' AND "not_given_at" IS NULL AND "not_given_by" IS NULL AND "not_given_reason" IS NULL AND "not_given_note" IS NULL)
);
ALTER TABLE "vaccination_order_item" ADD CONSTRAINT "vaccination_order_item_claim_check" CHECK (("claimed_session_id" IS NULL) = ("claimed_at" IS NULL));

-- Mũi của gói đã chỉ định HOẶC đã tiêm thì không chỉ định lại; không tiêm được / huỷ thì mũi về gói.
DROP INDEX "vaccination_order_item_pack_item_key";
CREATE UNIQUE INDEX "vaccination_order_item_pack_item_key" ON "vaccination_order_item"("tenant_id", "pack_item_id")
  WHERE "pack_item_id" IS NOT NULL AND "status" IN ('ORDERED', 'ADMINISTERED') AND "deleted_at" IS NULL;

-- ============ vaccination_record: sổ tiêm (mũi đã tiêm) ============
-- CLINIC = tiêm tại phòng khám (đủ chỉ định, lô, phiếu xuất kho, người tiêm, chữ ký logic). EXTERNAL (lát 4c) = mũi tiêm nơi khác, không lô, không tiền.
-- Đã ký thì bất biến; đính chính = bản mới trỏ `supersedes_id` + `amendment_reason`, bản gốc xoá mềm.
CREATE TABLE "vaccination_record" (
  "id" UUID NOT NULL DEFAULT uuidv7(),
  "tenant_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "source" TEXT NOT NULL,
  "branch_id" UUID,
  "encounter_id" UUID,
  "order_item_id" UUID,
  "vaccine_id" UUID NOT NULL,
  "drug_id" UUID,
  "dose_no" SMALLINT NOT NULL,
  "kind" TEXT,
  "warehouse_id" UUID,
  "batch_id" UUID,
  "batch_no" TEXT,
  "expiry_date" DATE,
  "stock_issue_id" UUID,
  "lot_change_reason" TEXT,
  "administered_at" TIMESTAMPTZ(6) NOT NULL,
  "site_code" TEXT,
  "site_note" TEXT,
  "administered_by" UUID,
  "room_id" UUID,
  "station_id" UUID,
  "signed_at" TIMESTAMPTZ(6),
  "signed_by" UUID,
  "supersedes_id" UUID,
  "amendment_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  "deleted_reason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "vaccination_record_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vaccination_record_version_check" CHECK ("version" >= 1),
  CONSTRAINT "vaccination_record_dose_check" CHECK ("dose_no" >= 1),
  CONSTRAINT "vaccination_record_source_check" CHECK ("source" IN ('CLINIC', 'EXTERNAL')),
  CONSTRAINT "vaccination_record_kind_check" CHECK ("kind" IS NULL OR "kind" IN ('PACK', 'SINGLE')),
  CONSTRAINT "vaccination_record_site_check" CHECK ("site_code" IS NULL OR "site_code" IN ('THIGH_LEFT', 'THIGH_RIGHT', 'ARM_LEFT', 'ARM_RIGHT', 'BUTTOCK_LEFT', 'BUTTOCK_RIGHT', 'ORAL', 'NASAL', 'OTHER')),
  CONSTRAINT "vaccination_record_site_note_check" CHECK (
    ("site_code" IS DISTINCT FROM 'OTHER' OR char_length(btrim("site_note")) BETWEEN 1 AND 200) AND ("site_note" IS NULL OR char_length("site_note") <= 200)
  ),
  CONSTRAINT "vaccination_record_lot_reason_check" CHECK ("lot_change_reason" IS NULL OR char_length(btrim("lot_change_reason")) BETWEEN 1 AND 500),
  CONSTRAINT "vaccination_record_amendment_check" CHECK (("supersedes_id" IS NULL) = ("amendment_reason" IS NULL)),
  CONSTRAINT "vaccination_record_clinic_check" CHECK (
    "source" <> 'CLINIC' OR (
      "branch_id" IS NOT NULL AND "encounter_id" IS NOT NULL AND "order_item_id" IS NOT NULL AND "drug_id" IS NOT NULL AND "kind" IS NOT NULL
      AND "warehouse_id" IS NOT NULL AND "batch_id" IS NOT NULL AND "batch_no" IS NOT NULL AND "stock_issue_id" IS NOT NULL
      AND "administered_by" IS NOT NULL AND "site_code" IS NOT NULL AND "signed_at" IS NOT NULL AND "signed_by" IS NOT NULL
    )
  ),
  CONSTRAINT "vaccination_record_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_patient_fkey" FOREIGN KEY ("tenant_id", "patient_id") REFERENCES "patient"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_branch_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_encounter_fkey" FOREIGN KEY ("tenant_id", "encounter_id", "branch_id", "patient_id")
    REFERENCES "encounter"("tenant_id", "id", "branch_id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_order_item_fkey" FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "vaccination_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_vaccine_fkey" FOREIGN KEY ("tenant_id", "vaccine_id") REFERENCES "vaccine"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_drug_fkey" FOREIGN KEY ("tenant_id", "drug_id") REFERENCES "drug"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_warehouse_fkey" FOREIGN KEY ("tenant_id", "warehouse_id") REFERENCES "warehouse"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_batch_fkey" FOREIGN KEY ("tenant_id", "batch_id") REFERENCES "inventory_batch"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_stock_issue_fkey" FOREIGN KEY ("tenant_id", "stock_issue_id") REFERENCES "stock_issue"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_administered_by_fkey" FOREIGN KEY ("tenant_id", "administered_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_signed_by_fkey" FOREIGN KEY ("tenant_id", "signed_by") REFERENCES "user_account"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_room_fkey" FOREIGN KEY ("tenant_id", "room_id") REFERENCES "room"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vaccination_record_station_fkey" FOREIGN KEY ("tenant_id", "station_id") REFERENCES "exam_station"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vaccination_record_tenant_id_id_key" ON "vaccination_record"("tenant_id", "id");
ALTER TABLE "vaccination_record"
  ADD CONSTRAINT "vaccination_record_supersedes_fkey" FOREIGN KEY ("tenant_id", "supersedes_id") REFERENCES "vaccination_record"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Một dòng chỉ định chỉ một bản ghi mũi tiêm còn hiệu lực.
CREATE UNIQUE INDEX "vaccination_record_order_item_key" ON "vaccination_record"("tenant_id", "order_item_id") WHERE "order_item_id" IS NOT NULL AND "deleted_at" IS NULL;
CREATE INDEX "vaccination_record_tenant_id_patient_id_idx" ON "vaccination_record"("tenant_id", "patient_id");
CREATE INDEX "vaccination_record_tenant_id_branch_id_administered_at_idx" ON "vaccination_record"("tenant_id", "branch_id", "administered_at");

ALTER TABLE "vaccination_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaccination_record" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "vaccination_record"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- ============ stock_issue: phiếu "Xuất tiêm chủng" ============
-- Bắt buộc lượt khám + người tiêm + đúng một dòng chỉ định tiêm; không thu tiền (tiền đã thu theo chỉ định).
ALTER TABLE "stock_issue" ADD COLUMN "vaccination_order_item_id" UUID;
ALTER TABLE "stock_issue"
  ADD CONSTRAINT "stock_issue_vaccination_order_item_fkey" FOREIGN KEY ("tenant_id", "vaccination_order_item_id") REFERENCES "vaccination_order_item"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_issue" DROP CONSTRAINT "stock_issue_service_consumption_chk";
ALTER TABLE "stock_issue" ADD CONSTRAINT "stock_issue_service_consumption_chk" CHECK (
  (
    "issue_type" = 'SERVICE_CONSUMPTION'
    AND "encounter_id" IS NOT NULL
    AND "performed_by" IS NOT NULL
    AND (("clinical_order_item_id" IS NOT NULL)::int + ("encounter_service_item_id" IS NOT NULL)::int) = 1
    AND "vaccination_order_item_id" IS NULL
  )
  OR (
    "issue_type" = 'VACCINATION'
    AND "encounter_id" IS NOT NULL
    AND "performed_by" IS NOT NULL
    AND "vaccination_order_item_id" IS NOT NULL
    AND "clinical_order_item_id" IS NULL
    AND "encounter_service_item_id" IS NULL
  )
  OR (
    "issue_type" NOT IN ('SERVICE_CONSUMPTION', 'VACCINATION')
    AND "encounter_id" IS NULL
    AND "clinical_order_item_id" IS NULL
    AND "encounter_service_item_id" IS NULL
    AND "performed_by" IS NULL
    AND "vaccination_order_item_id" IS NULL
  )
);
-- Một mũi chỉ một phiếu xuất tiêm chủng còn hiệu lực.
CREATE UNIQUE INDEX "stock_issue_vaccination_order_item_uq" ON "stock_issue"("tenant_id", "vaccination_order_item_id")
  WHERE "vaccination_order_item_id" IS NOT NULL AND "status" = 'POSTED' AND "deleted_at" IS NULL;
