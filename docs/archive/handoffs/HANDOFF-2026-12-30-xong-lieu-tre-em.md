# Bàn giao 30/12/2026: xong liều trẻ em theo hoạt chất

## Trạng thái

- **Liều trẻ em theo hoạt chất (#366) đã lên `master`** (`01b2ffcc`), chưa phát hành. Full API 3.162 ca đạt; kiểm Chrome qua địa chỉ IP đạt.
- **Bộ liều mặc định để TRỐNG**, giống bộ thuốc cho thai phụ (#364): phòng khám tự thêm. Nơi điền: `apps/api/src/infrastructure/persistence/data/ingredient-dose-default.data.ts` và `pregnancy-drug-default.data.ts`. Mỗi dòng phải có nguồn đọc được ở bản gốc và bác sĩ xem, không ghi theo trí nhớ.
- Gói Sản phụ khoa S0 đến S5 (#359–#364) và bốn danh mục nạp sẵn (#365, #366) đã lên `master`, chưa phát hành.
- Khung danh mục mặc định dùng chung: `apps/web/src/features/default-rule/`.

## Việc kế tiếp

**S6 Phá thai an toàn.** Chủ dự án đã chốt đủ 12 câu (câu 53 đến 64 mục 7 của `docs/product/obgyn-pack-plan.md`). Mockup 18 màn đã đăng: https://claude.ai/artifact/74VMxNjYWZrYQgREU9CtfV. Chủ dự án **đã duyệt**, đang viết mã. Sau đó S7 đến S9.

## Chỉ đạo của chủ dự án

- Test và Chrome đạt thì commit, push thẳng `master`; CI xanh thì viết bàn giao rồi làm mockup lát kế tiếp.
- Mỗi lát: đưa đủ câu cần chốt để chọn, đăng mockup, chờ chữ "duyệt".
- Nút ở màn khám đổi thành "Mở phiếu siêu âm"; số đo chỉ nhập ở màn Kết quả cận lâm sàng.
- Mỗi chức năng mới phải thử rò rỉ dữ liệu (công ty khác, chi nhánh khác) và thử quyền bằng cách gọi thẳng máy chủ.

## Chờ chủ dự án trả lời

- Nguồn cho bộ liều trẻ em: tệp PDF sách WHO 2013 (NCBI Bookshelf NBK154447, trang chặn tải tự động nên cần người tải).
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
- **`dose-control-check` và `ingredient-dose-check` không chạy cùng lúc**: cùng bật tắt công tắc kiểm liều. Cũng không sửa mã hay build khi kịch bản đang chạy, API dev sẽ khởi động lại và trả lỗi 500.
- **`pregnancy-drug-check.cjs`** và `drug-interaction-check.cjs` ở công ty thử: đặt `UI_AUDIT_USER=dev.admin`, chạy riêng, không chạy cùng lúc bộ test.
- API dev có thể tự khởi động lại một lần ngay sau khi bật, làm kịch bản Chrome dừng giữa chừng. Chờ ổn định rồi chạy; dừng dở thì trả loại phòng khám của chi nhánh thử về `general` và khoá các tài khoản `kiemsa.*`.
- **Dịch vụ cận lâm sàng chưa thu tiền thì không gọi vào phòng được**; kịch bản phải thu tiền trước.
- **Kiểm Chrome qua IP LAN**: IP máy dev đổi theo mạng (30/12 là `192.168.5.119`). Dừng `pnpm dev:lan` đột ngột thì lấy lại `config.json` từ `config.json.lan-backup`.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`). Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- **Thêm quyền mới**: chạy `pnpm --filter @nexamed/api run db:seed` rồi khởi động lại hẳn API. Bỏ quyền của vai trò qua API phải gửi `none`.
- **Thêm nhật ký** phải có nhãn tiếng Việt (`packages/shared/src/audit/`). **Thêm loại mã** phải sửa cả số đếm lẫn danh sách trong `business-code-http.spec.ts`.
- **Quét quyền** (khoảng 12 phút): `UI_AUDIT_TENANT` là công ty thử; `UI_AUDIT_ONLY` viết không có `/` ở đầu trong Git Bash.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
