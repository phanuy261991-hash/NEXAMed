# Current — NEXAMed

Bức tranh HIỆN TẠI của dự án (viết lại bản gọn 09/12/2026). **Không phải nhật ký**: nhật ký ở `docs/CHANGELOG.md`, quyết định ở `docs/DECISIONS.md`, việc chưa xong ở `docs/TASK.md`. Bản dài cũ: `docs/archive/CURRENT-den-2026-12-14.md` (mục đã xong cắt ra 14/12/2026), `docs/archive/CURRENT-den-2026-12-09.md` (mọi đợt đến 09/12/2026) (và các bản trước cùng thư mục) — chỉ mở khi cần tra một mục cụ thể.

**Bàn giao mới nhất (đọc cùng file này): `docs/handoffs/HANDOFF-2026-12-14-n4-lat3a-goi-mau-xong-buoc-nen-hoa-don.md`.** Bản cũ ở `docs/archive/handoffs/`, bỏ qua.

## Bức tranh hiện tại

- **Phiên bản `0.9.9`** (tag `v0.9.9` = `29fa6fe3`, 04/12/2026). Chốt `1.0.0` SAU pilot; đang pilot tại phòng khám thật. Dev dùng công ty mẫu "Phòng khám Đa khoa Hòa Hưng" (nội khoa người lớn), dựng sạch bằng `node scripts/demo-data/rebuild-demo.mjs --yes` (#321); đăng nhập `giamdoc` / `HoaHung@2026`; id công ty ở `apps/web/public/config.json`.
- **Phạm vi v1**: danh sách chốt ở `CLAUDE.md` mục "Phạm vi v1", chi tiết `docs/product/scope-v1.md`.
- **Hạ tầng**: Node 26 (#253), NestJS 11, Vite 6/Vitest 4. Chi nhánh Đợt 1–3 xong (chưa bật chi nhánh 2 ở khách thật). SaaS nền + Khu quản trị xong, còn hạ tầng thật (chờ báo giá). Trình cài đặt `nexamed-setup` xong (kiểm Docker thật + máy ảo Linux; chưa kiểm Let's Encrypt/NAS/Windows sạch). CI GitHub xanh đến `c13d28f2` (14/12/2026). **Dữ liệu chụp ảnh fanpage** (bài 5 màn khám, bài 6 ký/đính chính): `scripts/demo-data/seed-demo-photoshoot.mjs`, `seed-demo-signed-record.mjs` (README demo-data; #337).
- **Kho hoạt chất + Tương tác thuốc + Thuốc đang dùng (#338) — XONG, đã push.** Còn: **xác minh giấy phép mã ATC của WHO trước khi giao khách**.
- **Quy tắc thường trực**: xem `CLAUDE.md` (4 câu hỏi chi nhánh, LAN HTTP, màn lỗi cụ thể, một request = một transaction, báo cáo có Excel + In, tệp gắn bệnh nhân về tab Hình ảnh & Tài liệu).

## Gói Nhi khoa (#329–#331)

- **Hướng**: loại phòng khám THEO CHI NHÁNH (`branch.enabled_specialties`, mặc định `general`; chọn MỘT loại: Đa khoa / Nhi khoa), đổi lúc nào cũng được nhưng chỉ áp cho lượt khám mới (`encounter.specialty` đóng dấu lúc tiếp nhận). Khả năng theo loại khai báo ở một bảng (`features/branch/specialty-capabilities.ts` ↔ `packages/shared/src/specialty.ts`, spec chống lệch ở API). Kế hoạch: `docs/product/pediatric-pack-plan.md`.
- **XONG**: N0 (loại theo chi nhánh), N0b (chọn loại ở trình cài đặt + tạo công ty SaaS), N1 (vòng đầu, tiền sử sinh, danh mục "Cách sinh" quản lý được và chỉ hiện khi công ty có chi nhánh Nhi, tuổi theo tháng/ngày cho mọi công ty, quyền `patient_birth_history`; commit `89daf59b`). Đã kiểm đường chạy thật `TENANT_SPECIALTY` với DB trống.
- **N3 kiểm soát liều (#334), UX kê đơn (#335), Excel quy tắc liều (#336) — XONG, đã push** (chi tiết: `docs/archive/CURRENT-den-2026-12-14.md`).
- **Gói Nhi đã xong**: N2 tăng trưởng WHO (#333), N3 (#334), N-HT (#339). **CHỜ mockup riêng** (duyệt rõ ràng rồi mới code): N5 mẫu bệnh án nhi, N6 hồ sơ quản lý dài hạn (#332, `pediatric-pack-plan.md` mục 3b). Ngoài đợt: gói Sản–Phụ khoa.
- **Phân gói (làm SAU)**: gói/mô-đun là thứ TÍNH TIỀN; loại phòng khám KHÔNG tính tiền, không có quyền dùng riêng. Khung `PRICING.md` (trang bán hàng). Cần lớp "quyền dùng mô-đun" theo công ty (chưa có công tắc cho Cận lâm sàng, Sổ quỹ/Ví, Công nợ NCC, Lịch làm việc, Báo cáo, Nhiều chi nhánh).

## Đang chờ / việc treo

- **Gói Nhi N-HT (#339) — XONG, đã push** (`fb0be2c5`, `333a8728`): tuổi tham chiếu xét nghiệm theo Ngày/Tháng/Năm; gợi ý ưu tiên trẻ dưới 2 tháng (công tắc mặc định TẮT); Loại lịch hẹn. Full API 2749 test pass.
- **N4 Tiêm chủng + kho vắc-xin (#341)** — mockup 20 màn ĐÃ DUYỆT 12/12/2026 (https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC). **XONG, đã push 14/12/2026**: lát 1 (gói chức năng bổ sung theo công ty, `tenant_module`), lát 2a–2d (danh mục vắc-xin + lịch mũi; loại mặt hàng "Vắc-xin" + sản phẩm; giao diện "Vắc-xin & lịch tiêm" + lọc loại ở Tồn kho; nạp sẵn 16 vắc-xin trẻ em theo Thông tư 10/2024/TT-BYT khi bật gói — không nạp uốn ván phụ nữ có thai). Tiền mũi tiêm đã chốt: thu theo chỉ định (nguồn dòng hoá đơn mới), trừ kho + chọn lô lúc tiêm. Lô/hạn dùng/FEFO của vắc-xin dùng lại màn sẵn có của kho. **Lát 3a gói tiêm mẫu XONG 14/12/2026** (màn "Gói tiêm" ở Danh mục Chuyên môn, mockup G; kiểm Chrome LAN `vaccine-pack-template-check.cjs` 23/23). **Đang làm — lát 3b** (bước nền `invoice.branch_id` XONG `4083460a`, ERD v2.15; **mục 1** bảng gói đã bán XONG `4f602a53`, ERD v2.16; **mục 2a** hoá đơn "Gói tiêm" ở Thu ngân XONG 15/12, ERD v2.17; **mục 2b** tiền gói tiêm trong Tổng quan/Doanh thu/Báo cáo ngày/Toàn hệ thống/sổ quỹ XONG 15/12). Còn: **3** gộp hồ sơ chuyển hoá đơn/gói không lượt khám; **4** quyền "Bán gói tiêm" + menu; **5** bán gói (H), in (L), gói đã mua (I); **6** cấu hình Tiêm chủng, tự huỷ, lịch hẹn Tiêm chủng (mockup nhỏ duyệt trước). Kiểm ca thật tiền mục 2a/2b XONG 15/12 (`vaccine-pack-money-check.cjs` 69/69, kèm sửa lỗi "mở ca xong không tự thu"); kiểm lại trọn luồng bán → thu → in → hoàn khi có màn bán (mục 5). Sau đó: chỉ định tiêm, hàng đợi/phòng tiêm, hoàn tiền.
- **Thiết kế lại bảng danh sách (#340) — phương án C**: nền `DataTable` + `table-style.ts` đã push (`7185260e`). **CHƯA**: chuyển ~130 tệp bảng cũ (bảng có tiền trước: Thu ngân, Sổ quỹ, Kho, Công nợ), kiểm Chrome LAN từng màn; làm SAU N4. Bảng N4 dựng thẳng theo kiểu mới.

- **Cần chủ dự án**: nâng cấp thử `C:\NEXAMed-onprem-test` lên `0.9.9`; tự xoá `C:\NEXAMed-sbx`, `…\NEXAMed-0.9.9-beta.1`, nén VHDX Docker sau khi gỡ ảnh cũ; gỡ luật tường lửa "NEXAMed LAN test 8181" (Administrator: `Remove-NetFirewallRule -DisplayName "NEXAMed LAN test 8181"`); số liên hệ hỗ trợ cho `HUONG-DAN-CAI-DAT.txt`; thông tin bản quyền thật (`shared/version/copyright-info.ts`); 6 điểm khác mockup Tổng quan bác sĩ (#286); bản gốc Thông tư 18/2026/TT-BYT + Phụ lục II NĐ 163/2025/NĐ-CP (báo cáo thuốc kiểm soát đặc biệt); câu hỏi 22a cho đơn vị liên thông đơn thuốc; gói thuê bao + giấy phép ký số + chữ ký điện tử bệnh án (Thông tư 13/2025, mốc 31/12/2026, LÀM SAU, #270/#271).
- **Cần máy/đơn vị ngoài**: pilot thật (S6-02 diễn tập phục hồi, S6-04 đo tải, phát hành `1.0.0`); hạ tầng SaaS (`docs/product/saas-hosting-comparison.md`); kiểm bộ cài trên Windows sạch/NAS/Let's Encrypt; liên thông đơn thuốc với cổng thật (#242); **cài MỚI từ ZIP `0.9.9` qua ảnh Docker + nginx thật chưa thử**.
- **Ưu tiên thấp**: nút "Nhập lại" form tiếp nhận chưa xoá cờ "nhập dở" (#274); nhập chỉ số xét nghiệm bằng Excel (#276); `UnitOfWorkService` tái dùng transaction qua `AsyncLocalStorage` nếu lỗi lồng transaction tái diễn (#264, cần duyệt).
- Danh sách đầy đủ theo chức năng: `docs/TASK.md`.

## Lưu ý môi trường

- Máy dev: Node 26, Docker Desktop. Postgres container `nexamed-postgres-1` map cổng **5433** (máy có Postgres native chiếm 5432); `DATABASE_URL` trong `.env` đã trỏ 5433; tắt thì `docker start nexamed-postgres-1`. Mật khẩu role `nexamed_app` trong migration chỉ cho local/CI — **bắt buộc đổi** khi triển khai thật (#010).
- Lấy mã mới cần: `pnpm install`, `pnpm db:deploy`, `pnpm db:seed`, khởi động lại API (migration mới nhất `20261214100000_vaccine_pack_template`). Đổi `packages/shared` hoặc `packages/core` → `pnpm --filter @nexamed/shared build` (và core) trước khi chạy test API/khởi động API.
- Windows: Git Bash đổi biến môi trường bắt đầu bằng `/` thành đường dẫn Windows (`MSYS_NO_PATHCONV=1`); `prisma generate` lỗi EPERM khi dev server đang chạy; full test API cùng lúc dev server + Chrome có thể thiếu bộ nhớ — tắt rồi chạy một mình (~20 phút). **Vá file**: `node scripts/patch-file.mjs <edits.json>` (JSON ghi bằng công cụ Write) hoặc Edit/Write — KHÔNG here-doc/`sed`/`node -e` có dấu `\` (shell ăn dấu). Đừng chạy `python -` hay `cat` không đối số (treo chờ stdin).
- Kiểm UI bằng Chrome thật qua IP LAN: `pnpm dev:lan` (tự khôi phục `config.json` khi dừng bình thường), `scripts/ui-audit/` (README; có `birth-history-check.cjs`, `birth-history-font-check.cjs`, `role-access-sweep.cjs`). `playwright-core` cài ở thư mục tạm ngoài repo; ZIP giao khách tạo bằng `tar.exe -a -c -f`; quy trình bản `-beta.N` ở DECISIONS #301.
- Đừng lưu ảnh chụp kiểm tra vào repo; dữ liệu mẫu phải sạch (không tạo `KIEM*` ở công ty Hòa Hưng — dùng công ty thử).

## Mốc gần đây (chi tiết ở CHANGELOG/DECISIONS)

`0.9.9` (04/12) · gói Nhi N0–N1 (08–09/12, #329–#331) · dữ liệu mẫu danh mục nhỏ cho công ty mới (#326) · Lịch hẹn/Lịch làm việc mới (#322–#324) · Nhập Excel nhiều bước (#305–#313) · font Be Vietnam Pro (#314) · Hình ảnh & Tài liệu + DICOM (#299, #300) · Vật tư y tế + lãi gộp (#297) · báo cáo + Tổng quan (#279–#292) · Mẫu bệnh án MS 15/BV-01 (#269–#272).
