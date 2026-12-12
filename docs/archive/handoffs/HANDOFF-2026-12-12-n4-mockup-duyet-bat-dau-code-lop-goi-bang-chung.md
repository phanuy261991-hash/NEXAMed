# HANDOFF — chốt phiên 2026-12-12 (N4 mockup ĐÃ DUYỆT, mới code được lớp "gói chức năng bổ sung" phần DB + shared; nền thành phần bảng dùng chung; CHƯA commit gì)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, CHỈ khi chủ dự án bảo (đuôi commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`). Quyết định đã ghi: `docs/DECISIONS.md` #340 (bảng) và #341 (N4) — ĐỌC hai mục đó trước.

## 1. Việc đầu phiên mới
Chủ dự án chốt thứ tự: **thành phần bảng → N4 → đổi dần bảng cũ** và đã bảo "oki làm đi". Đang ở giữa **N4 lát 1: lớp "gói chức năng bổ sung" theo công ty** (bảng `tenant_module`, gói `vaccination`). Làm tiếp, theo khuôn gói Nhi (loại phòng khám, #329) nhưng theo CÔNG TY, không `branch_id`.

## 2. Đã có trên đĩa, CHƯA commit
- `apps/api/prisma/migrations/20261212130000_tenant_module/migration.sql` + model `TenantModule` ở `schema.prisma` (+ quan hệ `tenantModules` ở `Tenant`). `prisma validate` đạt. CHƯA chạy `db:deploy`/`prisma generate`, CHƯA `pnpm db:check-schema`.
- `packages/shared/src/module-pack.ts` (+ `module-pack.spec.ts`, 3 ca đạt, đã export ở `index.ts`): `MODULE_PACK_IDS=['vaccination']`, `resolveEnabledModulePacks`, `clinicModulesResponseSchema`.
- `apps/web/src/shared/ui/table-style.ts`, `DataTable.tsx`, `table-style.spec.ts` (4 ca đạt, `tsc` + eslint sạch). Quy tắc bảng ở `ui-guidelines.md` 9f/9i (đã sửa cả dòng "Đầu cột bảng" mục 16).
- Tài liệu: `DECISIONS.md` #340/#341, `CURRENT.md`, `ui-guidelines.md`.

## 3. Việc kế tiếp (lát 1, theo thứ tự)
1. `pnpm --filter @nexamed/shared build`; `pnpm db:deploy`; `prisma generate` (lỗi EPERM nếu API đang chạy; dev server hiện DỪNG).
2. API: repository + service `tenant_module` (đọc theo `tenantId` phiên, ghi bật/tắt có audit), `GET /clinic/modules`, decorator + guard `RequireModulePack('vaccination')` → **409** `MODULE_NOT_ENABLED` (thông điệp tiếng Việt cụ thể). Nơi tham khảo: `branch-access.service.ts`, `platform-tenant.service.ts:109` (tạo công ty SaaS truyền `specialty` vào `seedDefaultRolesForTenant`), `apps/setup/src/lib/install.ts:246` (`TENANT_SPECIALTY`).
3. SaaS: nhà vận hành bật/tắt gói theo công ty (endpoint platform + màn khu quản trị, mockup màn 7). On-prem: trình cài đặt hỏi gói (màn 6), truyền biến môi trường (đề xuất `TENANT_MODULES`), đổi gói sau cài bằng chạy lại trình cài đặt "Cấu hình gói".
4. Web: hook `useModulePackEnabled('vaccination')`; gói tắt thì ẩn menu/tab và route trả màn thông báo (ui-guidelines 17).
5. Test: bật/tắt, 409, **cô lập 2 công ty** (tenant A bật không làm tenant B thấy), ma trận quyền nếu có quyền mới; `pnpm db:check-schema`; docs `ERD-3.md` (+ dòng phiên bản mục 9 `ERD.md`) và `data-model.md`.
6. Sau lát 1 (hỏi chủ dự án nếu đụng cấu trúc ngoài #341): loại mặt hàng "Vắc-xin" + tầng "sản phẩm" ở `drug` → danh mục vắc-xin + lịch tiêm (seed BYT, bác sĩ đối chiếu) → gói tiêm mẫu/riêng/bán → chỉ định + phiếu in → hàng đợi/phòng+bàn/theo dõi + phiếu xác nhận → kho → hoàn tiền → kiểm Chrome LAN + 4 câu chi nhánh (kho/phòng/hàng đợi/gói bán THEO chi nhánh; sổ, danh mục, gói mẫu CHUNG).

## 4. Mockup N4 (đã duyệt "chốt mockup")
https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC (slug `cdea24c2-1b70-4c42-af14-af5c9a5bb879`, 20 màn: A–M, 1–7; số liệu/hãng CHỈ MINH HOẠ). Sửa mockup: `list_files` → `read_file` (paths) → vá bằng script Node (chuỗi thuần) → `publish_files` mode `patch`. Chủ dự án kéo thả màn trên trang nên `canvas.json` hay bị đổi: gặp 409 thì `read_file` lại `canvas.json` rồi dùng `edit_version` (path `project/canvas.json`), ĐỪNG ghi đè. Nút trong mockup cần `white-space:nowrap` (đã vá toàn bộ).

## 5. Thành phần bảng (#340, chủ dự án chọn C: đổi CẢ app)
Còn ~131 chỗ khai tiêu đề (94 chỗ chỉ hai biến thể class → thay hàng loạt được) trong ~136 tệp; phần khó là canh lề từng cột (chữ trái, mã/ngày/trạng thái giữa, tiền/số/thao tác phải). Làm theo CỤM, mỗi cụm kiểm Chrome LAN 1280/1920/2560 + trạng thái lỗi rồi mới sang cụm sau: bảng có tiền trước (Thu ngân, Sổ quỹ, Kho, Công nợ). Bảng cuộn ảo (`PatientListPage`, `AppointmentListView`) chỉ dùng hằng số `table-style.ts`, không `DataTable`. `app/index.css` có luật ép `td`/`[role=cell]` về 400 và `th` về 600 — giữ nguyên. Bảng N4 dựng thẳng theo kiểu mới. Chưa có `lint` rule chặn class tiêu đề cũ: cân nhắc thêm sau khi chuyển xong.

## 6. Còn treo / bẫy
- Giả định đã chốt ở #341; còn mở: lịch tự xếp là NGÀY DỰ KIẾN (công tắc "Tự đặt lịch hẹn thật" mặc định TẮT); phiếu xác nhận sau tiêm: bản ký quét vào tab "Hình ảnh & Tài liệu" (#299), dặn dò do phòng khám cấu hình, KHÔNG tự viết lời khuyên y khoa.
- Giấy phép mã ATC (WHO) chưa xác minh (PHẢI xong trước khi giao khách); nhờ dược sĩ duyệt 701 cặp tương tác BYT.
- Cấu hình máy: ghi tài liệu bằng script Node chỉ thay chuỗi thuần (không here-doc có dấu `\`); công ty mẫu `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`); chạy API dev: `pnpm --filter @nexamed/api build` rồi `cd apps/api && PORT=3001 node dist/main.js`; `pnpm dev:lan` (web 5174). Trước push: `pnpm typecheck` + `pnpm lint` toàn cục + một lượt test API đầy đủ.
