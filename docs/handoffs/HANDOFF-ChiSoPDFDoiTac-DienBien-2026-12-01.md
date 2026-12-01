# HANDOFF — Nhập chỉ số PDF đối tác (xong) + hộp "Diễn biến" (code xong, CHƯA kiểm Chrome) + bộ lọc icon — chốt phiên 2026-12-01

(Bản bàn giao DUY NHẤT còn trong repo; thay `HANDOFF-Font-BoLocPopup-DuLieuMau-2026-11-30.md`. Quyết định: `docs/DECISIONS.md` **#314/#315** (font, bộ lọc), **#316** (chỉ số PDF đối tác), **#317** (Diễn biến).)

## 1. Trạng thái một câu
Mọi việc của hai phiên 30/11 + 01/12 đã COMMIT + PUSH `master` (xem `git log`). Typecheck + lint toàn cục + test web chạy trước khi đẩy (kết quả ở cuối mục 6). **Chưa chạy full API** (chỉ nhóm lab-partner/paraclinical/technical-service/common: 251/252, ca còn lại là test bảng kê hết giờ khi chạy song song, chạy riêng 15/15) — CI GitHub là lượt kiểm đầy đủ.

## 2. Việc đầu tiên của phiên sau
1. Đọc `docs/CURRENT.md`, `docs/TASK.md`, file này.
2. `git pull`, `pnpm install`, `pnpm --filter @nexamed/core build`, `pnpm --filter @nexamed/shared build` (shared/core đổi ở phiên này), xem CI xanh chưa.
3. **Kiểm hộp "Diễn biến" bằng Chrome thật** (chưa làm, xem mục 4): dựng API (`pnpm --filter @nexamed/api build`) + web, mở màn khám của bệnh nhân có nhiều lượt khám/xét nghiệm.

## 3. Đã làm phiên này
- **Nhập chỉ số từ PDF đối tác (#316) — XONG, đã kiểm** Chrome localhost 12/12 + 7/7 (lỗi/rỗng/mất mạng) + IP LAN HTTP 12/12, API 6 ca (công ty B + chi nhánh khác + đột biến). `GET/PUT /lab-partner-dispatch/items/:itemId/indicators`, `approve` nhận `values`, cột "Chỉ số" ở danh sách, `partnerName` ở kết quả/điểm biểu đồ bệnh nhân. Chỗ khác mockup ở DECISIONS #316. **Chưa làm**: sửa số sau khi đã duyệt (Đính chính) chưa kiểm với kết quả đối tác.
- **Bộ lọc dạng icon phễu (#315 bổ sung 1)**: `FilterPopover` nút icon `Funnel` + chấm số; áp thêm cho Ca thu ngân, Nhật ký hoạt động, Sổ kho, Hao hụt điều chuyển, Thanh toán NCC, Bảng kê đối tác, Phiếu nhập/xuất kho, Hàng đợi cận lâm sàng, Sổ khám bệnh + chip cho 8 tab báo cáo; màn chỉ 1–2 ô lọc giữ nguyên (quy tắc ≥ 3 ô). Nút ⋮ ở Tiếp nhận thành icon phẳng; menu trái cha 16px/con 14,5px; cột "Thời gian" ở Phiếu chỉ định.
- **Hộp "Diễn biến" ở màn khám (#317) — code xong, CHƯA kiểm Chrome**: mockup đã duyệt (https://claude.ai/artifact/KPR5ZHMuQucE6BnyiU2Xkc). Máy chủ: `GET /encounters/by-patient/:patientId/vital-trend`, `POST .../progress-print`, core `getVitalSignReferenceRanges`. Web: `features/patient-progress/` + nút ở `EncounterConsultationPage` (icon cạnh dải sinh hiệu) và `ClinicalOrderResultsBlock` ("Xem diễn biến"). API 7 ca đạt; web mô hình 14 ca đạt.

## 4. Việc tiếp theo (theo thứ tự)
1. **Kiểm Chrome thật hộp Diễn biến** (localhost + IP LAN HTTP, cần API `COOKIE_SECURE=false` khi qua IP): mở từ icon cạnh dải sinh hiệu và nút ở tab Kết quả CLS; 2 tab; đổi 3/12 tháng/Tất cả; ô tích + "In biểu đồ (n)"; tab Sinh hiệu (huyết áp 2 đường, bảng, nút mắt mở lượt khám); bấm điểm mở kết quả; trạng thái tải/rỗng/1 lần đo/lỗi/không quyền; **hộp in thật** (bản in qua portal ra `document.body`, mẫu `REPORT`, 2 cột, kiểm không tràn trang); bệnh nhân < 13 tuổi (không dải); cỡ màn 1280/1440; lễ tân/vai trò không quyền (tab khoá). So từng phần tử với mockup (hỏi lại nếu lệch) — nhớ chủ dự án yêu cầu bám mockup ~95%.
2. Bổ sung còn thiếu của #317: test web cho `PatientProgressDialog`/`VitalProgressTab` (hiện chỉ có mô hình), đột biến API (bỏ lọc `status`, bỏ lọc `tenantId`), quét quyền vai trò (`scripts/ui-audit/role-access-sweep.cjs`), full API 1 lượt, ghi `docs/ERD`? (không migration → không cần).
3. Việc treo từ trước: sửa số sau duyệt (Đính chính) cho kết quả đối tác; các màn còn lại chưa dùng bộ lọc icon nếu chủ dự án muốn; dựng gói `0.9.8` (cần `apps/api/release-notes/0.9.8.json`); kiểm 4 nền tảng thật (NAS/VPS/Windows sạch/SaaS) cho nhập Excel GĐ4–7, công tắc CCCD, font, chỉ số PDF; S6-02/S6-04; `1.0.0`; hạ tầng SaaS; chữ ký điện tử bệnh án; gói Nhi khoa (6 câu chưa chốt).

## 5. Dữ liệu/ môi trường thử đang để lại (công ty "Phòng khám Đa khoa Hòa Hưng", tenant `01a1c100-5884-7bdb-8558-0981f8cbf306`, đăng nhập `giamdoc`/`hoangnam`/`bs.thanhphong`/`xn.minhkhang`/`letan.thuha`, mật khẩu `HoaHung@2026`)
- Công tắc "Dùng đối tác xét nghiệm" BẬT, đối tác "Lab ABC", dịch vụ "Bộ mỡ máu" gửi đối tác + "Xét nghiệm gửi ngoài (chưa khai chỉ số)"; nhiều lượt khám thử của Nguyễn Văn Hùng (0903115501). Công tắc "bắt buộc đóng ca hôm trước" ĐÃ TẮT để chạy thử (`requirePreviousShiftClosed=false`) — bật lại nếu cần.
- Tiến trình nền có thể còn chạy: API cổng 3001 (`COOKIE_SECURE=false`, bản dựng trước khi sửa cuối), `vite preview` cổng 4173 (có `VITE_DEV_API_PROXY=http://localhost:3001`) và 4174 (`--host`, thử qua IP LAN). `apps/web/dist/config.json` trỏ tenant Hòa Hưng (không nằm trong git). Muốn xem bản mới: `pnpm --filter @nexamed/api build` + `pnpm --filter @nexamed/web build` rồi ghi lại `dist/config.json` và khởi động lại API.
- Script dựng dữ liệu thử chỉ số PDF nằm ở thư mục tạm của phiên (không trong repo); dữ liệu mẫu chụp ảnh ở `scripts/demo-data/`.

## 6. Bẫy đã gặp
- **API chạy production qua IP LAN HTTP phải `COOKIE_SECURE=false`** (nếu không đăng nhập báo "Không tìm thấy nội dung yêu cầu" vì cookie Secure bị bỏ).
- `vite preview` cần `VITE_DEV_API_PROXY` để `/api` đi sang API; không có thì đăng nhập 404.
- Bác sĩ đăng nhập có hộp "Chọn phòng làm việc" che màn → script kiểm phải bấm "Bỏ qua". Ngày mới thì chặn "đóng ca hôm trước" (`DOCTOR_SHIFT_NOT_CLOSED`) khi bắt đầu khám.
- Vá file bằng `scripts/patch-file.mjs` hoặc `patchText` (import qua `file:///`), đừng dùng `sed` có dấu backtick/`\` (đã làm hỏng tệp một lần).
- `sed -i` trên Windows + shell có thể thêm ký tự lạ; kiểm lại đầu tệp sau khi vá.
- Test API nặng có thể hết 30 giây khi chạy song song nhiều spec; chạy riêng thì đạt.

## 7. Quy tắc chủ dự án nhắc (đã ghi memory)
Trả lời tiếng Việt; mockup bám sát tuyệt đối, hỏi đủ mọi câu chốt, chờ "duyệt" mới code; chức năng mới test thao tác THẬT trên Chrome qua IP LAN và nói rõ nền tảng nào chưa kiểm; trước push chạy `pnpm typecheck` + `pnpm lint`; chữ giao diện ngắn không viết HOA; kiểm tenant B + chi nhánh khác; tính năng không phải phòng khám nào cũng dùng → công tắc; mọi báo cáo phải có Excel + In.
