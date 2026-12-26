-- Đơn thuốc "N", "H" theo Thông tư 26/2025/TT-BYT, Đợt 3 lát 2: tách tờ "N", "H" kể cả khi phòng khám chưa bật mã đơn chuẩn. Forward-only.
--
-- Tờ của phòng khám chưa bật mã chuẩn dùng mã đơn nội bộ (thêm đuôi -N, -H), is_national = false: không gửi cổng liên thông. Dòng cũ đều là mã chuẩn.
ALTER TABLE "prescription_document" ADD COLUMN "is_national" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "prescription_document" DROP CONSTRAINT "prescription_document_national_code_check";
ALTER TABLE "prescription_document" ADD CONSTRAINT "prescription_document_national_code_check" CHECK (
  CASE WHEN "is_national" THEN "national_code" ~ '^[0-9]{12}-[CNHY]$' AND right("national_code", 1) = "kind"
  ELSE length(btrim("national_code")) > 0 AND ("kind" = 'C' OR ("kind" IN ('N', 'H') AND right("national_code", 2) = '-' || "kind"))
  END
);
