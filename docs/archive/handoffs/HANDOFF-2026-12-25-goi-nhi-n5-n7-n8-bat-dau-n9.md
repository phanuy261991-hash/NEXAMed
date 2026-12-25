# Bàn giao 25/12/2026: xong N5, N7, N8 của gói Nhi, bắt đầu viết mã N9

## Trạng thái

- Đã push `master` đến `08b34969`, CI xanh cả `build` và `pool-stress`. Chưa phát hành (bản mới nhất `0.10.3`).
- N5 in bệnh án (#348), N8 phiếu hướng dẫn dùng thuốc (#351), N7 báo cáo Mùa bệnh + Tỷ lệ quay lại (#352) đã xong.
- **Đang làm: N9 liên thông tiêm chủng quốc gia + nhóm menu "Liên thông"**. Mockup 7 màn ĐÃ DUYỆT 25/12: https://claude.ai/artifact/GJFkfH4hbjGbCTQLx839Ft.

## N9: các điều đã chốt

1. Dựng đủ khung; bước gửi thật khoá cho tới khi thử được bằng tài khoản thật.
2. Tài khoản theo từng chi nhánh.
3. Dữ liệu còn thiếu nhập ở khối riêng trong hồ sơ bệnh nhân, chỉ hiện khi bật liên thông.
4. Thiếu thông tin vẫn tiêm được, có dòng nhắc "Thiếu N mục".
5. Gửi nền ngay sau khi ký mũi tiêm, chỉ gửi mũi ký từ lúc bật.
6. Phòng khám tự nhập "Tên vắc-xin gửi đi" và "Kháng nguyên" ở danh mục Vắc-xin; phần mềm không tự đoán.
7. Không gửi mũi tiêm nơi khác; chưa lấy lịch sử tiêm từ hệ thống quốc gia về. Mũi đính chính sau khi đã gửi có trạng thái riêng, không tự gửi lại.
8. Nhóm menu chính "Liên thông" (ngoài Quản trị) gồm "Đơn thuốc" (màn cũ, giữ đường dẫn) và "Tiêm chủng" (màn mới). Loại nào bật thì hiện mục đó, chưa bật loại nào thì ẩn cả nhóm. Khai tài khoản vẫn ở Quản trị › Cấu hình hệ thống.

Tài liệu API quốc gia (Quyết định 96/QĐ-PB) **không ghi** tên trường đăng nhập và tên trường token, cách gửi mũi tiếp theo cho người đã có, cách sửa mũi đã gửi. Phải hỏi đơn vị quản lý khi có tài khoản.

## Chờ chủ dự án trả lời

- Có phát hành bản mới (đề xuất `0.11.0`) gom các thay đổi sau `0.10.3` không.
- Phím tắt hai nhóm còn lại (#346); nâng giới hạn nhập 2.000 mặt hàng mỗi lần; cách chia lãi gộp của gói dịch vụ.
- Cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Bác sĩ nhi đối chiếu số liệu WHO; giấy phép mã ATC của WHO; số hỗ trợ và thông tin bản quyền; chữ ký điện tử bệnh án (mốc 31/12/2026).

## Bẫy

- **Máy dev chỉ có 7,8 GB RAM.** Full test API: tắt máy chủ kiểm và Chrome, chạy lần lượt `npx vitest run --shard=N/4 --maxWorkers=3` với N = 1 đến 4, xong mới lint. Chạy chồng thì test quá giờ, dễ tưởng là lỗi mã.
- **Thêm hành động nhật ký** phải thêm nhãn tiếng Việt ở `packages/shared/src/audit/action-labels.ts`, thiếu là CI đỏ.
- **Kịch bản Chrome**: build rồi chạy API `PORT=3001 COOKIE_SECURE=false node dist/main.js` (từ `apps/api`) và web `VITE_DEV_API_PROXY=http://localhost:3001 npx vite preview --port 5174 --host 0.0.0.0`. Tối đa 2 kịch bản cùng lúc. Bộ chọn Kỳ của báo cáo nằm trong hộp Bộ lọc.
- Dữ liệu cho kịch bản: `scripts/ui-audit/audit-seed.cjs base|partner|history`. `partner` bật công tắc "Dùng đối tác xét nghiệm", xong phải tắt lại (đang TẮT).
- Kịch bản đối chiếu tiền phải chạy một mình.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`), không trả về Hòa Hưng. Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- **Hai tờ in cùng nằm trên một trang sẽ chồng lên nhau khi in**: gỡ tờ không in khỏi trang trước (#351).
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
