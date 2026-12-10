# HANDOFF — chốt phiên 2026-12-10 (N3 "Kiểm soát liều khi kê đơn" code XONG, chưa commit; kế tiếp: UX kê đơn + bước 0,1 mL)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo.

## 1. Trạng thái
- HEAD `master` = `c830fece`. **Toàn bộ N3 CHƯA commit** (schema + 2 migration `20261210090000_drug_dose_control`, `20261210100000_drug_dose_step`; core `dose-check`; port `DOSE_RULES_READER_PORT`; API drug/encounter/clinic; shared; web; docs; `scripts/ui-audit/dose-control-check.cjs`). Trước khi commit: chạy full API MỘT lượt (~1000 s, nền), `pnpm typecheck` + `pnpm lint` toàn cục, `pnpm db:check-schema` (đã đạt).
- Đã kiểm: web 1052 ca, core 25 ca `dose-check.spec`, API `prescription-dose-control-http.spec` 12 ca (cô lập 2 công ty — báo ĐẦU tổng kết), Chrome LAN `dose-control-check.cjs` đạt toàn bộ. Quét quyền theo vai trò (API, `rl.<vai trò>`): chỉ quản trị phòng khám sửa được quy tắc liều và hai công tắc; bác sĩ, điều dưỡng, lễ tân, kỹ thuật viên nhận 403 khi ghi; quản trị hệ thống không đọc được thuốc (403). Không thêm quyền mới.

## 2. Việc kế tiếp
1. **UX kê đơn — chủ dự án dặn "đừng quên"**. Câu hỏi của họ: chọn thuốc xong có nên hiện hộp hỏi "mấy lần/ngày, mỗi lần bao nhiêu, cách uống" rồi tự điền dòng thuốc thay cho bấm từng ô Sáng/Trưa/Chiều. Khuyến nghị của tôi (chưa nói với họ): KHÔNG hộp thoại từng thuốc (mỗi đơn 5–8 thuốc, thêm modal làm chậm); thay bằng **dòng nhập nhanh ngay trên dòng thuốc "Mỗi lần [ ] × [ ] lần/ngày × [ ] ngày"** tự rải vào Sáng–Trưa–Chiều–Tối theo mẫu chia buổi, vẫn sửa tay từng ô, Enter chuyển ô liền mạch; gợi ý mg/kg N3 đã nằm dưới hàng liều nên không phụ thuộc. Cần MOCKUP hai phương án để họ chọn, chờ "duyệt" rồi mới code. Hiện trạng: `DoseLineEditor.tsx`, `dose-controls.tsx` đã có liều mẫu (chip), `DOSE_PATTERNS`, nút ¼ ½ 1 2, kiểu "Khi cần".
2. **Bước liều 0,1 mL** chưa mở ở giao diện (chỉ ¼ và ½; máy chủ nhận cả 0,1). Muốn mở phải nới lưới ¼: CHECK của `prescription_item`/`prescription_template_item`/liều mẫu, `doseQuarterSchema`/`quartersPerBaseUnit`/`computePrescriptionExactQuarters` ở shared, `dose-period` ở liên thông, `parseDoseInput` + `DoseLineEditor` ở web, và ép bước theo từng thuốc ở máy chủ. Mockup đã duyệt CÓ tuỳ chọn 0,1 nên đây là thứ phải HỎI chủ dự án (làm ngay hay hoãn), không tự cắt. Gợi ý: làm.
3. Excel nhập/xuất quy tắc liều (đợt riêng, đã chốt làm sau); nhãn bước liều ở chi tiết thuốc hiển thị ¼/½.

## 3. Môi trường máy dev
- Công ty thử `01a23273-51f5-78ff-a4bd-3643591a2b40`: chi nhánh mặc định `general` (đã trả lại cuối phiên); `dev.admin` / `Dev@12345`; `dose-control-check.cjs` tạo dữ liệu thử tiền tố `KIEMLIEU` (thuốc, bệnh nhân, bác sĩ `kiemlieu.bs.*`) — hệ thống không cho xoá, công ty thử nên chấp nhận.
- API dev (3001, `pnpm --filter @nexamed/api dev`) và `pnpm dev:lan` (5174) có thể còn chạy nền; dừng `dev:lan` để khôi phục `config.json`. Chạy `prisma generate` khi nest watcher đang chạy sẽ lỗi EPERM (dll bị giữ) → tắt API trước.
- Chạy script Chrome: `PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/dose-control-check.cjs` (cài `playwright-core@1.49.1` ở thư mục tạm).

## 4. Bẫy
- Kê đơn là quyền `personal`: dựng lượt khám thử phải qua bác sĩ thử (`/users` với vai `doctor`), `reception/direct` cần `checkedInAt`, `start` cần đã thu tiền (`/billing/invoices/:id/pay`) hoặc `allowsDeferredPayment` + công ty bật "thanh toán sau". Chi tiết lượt khám + đơn: `GET /encounters/:id/consultation`.
- Hộp quy tắc vẽ bằng portal nhưng nằm trong cây React của form Thuốc: `submit` nổi bọt lên form cha → đã `stopPropagation`; hộp mới trong form lồng cũng phải vậy.
- Mục đơn đổi id sau mỗi lần lưu nháp → khớp kết quả kiểm liều theo `drugId`, không theo `itemId`.
- Tệp repo dùng CRLF: vá bằng script giữ nguyên xuống dòng; vitest trong gói chạy bằng `npx vitest run`.
- Chỉ đạo còn hiệu lực: bám mockup đã duyệt, đủ mọi phần tử, chữ ngắn không HOA nhấn mạnh; bản in đơn thuốc giữ nguyên; phân gói tính tiền làm SAU.
