# Bàn giao 29/12/2026: xong S0 đến S5 gói Sản phụ khoa

## Trạng thái

- **Gói Sản phụ khoa S0 đến S5 (#359–#364) đã lên `master`, chưa phát hành.** Đủ phần khám thai: loại phòng khám và hồ sơ gộp, tiền sử và phiếu khám, hồ sơ thai kỳ, khám thai và sổ khám thai, siêu âm, cảnh báo thuốc cho thai phụ và người cho con bú.
- **S5 giao với bộ quy tắc mặc định TRỐNG** (chủ dự án chốt 29/12): phòng khám tự thêm quy tắc, bộ mặc định bổ sung ở bản sau. Nơi điền: `apps/api/src/infrastructure/persistence/data/pregnancy-drug-default.data.ts`. Mỗi dòng phải có nguồn và người chuyên môn xem, không ghi theo trí nhớ. Nguồn dùng được ghi ở #364.
- Kê đơn Thông tư 26 xong Đợt 1 đến 3. Đợt 4 (liên thông với cổng thật) chưa giao làm.

## Việc kế tiếp

**Mockup "Liều trẻ em"** (danh mục nạp sẵn thứ tư). Chủ dự án đã chốt 8 câu, ghi ở `docs/TASK.md`; đăng mockup rồi chờ chữ "duyệt" mới viết mã. Ba danh mục đầu đã xong (#365).

- Dữ liệu liều phải tra từ nguồn công khai. NCBI Bookshelf chặn đọc tự động; Sổ tay WHO (Phụ lục 2) thử bản PDF ở `afro.who.int`. Chỉ ghi dòng đọc được ở bản gốc, bác sĩ xem lại.
- Quy tắc liều hiện gắn với từng thuốc (`drug_dose_rule`, #334); quy tắc theo hoạt chất cần bảng mới.

Sau đó S6 đến S9 của gói Sản phụ khoa.

## Chỉ đạo của chủ dự án

- Test và Chrome đạt thì commit, push thẳng `master`; CI xanh thì viết bàn giao rồi làm mockup lát kế tiếp.
- Mỗi lát: đưa đủ câu cần chốt để chọn, đăng mockup, chờ chữ "duyệt".
- Nút ở màn khám đổi thành "Mở phiếu siêu âm"; số đo chỉ nhập ở màn Kết quả cận lâm sàng.
- Mỗi chức năng mới phải thử rò rỉ dữ liệu (công ty khác, chi nhánh khác) và thử quyền bằng cách gọi thẳng máy chủ.

## Chờ chủ dự án trả lời

- Bác sĩ đọc lại câu chữ mẫu kết quả hình ảnh và lời dặn nạp sẵn (#365).
- Bác sĩ sản thẩm định: mốc sàng lọc, ngưỡng cảnh báo, công thức cân nặng ước tính và tuổi thai theo CRL, câu mẫu siêu âm.
- Cài thử gói `0.11.0` lên `C:\NEXAMed-onprem-test`; có cần ảnh từ `seed-demo-documents.mjs` không.
- Phím tắt hai nhóm còn lại (#346); giới hạn nhập 2.000 mặt hàng; cách chia lãi gộp của gói dịch vụ; cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Giấy phép mã ATC của WHO; mã Z69.64/65; chữ ký điện tử bệnh án (mốc 31/12/2026).
- N9 liên thông tiêm chủng: tài khoản và tài liệu API từ Sở Y tế. Tới khi thử thật, phòng khám vẫn nhập thẳng lên hệ thống quốc gia.

## Thấy nhưng chưa sửa

- Khối "Tiền sử sinh" có nút Thêm ở màn khám người lớn khi chi nhánh bật Nhi khoa.
- Mở hoặc tải lại hai trang quá nhanh có thể mất phiên đăng nhập.

## Bẫy

- **`CURRENT.md` sát ngưỡng 15 KB, `CHANGELOG.md` khoảng 113 KB (ngưỡng 120)**: cắt phần cũ trước khi ghi thêm nhiều.
- **Máy dev 7,8 GB RAM.** Full test API chia `--shard=N/4`, chạy hai làn, tắt máy chủ dev và Chrome.
- **`ultrasound-model.ts` có hai bản giống nhau** (`packages/shared`, `apps/web/src/features/ultrasound`), sửa một thì sửa cả hai; `obgyn-drift.spec.ts` so hai tệp.
- **Hai script `ultrasound-check` và `ultrasound-encounter-check` không chạy cùng lúc**: dùng chung mẫu kết quả và tài khoản tạm.
- **`pregnancy-drug-check.cjs`** và `drug-interaction-check.cjs` ở công ty thử: đặt `UI_AUDIT_USER=dev.admin`, chạy riêng, không chạy cùng lúc bộ test.
- API dev có thể tự khởi động lại một lần ngay sau khi bật, làm kịch bản Chrome dừng giữa chừng. Chờ ổn định rồi chạy; dừng dở thì trả loại phòng khám của chi nhánh thử về `general` và khoá các tài khoản `kiemsa.*`.
- **Dịch vụ cận lâm sàng chưa thu tiền thì không gọi vào phòng được**; kịch bản phải thu tiền trước.
- **Kiểm Chrome qua IP LAN**: IP máy dev đổi theo mạng (29/12 là `192.168.3.42`). Dừng `pnpm dev:lan` đột ngột thì lấy lại `config.json` từ `config.json.lan-backup`.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`). Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- **Thêm quyền mới**: chạy `pnpm --filter @nexamed/api run db:seed` rồi khởi động lại hẳn API. Bỏ quyền của vai trò qua API phải gửi `none`.
- **Thêm nhật ký** phải có nhãn tiếng Việt (`packages/shared/src/audit/`). **Thêm loại mã** phải sửa cả số đếm lẫn danh sách trong `business-code-http.spec.ts`.
- **Quét quyền** (khoảng 12 phút): `UI_AUDIT_TENANT` là công ty thử; `UI_AUDIT_ONLY` viết không có `/` ở đầu trong Git Bash.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
