# HANDOFF — Kế hoạch Nhập Excel HOÀN TẤT (GĐ1–GĐ7) + công tắc CCCD — chốt phiên 2026-11-29

(Bản bàn giao DUY NHẤT còn trong repo; thay `HANDOFF-NhapBenhNhan-DanhSachTaiKhoan-2026-11-27.md`, xem bản cũ bằng `git show <commit-gỡ>^:docs/handoffs/HANDOFF-NhapBenhNhan-DanhSachTaiKhoan-2026-11-27.md` — tìm commit gỡ bằng `git log --diff-filter=D --name-only -- docs/handoffs`. Quyết định ở `docs/DECISIONS.md` #310 (Bảng giá), #311 (Lịch làm việc), #312 (Liều mẫu + cắt lưu trữ), #313 (công tắc CCCD); nền #306–#309.)

## 1. Trạng thái một câu
**Mọi việc phiên này đã commit và push lên `origin/master`** (mới nhất `3d636a7c`); `git status` sạch. **Kế hoạch nhập Excel `docs/product/excel-import-plan.md` XONG hết GĐ1–GĐ7.** CI GitHub của các commit mới CHƯA được xem (máy không có `gh`) — mở trang Actions của repo kiểm trước khi làm việc khác.

## 2. Việc đầu tiên của phiên sau
1. Đọc `docs/CURRENT.md`, `docs/TASK.md`, file này (CLAUDE.md: không cần đọc PRD/ERD/.claude/docs nếu chưa giao việc cần).
2. Xem CI GitHub của `eae779a6`, `db65361b`, `228d0237`, `3d636a7c` (xanh/đỏ). Đỏ thì sửa trước.
3. Máy dev: `git pull`; `pnpm install`; `pnpm --filter @nexamed/core build` + `@nexamed/shared build` (API/web đọc bản dist — nếu `pnpm --filter` báo "No projects matched" thì chạy `npx tsc -p tsconfig.json` trong `packages/core` và `packages/shared`); `pnpm typecheck`; `pnpm lint`.
4. Máy khác/CI sau khi lấy mã: `pnpm db:deploy` (migration cuối vẫn là `20261127120000_patient_legacy_code`, KHÔNG có migration mới phiên này), không cần `db:seed`, khởi động lại API.

## 3. Đã làm phiên này (đã push)
- **GĐ5 Bảng giá (#310, `eae779a6`)**: khung 4 bước; ghi Mã HOẶC Tên mặt hàng; Ghép tên có nhớ (domain `price_item`); lựa chọn "Bỏ các dòng này" (`SKIP`, cờ `ImportMappingView.canSkip`); tab "Thay dòng đang soạn" (web tách vì máy chủ không biết danh sách đang soạn); `import/inspect|preview|commit` — `commit` KHÔNG lưu bảng giá, chỉ nhớ ghép tên rồi trả dòng. Bộ ghép tên thuần dùng chung `apps/api/src/common/excel-import/named-item-resolver.ts`.
- **GĐ6 Lịch làm việc (#311, `db65361b`)**: lõi thuần `packages/core/src/work-schedule-import/schedule-sheet.ts` (tìm tiêu đề, cột theo tên, đoán tháng); `WorkShiftAssignmentImportService` viết lại; mỗi sheet một tháng, ô "Tháng lịch" đổi được (khung dùng chung có `initialParams`/`paramsSection`, `ImportInspectResponse.hints`, `ImportInput.params`); nhân viên theo mã/họ tên; ký hiệu ca có nhớ (`work_shift_symbol`, `work_staff_name`); trùng lịch giữ (mặc định)/thay (xoá mềm + nhật ký)/cộng thêm; ngày đã qua nay là ô lỗi ở bước xem trước; file mẫu có Họ tên + sheet "Danh mục ca"; file xuất có Họ tên.
- **GĐ7 Liều mẫu (#312, `228d0237`)**: sheet thứ tư "Liều mẫu" ở file Thuốc & Vật tư (nhập/xuất/mẫu/hướng dẫn); kiểm bằng `drugDosePresetInputSchema`; thuốc đã có không bị ghi đè. **Cắt lưu trữ**: `docs/DECISIONS.md` #296–#300 sang `docs/archive/DECISIONS-296-300.md` (file gốc từ #301, ~55 KB).
- **Công tắc CCCD (#313, `3d636a7c`)**: "Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi" ở Cấu hình chung (khối "Hồ sơ bệnh nhân"), chung cả công ty, **mặc định BẬT**, `tenant_setting` key `adult_national_id_required`, endpoint tự-phục vụ `GET /clinic-settings/adult-national-id-required`, cổng `ClinicConfigReaderPort.getAdultNationalIdRequired`. Máy chủ (`PatientService.createPatient`), form (`PatientFormFields`) và Nhập Excel theo cùng công tắc. Giải quyết câu hỏi mở CCCD của #308.
- **Kiểm** (đều đã chạy): typecheck + lint sạch; core 938, shared 136, web 914; API nhóm liên quan xanh (patient/clinic/appointment/encounter/common 726, work-shift-assignment + pricing + drug đều xanh); có ca cô lập công ty B và đột biến cho từng chức năng; Chrome thật qua IP LAN HTTP: Bảng giá 29/29 (`scripts/ui-audit/price-list-import-check.cjs`), Lịch làm việc 27/27 (`schedule-import-check.cjs`), công tắc CCCD 10/10 (`adult-national-id-toggle-check.cjs`). Full API cả bộ (~2.500 ca) KHÔNG chạy lại phiên này — chạy 1 lượt (tắt dev server trước, ~7 phút) khi có dịp; CI sẽ chạy.

## 4. Chưa làm / chưa kiểm (nói rõ)
- **Môi trường thật**: NAS Synology/ARM64 (DS423), DSM Reverse Proxy HTTPS, VPS Let's Encrypt, Windows sạch — chưa kiểm cho GĐ4–GĐ7 và công tắc CCCD (chỉ GĐ3 từng kiểm 4 nền tảng, #306 bổ sung). Cần chạy lại bộ kiểm 4 nền tảng (`feedback_real_e2e_all_platforms`) khi giao khách.
- Lịch làm việc: chưa thử bằng Chrome luồng **tháng đã khoá bảng ca** (máy chủ chặn ở bước xác nhận bằng `assertMonthWritable`, chưa có test riêng cho đường nhập). Liều mẫu: chưa chạy Chrome riêng (chỉ đổi một dòng chữ "4 sheet").
- Liên thông đơn thuốc quốc gia: số CCCD là dữ liệu gửi kèm; cổng thật chưa kiểm xem có bắt buộc CCCD không (hỏi đơn vị vận hành, `docs/product/prescription-interop-questions.md`).
- **IP thật ở NAS** (DSM Reverse Proxy HTTPS, `TRUST_PROXY_HOPS=2`, cổng web gắn `127.0.0.1`, hướng dẫn vào `docs/Deploy.md`, kiểu cài "NAS Synology" cần mockup) và đo IP VPS/SaaS — việc treo của #307, chưa làm. PC Windows: chủ dự án chọn "Không xác định".
- Có thể làm sau: thoát `%`/`_` cho ~50 repository dùng `contains` (dùng `escapeLikePattern`); ngăn kéo menu di động (cần mockup); nhãn nhóm nghi trùng ở Lịch làm việc đang là khuôn chung "Nghi trùng 1 / 2 · …" (mockup chỉ có phần sau — chủ dự án chưa xem các chỗ khác mockup của GĐ5/GĐ6 ở #310, #311).
- Việc cũ không đổi: S6-02/S6-04 rồi phát hành `1.0.0`; hạ tầng SaaS (chờ báo giá); chữ ký điện tử bệnh án (làm sau); gói Nhi khoa (tạm dừng); thêm số liên hệ hỗ trợ vào `HUONG-DAN-CAI-DAT.txt` rồi chia sẻ `giao-khach-0.9.7`; gỡ luật tường lửa "NEXAMed LAN test 8181" (cần Administrator); thông tin bản quyền trang Cập nhật phần mềm.

## 5. Bẫy đã gặp (đọc trước khi làm)
- **Heredoc `<<'EOF'` trong Bash lỗi khi nội dung có nhiều dấu nháy/backtick** ("unexpected EOF"): ghi file bằng công cụ Write rồi `node file.mjs`; script vá dùng chuỗi thuần, khớp ĐÚNG MỘT lần (bài học cũ vẫn đúng).
- **Zod 4**: `new ZodError(...)` KHÔNG là `instanceof Error` nên bộ lọc lỗi trả 500; muốn trả 400 phải để schema `.parse()` tự ném (xem `PatientService.createPatient`).
- **Tên sheet Excel không được chứa `/`** (ExcelJS ném lỗi): test dùng "Tháng 9-2026"; bộ đoán tháng nhận "Tháng 9/2026", "T11-2026", "Tháng 11 2026" trong ô ghi chú.
- **Công tắc cấu hình là ô tích ẩn** (`ToggleSwitch` ở `GeneralConfigPane.tsx`): kịch bản Chrome dùng `input[aria-label=…]` + bấm vào nhãn cha, không dùng `getByRole('switch')`; nhãn khối viết hoa bằng CSS nên so chuỗi dùng cờ `/i`.
- **Máy dev**: `config.json` do `pnpm dev:lan` tự khôi phục — tắt bằng `taskkill` thì kiểm `git status apps/web/public`; API dev thử chạy cổng 3002 (`PORT=3002 pnpm run dev` trong `apps/api`) + `LAN_API_TARGET=http://localhost:3002 pnpm dev:lan` (web 5174); container Postgres dev `nexamed-postgres-1` (cổng 5433) hay bị dừng — `docker start nexamed-postgres-1`. `playwright-core@1.49.1` cài ở thư mục tạm (không đưa vào repo), IP LAN máy dev đổi thường xuyên (lần này `192.168.1.114`). Kịch bản kiểm đọc DB bằng `docker exec nexamed-postgres-1 psql` (chỉ ĐỌC).
- Test "đạt" mà danh sách rỗng là đạt giả — luôn kiểm đột biến (tạm bỏ logic, test phải đỏ rồi khôi phục).
- `docs/DECISIONS.md` ~55 KB sau khi cắt; ngưỡng cắt tiếp ~150 KB.

## 6. Việc chờ chủ dự án / bên ngoài
Xem mục 4. Cần chủ dự án: xem các chỗ khác mockup của #310/#311; quyết định khi nào dựng gói `0.9.8` (đã có nhiều thay đổi từ `0.9.7`: nhập Excel đa bước, công tắc CCCD, Lịch sử đăng nhập, mật khẩu tạm — cần `apps/api/release-notes/0.9.8.json` trước khi chạy `node scripts/release.mjs`); thông tin liên hệ hỗ trợ; báo giá hạ tầng SaaS.

## 7. Quy tắc chủ dự án nhắc (đã ghi memory)
Chức năng mới phải **test thao tác THẬT** (Chrome thật, file/DB thật, qua bản cài, nâng cấp từ DB cũ) và chạy được ở **4 nền tảng NAS/VPS/PC on-prem/SaaS**, nói rõ cái nào chưa kiểm thật; mockup bám sát tuyệt đối và báo mọi chỗ khác mockup; không tự cắt mockup đã duyệt; tính năng không phải phòng khám nào cũng dùng → công tắc cấu hình (mặc định BẬT nếu pilot đang dùng); trước push chạy `pnpm typecheck` + `pnpm lint`; trả lời tiếng Việt, mã gọn; kiểm tenant + chi nhánh cho mọi chức năng mới.
