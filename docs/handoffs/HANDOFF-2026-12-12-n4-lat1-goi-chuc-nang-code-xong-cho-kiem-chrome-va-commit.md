# HANDOFF — chốt phiên 2026-12-12 (N4 lát 1 "gói chức năng bổ sung theo công ty": code + test xong, CHƯA commit, còn kiểm Chrome SaaS + full test API)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, CHỈ khi chủ dự án bảo (đuôi commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`). Chủ dự án dặn: **xong một chức năng phải test kỹ đầy đủ (đơn vị, HTTP, chạy thật với DB, Chrome thật) rồi mới báo xong.** Quyết định: `docs/DECISIONS.md` #340, #341.

> **CẬP NHẬT cuối ngày 12/12/2026: MỤC 1 ĐÃ LÀM XONG VÀ ĐÃ COMMIT + PUSH.** Chrome LAN `setup-modules-check.cjs` 37/37 (cả hai chế độ), panel SaaS `scripts/ui-audit/platform-modules-check.cjs` 25/25 (máy chủ giả bằng route, chạy được không cần dựng SaaS), full API 2758 đạt, `typecheck`/`lint`/`db:check-schema` sạch, #341/CHANGELOG/Deploy (2.3g)/Deploy-SaaS đã ghi. Còn lại: chủ dự án đồng ý cách vào "Cấu hình gói" (mục 4), `ModulePackGate` kiểm Chrome ở màn N4 đầu tiên, rồi làm mục 5. Lỗi Node lúc chụp ảnh không tái diễn.

## 1. Việc đầu phiên mới (ĐÃ XONG — giữ để tra)
1. Đọc lại `scripts/ui-audit/setup-modules-check.cjs` (file đổi trên đĩa giữa phiên: thêm chụp ảnh qua `UI_AUDIT_OUT`; lần chạy có ảnh từng báo lỗi Node chưa rõ nguyên nhân, lần chạy không đặt `UI_AUDIT_OUT` thì đạt 37/37). Chạy lại cả hai chế độ, xem hai ảnh (bước cài đặt, khối "Cấu hình gói"), sửa nếu hỏng. Cần `pnpm --filter @nexamed/setup build` trước; `PLAYWRIGHT_CORE=C:/Users/Administrator/AppData/Local/Temp/pw-ui/node_modules/playwright-core`.
2. Kiểm Chrome thật CHƯA làm: panel "Gói chức năng bổ sung" ở trang chi tiết công ty khu quản trị SaaS (`apps/web/src/features/platform/ModulePacksPanel.tsx`; cần chạy chế độ SaaS, xem `docs/Deploy.md`/test `platform-saas-http.spec.ts` để dựng) và `ModulePackGate` qua IP LAN (chưa màn nào dùng, kiểm khi có màn đầu tiên của N4).
3. Trước push: `pnpm typecheck` + `pnpm lint` + `pnpm db:check-schema` toàn cục, MỘT lượt full test API (~20 phút, tắt dev server trước). Rồi hỏi chủ dự án có commit không.
4. Ghi tài liệu còn thiếu: bổ sung #341 trong `docs/DECISIONS.md` (đã làm: guard 409, panel SaaS, bước cài đặt, "Cấu hình gói" ở bước "Bản đang chạy", script `db:set-tenant-modules`); nhắc lớp gói ở `docs/product/scope-v1.md` nếu có mục phù hợp; `docs/CHANGELOG.md` ngày 12/12; `docs/Deploy.md` (biến `TENANT_MODULES`, chế độ "Cấu hình gói").

