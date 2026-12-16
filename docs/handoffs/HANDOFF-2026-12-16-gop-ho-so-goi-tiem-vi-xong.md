# Bàn giao 16/12/2026: gộp hồ sơ chuyển gói tiêm + ví XONG (lát 3b mục 3, #342); dữ liệu chụp bài 7, 8; kế tiếp lát 3b mục 4

## Trạng thái

- **Đã push** (master): `6532c236` (danh sách Thu ngân vừa khung 1280 + dữ liệu chụp bài 7), `3695e39d` (dữ liệu chụp bài 8), `2ba557d0` (gộp hồ sơ chuyển gói tiêm + ví). **CI của `2ba557d0` chưa xem**: đầu phiên sau kiểm trước (memory `reference_open_pr_via_git_credential`, chỉ đọc), đỏ thì sửa trước.
- Trước push `2ba557d0`: full API **2831 đạt** (193 tệp), `pnpm typecheck` + `pnpm lint` toàn workspace sạch. Chrome LAN (`192.168.3.19:5174`, công ty thử, 1280 + 1920): 14/14 đạt, gồm 3 ca hộp "Gộp hồ sơ" (chặn trước, chuyển ví, máy chủ chặn khi hộp không đọc được ví).
- Working tree sạch (trừ bản bàn giao này). Cuối phiên còn API 3001 + Vite 5174 chạy nền (tắt theo phiên).

## Chỉ đạo chủ dự án phiên này

- **Ví khi gộp hồ sơ (#342, duyệt hướng đề xuất)**: đích chưa có ví → chuyển nguyên ví; cả hai có ví mà ví nguồn còn tiền → chặn (`PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE`), tất toán rồi nạp lại; ví nguồn hết tiền → ở lại hồ sơ nguồn. KHÔNG làm "chuyển số dư giữa 2 ví" (cần đổi schema) cho tới khi phòng khám thật gặp nhiều.
- **Còn hở, chưa hỏi**: đích có ví ĐÃ TẤT TOÁN (khoá) mà ví nguồn còn tiền → không nạp lại được vào ví đích, ca bị chặn không có đường gỡ. Hiếm; nêu với chủ dự án khi bàn "chuyển số dư giữa 2 ví".
- **Ảnh chụp fanpage**: bài 7 (kê đơn) ở `C:\Users\Administrator\Downloads\Bai 7`, bài 8 (cận lâm sàng) ở `...\Downloads\Bai 8` (01–04 + ảnh phụ 02b tem, 02c, 04b). Dữ liệu: `seed-demo-prescribing.mjs`, `seed-demo-paraclinical-queue.mjs` (README demo-data). **Hàng đợi CLS lọc theo ngày**: chụp lại ngày khác phải chạy lại seed bài 8. Kịch bản chụp chỉ nằm ở scratchpad (không bền): login + `window.print = () => {}` + thu gọn menu bằng nút "Thu gọn" exact; tem mã vạch xem bằng `emulateMedia({ media: 'print' })` + phóng `.print-area`.

## Việc kế tiếp: lát 3b (#341), theo thứ tự

4. Quyền **"Bán gói tiêm"** (nhãn + ma trận + seed + sweep vai trò; mặc định Lễ tân, Bác sĩ, Quản trị phòng khám) + menu nhóm "Tiêm chủng" › "Bán gói tiêm" (chỉ khi bật gói `vaccination`).
5. Màn bán gói (H), in (L), tab "Gói tiêm đã mua" (I). Xong thì kiểm lại TRỌN luồng bán → thu → in → hoàn bằng ca thật (memory `feedback_vaccine_pack_payment_real_cases`).
6. Khối "Tiêm chủng" ở Cấu hình phòng khám + job tự huỷ + lịch hẹn Tiêm chủng cả ngày (**mockup nhỏ, duyệt rõ ràng rồi mới code**).

Mockup: canvas `cdea24c2-1b70-4c42-af14-af5c9a5bb879` (`list_files` + `read_file`: `project/PackSell.dc.html` = H, `Quote.dc.html` = L, `Mine.dc.html` = I).

## Bẫy máy dev (mới)

- **WSL treo kéo sập Docker** (lỗi `Wsl/Service/CreateInstance/0x80072746`, rồi `MountDisk/ERROR_SHARING_VIOLATION`): mất Postgres 5433 → full test lỗi hàng loạt ở bước khởi tạo (không phải lỗi mã). `wsl --shutdown` treo, `vmmemWSL` không tắt được, `vmcompute` kẹt `StopPending` → **chỉ khởi động lại Windows mới gỡ được**. Xảy ra lúc đang chạy full test API cùng lúc API + Vite + Chrome: chạy full test một mình.
- Máy tự cấp quyền quản trị không hỏi UAC (`Start-Process -Verb RunAs` chạy luôn, không có hộp bấm "Yes").
- Script gọi API: header `Idempotency-Key` phải là UUID (chuỗi khác → 400 `IDEMPOTENCY_KEY_INVALID`). API không có `/health`; chờ dòng "Nest application successfully started" hoặc cổng 3001 nghe.
- Bản xem trước demo `vite preview` cổng 4173 đọc `apps/web/dist/config.json` (đang trỏ công ty mẫu Hòa Hưng); `apps/web/public/config.json` (gitignore) cũng đang trỏ Hòa Hưng + `apiBaseUrl` localhost:3001. Kiểm Chrome LAN ghi đè `**/config.json` trong Playwright (`apiBaseUrl: ''`, tenant công ty thử), không sửa tệp.
- Công ty thử có thêm 6 hồ sơ "Kiểm gộp ví…" + phiếu nạp ví và có thể một ca thu ngân đang mở (dev.admin) do lần kiểm này.

## Treo cũ

Xác minh giấy phép mã ATC (WHO); dược sĩ duyệt 701 cặp tương tác BYT; đổi cả app sang `DataTable` (#340); lọc "Vắc-xin" ở Kiểm kê; lịch BYT VNNB mũi 2/3 còn ghi ở ô ghi chú.
