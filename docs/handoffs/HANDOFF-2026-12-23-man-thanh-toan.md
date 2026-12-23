# Bàn giao 23/12/2026: màn thanh toán mới (#346) và bảng nhóm tiền (#340 đợt 1)

## Trạng thái

- Xong và push master: #340 đợt 1 nhóm tiền (`19af2566`), màn thanh toán mới + thu gộp (#346). Chưa phát hành (bản mới nhất `0.10.3`).

## Chỉ đạo chủ dự án

- #340: "Được, làm tiếp Kho". Thứ tự: Kho (~28 bảng trong `features/inventory`) → Danh mục thuốc → các mảng còn lại gồm Nhật ký kiểm toán; mỗi đợt kiểm Chrome LAN, commit riêng, liệt kê bảng gộp cột.

## Chờ chủ dự án trả lời

- Có thêm phiếu xuất thuốc mẫu cho Hòa Hưng để tab Đã phát, Lãi gộp có số liệu không.
- Cách chia lãi gộp của gói dịch vụ (xem `docs/TASK.md`).
- Hộp bán gói nhanh (`QuickPackDialog`) chưa có cảnh báo thiếu hàng; khối "Gói chức năng bổ sung" ở trình cài đặt; N5 (cần mẫu bệnh án gốc), N6; nhiệt độ bảo quản vắc-xin.

## Bẫy

- **Kịch bản Chrome**: API dựng từ mã mới chạy `PORT=3101 node dist/main.js` (từ `apps/api`), web `LAN_API_TARGET=http://localhost:3101 node scripts/dev-lan.mjs` (5174). Chạy tối đa 2 kịch bản cùng lúc: Vite quá tải hiện màn "Không tải được ứng dụng", dễ tưởng là lỗi thật.
- Kịch bản đối chiếu tiền so theo PHẦN CHÊNH trước/sau, nên phải chạy một mình, không có ca thu tiền khác chen vào. `vaccine-pack-seed.cjs` nhận `SEED_API=http://localhost:3101`.
- `invoice-payment-check.cjs` ca 5 có CHỐT CA đang mở của `dev.admin` ở công ty thử; chạy lại một ca bằng `CASE="ca 5"`.
- `innerText` của hàng nhãn/số tiền không luôn có khoảng trắng ở giữa: mẫu chờ chữ dùng `\s*`.
- Bộ quét cỡ màn không thấy cột bị khuất trong bảng tự cuộn ngang: phải đo `scrollWidth` của khung bảng.
- `dev:lan` bị tắt ngang thì không tự khôi phục `apps/web/public/config.json`; bản đúng ở `config.json.lan-backup` cạnh nó.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint. Dữ liệu `KIEM*` chỉ tạo ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`).