## 2. Đã có trên đĩa, CHƯA commit (lát 1)
- **DB**: migration `20261212130000_tenant_module` (đã áp vào DB dev), model `TenantModule`. `tenant-fixture.ts` xoá `tenantModule` khi dọn.
- **shared**: `module-pack.ts` (+spec), `platform.ts` (`enabledModules` ở chi tiết, `modules` khi tạo, `updatePlatformTenantModulesRequestSchema`), nhãn nhật ký `tenant_module.updated` và `platform.tenant_modules_changed`.
- **core**: `ModuleNotEnabledError` (409 `MODULE_NOT_ENABLED`, ánh xạ ở `domain-exception.filter.ts`).
- **API**: `modules/tenant-module/` (controller `GET /clinic/modules`, service, guard, decorator `RequireModulePack`, module `@Global`, spec 5 ca), `infrastructure/persistence/tenant-module.helper.ts` (+spec; ghi duy nhất ở đây, kèm `audit_log`), `PUT /platform/tenants/:id/modules`, scripts `seed-pilot-tenant.ts` (`TENANT_MODULES`) và `set-tenant-modules.ts` (`TENANT_ID` + `TENANT_MODULES`, `TENANT_MODULES_ACTION=show` chỉ đọc), OpenAPI + `openapi-schema.d.ts` đã sinh lại, ma trận quyền có thêm 2 route.
- **setup**: `validators.ts` (`validateModules`), `profiles.ts` (dòng "Gói chức năng bổ sung"), `install.ts` (`TENANT_MODULES`), `lib/modules.ts`, `service.ts` (`modulesView/applyModules`), `server.ts` (`/api/modules`), `public/app.js` + `styles.css` (bước mới + khối "Cấu hình gói"), specs `service-modules`, `server`, `profiles`, `install`. `scripts/ui-audit/setup-specialty-check.cjs` đã sửa theo bước mới (16/16), `setup-modules-check.cjs` mới.
- **web**: `features/module-pack/` (hook, `ModulePackGate`, `module-pack-choices` + spec), `platform/ModulePacksPanel.tsx`, `TenantDetailPage`, `TenantCreatePage` (gửi `modules: []`).
- **Tài liệu**: `ERD-3.md` (v2.11), `ERD.md` mục 9, `data-model.md`, `CURRENT.md`.
- Còn nguyên từ trước: thành phần bảng `DataTable`/`table-style` (#340), chưa chuyển bảng nào.

## 3. Kết quả test đã chạy (cuối phiên)
`pnpm typecheck` + `pnpm lint` toàn cục sạch (trước khi thêm khối "Cấu hình gói" ở setup; setup `tsc` sạch sau đó); web 1082 đạt; setup 152 đạt; API: `tenant-module-http` 5, `platform-saas-http`, `permission-matrix-enforcement-http` 7, `audit-labels-coverage`, `tenant-module.helper.spec` 3 đạt; `db:check-schema` sạch; script `db:set-tenant-modules` chạy thật với DB (công ty tạm đã xoá sạch). CHƯA chạy full API.

## 4. Quyết định chờ chủ dự án
"Cấu hình gói" làm thành khối ở bước "Bản đang chạy" (không thêm chế độ riêng; mockup không vẽ màn này). Hỏi chủ dự án có đồng ý không khi báo cáo.

## 5. Lát kế tiếp N4 (sau khi commit lát 1)
Loại mặt hàng "Vắc-xin" + tầng "sản phẩm" ở `drug` → danh mục vắc-xin + lịch tiêm (seed BYT, bác sĩ đối chiếu) → gói tiêm mẫu/riêng/bán → chỉ định + phiếu in → hàng đợi/phòng+bàn/theo dõi + phiếu xác nhận → kho → hoàn tiền → kiểm Chrome LAN + 4 câu chi nhánh (kho/phòng/hàng đợi/gói bán THEO chi nhánh; sổ, danh mục, gói mẫu CHUNG). Mockup: https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC (slug `cdea24c2-1b70-4c42-af14-af5c9a5bb879`; cách sửa mockup ở bàn giao cũ trong `docs/archive/handoffs/`). Gói `vaccination` tắt thì mọi thứ N4 phải ẩn và API trả 409: dùng `@RequireModulePack('vaccination')` + `ModulePackGate`/`useModulePackEnabled`.

## 6. Bẫy máy dev
- Bash `node -e "..."` có dấu backtick bị shell chạy như lệnh: ghi script bằng Write rồi chạy. Tệp có CRLF (vài tệp ở `apps/setup/src/lib`, `docs/ERD*.md`): script vá phải xử lý `\r\n`.
- `export PLAYWRIGHT_CORE` không giữ giữa các lệnh Bash: đặt cùng dòng lệnh chạy.
- Còn treo cũ: giấy phép mã ATC (WHO) phải xác minh trước khi giao khách; dược sĩ duyệt 701 cặp tương tác BYT; công ty mẫu `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`).
