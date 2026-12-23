# Bàn giao 22/12/2026: Kế hoạch vắc-xin (#345) xong, gồm tính theo lô và đồng bộ bảng báo cáo

## Trạng thái

- Đã commit và push master: báo cáo Tiêm chủng (#344), kế hoạch vắc-xin (#345), tính theo từng lô, rà 10 cỡ màn hình, tiêu đề bảng báo cáo không viết hoa. Chưa phát hành (bản mới nhất `0.10.3`). Kết quả kiểm: CHANGELOG 22/12 phần 6.
- Không còn việc dở trong working tree.

## Chỉ đạo chủ dự án

- Bản beta/chính thức chứa Báo cáo + Kế hoạch vắc-xin: **"chưa cần"**.
- Giữ ba phần thêm ngoài mockup về liều sẽ hết hạn; đồng bộ tiêu đề bảng báo cáo và vị trí chip bộ lọc (cả hai ghi ở DECISIONS #345).

## Việc kế tiếp (chờ chủ dự án chọn)

- Hộp bán gói nhanh (`QuickPackDialog`) chưa có cảnh báo thiếu hàng.
- Khối "Gói chức năng bổ sung" ở màn "Hoàn tất" của trình cài đặt.
- N5 (cần mẫu bệnh án gốc), N6; nhiệt độ bảo quản vắc-xin; mũi "Không tiêm được" có hoá đơn quay về "chưa thu".
- Bảng danh sách #340: còn ~130 tệp, gồm cả các màn mở từ Báo cáo mà tiêu đề vẫn viết hoa (Nhật ký kiểm toán, các màn Kho, Công nợ nhà cung cấp).

## Bẫy

- **Kịch bản Chrome**: API dựng từ mã mới chạy cổng 3101, web `LAN_API_TARGET=http://localhost:3101 node scripts/dev-lan.mjs` (5174). Phiên này đã tắt cả hai và xoá bản dựng tạm `apps/api/dist-check`. Chạy tối đa 2–3 kịch bản cùng lúc, riêng `vaccine-plan` chạy một mình: Vite quá tải thì hiện màn "Phần mềm vừa được cập nhật", dễ tưởng là lỗi thật.
- `dev:lan` bị tắt ngang thì không tự khôi phục `apps/web/public/config.json`; bản đúng nằm ở `config.json.lan-backup` cạnh nó (phiên này đã khôi phục).
- Full API chạy cùng việc nặng khác: `diagnosis-suggestion-http.spec.ts` từng đỏ vì transaction quá 5 giây (`invoice.repository.ts:275`), chạy riêng thì đạt.
- Công ty thử trên DB dev: `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`); dữ liệu `KIEM*` chỉ tạo ở đây. Không thêm dữ liệu giả vào bản cài on-prem trên máy dev.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint: đưa đường dẫn đó vào lệnh eslint là cả lệnh báo lỗi.
- Sửa tệp giao diện khi kịch bản Chrome đang chạy làm trang nạp lại giữa chừng và báo lỗi giả.
- `revenue-report-check.cjs`, `operations-report-check.cjs` đăng nhập vào công ty trong `config.json` bằng tài khoản của công ty thử, nên phải trỏ `config.json` sang công ty thử mới chạy được.
