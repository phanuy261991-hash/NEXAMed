# Bàn giao 31/12/2026: xong S8 Gói thai sản trả trước

## Trạng thái

- **S8 (#369) đã lên `master`** (`3ad95605`), CI xanh, chưa phát hành. Full API 3.219 ca chạy (3.216 đạt lượt chung, 3 ca đỏ do máy quá tải chạy riêng 3 lượt đều đạt); kiểm Chrome qua địa chỉ IP đạt (`maternity-pack-check.cjs` 95 mục và các kịch bản thu ngân, gói tiêm, thai kỳ, phụ khoa, báo cáo). Các chỗ khác mockup ghi ở #369.
- Gói Sản phụ khoa S0 đến S8 đã xong, chưa phát hành. Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (S8 thêm hai quyền và một gói mẫu kèm sẵn).
- **Menu đổi**: Theo dõi thai kỳ, Theo dõi phụ khoa, Sổ khám thai, Gói thai sản nằm ở nhóm riêng "Sản phụ khoa". Chi nhánh không bật loại này thì ẩn cả nhóm.
- **Bộ thuốc cho thai phụ và bộ liều trẻ em để trống** (#364, #366): mỗi dòng phải có nguồn đọc ở bản gốc và bác sĩ xem, không ghi theo trí nhớ.

## Việc kế tiếp

**S9 Khám sau sinh và báo cáo.** Đã chốt đủ 12 câu (89 đến 100, `docs/product/obgyn-pack-plan.md` mục 7). Mockup 30 màn: https://claude.ai/artifact/69HVvC1w9vRj9aRwZwKfgx, đã duyệt 31/12/2026, đang viết mã.

- Lượt khám sau sinh gắn vào hồ sơ thai kỳ đã đóng: hiện máy chủ chặn gắn lượt vào hồ sơ đã đóng, phải mở riêng cho hồ sơ đã sinh, tới hết 12 tuần.
- Báo cáo theo khuôn báo cáo Tiêm chủng (`apps/web/src/features/report/vaccination`): một trang chia tab, Excel và In.

## Chỉ đạo của chủ dự án

- Test và Chrome đạt thì commit, push thẳng `master`; CI xanh thì viết bàn giao rồi làm mockup lát kế tiếp.
- Mỗi lát: đưa đủ câu cần chốt để chọn, đăng mockup, chờ chữ "duyệt".
- Nút ở màn khám đổi thành "Mở phiếu siêu âm"; số đo chỉ nhập ở màn Kết quả cận lâm sàng.
- Mỗi chức năng mới phải thử rò rỉ dữ liệu (công ty khác, chi nhánh khác) và thử quyền bằng cách gọi thẳng máy chủ.

## Chờ chủ dự án trả lời

- Nguồn cho bộ liều trẻ em: tệp PDF sách WHO 2013 (NCBI Bookshelf NBK154447, trang chặn tải tự động nên cần người tải).
- Bác sĩ đọc lại câu chữ mẫu kết quả hình ảnh và lời dặn nạp sẵn (#365).
- **Bác sĩ và pháp lý đọc câu chữ hai giấy cam kết phá thai và tờ hướng dẫn về nhà** trước khi phòng khám dùng thật.
- **Bác sĩ và pháp lý đọc nguy cơ, lời dặn và giấy cam kết của thủ thuật** (S7) trước khi dùng thật.
- **Thang EPDS**: xin phép Royal College of Psychiatrists trước khi phát hành mười câu cho khách; bản Việt hoá chủ dự án gửi là bản AI dịch, cần bác sĩ tâm thần đọc.
- Mốc khám 6 tuần sau sinh: đối chiếu bản gốc Quyết định 4128/QĐ-BYT và bản thay thế nếu có.
- Phiếu thủ thuật có đưa vào bệnh án in không (hiện chưa).
- Có che mã bệnh nhạy cảm ở danh sách "Hẹn tái khám" và các danh sách khác không; nên làm trước khi có phòng khám bật S6.
- Bác sĩ sản thẩm định: mốc sàng lọc, ngưỡng cảnh báo, công thức cân nặng ước tính và tuổi thai theo CRL, câu mẫu siêu âm.
- Cài thử gói `0.11.0` lên `C:\NEXAMed-onprem-test`; có cần ảnh từ `seed-demo-documents.mjs` không.
- Phím tắt hai nhóm còn lại (#346); giới hạn nhập 2.000 mặt hàng; cách chia lãi gộp của gói dịch vụ; cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Giấy phép mã ATC của WHO; mã Z69.64/65; chữ ký điện tử bệnh án (mốc 31/12/2026).
- N9 liên thông tiêm chủng: tài khoản và tài liệu API từ Sở Y tế. Tới khi thử thật, phòng khám vẫn nhập thẳng lên hệ thống quốc gia.

## Thấy nhưng chưa sửa

- Khối "Tiền sử sinh" có nút Thêm ở màn khám người lớn khi chi nhánh bật Nhi khoa.
- Mở hoặc tải lại hai trang quá nhanh có thể mất phiên đăng nhập.

## Bẫy

- **`maternity-pack-check.cjs`** đổi loại phòng khám của chi nhánh thử và dùng chi nhánh "KIEMGS Chi nhánh hai": không chạy cùng các kịch bản Sản phụ khoa khác. Chạy riêng từng phần bằng `CASE`.
- **API dev `--watch` hết bộ nhớ** trên máy này: build rồi chạy `node dist/main.js` trong `apps/api`; sửa API thì build và chạy lại.
- **Full test API khi máy đang bận** có thể đỏ một ca vì giao dịch quá 5 giây (`Transaction already closed`). Xem log, chạy riêng spec đó để xác nhận.
- **`CURRENT.md` sát ngưỡng 15 KB, `DECISIONS.md` khoảng 130 KB (ngưỡng 150)**: cắt phần cũ trước khi ghi thêm nhiều.
- **Máy dev 7,8 GB RAM.** Full test API chia `--shard=N/4`, chạy hai làn, tắt máy chủ dev và Chrome.
- **`ultrasound-model.ts` có hai bản giống nhau** (`packages/shared`, `apps/web/src/features/ultrasound`), sửa một thì sửa cả hai; `obgyn-drift.spec.ts` so hai tệp.
- **Hai script `ultrasound-check` và `ultrasound-encounter-check` không chạy cùng lúc**: dùng chung mẫu kết quả và tài khoản tạm.
- **`dose-control-check` và `ingredient-dose-check` không chạy cùng lúc**: cùng bật tắt công tắc kiểm liều. Cũng không sửa mã hay build khi kịch bản đang chạy, API dev sẽ khởi động lại và trả lỗi 500.
- **`abortion-record-check.cjs`** đổi loại phòng khám và công tắc của chi nhánh thử: không chạy cùng các kịch bản Sản phụ khoa khác.
- **Tờ in ẩn phải gắn thẳng vào `body`** (`shared/print/PrintPortal.tsx`), kiểm bằng PDF. Đặt trong khung có vị trí riêng thì lệch, mất đầu trang.
- **`gyn-care-check.cjs`** đổi loại phòng khám của chi nhánh thử: không chạy cùng các kịch bản Sản phụ khoa khác. Chạy riêng từng phần bằng `UI_AUDIT_ONLY`.
- **Không chạy typecheck, vitest khi kịch bản Chrome đang chạy**: API dev khởi động lại, trả 500.
- **`audit-seed.cjs`** dựng dữ liệu cho `lab-partner-result-check` (`UI_AUDIT_RUN`) và `patient-progress-check` (`UI_AUDIT_ENCOUNTER`); mỗi lần dựng dùng một lần.
- **Thêm mẫu in** phải sửa số đếm trong `print-template-http.spec.ts`.
- **`pregnancy-drug-check.cjs`** và `drug-interaction-check.cjs` ở công ty thử: đặt `UI_AUDIT_USER=dev.admin`, chạy riêng, không chạy cùng lúc bộ test.
- API dev có thể tự khởi động lại một lần ngay sau khi bật, làm kịch bản Chrome dừng giữa chừng. Chờ ổn định rồi chạy; dừng dở thì trả loại phòng khám của chi nhánh thử về `general` và khoá các tài khoản `kiemsa.*`.
- **Dịch vụ cận lâm sàng chưa thu tiền thì không gọi vào phòng được**; kịch bản phải thu tiền trước.
- **Kiểm Chrome qua IP LAN**: IP máy dev đổi theo mạng (31/12 là `192.168.5.119`). Dừng `pnpm dev:lan` đột ngột thì lấy lại `config.json` từ `config.json.lan-backup`.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`). Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- **Thêm quyền mới**: chạy `pnpm --filter @nexamed/api run db:seed` rồi khởi động lại hẳn API. Bỏ quyền của vai trò qua API phải gửi `none`.
- **Thêm nhật ký** phải có nhãn tiếng Việt (`packages/shared/src/audit/`). **Thêm loại mã** phải sửa cả số đếm lẫn danh sách trong `business-code-http.spec.ts`.
- **Quét quyền** (khoảng 12 phút): `UI_AUDIT_TENANT` là công ty thử; `UI_AUDIT_ONLY` viết không có `/` ở đầu trong Git Bash.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
