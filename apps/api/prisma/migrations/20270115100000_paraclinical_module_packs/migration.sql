-- Gói Xét nghiệm và Hình ảnh & Thăm dò (docs/DECISIONS.md #378). Công ty đang chạy giữ nguyên chức năng cận lâm sàng: bật sẵn cả hai gói. Chỉ thêm dòng, không đổi dữ liệu cũ.
INSERT INTO "tenant_module" ("tenant_id", "module_code", "is_enabled", "created_by", "updated_by")
SELECT t."id", m."code", true, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM "tenant" t
CROSS JOIN (VALUES ('lab'), ('imaging')) AS m("code")
WHERE NOT EXISTS (
  SELECT 1 FROM "tenant_module" x WHERE x."tenant_id" = t."id" AND x."module_code" = m."code" AND x."deleted_at" IS NULL
);
