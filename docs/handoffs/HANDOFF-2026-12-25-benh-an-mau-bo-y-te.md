# Bàn giao 25/12/2026 (bản 3): xuất toàn bộ bệnh án theo mẫu Bộ Y tế, quét quyền

## Trạng thái

- Đã push `master` đến commit bàn giao này; CI xanh tới `7bf9597d`. Lượt CI đêm 26/12 đỏ do test cắt ngày theo UTC, đã sửa. **Đã phát hành `0.11.0`** (tag `v0.11.0`), đã dựng gói `giao-khach-0.11.0`, chưa cài thử.
- **Rà bảng phân quyền (#355) xong**: phạm vi "Cá nhân", "Khoa/phòng" áp ở mọi API; bảng chỉ hiện mức có tác dụng; bỏ quyền "Sửa ghi chú SOAP". Có test quét chống tái phạm.
- **"Xuất toàn bộ bệnh án" (#354)**: mỗi lượt khám một bộ đúng mẫu MS 15/BV-01, có ô chọn khoảng ngày. Hai nút in bệnh án nay dùng chung một hàm, áp cho cả nội khoa lẫn nhi.
- **Quét quyền đủ mọi màn đã xong** (7 vai trò mặc định, 70 vai trò tuỳ biến), không cần chạy lại trước khi phát hành trừ khi có màn hoặc quyền mới. Chủ dự án chốt giữ nguyên 3 chỗ: lễ tân mở phiếu xuất kho không xem được tồn; bác sĩ, điều dưỡng mở phiếu nhập kho không xem được danh sách quỹ.
- **Chốt ca** (`d539b114`, `f2a12881`): "Hoàn tiền mặt" tách thành "Hoàn tiền khách" và "Chi khác"; "Tổng doanh thu ca" đổi thành "Thu ròng trong ca". Chỉ đổi nhãn và cách tách, số tiền không đổi. Chưa mở xem trên Chrome: phiếu khổ K80 và hộp kết thúc ngày (dùng chung bước tổng kết).
- **Dữ liệu ảnh bài 11 Ví tạm ứng** (`b07fed33`): `scripts/demo-data/seed-demo-cashier.mjs --wallet`, chạy lại không sinh trùng. Chế độ cũ (bài 10) của script chưa chạy lại sau khi sửa phần dùng chung.
- Công ty mẫu Hòa Hưng có ca `PCC2612000003` đang mở để chủ dự án thao tác tiếp; đừng tự chốt.
- **Gói Nhi đã viết xong mọi phần trong kế hoạch**; N9 (#353) mới thử với máy chủ giả.

## N9 còn lại, cần tài khoản và tài liệu API từ Sở Y tế

1. Đối chiếu tên trường đăng nhập và token (`username`/`password` đang là giả định), cấu trúc trả lời lỗi.
2. Hỏi cách gửi mũi tiếp theo cho người đã có, cách sửa mũi đã gửi, cách chống gửi trùng khi hệ thống trả lời quá giờ chờ.
3. Hỏi danh sách kháng nguyên và cách khai IP cho máy chủ tại phòng khám (thường không có IP cố định).
4. Tới khi thử được thật, phòng khám vẫn phải nhập thẳng lên hệ thống quốc gia; cần nói rõ khi bán gói Tiêm chủng.

## Việc kế tiếp

Mockup Đợt 1 và 2 của kê đơn theo Thông tư 26/2025 (https://claude.ai/artifact/RYVNCMNdsVJbeMc8LDHMXe; #356, `docs/product/prescription-tt26-plan.md`) đang chờ duyệt, duyệt rồi mới viết mã. `seed-demo-documents.mjs` chưa chạy trên bộ dữ liệu mẫu hiện tại; chỉ chạy khi chủ dự án cần ảnh phần đó.

## Chờ chủ dự án trả lời

- Có cài thử gói `0.11.0` lên `C:\NEXAMed-onprem-test` trước khi giao khách không.
- Phím tắt hai nhóm còn lại (#346); nâng giới hạn nhập 2.000 mặt hàng mỗi lần; cách chia lãi gộp của gói dịch vụ.
- Cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Kiểm tự động menu mới có trong sơ đồ chức năng; file giới thiệu sản phẩm.
- Bác sĩ nhi đối chiếu số liệu WHO và ngưỡng vòng đầu ±5; giấy phép mã ATC của WHO; số hỗ trợ và thông tin bản quyền; chữ ký điện tử bệnh án (mốc 31/12/2026).

## Bẫy

- **Máy dev chỉ có 7,8 GB RAM.** Full test API: tắt máy chủ kiểm và Chrome, chạy lần lượt `npx vitest run --shard=N/4 --maxWorkers=3` với N = 1 đến 4 (khoảng 30 phút, trông như treo nhưng vẫn chạy). Tối đa 2 kịch bản Chrome cùng lúc.
- **Thêm nhật ký** phải có nhãn tiếng Việt cho cả hành động (`packages/shared/src/audit/action-labels.ts`) và loại bản ghi (`entity-type-labels.ts`). Chạy trước `npx vitest run src/common/audit-labels-coverage.spec.ts` trong `apps/api`, chỉ vài giây.
- **Kịch bản Chrome**: build rồi chạy API `PORT=3001 COOKIE_SECURE=false node dist/main.js` (từ `apps/api`) và web `VITE_DEV_API_PROXY=http://localhost:3001 npx vite preview --port 5174 --host 0.0.0.0`.
- `vaccination-interop-check.cjs` tự dựng máy chủ quốc gia giả ở 127.0.0.1. Không gọi hệ thống quốc gia thật khi kiểm.
- Dữ liệu cho kịch bản: `scripts/ui-audit/audit-seed.cjs base|partner|history`. `partner` bật công tắc "Dùng đối tác xét nghiệm", xong phải tắt lại. Kịch bản đối chiếu tiền phải chạy một mình.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`), không trả về Hòa Hưng. Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- `apps/web/dist/config.json` (bản build, không vào git) đang trỏ công ty mẫu Hòa Hưng qua `http://192.168.56.1:5174`. Build lại web là mất, phải chép lại nếu còn cần.
- Seed cần giờ quá khứ cho cả `created_at`: đặt `FAKE_CLOCK_DB=1` cùng `fake-clock.cjs` (README demo-data).
- **Quét quyền** (khoảng 12 phút, 2 nhánh song song): `UI_AUDIT_TENANT` đặt công ty thử vì `dist/config.json` đang trỏ Hòa Hưng. Trong Git Bash, `UI_AUDIT_ONLY` viết không có dấu `/` ở đầu, nếu không sẽ bị đổi thành đường dẫn Windows.
- **Test bỏ quyền của vai trò**: API lưu ma trận chỉ đổi dòng được gửi, muốn bỏ phải gửi `none`.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
