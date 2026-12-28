# Bàn giao 28/12/2026: xong Đợt 3 kê đơn Thông tư 26, bắt đầu S0 gói Sản phụ khoa

## Trạng thái

- **Kê đơn Thông tư 26/2025 (#356)**: Đợt 1 đến 3 xong, lát cuối (sổ thuốc “N”, “H” nhận lại) là commit `43e5410c`. Chưa phát hành. Đợt 4 (liên thông với cổng thật) chưa giao làm.
- **Gói Sản phụ khoa**: mockup S0 **đã duyệt 28/12/2026** (https://claude.ai/artifact/S6A9QaJ4jQFS6MmDT9s1y8, 12 màn). Câu chốt ở `docs/product/obgyn-pack-plan.md` mục 7, số 9 đến 17.

## Việc kế tiếp

**Làm trước S0** (chủ dự án đồng ý 28/12, commit riêng): phiếu nhập hoàn trả lập tay có thuốc “N”, “H”, tiền chất thì bắt buộc chọn phiếu xuất gốc (đổi #195 cho riêng nhóm này); ô chọn phiếu gốc tìm trên máy chủ, tìm được cả khi không biết mã phiếu.

**Viết mã S0.** Thứ tự: cơ sở dữ liệu và API, rồi giao diện. Điểm dễ quên:

- Ba ô loại phòng khám đều bỏ tích được, còn ít nhất một. Chi nhánh bật một loại thì ẩn ô Chuyên khoa. Không loại nào hợp thì để trống cho lễ tân chọn.
- `resolveEncounterSpecialty` (`packages/shared/src/specialty.ts`) hiện lấy loại đầu tiên khác Đa khoa; phải đổi vì chi nhánh có nhiều loại.
- Tra khả năng chuyên khoa ở màn khám theo loại của **lượt khám**, không theo chi nhánh.
- Bệnh án in: cả ba loại đều ra MS 15/BV-01, tra bảng "chuyên khoa → mẫu", mã mẫu lưu lúc ký.
- Tab Hồ sơ bệnh án: khung danh sách rộng 340px, cuộn riêng, mỗi hồ sơ hiện 5 lượt mới nhất.
- Phiếu khám phụ khoa làm ở S1, không phải S0.

## Chờ chủ dự án trả lời

- Cài thử gói `0.11.0` lên `C:\NEXAMed-onprem-test` trước khi giao khách; có cần ảnh từ `seed-demo-documents.mjs` không.
- Phím tắt hai nhóm còn lại (#346); giới hạn nhập 2.000 mặt hàng; cách chia lãi gộp của gói dịch vụ; cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Giấy phép mã ATC của WHO; bác sĩ nhi đối chiếu số liệu WHO; bác sĩ sản thẩm định mốc sàng lọc; mã Z69.64/65; chữ ký điện tử bệnh án (mốc 31/12/2026).
- **N9 liên thông tiêm chủng** cần tài khoản và tài liệu API từ Sở Y tế: tên trường đăng nhập và token, cách gửi mũi tiếp, sửa mũi, chống gửi trùng, danh sách kháng nguyên, khai IP. Tới khi thử thật, phòng khám vẫn phải nhập thẳng lên hệ thống quốc gia.
- Chưa xem trên Chrome: phiếu chốt ca khổ K80, hộp kết thúc ngày. Ca `PCC2612000003` ở Hòa Hưng để mở, đừng tự chốt.

## Bẫy

- **Máy dev 7,8 GB RAM.** Full test API chia `--shard=N/4`, chạy hai làn (khoảng 30 phút), tắt máy chủ dev và Chrome. Chụp ảnh Chrome cùng lúc từng trùng với một ca đỏ vì giao dịch vượt 5 giây; chạy lại riêng thì xanh.
- **Thêm loại mã** (`business-code.ts`) phải sửa cả số đếm lẫn danh sách trong `business-code-http.spec.ts`.
- **Thêm quyền mới**: chạy `pnpm --filter @nexamed/api run db:seed` rồi khởi động lại hẳn API, nếu không quyền không hiện.
- **Thêm nhật ký** phải có nhãn tiếng Việt cho hành động và loại bản ghi (`packages/shared/src/audit/`); chạy trước `audit-labels-coverage.spec.ts`.
- **Kiểm Chrome qua IP LAN**: IP máy dev đổi theo mạng (28/12 là `192.168.5.66`), xem lại trước khi chạy. Dừng `pnpm dev:lan` đột ngột thì `config.json` không tự khôi phục, lấy lại từ `config.json.lan-backup`.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`). Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- **Dữ liệu cho kịch bản**: `scripts/ui-audit/audit-seed.cjs base|partner|history`; `partner` bật công tắc đối tác xét nghiệm, xong phải tắt.
- **Quét quyền** (khoảng 12 phút): đặt `UI_AUDIT_TENANT` là công ty thử; `UI_AUDIT_ONLY` viết không có `/` ở đầu trong Git Bash. Có màn hoặc quyền mới thì chạy lại trước khi phát hành.
- Bỏ quyền của vai trò qua API phải gửi `none`; API chỉ đổi dòng được gửi.
- `vaccination-interop-check.cjs` tự dựng máy chủ giả; không gọi hệ thống quốc gia thật khi kiểm.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
