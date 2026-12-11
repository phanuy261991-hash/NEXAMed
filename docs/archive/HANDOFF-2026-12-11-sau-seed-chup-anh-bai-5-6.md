# HANDOFF — chốt phiên 2026-12-11 (seed chụp ảnh bài 5 + bài 6, sửa nhật ký/giao diện nhỏ)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo. Chủ dự án hay đưa yêu cầu dạng khối dán sẵn ("Dựng dữ liệu mẫu cho buổi chụp ảnh bài N…"): luôn MỞ RỘNG `scripts/demo-data/`, không tạo đường seed mới, không SQL, không sửa schema.

## 1. Trạng thái
- `master`: `1e16972e` (chấm số sidebar, cột STT kết quả cận lâm sàng, `seed-demo-photoshoot.mjs`) đã push, CI xanh (cả `8744d28d`). **Commit cuối phiên** (nhật ký `occurredAt`, nhãn "Đính chính hồ sơ khám", dịch ô Trước/Sau, `seed-demo-signed-record.mjs`, CHANGELOG/DECISIONS #337/CURRENT, handoff này) **CHƯA xem CI** — đọc lại (chỉ đọc) bằng token Git Credential Manager (memory `reference_open_pr_via_git_credential`; `GET /repos/phanuy261991-hash/NEXAMed/actions/runs?head_sha=<SHA đầy đủ>`). Nghi đầu tiên nếu đỏ API: test nhật ký (`audit-log.helper.ts`).
- Kiểm trước push: `pnpm typecheck` + `pnpm lint` toàn cục sạch; test API nhật ký 10/10, web audit 6/6, shared 159. KHÔNG chạy full API (chỉ sửa 1 dòng ghi nhật ký + nhãn).
- Máy dev: API 3001 do tôi khởi động lại bằng `cd apps/api && NODE_ENV=production PORT=3001 COOKIE_SECURE=false node dist/main.js` (bản build có `occurredAt`); web `pnpm --filter @nexamed/web dev` chạy nền cổng 5173; API phụ 3002 TẮT. Chủ dự án báo "đã xử lý xong" phần dữ liệu demo (lý do đính chính gõ sai "chuẩn đoán") — tôi KHÔNG biết họ dựng lại hay đính chính lại; kiểm lại trước khi chụp nếu cần. Công ty hiện tại tên "Phòng khám Đa khoa Mẫu" (đổi qua seed bài 5), các thông tin còn lại vẫn Hòa Hưng.

## 2. Hai seed chụp ảnh
- **Bài 5** `seed-demo-photoshoot.mjs`: hàng đợi bs.quocviet (4 chờ riêng + 2 hàng chờ chung Khoa Nội tiết, giờ rải sáng, không trùng phút), ca A đang khám (sinh hiệu chuẩn, khám bộ phận + chẩn đoán ICD-10 để trống, Công thức máu đã duyệt có chỉ số bất thường) và ca B nhãn "Có kết quả mới". Nhãn là CỜ trong DB (`doctor_seen_at IS NULL`), không realtime; tắt khi bác sĩ phụ trách mở tab kết quả; bật lại bằng `--rearm` (duyệt thêm xét nghiệm; còn ít xét nghiệm dự phòng — hết thì dựng lại). Phụ thuộc giờ trong ngày; bộ seed cũ để thừa vài người "đang khám" của bs.quocviet (đã hoàn tất bớt).
- **Bài 6** `seed-demo-signed-record.mjs`: lượt khám đã ký lùi 6 ngày (BN Kiều Thị Thu Trang `0903115530`, E04.1), 1 đính chính có lý do, nhật ký nhiều ngày/3 tài khoản. Cần API phụ 3002 nạp `fake-clock.cjs` (lệnh đầu tệp). Trạng thái đọc từ NHẬT KÝ để chạy lại không ghi thêm dòng.

## 3. Bẫy
- Giờ nhật ký: Prisma `@default(now())` do engine đặt, đồng hồ giả KHÔNG đổi được → đã sửa `writeAuditLog` truyền `occurredAt: new Date()` (#337). Mọi GET có `@AuditView` (mở hồ sơ khám/bệnh nhân) tự ghi thêm dòng "Xem…" — kể cả khi seed/kiểm bằng script; chạy thử nhiều lần để lại dòng XEM thừa KHÔNG xoá được (chỉ dựng lại sạch bằng `rebuild-demo.mjs --yes`, rồi chạy lại hai seed).
- `PUT /encounters/:id/clinical-orders` thay TOÀN BỘ: dòng đã lưu/đã thu phải gửi kèm `id` (không thì bị coi là gỡ → 409 `CLINICAL_ORDER_ITEM_LOCKED`). `PUT clinical-note` bắt buộc "Chẩn đoán sơ bộ" có chữ (ô khác để chuỗi rỗng được). Đánh dấu đã xem: `POST /encounters/:id/clinical-orders/results-seen`. API không giới hạn 1 người đang khám/bác sĩ (màn có câu "Chỉ 1 bệnh nhân đang khám cùng lúc" nhưng chỉ là chữ).
- Nhật ký trên màn: không có bộ lọc theo loại hành động, bị chen đầy dòng "Đăng nhập thành công"/"Xem…"; lọc theo bệnh nhân (gõ tên → chọn gợi ý → Xong) mới thấy dòng đính chính, mở mũi tên để xem Trước/Sau.
- Playwright kiểm giao diện: `playwright-core` ở `C:/Users/Administrator/AppData/Local/Temp/pw-ui/node_modules/playwright-core`; mỗi lần script đăng nhập thêm dòng nhật ký (dùng tiết kiệm). Vá file CRLF bằng script Node thay chuỗi thuần (`split(from).length === 2`), không here-doc/`sed` có dấu `\`.

## 4. Việc kế tiếp (chờ chủ dự án chọn)
1. Xem CI commit cuối phiên; xanh thì sửa dòng "CI GitHub xanh đến …" trong `CURRENT.md`.
2. Chưa có việc đang dở. CHƯA làm, cần mockup + duyệt rõ ràng nếu chủ dự án muốn: **màn xem BẢN GỐC sau đính chính** (hiện chỉ có ô "Trước khi sửa" ở nhật ký, cần `audit_log.read`); lưu trước/sau cho "Sửa hồ sơ bệnh nhân" (hiện không có mũi tên chi tiết); bộ lọc theo loại hành động ở nhật ký.
3. Gói Nhi còn: N-HT, N4 sổ tiêm chủng + kho vắc-xin, N5 mẫu bệnh án nhi, N6 hồ sơ quản lý dài hạn — mỗi cái cần MOCKUP RIÊNG, chờ "duyệt"/"làm đi" (`pediatric-pack-plan.md` mục 3b, #332). "Cần chủ dự án" và "Ưu tiên thấp" ở `CURRENT.md` vẫn nguyên.
4. Ngưỡng tài liệu: `DECISIONS.md` ~149 KB (ngưỡng 150 KB) — lần ghi kế tiếp PHẢI cắt phần cũ nhất sang `docs/archive/` trước; `CHANGELOG.md` ~105 KB (vừa cắt 28–31/10 sang `docs/archive/CHANGELOG-2026-10-28-den-10-31.md`).
