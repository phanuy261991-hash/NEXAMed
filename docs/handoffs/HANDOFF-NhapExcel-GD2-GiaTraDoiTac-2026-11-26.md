# HANDOFF — Nhập Excel nhiều bước (GĐ1–GĐ2), mật khẩu tạm — chốt phiên 2026-11-26

(Bản bàn giao DUY NHẤT còn trong repo; thay `HANDOFF-DuLieuMau-AnhQuangCao-2026-11-24.md`, xem bản cũ bằng `git show cbd066a0:docs/handoffs/HANDOFF-DuLieuMau-AnhQuangCao-2026-11-24.md`. Quyết định ở `docs/DECISIONS.md` #305/#306, kế hoạch ở `docs/product/excel-import-plan.md`.)

## 1. Trạng thái một câu
Mật khẩu tạm + đặt mật khẩu mới trên thẻ đăng nhập (#305) và nhập Excel nhiều bước cho **Thuốc & Vật tư + Dịch vụ kỹ thuật + Giá trả đối tác** (#306 GĐ1–GĐ2) đã xong, **đã commit cục bộ** (`a815d335`, `fd7368f9` và commit Giá trả đối tác 27/11/2026; CHƯA push, CI chưa kiểm). GĐ2 đã đóng; việc kế tiếp là GĐ3.

## 2. Việc đầu tiên của phiên sau
1. Đọc `docs/CURRENT.md`, `docs/TASK.md` (mục "Nhập Excel nhiều bước"), file này, `docs/product/excel-import-plan.md`.
2. `git status` phải sạch (trừ việc đang làm mới). Chạy `pnpm --filter @nexamed/shared build` (API test đọc bản dist), rồi `pnpm typecheck` + `pnpm lint`.
3. Hỏi chủ dự án có push các commit cục bộ không (đã chốt commit/push thẳng `master`, không PR; chưa được yêu cầu push), rồi làm GĐ3 (mục 5).

## 3. Đã làm xong (commit cục bộ)
- `a815d335` **Mật khẩu tạm** (#305): máy chủ sinh mật khẩu tạm một lần (`generateTempPassword`), claim `mcp` ở access token + `JwtAuthGuard` chặn mọi route trừ `GET /auth/me`, `POST /auth/change-password` (`@AllowPasswordChange()`); chính sách mật khẩu `validateNewPassword` (`packages/shared/src/password-policy.ts`, bản sao web `password-policy-preview.ts` + test khớp); đổi mật khẩu cấp phiên mới (cookie refresh + access token); web: `TemporaryPasswordDialog`, `LoginSetPasswordForm` (bước 2 trên thẻ đăng nhập, không hỏi lại mật khẩu hiện tại), `NewPasswordFields` dùng chung với `/change-password`; ô "Ngày tiếp nhận" rộng 144px. Test cô lập tenant đầy đủ; Chrome IP LAN 33/33 + 15/15; 7 cỡ màn hình đạt.
- `fd7368f9` **Nhập Excel GĐ1+GĐ2 (Thuốc, DVKT)**: bộ đọc dò tiêu đề (`readSheetRows`, `findHeader`, `inspectSheet`, `inspectImportFile` ở `apps/api/src/common/excel-import/excel-import.ts`), `loadWorkbook` kiểm `PK`, `MAX_IMPORT_FILE_SIZE_BYTES` một nơi, Bảng giá dùng bộ đọc chung, Lịch làm việc dùng `loadWorkbook` chung; `POST …/import/inspect` (drugs, technical-services), tham số `sheet` cho DVKT, dòng lỗi có `column`/`value`; web `shared/ui/ExcelImportDialog.tsx` (thay `CatalogImportDialog`), `shared/api/import-file.ts` (`uploadImportFile`, `ImportInput`), `shared/format/csv.ts` (`toCsv`/`downloadCsv`). 24 file/278 test API, 870 test web, Chrome IP LAN 17/17 + 7 cỡ màn hình đạt.
- Chỗ khác mockup ở GĐ2 đã ghi ở DECISIONS #306 (tile/tab "Đã có sẵn" thay "Nghi trùng", bước Ghép tên bỏ qua tới GĐ3, CSV thay .xlsx...).

## 4. Giá trả đối tác — XONG 27/11/2026
Máy chủ (`inspect`, tiêu đề tự dò, cột đối tác theo mã hoặc tên, `changes` của dòng sạch kể cả khi dòng khác lỗi, lỗi có `column`/`value`) + web: `LabPartnerPriceImportDialog` là bọc mỏng quanh `ExcelImportDialog` (props `tabOrder`, `tabLabels`, `tileLabels`, `columnsNote`, `confirmLabel`, `errorNote`, `describeResult`, `preview.meta`), phần chuyển dữ liệu thuần ở `lab-partner-price-import-model.ts` (`toImportPreview`, `toImportCommit`, `describePriceChange`...) có 12 ca test. Mockup B1/B2 bám sát; chỗ khác mockup ghi ở DECISIONS #306. Kiểm: typecheck + lint toàn cục sạch, web 881 và API nhóm nhập Excel 94 xanh, Chrome IP LAN 33/33 (`scripts/ui-audit/lab-partner-price-import-check.cjs`: đổi giá/khôi phục, cột đối tác chỉ ghi tên + dòng ghi chú phía trên, file lỗi + tải CSV, sai mẫu, lỗi 500 khi xem trước, mất mạng khi ghi giữ nguyên dữ liệu, 7 cỡ màn hình 360–2560). Cách chạy ở đầu script (cần `pnpm dev` hoặc `pnpm --filter @nexamed/api dev` + `pnpm dev:lan`).

## 5. Việc còn của kế hoạch nhập Excel (`docs/product/excel-import-plan.md`)
GĐ3 ghép tên có nhớ (`import_alias`, migration, RLS) cho Thuốc + DVKT (+ bước 2 trên thanh bước) → GĐ4 nhập Bệnh nhân (`patient.legacy_code` "Mã hồ sơ cũ", nghi trùng có chọn, bảng đối chiếu mã cũ → mới; bệnh nhân dùng chung cả công ty) → GĐ5 Bảng giá (ghép mặt hàng theo tên, đưa vào danh sách đang soạn) → GĐ6 Lịch làm việc (tháng từ file, ghép ký hiệu ca + nhân viên, trùng lịch: giữ/thay/cộng; dùng lại `findHeader`) → GĐ7 sửa file mẫu: Thuốc thiếu "Cho phép chia nhỏ" + nhóm "Cách kê liều" (#241/#267), Lịch làm việc ghi mã ca `WO-…` (thật là `CA00001`) và dòng ví dụ chưa tự bỏ qua, hướng dẫn Bảng giá về Loại giá DVKT cần đối chiếu #268. Mockup ĐÃ DUYỆT, bám sát từng phần tử, không tự đổi thiết kế: khung 4 bước https://claude.ai/artifact/Nypee788fFHAGrmJz11mck và biến thể trên.

## 6. Bẫy đã gặp (đọc trước khi làm)
- **IP LAN máy dev đổi** (hôm nay `192.168.1.114`, trước đó `192.168.5.103`): `ipconfig` rồi sửa script. API dev chạy cổng **3001**; Vite cho LAN: `cd apps/web && VITE_DEV_API_PROXY=http://localhost:3001 pnpm exec vite --host 0.0.0.0 --port 5174`; chặn `/config.json` bằng Playwright `{apiBaseUrl:"", tenantId:"01a0cc3c-8626-746b-9d2a-5ea0268ec19f"}`. Đăng nhập `dev.admin` / `Dev@12345`.
- Script kiểm Chrome nằm ở scratchpad của phiên (mất khi dọn): cài lại `playwright-core@1.49.1` ở thư mục tạm; xem mẫu ở `scripts/ui-audit/`. Máy dev **không có `gh`**.
- **Giả lập điện thoại `isMobile:true`** làm "khổ bố cục" nở theo nội dung rộng nhất: trang quản trị Dịch vụ kỹ thuật rộng ~546px nên kiểm hộp thoại ở 360/390 dùng viewport thường, kiểm tràn NGAY TRONG hộp thoại (trang nền cuộn ngang là có từ trước).
- `heredoc`/`node -e` với tiếng Việt dài bị cắt cụt hoặc bị chặn quyền → viết bằng Write rồi `node tệp.cjs` (thay chuỗi thuần, kiểm lại sau khi ghi); `pnpm --filter @nexamed/shared build` trước khi chạy test API; không chạy full test API cùng typecheck.
- Spec dịch vụ kỹ thuật đếm theo `tag` trong tên: test tự tạo dịch vụ phải đặt tên KHÁC `tag` (xem ca cách ly `ISO-…`).
- Đăng nhập giới hạn 10 lần/phút/tài khoản; test tài khoản prefix `pw.` (đã vô hiệu hoá, lọc ĐÚNG tiền tố khi dọn). Dữ liệu thử còn trong tenant test: 2 thuốc/vật tư `PW…`.
- Phản hồi có mật khẩu tạm nằm trong `idempotency_key` (mã hoá) tới khi dọn theo hạn — đã ghi ở #305.

## 7. Việc chờ chủ dự án / bên ngoài (không đổi)
Thêm số liên hệ hỗ trợ vào `HUONG-DAN-CAI-DAT.txt` rồi chia sẻ `giao-khach-0.9.7`; thử cài MỚI từ ZIP; gỡ luật tường lửa "NEXAMed LAN test 8181" (cần Administrator); thông tin bản quyền cho trang Cập nhật phần mềm. Việc cũ còn mở: S6-02 diễn tập phục hồi + S6-04 đo tải rồi `1.0.0`; hạ tầng SaaS; kiểm bộ cài trên Windows sạch/Linux/NAS/Let's Encrypt; liên thông đơn thuốc cổng thật; gói Nhi khoa (tạm dừng); chữ ký điện tử bệnh án (làm sau). Danh sách quản trị tài khoản chỉ hiện 100 tài khoản đầu (bỏ qua `nextCursor`) — nên làm phân trang/ tìm phía máy chủ (quy tắc "xử lý trước giới hạn quy mô").

## 8. Quy tắc chủ dự án nhắc (đã ghi memory)
Mockup bám sát tuyệt đối, "tiếp tục" KHÔNG phải duyệt mockup; mọi chức năng mới: test rò rỉ tenant kỹ (ca tenant B + chi nhánh khác, báo ngay đầu tổng kết), giao diện dùng được trên điện thoại và kiểm MỌI cỡ màn hình (360/390/768/1280/1536/1920/2560) qua IP LAN HTTP; mã gọn, sạch, dùng chung, chú thích ngắn; trước push chạy `pnpm typecheck` + `pnpm lint`; trả lời tiếng Việt; commit/push thẳng `master` khi được yêu cầu.
