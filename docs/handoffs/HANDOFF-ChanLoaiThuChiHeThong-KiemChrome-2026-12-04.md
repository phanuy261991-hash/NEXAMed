# HANDOFF — Kiểm Chrome dữ liệu mẫu danh mục (#326) + chặn Loại thu chi hệ thống (#327) — chốt phiên 2026-12-04

Hội thoại tiếng Việt; commit + push thẳng `master`, không PR. Bản bàn giao này là bản duy nhất (bản 03/12 đã gỡ). Commit chính: `dfaa960d` (đã push, `master` = `origin/master`).

## 1. Đã xong trong phiên
- **Kiểm Chrome thật dữ liệu mẫu danh mục (#326)**: công ty MỚI trong CSDL tạm, IP LAN HTTP, kịch bản `scripts/ui-audit/starter-catalog-check.cjs` **37/37** — 11 danh mục đúng số dòng/tên ở đúng màn hình (Nguồn KH 13, Loại tiếp nhận 4, Hình thức khám 15, Lý do ưu tiên 12, Loại thu chi 8 mẫu, Học vị 10, Chức danh 11, Mẫu bệnh phẩm 8 + màu nắp, Hãng SX 120, Nước SX 12, Vị trí lưu kho 4), Hình thức điều trị 0 dòng, Học vị/Chức danh trong form tài khoản, thêm/ẩn 1 dòng, công ty B không thấy dòng của A, bước đặt mật khẩu lần đầu. Không có lỗi JS/5xx.
- **Phát hiện + sửa (có từ trước #326)**: "Loại thu chi" có 3 dòng HỆ THỐNG `PATIENT_ADVANCE`, `SUPPLIER_DEBT_PAYMENT`, `SUPPLIER_REFUND` (không có chiều thu/chi; code tự gắn mã + chiều khi lập phiếu ví/công nợ NCC). Giao diện hiện chúng "Chi tiền" và form Sửa gán sẵn "Chi tiền" → lưu là lọt vào form lập phiếu tay. Đã sửa: nhãn "Hệ thống", form Sửa không có ô "Loại", ẩn nút "Xoá" (`ReferenceCatalogPane.tsx`).
- **Chặn phía máy chủ (DECISIONS #327)**: ẩn (`DELETE`/`PATCH isActive=false`), gán `direction`, đổi `code` của 3 mã trên → 422 `REFERENCE_CATALOG_SYSTEM_ITEM`; vẫn đổi tên/thứ tự và vẫn Khôi phục được. Hằng số `SYSTEM_INCOME_EXPENSE_TYPE_CODES` + `isSystemReferenceCatalogItem` ở `packages/core/src/reference-catalog/system-codes.ts`; kiểm ở `ReferenceCatalogService.update/setActive`. Thử thật: ẩn `PATIENT_ADVANCE` KHÔNG làm hỏng nạp/tất toán ví (phiếu vẫn ra) — chặn là để tránh gán chiều làm lọt form lập phiếu tay.
- **Test**: core +2; API 7 ca mới `reference-catalog-system-items-http.spec.ts` (công ty B + id chéo → 404, đối chiếu seed ↔ hằng số, đột biến 4/4 bị bắt); 103 test nhóm reference-catalog/persistence xanh; typecheck + lint toàn cục sạch; full API 1 lượt: 170 file / 2609 test đạt (1 bỏ qua), mất ~15 phút ở máy ít RAM.
- Sửa 3 đường dẫn mất dấu `\` trong CURRENT/TASK; ghi README bộ kiểm, CHANGELOG (04/12 + 03/12 phần 5), TASK, CURRENT, DECISIONS #327.

## 2. Việc còn lại
1. **Kiểm cài MỚI thật qua `nexamed-setup`** trên Docker (sandbox riêng, không đụng `C:\NEXAMed-onprem-test`) — công ty cài mới có đủ 217 dòng mẫu + 3 dòng hệ thống; cần dựng gói từ mã hiện tại (nặng, máy 7,8 GB RAM).
2. Chủ dự án nâng cấp thử `C:\NEXAMed-onprem-test` từ `0.9.8-beta.2` lên `0.9.8` (việc của chủ dự án; sau đó xoá được ~3,3 GB ảnh beta.2).
3. Việc chờ cũ: Let's Encrypt thật, NAS thật, gia hạn chứng chỉ wildcard tự động, chữ ký điện tử bệnh án (TT 13/2025), `1.0.0` sau pilot, gói theo chuyên khoa, Hình thức điều trị khi có file Bộ Y tế — xem `docs/CURRENT.md` mục "Đang chờ".
4. Ghi nhận (không làm): `CLAUDE.md`/docs cũ vẫn gọi Học vị/Chức danh ở "Danh mục Tổ chức và Nhân sự" (`/admin/catalog-organization`), Hãng/Nước SX/Vị trí lưu kho ở "Danh mục kho" (`/admin/catalog-warehouse`) — handoff 03/12 ghi nhầm `catalog-pharmacy`.

## 3. Trạng thái máy dev
- Dev server API 3001 và web 5173 ĐANG TẮT (bật bằng `pnpm dev`); API 3011 / Vite 5174 tạm đã tắt, CSDL tạm `nexamed_starter_ui` đã xoá. Container `nexamed-postgres-1` (cổng 5433) chạy, CSDL dev Hòa Hưng nguyên vẹn. `apps/web/public/config.json` không bị đụng.
- RAM chỉ ~1,5 GB trống khi rảnh: KHÔNG chạy full API cùng dev server + Chrome; chạy nền một mình (~7–10 phút).
- `apps/api/dist` + `packages/core/dist` đã build lại từ mã mới (cần build lại nếu sửa API/core trước khi chạy API bằng `node dist/main.js`; test API cần `pnpm --filter @nexamed/core build` sau khi sửa core).

## 4. Cách dựng lại môi trường kiểm Chrome cho công ty MỚI (đã chạy 4 lần trong phiên, ~4 phút)
1. `docker exec nexamed-postgres-1 psql -U nexamed -d postgres -c "CREATE DATABASE nexamed_starter_ui;"`.
2. Trong `apps/api`: đặt `MIGRATE_DATABASE_URL`/`DATABASE_URL` = giá trị ở `.env` nhưng đổi `/nexamed?` thành `/nexamed_starter_ui?` (dùng `sed` từ `.env`, đừng in mật khẩu), rồi `pnpm run db:deploy`, `db:seed`, và `db:seed:pilot-tenant` HAI lần (biến `TENANT_NAME`, `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`; lấy `tenantId` ở dòng `NEXAMED_RESULT`).
3. `PORT=3011 node dist/main.js` (cùng 2 biến URL) + `VITE_DEV_API_PROXY=http://localhost:3011 pnpm exec vite --host 0.0.0.0 --port 5174` (ở `apps/web`).
4. `playwright-core@1.49.1` cài ở thư mục tạm (`npm i`), đặt `PLAYWRIGHT_CORE`; chạy `UI_AUDIT_TENANT_A/B`, `UI_AUDIT_PASS` + `node scripts/ui-audit/starter-catalog-check.cjs` (mô tả ở README cùng thư mục). Kịch bản TẠO dòng KIEMDM nên chỉ chạy trên CSDL tạm; chạy lại lần 2 trên cùng CSDL phải đặt `UI_AUDIT_PASS_A/B` = mật khẩu mới và sẽ lệch số dòng — dựng CSDL mới cho sạch.
5. Dọn: tắt API/Vite, `DROP DATABASE nexamed_starter_ui;`.

## 5. Bẫy đã gặp
- Tài khoản quản trị công ty mới bị buộc đổi mật khẩu NGAY trên thẻ đăng nhập (#305, ô `#login-set-new`/`#login-set-confirm`); đăng nhập 10 lần/phút/tài khoản.
- `getByRole('button', { name: ... })` của `RowActionButton` dùng đúng `label` ("Sửa", "Xoá", "Khôi phục"); form tài khoản có tab, ô Học vị ở tab "Chuyên môn và Pháp lý", Chức danh ở "Cấu hình và Vai trò".
- API tạo bệnh nhân nhận `gender` chữ thường (`male`); `POST /wallet/topup` cần `patientId` + `paymentMethodCode`.
- Shell ăn dấu `\` khi vá file: ghi script `.mjs` rồi chạy (đã dùng để sửa đường dẫn trong docs). `pnpm --filter @nexamed/web exec tsc` có lúc "No projects matched" — chạy `pnpm exec tsc --noEmit` trong `apps/web`.
- Vite chập chờn một lần khi máy ít RAM (không tái hiện); kịch bản nay chụp ảnh `loi-mo-pill.png` khi không mở được pill.

## 6. Quy ước giữ nguyên
Hội thoại tiếng Việt toàn bộ. Dữ liệu mẫu phải sạch (không tạo `KIEM*` ở công ty Hòa Hưng — dùng CSDL tạm). Không lưu ảnh chụp kiểm tra vào repo. Mọi chức năng mới trả lời 4 câu hỏi chi nhánh và có màn lỗi cụ thể. Trước push: typecheck + lint toàn cục + full API đúng 1 lượt.
