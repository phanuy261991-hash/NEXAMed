# HANDOFF — Giao diện phòng/sinh hiệu/dị ứng + dữ liệu mẫu nội khoa người lớn — chốt phiên 2026-12-01 (phần 2)

(Bản bàn giao DUY NHẤT còn trong repo; thay `HANDOFF-ChiSoPDFDoiTac-DienBien-2026-12-01.md`. Quyết định: `docs/DECISIONS.md` **#317 bổ sung** (kiểm Chrome Diễn biến), **#318** (hộp chọn phòng), **#319** (biểu đồ sinh hiệu ở hồ sơ), **#320** (dị ứng + pill), **#321** (dữ liệu mẫu), **#301 bổ sung** (gói dev 0.9.8-beta.1).)

## 1. Trạng thái một câu
Mọi việc phiên này đã COMMIT + PUSH `master` (cuối cùng `d49d4057`, trước đó `6c30cdad`, `3a2cfe13`). Cây làm việc sạch ngoài file bàn giao này. Full test (API 2581, web 957, core 941, shared 136), typecheck + lint toàn cục đã xanh ở các lượt đẩy trước.

## 2. Việc đầu tiên của phiên sau
1. Đọc `docs/CURRENT.md`, `docs/TASK.md`, file này. `git pull`, `pnpm install`, build `@nexamed/core` + `@nexamed/shared`, xem CI.
2. Không có việc dở bắt buộc. Việc chọn tiếp (chủ dự án quyết): xem mục 4.

## 3. Đã làm phiên này
- **Hộp "Diễn biến" (#317)**: đã kiểm Chrome thật 40/40 (trước đó chỉ có test máy chủ + mô hình). Sửa font: mũi tên ↑↓ thành icon `FlagArrow`, chữ biểu đồ theo luật Medium.
- **Hộp "Chọn phòng làm việc hôm nay" (#318)**: lưới thẻ, hiện tầng + bác sĩ khác đang dùng, ô tìm từ 8 phòng. `roomOptionSchema` thêm `floorName`, `otherDoctorNames`; `ModalHeader` thêm `description`. Chrome 32/32.
- **Biểu đồ sinh hiệu ở hồ sơ bệnh nhân (#319)**: nút Bảng/Biểu đồ trong thẻ sinh hiệu, 6 biểu đồ, In biểu đồ; quét quyền theo vai trò 7/7; Chrome 26/26.
- **Cảnh báo dị ứng thanh đỏ đặc (rose-600) + pill viền mảnh `InfoPill` (#320)** ở hồ sơ + màn khám; Chrome 33/33.
- **Gói dev `0.9.8-beta.1`** (`C:\Projects\NEXAMed-demo-package\NEXAMed-0.9.8-beta.1`, chưa phát hành): kiểm Docker/nginx thật đạt (xem DECISIONS #301 bổ sung).
- **Dữ liệu mẫu (#321)**: xoá sạch DB dev, dựng lại "Phòng khám Đa khoa Hòa Hưng" = **nội khoa, chỉ khám người lớn** (5 khoa nội, 174 bệnh nhân 18–82 tuổi, 102 lượt khám hôm nay gồm 70 người chờ, kho thuốc, cận lâm sàng, 4 hồ sơ cũ + biểu đồ xét nghiệm) bằng MỘT lệnh `node scripts/demo-data/rebuild-demo.mjs --yes`. Thêm tài khoản `chuphongkham` toàn quyền, hiển thị "Chủ phòng khám Quốc Hòa" (không hiện "Giám đốc").

## 4. Việc có thể làm tiếp (chưa ai giao)
- Sửa script `scripts/ui-audit/*` tự dựng dữ liệu `KIEM…` để chạy ở công ty thử riêng thay vì công ty mẫu (hiện chỉ có cảnh báo ở README).
- Quét quyền `role-access-sweep`/`progress-role-sweep` cần công ty thử riêng có tài khoản `rl.*` (`provision-sweep-accounts.cjs`) — công ty thử cố định cũ đã bị xoá cùng DB.
- Nâng cấp thử từ 0.9.7 bằng trình cài đặt `nexamed-setup`; dựng/phát hành `0.9.8` (cần `apps/api/release-notes/0.9.8.json`, `node scripts/release.mjs 0.9.8`) chỉ khi chủ dự án yêu cầu; kiểm 4 nền tảng thật (NAS/VPS/Windows sạch/SaaS).
- Việc treo cũ: sửa số sau duyệt (Đính chính) cho kết quả đối tác; S6-02/S6-04; `1.0.0`; hạ tầng SaaS; chữ ký điện tử bệnh án; gói Nhi khoa (6 câu chưa chốt).

## 5. Môi trường dev đang để lại
- Công ty "Phòng khám Đa khoa Hòa Hưng", tenant `01a2307a-6186-741d-914c-bf8a293fd4e3` (ghi trong `apps/web/public/config.json` và `apps/web/dist/config.json`, không có trong git). Mật khẩu chung `HoaHung@2026`: `chuphongkham` (chủ phòng khám, toàn quyền), `giamdoc`, `hoangnam` (quản trị), 5 bác sĩ `bs.thanhphong`/`bs.giabao`/`bs.quocviet`/`bs.maianh`/`bs.minhchau`, `letan.thuha`, `letan.ngoctram`, `dd.kimngan`, `xn.minhkhang`.
- Tiến trình nền có thể còn chạy: API `apps/api/dist` cổng 3001 (`COOKIE_SECURE=false`), `vite preview` cổng 4173 (local) và 4174 (`--host`, LAN `http://192.168.3.26:4174/login`) với `VITE_DEV_API_PROXY=http://localhost:3001`. Postgres dev: docker compose project `nexamed`, cổng 5433.
- Sao lưu DB dev cũ (trước khi xoá): `C:\Projects\NEXAMed-demo-package\backup\dev-db-truoc-khi-xoa-2026-12-01.dump`.
- Dữ liệu mẫu theo giờ máy lúc dựng: sang ngày khác danh sách "hôm nay" sẽ cũ, dựng lại bằng lệnh trên (trong giờ làm việc 08:30–17:00).

## 6. Bẫy đã gặp
- **Công ty mẫu phải sạch**: KHÔNG chạy `scripts/ui-audit/room-picker-check.cjs`/`progress-role-sweep.cjs` trên công ty Hòa Hưng (tạo dữ liệu `KIEM…` không xoá được). Muốn sạch lại thì `rebuild-demo.mjs --yes`.
- Đăng nhập 10 lần/phút/tài khoản (429): script dựng/kiểm phải chờ ~70 giây rồi thử lại.
- Dừng API bằng `taskkill` theo PID cổng (không `Stop-Process` theo command-line — làm chết công cụ bash); khởi động API bằng PowerShell `Start-Process`.
- File CRLF: vá bằng file `.cjs` ghi bằng công cụ Write (không `sed`/`node -e` nhiều dòng); truyền hàm vào `replace` để tránh `$` bị diễn giải.
- Tailwind 4 tính màu ra `oklch()`; so màu trong script kiểm qua canvas chuyển về rgb. Be Vietnam Pro: chữ đậm trên màn hình thực ra là Medium.
- Ngày máy là 01/12/2026 — từng ghi nhầm 02/12 vào tài liệu (đã sửa `3a2cfe13`); kiểm `date` trước khi ghi ngày.

## 7. Quy tắc chủ dự án nhắc (đã ghi memory)
Trả lời tiếng Việt; mockup bám sát, hỏi đủ câu chốt, chờ "duyệt/chốt" mới code; dữ liệu mẫu sạch, không rải ngẫu nhiên kiểu test; chức năng mới kiểm thao tác THẬT trên Chrome qua IP LAN; trước push chạy `pnpm typecheck` + `pnpm lint`; chữ giao diện ngắn không viết HOA; kiểm tenant B + chi nhánh khác; tính năng không phải phòng khám nào cũng dùng → công tắc; mọi báo cáo phải có Excel + In.
