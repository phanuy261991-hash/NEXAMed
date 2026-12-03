# HANDOFF — Dữ liệu mẫu ban đầu cho danh mục nhỏ + dọn ổ đĩa + sự cố WSL — chốt phiên 2026-12-03 (phần 3)

`master` = `origin/master` = `0fa26e32`. Cây làm việc sạch. `pnpm lint` toàn cục thoát 0. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR.

## 1. Đã xong trong phiên
- **Phát hành `0.9.8` hoàn tất phía tôi**: ZIP 1,05 GB + SHA-256 (`46763cde699c654f856c0247ae9d1f9f6f8e25e5028a654c9183781d5c136d6f`) + hướng dẫn ở `C:\Projects\NEXAMed-demo-package\giao-khach-0.9.8`; tài liệu CURRENT/CHANGELOG/TASK đã ghi (commit `14162721`). **Chủ dự án CHƯA nâng cấp thử** `C:\NEXAMed-onprem-test` (vẫn `0.9.8-beta.2`) — giữ ảnh Docker `beta.2` cho tới lúc đó, rồi xoá được ~3,3 GB.
- **Dọn ổ đĩa**: xoá gói `0.9.7`, `giao-khach-0.9.7`, beta.1/beta.2, `e2e-beta`, `C:\NEXAMed-e2e`, log dựng cũ, container/ảnh/volume e2e, bộ nhớ đệm dựng Docker; thu nhỏ `docker_data.vhdx` 61,5 → 24,4 GB (`fstrim` rồi `diskpart compact vdisk`). Ổ C: trống ~111 GB. Ảnh/container `sgy-*` là dự án khác — KHÔNG đụng.
- **Dữ liệu mẫu ban đầu cho danh mục nhỏ (DECISIONS #326, commit `5961f922`)**: công ty MỚI có sẵn 217 dòng ở 11 danh mục: Nguồn khách hàng 13, Loại tiếp nhận 4, Hình thức khám 15, Lý do ưu tiên 12, Học vị 10, Chức danh 11, Loại thu chi 8 (7 chi + 1 thu), Loại mẫu bệnh phẩm 8 (kèm màu nắp), Vị trí lưu kho 4, Nước sản xuất 12, Hãng sản xuất 120. Bốn danh sách đầu (và Hãng SX) do chủ dự án cung cấp nguyên văn; phần còn lại là đề xuất đã duyệt. KHÔNG nạp Hình thức điều trị (chờ file Bộ Y tế), không mặt hàng có giá, không Khoa/Phòng. Chỉ công ty tạo mới: `seedTenantStarterCatalogs` gọi ở `seed-pilot-tenant` (trình cài đặt dùng), `seed-dev-tenant`, `PlatformTenantService` (Khu quản trị SaaS); `db:seed` KHÔNG nạp. Dữ liệu ở `packages/core/src/reference-catalog/starter-seed-data.ts`; hàm ở `apps/api/src/infrastructure/persistence/seed-starter-catalogs.ts`. Test: core 951, API đầy đủ 169 file / 2602 test xanh, test mới 4 ca (`seed-starter-catalogs.spec.ts`: db:seed không nạp, đủ dòng, chạy lại không đè, hai công ty không lẫn mã). Đã CHẠY THẬT `db:seed:pilot-tenant` trên CSDL tạm: đủ 217 dòng, `db:seed` chạy lại 499 → 499 dòng; CSDL tạm đã xoá.
- **Script `seed-demo-documents.mjs` đã commit** (`0fa26e32`) cùng sửa lint (khai `URL/Buffer/FormData/Blob` ở `eslint.config.js`, `Image/document` ở đầu script) và mục README.
- Chủ dự án đã thấy bệnh nhân Nguyễn Văn Hùng (việc đó xong).

## 2. Việc đang dở — LÀM TIẾP
1. **Kiểm Chrome thật cho dữ liệu mẫu danh mục** (chủ dự án dặn "kiểm tra đi"; TASK.md còn `[ ]`). Kế hoạch đã chuẩn bị, CHƯA chạy:
   - Dựng CSDL tạm `nexamed_starter_ui` (không đụng Hòa Hưng): `docker exec nexamed-postgres-1 psql -U nexamed -d postgres -c "CREATE DATABASE …"`; đặt `MIGRATE_DATABASE_URL`/`DATABASE_URL` (mật khẩu lấy từ `apps/api/.env`, đổi tên DB) rồi `pnpm run db:deploy`, `db:seed`, `db:seed:pilot-tenant` (biến `TENANT_NAME`, `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`; đầu ra có dòng `NEXAMED_RESULT {...tenantId...}`).
   - Chạy API trỏ CSDL tạm (cổng khác 3001, ví dụ `PORT=3011`) + Vite LAN `VITE_DEV_API_PROXY=http://localhost:3011 pnpm exec vite --host 0.0.0.0 --port 5174` (KHÔNG cần sửa `config.json`: kịch bản kiểm chặn `/config.json` bằng `page.route`, mẫu ở `scripts/ui-audit/lan-http-check.cjs`; IP LAN máy dev hiện `192.168.1.114`).
   - Cài `playwright-core@1.49.1` ở thư mục tạm, đặt `PLAYWRIGHT_CORE`. Viết kịch bản mới `scripts/ui-audit/starter-catalog-check.cjs` kiểm qua IP LAN: `/admin/catalog` (pill Nguồn khách hàng, Loại tiếp nhận, Hình thức khám, Lý do ưu tiên, Loại thu chi — đúng số dòng, thêm/ẩn một dòng được); Học vị/Chức danh ở form tài khoản (`UserAccountFormDialog`); Hãng SX/Nước SX/Vị trí lưu kho ở `/admin/catalog-pharmacy` (`DrugCatalogPane`); Loại mẫu bệnh phẩm ở `/admin/catalog-paraclinical`; Hình thức điều trị KHÔNG có dòng nào. Kiểm cả công ty chỉ thấy dữ liệu của mình.
   - Dọn xong: tắt API/Vite, xoá CSDL tạm, nhớ khôi phục nếu có đổi `apps/web/public/config.json` (đang trỏ Hòa Hưng `01a2307a-6186-741d-914c-bf8a293fd4e3`).
2. **Kiểm cài MỚI thật qua `nexamed-setup`** trên Docker (sandbox riêng, không đụng `C:\NEXAMed-onprem-test`) — chưa làm; cần dựng gói từ mã hiện tại (nặng, máy chỉ 7,8 GB RAM).
3. Chủ dự án nâng cấp thử `C:\NEXAMed-onprem-test` lên `0.9.8` (việc của chủ dự án).
4. Việc chờ cũ: Let's Encrypt thật, NAS thật, gia hạn chứng chỉ wildcard tự động, chữ ký điện tử bệnh án (TT 13/2025), `1.0.0` sau pilot, gói theo chuyên khoa khi nạp Khoa/Phòng–dịch vụ–thuốc, Hình thức điều trị khi có file Bộ Y tế; xem `docs/CURRENT.md` mục "Đang chờ".

## 3. Trạng thái máy dev
- Đã KHỞI ĐỘNG LẠI Windows (21:14) để gỡ sự cố WSL. **Dev server API (3001) và web (5173) ĐANG TẮT** — bật bằng `pnpm dev` khi cần. Docker Desktop đang chạy; container `nexamed-postgres-1` (cổng 5433) đang chạy, CSDL dev Hòa Hưng nguyên vẹn.
- Máy chỉ có 7,8 GB RAM, thường chỉ còn 0,3–0,7 GB trống: KHÔNG chạy full test API cùng lúc dev server + Chrome (đã gây "Memory allocation error", 3 file hết giờ chờ 60 s, Docker treo). Tắt dev server trước khi chạy full API (~7–10 phút), chạy bằng `run_in_background`.
- Bản thử `C:\NEXAMed-onprem-test` (cổng 8081) các container đang DỪNG (bật lại bằng `nexamed-setup.cmd` khi nâng cấp). Máy ảo VirtualBox `NEXAVPS` như bàn giao trước.

## 4. Bẫy đã gặp (đọc trước khi làm)
- **WSL/Docker treo** sau lượt test nặng: máy ảo WSL cũ (`vmwp.exe`) kẹt giữ `docker_data.vhdx` → Docker báo `ERROR_SHARING_VIOLATION`, `docker desktop start` báo "terminated unexpectedly"; `taskkill`, `hcsdiag kill`, dừng `vmcompute` đều KHÔNG gỡ được — chỉ KHỞI ĐỘNG LẠI WINDOWS mới xong. Phòng ngừa: đừng để RAM cạn.
- Thu nhỏ đĩa ảo Docker (Windows Home, không có `Optimize-VHD`): tắt Docker Desktop + `wsl --shutdown`, chạy `diskpart` nâng quyền (`Start-Process cmd -Verb RunAs` chạy được không hỏi) với `select vdisk file=…`, `attach vdisk readonly`, `compact vdisk`, `detach vdisk`; PHẢI `wsl -d docker-desktop -- fstrim -av` trước, nếu không chỉ giảm vài GB.
- Lệnh `sleep`/`Start-Sleep` dài bị chặn: chờ bằng `run_in_background` hoặc Monitor.
- Shell ăn dấu `\` khi vá file: ghi script `.mjs` rồi chạy (mẫu: chuẩn hoá CRLF/LF rồi thay chuỗi thuần), tránh chèn `\n` trong chuỗi qua `sed`.
- Hàm `seedByName` (mã ngắn tự sinh) đã export để dùng lại; nhóm mã cố định dùng `insertMissing` (đã export).

## 5. Quy ước giữ nguyên
Hội thoại tiếng Việt toàn bộ. Dữ liệu mẫu phải sạch (không tạo `KIEM*` ở công ty Hòa Hưng — dùng công ty/CSDL tạm riêng). Không lưu ảnh chụp kiểm tra vào repo. Mọi chức năng mới trả lời 4 câu hỏi chi nhánh (danh mục này dùng chung cả công ty). Bản bàn giao này là bản duy nhất; bản cũ đã gỡ.
