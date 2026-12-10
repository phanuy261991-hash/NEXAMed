# HANDOFF — chốt phiên 2026-12-10 (N2 tăng trưởng WHO: lõi + API + giao diện XONG, đã push)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo.

## 1. Trạng thái
- HEAD `master` = `599d2dfa` (đã push). Cây làm việc sạch, trừ thay đổi bàn giao này (bản 12-09 đã `git mv` sang `docs/archive/handoffs/`, `CURRENT.md` dòng 5 đã trỏ bản mới) — **chưa commit**, chờ chủ dự án bảo.
- N2 đã làm đủ mockup (8 bảng): tab "Tăng trưởng", khung ở màn khám thu gọn được, hộp biểu đồ, hộp sinh hiệu hiện Z ngay khi gõ, bản in A4 (audit `kind: 'GROWTH'`), 6 trạng thái. Chi tiết: `docs/DECISIONS.md` #333, `ui-guidelines.md` mục 4.11, `docs/CHANGELOG.md` 10/12.
- Kiểm Chrome thật qua IP LAN bằng `scripts/ui-audit/growth-check.cjs` (đạt hết); 1280/1920/2560 không tràn; font ≤ semibold.
- Chủ dự án đã xem số liệu thật trên giao diện (dữ liệu mẫu bên dưới) và phản hồi một lần: hộp sinh hiệu không để dạng dọc → đã nới `max-w-2xl`, tóm tắt Z nằm ngang.

## 2. Tự quyết đã báo, nhớ giữ
- Web KHÔNG import giá trị từ `@nexamed/core`/`@nexamed/shared` (chỉ type) → mọi Z/phân vị/đường chuẩn do API tính (`/growth/by-patient/:id`, `/preview`, `/reference-curve`).
- Tab chỉ hiện khi công ty có chi nhánh Nhi + bé ≤ 19 tuổi (`GROWTH_MAX_AGE_YEARS`) + có `encounter.read_clinical`. Không thêm quyền mới.
- Lưu trạng thái thu gọn khung màn khám ở `localStorage` có try/catch (an toàn LAN HTTP), khoá `nexamed.consult-frames.<userId>`.
- `GrowthPrintView.tsx` đặt tên đuôi `PrintView` để được dùng `font-bold` (ESLint chỉ miễn cho tệp này).

## 3. Việc kế tiếp
1. Đối chiếu giới hạn "không thể xảy ra" (WFA −6…+5, LHFA −6…+6, còn lại −5…+5) và ngưỡng nhãn với tài liệu diễn giải WHO bản gốc.
2. Quét phân quyền theo vai trò (`rl.<vai trò>` / `12345678`, ma trận quyền): lễ tân không được thấy tab/khung.
3. Xem CI của `599d2dfa`.
4. Kiểm lưu sinh hiệu thật → tab Tăng trưởng tự làm mới, bằng tài khoản CÓ quyền ghi sinh hiệu (`dev.admin` hiện báo "Bạn không có quyền thực hiện thao tác này." ở bước lưu — lỗi quyền có sẵn, không phải của N2).
5. Rồi N3 (liều theo cân nặng): cần mockup riêng + chủ dự án nói rõ "duyệt"/"làm đi". Sau đó N-HT → N4 → N5 → N6 (`docs/product/pediatric-pack-plan.md` mục 3b).

## 4. Môi trường máy dev còn lại
- Công ty thử `01a23273-51f5-78ff-a4bd-3643591a2b40` (`dev.admin` / `Dev@12345`): chi nhánh mặc định đang để **`pediatric`** — trả về `general` bằng `PATCH /branches/:id` khi xong.
- Dữ liệu mẫu (tiền tố "KIEMTT Mẫu", hệ thống không cho xoá): Nguyễn Minh An `01a25dcc-c925-758a-8d46-6de218cbb240` (lượt khám hôm nay `01a25dd1-d39c-7731-9b74-62b268a1890c`), Trần Bảo Ngọc (sinh non) `01a25dcc-d91f-72b6-8496-259b89888b69`, Lê Gia Hân `01a25dcc-e310-7d0b-9d54-961e796cfeb0`, Phạm Quốc Bảo `01a25dcc-ecf0-72d2-901c-d5ccc228c59c`. Mẫu cũ "KIEMTT <tên>" từ lần seed sai ngày vẫn còn.
- API dev (3001) và `pnpm dev:lan` (5174, `http://192.168.3.14:5174`, IP LAN đổi theo phiên) có thể còn chạy nền; dừng `dev:lan` để tự khôi phục `apps/web/public/config.json`.
- Script seed + playwright-core nằm ở scratchpad phiên (không trong repo), mất khi dọn tạm.
- Chạy lại kiểm UI: `PLAYWRIGHT_CORE=… UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/growth-check.cjs`.

## 5. Bẫy mới
- Tệp trong repo dùng CRLF: patch bằng script node chuẩn hoá `\r\n`→`\n`, sửa, rồi trả CRLF.
- Test API đọc `@nexamed/shared` từ `dist`: sau khi sửa shared phải `pnpm --filter @nexamed/shared build`, rồi `pnpm openapi:generate` + `pnpm api:codegen`.
- Chạy vitest trong gói bằng `npx vitest run` (không `pnpm --filter … exec vitest`). Full API ~1000 s → chạy nền; có 1 lần ENOBUFS chập chờn (chạy riêng thì qua).
- Đồng hồ giả (`scripts/demo-data/fake-clock.cjs`) có cache 100 ms → chờ ≥ 400 ms sau khi đổi tệp giờ. API `/reception/direct` đo theo giờ server; API không nhận `measuredAt` nên chuỗi nhiều ngày phải seed bằng đồng hồ giả. API phụ chạy `node --require scripts/demo-data/fake-clock.cjs dist/main.js` (`FAKE_CLOCK_FILE`, `PORT=3002`); `tsx` thiếu metadata decorator nên không dùng.
- Không có `pkill`: dừng tiến trình bằng PowerShell `Stop-Process` / `Get-NetTCPConnection`.
- Ca lỗi 503 ở GET hiện banner sau ~10–25 s (retry mặc định) → script kiểm chờ tới 25 s cho nút "Thử lại".
- Tạo bệnh nhân ≥ 18 tuổi qua API cần `nationalId`.
- Chỉ đạo còn hiệu lực từ bàn giao cũ: mockup chỉ là bố cục nhưng làm đủ mọi phần tử, chữ ngắn không HOA nhấn mạnh; danh mục nhỏ quản lý được; phân gói tính tiền làm SAU.
