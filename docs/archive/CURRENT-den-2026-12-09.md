# Current — NEXAMed

Trạng thái HIỆN TẠI của dự án (viết lại bản ngắn 08/12/2026). File này chỉ giữ bức tranh hiện tại + việc đang làm/đang chờ; **không phải nhật ký** (nhật ký ở `docs/CHANGELOG.md`, quyết định ở `docs/DECISIONS.md`, việc chưa xong ở `docs/TASK.md`).

Bản dài cũ (từng đợt, kèm chi tiết kiểm thử và mọi mục "XONG" đến 08/12/2026): `docs/archive/CURRENT-den-2026-12-08.md`; trước đó `docs/archive/CURRENT-den-2026-11-04.md` và `docs/archive/CURRENT-den-2026-10-16.md`. **Chỉ mở khi cần tra một mục cụ thể** (tìm theo số quyết định/ngày).

## Bàn giao mới nhất (ĐỌC TRƯỚC)

**`docs/handoffs/HANDOFF-GoiNhi-N0-N0b-Xong-N1-ConLai-2026-12-08.md`** — gói Nhi khoa (DECISIONS #329, #330): mockup N0+N1 đã duyệt (https://claude.ai/artifact/NHjDNaFBVQqeatWhcvftDN), N0 + N0b (chọn loại ở trình cài đặt/SaaS) đã code, N0b CHƯA commit (chờ full API), việc kế là N1; phân gói làm sau. Chỉ đọc bản bàn giao mới nhất; bỏ qua mọi bản cũ.

## Bức tranh hiện tại

- **Phiên bản `0.9.9`** (tag `v0.9.9` = `29fa6fe3`, phát hành 04/12/2026, đã push). Chốt `1.0.0` SAU pilot. Đang pilot tại phòng khám thật. Môi trường dev dùng công ty mẫu "Phòng khám Đa khoa Hòa Hưng" (nội khoa người lớn), dựng sạch bằng `node scripts/demo-data/rebuild-demo.mjs --yes` (#321); đăng nhập `giamdoc` / `HoaHung@2026`; id công ty ở `apps/web/public/config.json`.
- **Phạm vi v1** đã mở rộng nhiều so với PRD gốc — danh sách chốt đầy đủ ở `CLAUDE.md` mục "Phạm vi v1" (Đặt lịch, Tiếp nhận, Khám bệnh, Kê đơn, Thu ngân + Sổ quỹ + Ví, Kho Thuốc/Vật tư GĐ1–5, Công nợ NCC A–E, Cận lâm sàng + gửi mẫu đối tác, Điều trị & Hẹn tái khám, Lịch làm việc, Bảng giá, BHYT chỉ lưu/hiển thị, Bệnh án MS 15/BV-01, Hình ảnh & Tài liệu + DICOM, báo cáo + Tổng quan theo vai trò, Nhập Excel nhiều bước).
- **Hạ tầng**: Node 26 (#253), NestJS 11, Vite 6/Vitest 4; chi nhánh Đợt 1–3 xong (chưa bật chi nhánh 2 ở khách thật); SaaS nền + Khu quản trị xong, còn hạ tầng thật (chờ báo giá); trình cài đặt `nexamed-setup` xong (kiểm Docker thật + máy ảo Linux; chưa kiểm Let's Encrypt/NAS/Windows sạch).
- **Quy tắc thường trực** (chi tiết `CLAUDE.md`): 4 câu hỏi chi nhánh cho mọi chức năng mới; chạy được ở LAN HTTP; lỗi dẫn về màn thông báo cụ thể; một request = một transaction; mọi báo cáo có Excel + In; mọi tệp gắn bệnh nhân gộp về tab "Hình ảnh & Tài liệu".

## Đang làm — Gói Nhi khoa (#329, #330)

- **Hướng**: "loại phòng khám theo từng chi nhánh" (`branch.enabled_specialties`, mặc định `general`; bản đầu chọn MỘT loại: Đa khoa / Nhi khoa), đổi lúc nào cũng được nhưng chỉ áp cho lượt khám mới (`encounter.specialty` đóng dấu lúc tiếp nhận). Lộ trình: N0 loại phòng khám → N1 vòng đầu + tiền sử sinh + tuổi theo tháng → N2 biểu đồ tăng trưởng WHO → N3 liều theo cân nặng. Kế hoạch `docs/product/pediatric-pack-plan.md`.
- **N0 backend: XONG, đã commit (85b0d784)** (cột + migration `20261208090000_branch_enabled_specialties` đã áp vào DB dev, nhật ký `branch.specialty_changed`, đóng dấu `encounter.specialty`, spec `branch-specialty-http.spec.ts` 11/11).
- **N0 web (08/12/2026, XONG, đã commit)**: đã làm cột "Loại" ở `BranchPane`, khối 2 thẻ chọn + hộp xác nhận đổi loại ở `BranchFormModal` (chỉ ở chế độ Sửa — API tạo chi nhánh chưa nhận trường này), mô hình thuần `features/branch/branch-specialty.ts` + spec, sinh lại `openapi.json` + `openapi-schema.d.ts`; typecheck web sạch, test web nhóm `branch` 22/22, lint sạch. **Đã xong thêm**: spec shared 5/5, Chrome thật qua IP LAN 25/25 (đổi loại thật, lỗi 503/409 giữ dữ liệu, khổ 1280–2560), đo font 19/19, quét quyền 7 vai trò đạt, tài liệu (ERD-3 mục 3.28, ERD.md v2.04, CHANGELOG, DECISIONS #330). Nhãn giao diện chốt "Loại". **Còn**: làm mới phiên (`auth/me`) sau khi đổi loại — làm cùng N1 khi có chỗ dùng.
- **N0b (08/12/2026, XONG, đã commit eecd19e3)**: chọn loại phòng khám ở trình cài đặt (LAN/VPS) và trang Thêm công ty SaaS, chỉ áp chi nhánh đầu tiên; mockup đã duyệt. Kiểm Chrome thật 16/16 + 15/15. Còn: full API 1 lượt, commit/push, rồi N1 (vòng đầu, tiền sử sinh, tuổi theo tháng).
- **N1 (09/12/2026, XONG, đã commit 89daf59b, CI xanh)**: vòng đầu + tiền sử sinh + danh mục "Cách sinh" quản lý được (chỉ hiện khi công ty có chi nhánh Nhi) + tuổi theo tháng/ngày + quyền `patient_birth_history` (DECISIONS #331, ERD-3 3.29). Đã kiểm thêm: đường chạy thật `TENANT_SPECIALTY` với DB trống (migrate deploy 167 migration + `seed-pilot-tenant` Nhi/Đa khoa/loại lạ). Máy khác sau khi kéo: `pnpm db:deploy` + `pnpm db:seed` + khởi động lại API. Còn: N2 (tăng trưởng WHO) cần mockup riêng; chưa thử CÀI MỚI trọn bản qua ảnh Docker + nginx.
- **Phân gói (chưa làm, chủ dự án chốt làm SAU)**: gói/mô-đun tính tiền; loại phòng khám KHÔNG tính tiền. Khung tham khảo `PRICING.md` (trang bán hàng): Core + mô-đun mở rộng + 3 gói Phòng mạch/Phòng khám/Chuỗi. Cần lớp "quyền dùng mô-đun" theo công ty (hiện chỉ có công tắc nhỏ, chưa có công tắc cho Cận lâm sàng, Sổ quỹ/Ví, Công nợ NCC, Lịch làm việc, Báo cáo, Nhiều chi nhánh).
- **Chủ dự án dặn**: bám sát mockup nhưng dùng component + phông Be Vietnam Pro thật của app (mockup dùng phông sai); không tự cắt phần tử mockup; kiểm Chrome thật.

## Đang chờ / việc treo

- **Cần chủ dự án**: nâng cấp thử `C:\NEXAMed-onprem-test` lên `0.9.9`; xem 6 điểm khác mockup Tổng quan bác sĩ (#286); thông tin bản quyền thật (`shared/version/copyright-info.ts`); cung cấp bản gốc Thông tư 18/2026/TT-BYT + Phụ lục II Nghị định 163/2025/NĐ-CP (mẫu báo cáo thuốc kiểm soát đặc biệt); chốt gói thuê bao + giấy phép ký số (SAU); chữ ký điện tử bệnh án theo Thông tư 13/2025 (mốc 31/12/2026, LÀM SAU, #270/#271); gửi câu hỏi 22a cho đơn vị vận hành liên thông đơn thuốc.
- **Cần máy/đơn vị bên ngoài**: pilot thật (S6-02 diễn tập phục hồi, S6-04 đo tải trên máy chủ pilot, phát hành `1.0.0`); hạ tầng SaaS (báo giá, `docs/product/saas-hosting-comparison.md`); kiểm bộ cài trên Windows sạch/NAS/Let's Encrypt thật; liên thông đơn thuốc quốc gia với cổng thật (#242); cài MỚI từ ZIP `0.9.9` chưa thử; chưa thêm số liên hệ hỗ trợ vào `HUONG-DAN-CAI-DAT.txt`.
- **Dọn dẹp**: chủ dự án tự xoá `C:\NEXAMed-sbx` và `…\NEXAMed-0.9.9-beta.1`, nén VHDX Docker sau khi gỡ ảnh cũ; gỡ luật tường lửa "NEXAMed LAN test 8181" (cần Administrator: `Remove-NetFirewallRule -DisplayName "NEXAMed LAN test 8181"`); chưa xem CI GitHub cho các commit từ `29fa6fe3`.
- **Ưu tiên thấp**: nút "Nhập lại" của form tiếp nhận chưa xoá cờ "nhập dở" (#274); nhập chỉ số xét nghiệm bằng Excel (#276); `UnitOfWorkService` tái dùng transaction qua `AsyncLocalStorage` nếu lỗi lồng transaction tái diễn (#264, cần duyệt).
- Danh sách đầy đủ việc chưa xong theo từng chức năng: `docs/TASK.md`.

## Các đợt gần đây (tóm tắt; chi tiết ở CHANGELOG/DECISIONS)

- **Phát hành**: `0.9.9` (04/12), `0.9.8` (03/12), `0.9.7` (18/11), `0.9.6` (17/11). Gói giao khách dựng từ đúng tag ở `C:\Projects\NEXAMed-demo-package\NEXAMed-<số>`; ZIP tạo bằng `tar.exe -a -c -f` (KHÔNG dùng `ZipFile.CreateFromDirectory` — ghi dấu `\` hỏng trên Linux/NAS); quy trình bản dev `-beta.N` ở DECISIONS #301.
- **03–04/12**: dữ liệu mẫu danh mục nhỏ cho công ty MỚI (#326), chặn ẩn/đổi 3 loại thu chi hệ thống (#327), sửa lỗi đặt mật khẩu lần đầu vẫn báo "cần đổi mật khẩu" (#328).
- **01–02/12**: hộp "Diễn biến" + biểu đồ sinh hiệu (#317, #319), cảnh báo dị ứng (#320), chọn phòng làm việc (#318), Lịch hẹn mới + phạm vi "Do tôi tạo" (#322, #323), Lịch làm việc mới (#324), Danh mục Thuốc & Vật tư cho kho > 2.000 mặt hàng (#325).
- **26–30/11**: Nhập Excel nhiều bước mọi chỗ nhập (#305–#313), font Be Vietnam Pro + bộ lọc popup (#314, #315), nhập chỉ số từ PDF đối tác (#316).
- **11–18/11**: Vật tư y tế + tiêu hao theo dịch vụ + lãi gộp (#297), Yêu cầu cấp hàng + Đơn đặt hàng NCC (#298), Hình ảnh & Tài liệu + DICOM (#299, #300), Dọn gói cũ + SemVer (#301), hiệu năng chuyển trang (#303, #304).
- **Tháng 10–11/2026 (trước đó)**: hệ thống báo cáo + Tổng quan (#279–#292), Mẫu bệnh án MS 15/BV-01 (#269–#272), quản lý giá (#268), chi nhánh Đợt 1–3, SaaS, trình cài đặt, bảo mật/khoá đăng nhập, mã đơn thuốc BYT + liên thông, thẻ BHYT (#243).

## Cách đọc các tài liệu dài (chốt 20/10/2026, bổ sung 08/12/2026)

`docs/DECISIONS.md`, `docs/CHANGELOG.md`, `docs/TASK.md`, `docs/CURRENT.md`, `docs/ERD.md` luôn là PHIÊN BẢN MỚI NHẤT; phần cũ ở `docs/archive/` (nhóm bảng ERD mở rộng ở `docs/ERD-2.md`, `docs/ERD-3.md`). **Đầu phiên chỉ cần đọc: bản bàn giao mới nhất + file này.** Các file khác (`TASK.md`, `DECISIONS.md`, `ui-guidelines.md`...) chỉ tra ĐÚNG MỤC cần bằng tìm kiếm theo tiêu đề/số quyết định, không đọc từ đầu — `ui-guidelines.md` (~110 KB) và `DECISIONS.md` (~118 KB) rất lớn. Chi tiết quy ước ở `CLAUDE.md`.

## Lưu ý môi trường

- Máy dev: Node v26, Docker Desktop. **Postgres container `nexamed-postgres-1` map ra cổng 5433** (máy dev có Postgres native chiếm 5432); `DATABASE_URL` trong `.env` đã trỏ 5433; nếu bị tắt: `docker start nexamed-postgres-1` trước `pnpm dev`. Mật khẩu role `nexamed_app` hard-code trong migration chỉ dùng cho local/CI — **bắt buộc đổi** khi triển khai on-prem thật (#010).
- Môi trường khác sau khi lấy mã mới cần: `pnpm install`, `db:deploy`, `db:seed`, khởi động lại API (migration mới nhất `20261208090000_branch_enabled_specialties`).
- Windows: Git Bash đổi giá trị biến môi trường bắt đầu bằng `/` thành đường dẫn Windows (đặt `MSYS_NO_PATHCONV=1`); `prisma generate` lỗi EPERM khi dev server đang chạy (tắt `pnpm dev` trước); full test API cùng lúc dev server + Chrome có thể báo thiếu bộ nhớ — tắt dev server rồi chạy một mình (~7 phút). Sửa nhiều dòng/có dấu `\` dùng `scripts/patch-file.mjs` hoặc công cụ Edit/Write (đừng here-doc/`sed`). Sửa nhãn ở `packages/shared` phải `pnpm --filter @nexamed/shared build` trước khi chạy test API.
- Kiểm giao diện bằng Chrome thật qua IP LAN: `pnpm dev:lan` (tự khôi phục `config.json`), `scripts/ui-audit/` (README). `playwright-core` cài ở thư mục tạm, không đưa vào repo.
