# HANDOFF — chốt phiên 2026-12-12 (#338 đã push; gói Nhi N-HT (#339) code XONG, CHƯA commit)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, CHỈ commit/push khi chủ dự án bảo (đuôi commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`).

## 1. Đã push
#338 trọn (kho hoạt chất, tương tác hai tầng QĐ 5948, Excel, thuốc bệnh nhân đang dùng) — commit `07c919c2`. Còn treo: giấy phép mã ATC (WHO) chưa xác minh — PHẢI xác minh trước khi giao khách; nên có dược sĩ duyệt 701 cặp tương tác BYT.

## 2. N-HT (#339) — code + test + kiểm Chrome LAN XONG, CHƯA commit
Mockup https://claude.ai/artifact/8RjY14yPx33aqD5FUHuK3T (bản trên artifact còn dải gợi ý luôn hiện; thực tế đã đổi thành CÔNG TẮC mặc định TẮT theo chỉ đạo chủ dự án). Ba việc, áp mọi công ty: (1) khoảng tham chiếu xét nghiệm theo Ngày/Tháng/Năm (cột giữ tên `age_*_years`, thêm `age_*_unit`); (2) gợi ý ưu tiên trẻ dưới 2 tháng ở Tiếp nhận, công tắc ở Cấu hình chung; (3) Loại lịch hẹn (category `APPOINTMENT_TYPE` + `appointment.appointment_type_code`, seed 5 loại, cột "Loại" + bộ lọc ở Danh sách). Chi tiết: DECISIONS #339, CHANGELOG 12/12, ERD-3 v2.10.
Việc kế khi chủ dự án cho: (a) đọc kết quả test API đầy đủ (xem mục 3) rồi hỏi commit/push; (b) cập nhật mockup artifact nếu chủ dự án muốn; (c) N4 sổ tiêm chủng + kho vắc-xin cần mockup trước (`docs/product/pediatric-pack-plan.md` mục 3b).

## 3. Trạng thái kiểm
`pnpm typecheck`, `pnpm lint`, `pnpm db:check-schema` sạch; web 1076 test pass; core lab/reference-catalog pass; API: appointment + reception + seed-starter-catalogs pass (166 test), `appointment-type-http` 6/6, `reception-infant-priority-http` 3/3. Chạy full API trước push (dừng server dev trước).

## 4. Bẫy máy dev
- Tệp nguồn có thể là CRLF: vá bằng script Node chuẩn hoá `\r\n` (mẫu ở `$TEMP/ia/*.cjs`); `grep -c $'\r'` không đáng tin.
- Test tenant: `seedDefaultRolesForTenant` đã nạp danh mục mặc định cho MỌI tenant test (muốn tenant "không có danh mục" phải xoá tay).
- API dev cổng 3001 chạy: `pnpm --filter @nexamed/api build` rồi `cd apps/api && PORT=3001 node dist/main.js`; `prisma generate` lỗi EPERM khi API đang chạy (tắt API trước). Web `pnpm dev:lan` chạy nền (cổng 5174, truy cập qua IP LAN, ví dụ 192.168.1.114); chạy lần hai sẽ báo "Port 5174 is already in use" (bình thường).
- Quyền mới ở code: máy dev `pnpm --filter @nexamed/api run db:seed` + khởi động lại API + đăng nhập lại. Công ty mẫu `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`).
- Script Chrome: `PLAYWRIGHT_CORE=%TEMP%\pw-ui\node_modules\playwright-core`; ảnh chụp để scratchpad, KHÔNG đưa vào repo. Web chỉ import KIỂU từ `@nexamed/shared`.
- Mục "Cần chủ dự án / cần đơn vị ngoài" giữ ở `docs/CURRENT.md`.
