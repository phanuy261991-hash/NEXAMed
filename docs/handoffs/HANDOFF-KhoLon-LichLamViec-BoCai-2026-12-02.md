# HANDOFF — Lịch làm việc, bộ cài Docker, kho > 2.000 mặt hàng — chốt phiên 2026-12-02

`master` = `54625875`, MỌI việc đã commit + push, cây git sạch. Không có việc dở bắt buộc.

## 1. Đã xong trong phiên (chi tiết ở `docs/DECISIONS.md` #324, #325 và `docs/CHANGELOG.md` 02/12/2026)
- **#324 Lịch làm việc thiết kế lại lưới** (của tôi: Tuần/Tháng; nhân viên: Theo nhân viên/Theo ca, điều hướng theo tuần): đã kiểm Chrome localhost + IP LAN 37/37, quét quyền 7 vai trò, banner duyệt tháng đủ 4 trạng thái 13/13 (`work-schedule-redesign-check.cjs`, `work-schedule-approval-check.cjs`). Chủ dự án đã xem và chốt 6 chỗ khác mockup, giữ nguyên tên tab "Lịch theo tháng".
- **Gói dev `0.9.8-beta.2`** (bản dựng 461) dựng ở `C:\Projects\NEXAMed-demo-package\NEXAMed-0.9.8-beta.2`; chủ dự án nâng cấp thử ở `C:\NEXAMed-onprem-test` ĐẠT. Ghi chú `apps/api/release-notes/0.9.8-beta.2.json` chỉ ở máy dev (nằm trong `.git/info/exclude`).
- **Bộ cài trên Docker thật** (sandbox riêng, đã gỡ): cài 0.9.7 → nâng cấp beta.2 → Quay lui → nâng cấp lại → Dọn gói cũ, tất cả ĐẠT. Chưa kiểm NAS/Linux/Windows sạch/Let's Encrypt.
- **#325 Danh mục Thuốc & Vật tư cho kho > 2.000 mặt hàng**: `GET /drugs` thêm `limit`/`cursor`/`totalCount` (không truyền `limit` = như cũ); danh mục tải 100 dòng/lô + dòng `memo`; ô tìm mặt hàng ở kê đơn và mọi form kho chỉ tìm khi gõ, ≤ 50 kết quả + dòng "Đang hiện X / Y" (`DrugResultLimitHint`). Đo 2.100 mặt hàng: trang đầu 112 KB, 30–90 ms (trước 2,2 MB, 300–750 ms). Chủ dự án CHỐT KHÔNG làm cuộn ảo thật.
- Hiệu năng #303 phần còn lại đã đo: lưới Lịch làm việc và Phát thuốc ổn; logo in không đổi.

## 2. Việc đang chờ
1. **Phát hành `0.9.8` chính thức** — chủ dự án nói "chưa phát hành". Khi làm (DECISIONS #301): xoá `apps/api/release-notes/0.9.8-beta.*.json`, viết `0.9.8.json` (bản sao beta.2 + mục #325: Danh mục tải theo trang cho kho lớn, ô tìm mặt hàng nhanh hơn), `node scripts/release.mjs 0.9.8` (cây git sạch, tạo commit + tag, KHÔNG tự push), dựng gói từ tag KHÔNG dùng `-AllowUnreleased`, ZIP + SHA-256 + hướng dẫn như `0.9.7`. Bản beta.2 CHƯA có #325 (làm sau khi dựng).
2. Không còn việc chờ chủ dự án ở #324/#325. Việc ngoài (pilot, hạ tầng SaaS, kiểm bộ cài trên máy sạch/NAS, liên thông đơn thuốc thật...) xem `docs/CURRENT.md` mục "Đang chờ".
3. Việc nhỏ chưa kiểm bằng Chrome ở #325: ô tìm của Phiếu xuất kho và Yêu cầu cấp hàng (khoá tới khi chọn kho, công ty thử không có kho phù hợp), Phát thuốc OTC, hộp thêm mặt hàng, chọn vật tư tiêu hao — cùng mã với màn đã đạt, đã typecheck + lint.

## 3. Trạng thái môi trường máy dev (không có tiến trình nào đang chạy)
- Docker: `nexamed-onprem-test-*` đang chạy bản beta.2 ở cổng 8081 (bản thử của chủ dự án, ĐỪNG đụng). Container Postgres dev `nexamed-postgres-1` (cổng 5433) từng bị tắt khi chủ dự án nâng cấp: nếu API báo không kết nối được thì `docker start nexamed-postgres-1` TRƯỚC khi `pnpm dev`.
- `apps/web/public/config.json` đã về đúng ban đầu (Hòa Hưng `01a2307a-6186-741d-914c-bf8a293fd4e3`, `apiBaseUrl` localhost:3001). Mọi script kiểm tự ghi rồi trả lại; nếu bị tắt đột ngột phải kiểm lại.
- **Công ty thử** `01a23273-51f5-78ff-a4bd-3643591a2b40` (dev.admin / Dev@12345): có dữ liệu KIEM, tài khoản `rl.*` (mật khẩu 12345678), 2.100 mặt hàng `KIEMBULK` (không xoá được), đăng ký ca của `rl.doctor` ở các tháng 2027-02…2027-08. Công ty Hòa Hưng phải giữ sạch, KHÔNG chạy script kiểm ở đó.
- Ảnh Docker `0.9.8-beta.3` còn do container `nexamed-e2e-*` cũ giữ (không phải của phiên này).

## 4. Bẫy đã gặp (đọc trước khi làm)
- **Shell ăn dấu `\`, `\n`, dấu backtick** trong `node -e "..."`/heredoc: ghi script bằng công cụ Write rồi chạy `node tệp`, hoặc dùng Edit. Đường dẫn cho `node` trên Windows phải là `C:/...` (không phải `/c/...`).
- Tài liệu `docs/*.md` là CRLF: vá bằng script giữ CRLF, tìm mốc bằng chuỗi ASCII khi có thể; kiểm `LF == CRLF` sau khi ghi.
- Chạy production qua **IP LAN HTTP** thì API phải khởi động với `COOKIE_SECURE=false` (cookie `Secure` không lưu được qua HTTP IP). Tiến trình API production cũ có thể còn chiếm cổng 3001 và trả mã cũ — kiểm cổng trước khi đo.
- Trang bộ cài chặn `eval` (CSP) nên Playwright `waitForFunction` không dùng được ở đó; API bộ cài gọi bằng script Node (JSON qua shell bị hỏng).
- Vite dev/`reload` liên tiếp ngay sau `goto` có thể làm hỏng phiên (làm mới token dồn dập bị coi là dùng lại token): đừng `page.reload()` rồi `goto` ngay.
- Chạy full API cùng lúc với tsc/eslint làm một file test hết giờ chờ khởi tạo (`medical-record-http.spec.ts`); chạy riêng thì đạt.
- Mỗi lần dựng gói demo phải ĐỔI số phiên bản và có `release-notes/<số>.json` trước khi dựng (xem memory `feedback_build_delivery_vs_demo`).

## 5. Quy ước giữ nguyên
Commit + push thẳng `master`, không PR. Tiếng Việt toàn bộ. Bản bàn giao này là bản duy nhất; bản cũ đã gỡ.
