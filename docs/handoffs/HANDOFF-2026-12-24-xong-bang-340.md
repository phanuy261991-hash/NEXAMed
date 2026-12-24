# Bàn giao 24/12/2026: xong #340 (bảng kiểu mới), sửa xuất Excel khi máy bận

## Trạng thái

- Đã push `master` đến `34d9b16f`, CI xanh cả `build` và `pool-stress`. Chưa phát hành (bản mới nhất `0.10.3`), không có việc dở dang trong mã.
- #340 xong cả 7 đợt; các phần từng ghi "chưa đo" đã đo trên công ty thử và đạt (`CHANGELOG.md` 24/12 phần 3).
- Xuất Excel và tải file mẫu ở 8 chức năng không còn báo 500 khi máy bận. Chức năng xuất Excel mới phải theo mẫu `DrugImportService.buildExport()`, có test chặn.

## Việc kế tiếp

Chưa có việc nào được giao. Các hướng đang chờ chủ dự án chọn:

- Phím tắt hai nhóm còn lại (#346): Cận lâm sàng/tiêm/bán gói/lịch hẹn/bệnh nhân; phiếu kho/quỹ. Chủ dự án dặn: không lạm dụng phím tắt, chỉ thêm khi lợi rõ rệt.
- Gói Nhi N5 (cần mẫu bệnh án gốc), N6: phải có mockup được duyệt trước.
- Phát hành bản mới gom các thay đổi sau `0.10.3`.

## Chờ chủ dự án trả lời

- Có thêm phiếu xuất thuốc mẫu cho Hòa Hưng để tab Đã phát, Lãi gộp có số liệu không.
- Cách chia lãi gộp của gói dịch vụ (xem `docs/TASK.md`).
- Hộp bán gói nhanh (`QuickPackDialog`) chưa có cảnh báo thiếu hàng; khối "Gói chức năng bổ sung" ở trình cài đặt; nhiệt độ bảo quản vắc-xin.
- Mỗi lần nhập tối đa 2.000 mặt hàng, nên file xuất của phòng khám lớn hơn phải chia nhỏ mới nhập lại được. Chưa hỏi có cần nâng giới hạn không.

## Bẫy

- **Máy dev chỉ có 7,8 GB RAM.** Full test API chạy hai phần song song làm hết bộ nhớ: test quá 30 giây, lint sập mã 134, dễ tưởng là lỗi mã. Cách chạy được (khoảng 25 phút): tắt dev server và Chrome kiểm thử, rồi lần lượt `npx vitest run --shard=N/4 --maxWorkers=3` với N = 1 đến 4, xong mới chạy lint.
- **Kịch bản Chrome**: API từ mã mới chạy `PORT=3101 node dist/main.js` (từ `apps/api`), web `LAN_API_TARGET=http://localhost:3101 node scripts/dev-lan.mjs` (5174). Tối đa 2 kịch bản cùng lúc, nếu không Vite quá tải và hiện "Không tải được ứng dụng".
- Dữ liệu cho kịch bản: `scripts/ui-audit/audit-seed.cjs base|partner|history`. Mỗi kịch bản `lab-partner-*` cần một lượt `partner` mới; `partner` bật công tắc "Dùng đối tác xét nghiệm", xong phải tắt lại (đang TẮT). `lab-partner-awaiting-check.cjs` đăng nhập bằng `rl.doctor`.
- Đo tốc độ ở CPU chậm phải lấy trung vị nhiều lượt trên bản production, một lượt dao động cả giây.
- Kịch bản đối chiếu tiền so phần chênh trước/sau nên phải chạy một mình. `invoice-payment-check.cjs` ca 5 có CHỐT CA đang mở của `dev.admin` ở công ty thử.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`), không trả về Hòa Hưng. Dữ liệu `KIEM*` chỉ tạo ở công ty này; hiện có vài lượt khám dở do bộ dựng lỗi lúc đầu, không phải lỗi phần mềm.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
