# Bàn giao 31/12/2026: S9 xong, gói Sản phụ khoa hết các lát

## Trạng thái

- **S9 (khám sau sinh, báo cáo Sản phụ khoa) đã lên `master`**: `ddf0f662`, CI xanh. Nội dung và chỗ khác mockup: `docs/DECISIONS.md` #370.
- S0 đến S9 đều xong, **chưa phát hành**. Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed`.
- Đã kiểm: test API 3238 ca, test web 1393 ca, `postpartum-check.cjs`, quét quyền bảy vai trò và vai trò tuỳ biến cho hai route của S9.
- Cây làm việc sạch, không còn mã dở.

## Việc kế tiếp

Chưa chốt, hỏi chủ dự án. Các hướng đang mở:

1. Phát hành bản mới gồm gói Sản phụ khoa, Thông tư 26 đợt 1 đến 3, liều trẻ em. Xem trước mục "Chờ trả lời": có nội dung chưa được dùng thật.
2. Đợt 4 của Thông tư 26 (liên thông với cổng thật), `docs/product/prescription-tt26-plan.md`.
3. Che mã bệnh nhạy cảm trong chẩn đoán, cần mockup riêng.

## Chỉ đạo của chủ dự án

- Test và Chrome đạt thì commit, push thẳng `master`; CI xanh thì viết bàn giao, rồi commit và push luôn bàn giao.
- Mỗi lát: đưa đủ câu cần chốt để chọn, đăng mockup, chờ chữ "duyệt".
- Số đo siêu âm chỉ nhập ở màn Kết quả cận lâm sàng; nút ở màn khám là "Mở phiếu siêu âm".
- Mỗi chức năng mới phải thử rò rỉ dữ liệu (công ty khác, chi nhánh khác) và thử quyền bằng cách gọi thẳng máy chủ.

## Chờ chủ dự án trả lời

- **Thang EPDS**: xin phép Royal College of Psychiatrists trước khi phát hành mười câu cho khách; bác sĩ tâm thần đọc bản Việt hoá (bản AI dịch).
- Bác sĩ sản thẩm định ngưỡng cảnh báo sau sinh, lời dặn về nhà, cảnh báo tránh thai (S9); mốc sàng lọc, ngưỡng khám thai, công thức cân nặng ước tính, tuổi thai theo CRL, câu mẫu siêu âm (S3, S4).
- Mốc khám 6 tuần sau sinh: đối chiếu bản gốc Quyết định 4128/QĐ-BYT và bản thay thế nếu có.
- Bác sĩ và pháp lý đọc hai giấy cam kết phá thai, tờ hướng dẫn về nhà (S6); nguy cơ, lời dặn, giấy cam kết thủ thuật (S7).
- Phiếu thủ thuật có đưa vào bệnh án in không (hiện chưa).
- Có che mã bệnh nhạy cảm ở "Hẹn tái khám" và các danh sách khác không; nên làm trước khi có phòng khám bật S6.
- Nguồn bộ liều trẻ em: tệp PDF sách WHO 2013 (NCBI Bookshelf NBK154447, cần người tải).
- Bác sĩ đọc câu chữ mẫu kết quả hình ảnh và lời dặn nạp sẵn (#365).
- Cài thử `0.11.0` lên `C:\NEXAMed-onprem-test`; có cần ảnh từ `seed-demo-documents.mjs` không.
- Phím tắt hai nhóm còn lại (#346); giới hạn nhập 2.000 mặt hàng; cách chia lãi gộp của gói dịch vụ; cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; ẩn số chuyển khoản ở bước 1 chốt ca.
- Giấy phép mã ATC của WHO; mã Z69.64/65; chữ ký điện tử bệnh án (mốc 31/12/2026).
- N9 liên thông tiêm chủng: tài khoản và tài liệu API từ Sở Y tế. Tới khi thử thật, phòng khám vẫn nhập thẳng lên hệ thống quốc gia.

## Thấy nhưng chưa sửa

- **Mất phiên đăng nhập ngẫu nhiên**: quét quyền gặp "Phiên làm việc đã hết hạn" một lần ở sáu trên bảy vai trò, mỗi lần một trang khác nhau; chạy lại thì đạt. Trùng lỗi cũ "mở hoặc tải lại hai trang quá nhanh", chưa tìm nguyên nhân.
- **`quality-report-check.cjs` đỏ**: viết trước khi bộ chọn Kỳ vào nút "Bộ lọc". `clinical-`, `doctor-`, `patient-`, `pharmacy-report-check.cjs` tìm bộ chọn theo cùng cách nên có thể cũng đỏ, chưa chạy.
- Khối "Tiền sử sinh" có nút Thêm ở màn khám người lớn khi chi nhánh bật Nhi khoa.

## Bẫy

- **Kịch bản đổi loại phòng khám của chi nhánh thử thì không chạy cùng lúc**: `postpartum-`, `maternity-pack-`, `gyn-care-`, `abortion-record-`, `antenatal-`, `pregnancy-`, `care-episode-`, `obgyn-records-`, `ultrasound-check.cjs`. Dừng dở thì trả loại về `general` và khoá tài khoản tạm.
- `ultrasound-check` và `ultrasound-encounter-check` dùng chung mẫu kết quả; `dose-control-check` và `ingredient-dose-check` dùng chung công tắc: không chạy cùng lúc.
- **Không build, typecheck, vitest hay sửa mã khi kịch bản Chrome đang chạy.**
- **API dev**: `--watch` hết bộ nhớ, nên build với `NODE_OPTIONS=--max-old-space-size=3072` rồi chạy `node dist/main.js` trong `apps/api`.
- **Full test API** chia `--shard=N/4`, hai làn, mất khoảng 45 phút trên máy 7,8 GB; tắt máy chủ dev và Chrome trước. Log chỉ ghi kết quả khi xong cả phần, im lặng 20 phút là bình thường, đừng tưởng treo.
- **Quét quyền** chia ba làn theo vai trò mất khoảng 20 phút. `UI_AUDIT_ONLY` viết không có `/` ở đầu.
- **IP LAN đổi theo mạng** (31/12 là `192.168.3.40`). Dừng `pnpm dev:lan` đột ngột thì lấy lại `config.json` từ `config.json.lan-backup`.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`); dữ liệu `KIEM*` chỉ tạo ở đó.
- **Tờ in ẩn phải gắn thẳng vào `body`** (`shared/print/PrintPortal.tsx`), kiểm bằng PDF. Trang có hộp in riêng thì bỏ bản in của trang khi hộp mở (`printSuspended`).
- **Mô hình khai hai bản** (`packages/shared` và web): sửa một thì sửa cả hai, `obgyn-drift.spec.ts` so khớp.
- **Thêm quyền**: chạy `db:seed` rồi khởi động lại API; bỏ quyền qua API phải gửi `none`. **Thêm nhật ký** phải có nhãn tiếng Việt. **Thêm loại mã, mẫu in** phải sửa số đếm trong `business-code-http.spec.ts`, `print-template-http.spec.ts`.
- `DECISIONS.md` khoảng 132 KB (ngưỡng 150), `ERD.md` khoảng 79 KB (ngưỡng 80): cắt phần cũ trước khi ghi thêm nhiều.
