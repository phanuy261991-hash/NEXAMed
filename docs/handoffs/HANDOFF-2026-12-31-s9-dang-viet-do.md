# Bàn giao 31/12/2026: S9 đang viết dở, máy chủ xong, giao diện mới bắt đầu

## Trạng thái

- S0 đến S8 đã lên `master`, CI xanh đến `f558c7c7`. Chưa phát hành.
- **S9 (Khám sau sinh và báo cáo): mã CHƯA commit, nằm trong cây làm việc.** Đừng `git checkout`, `git stash` hay `git clean`. Chủ dự án đã duyệt mockup 30 màn (https://claude.ai/artifact/69HVvC1w9vRj9aRwZwKfgx) và dặn viết mã luôn. 12 câu chốt 89 đến 100 ở `docs/product/obgyn-pack-plan.md`.
- **Máy chủ S9 xong**: phiếu, sàng lọc trầm cảm, tab theo dõi, 4 báo cáo kèm Excel, OpenAPI, cảnh báo tránh thai, tự gắn lượt vào hồ sơ đã sinh khi tiếp nhận. Migration `20270113100000_postpartum` đã áp và `db:seed` đã chạy ở DB dev. `postpartum-exam-http.spec.ts` và `openapi-coverage` đạt 19/19; typecheck API sạch.
- **Chưa chạy cho S9**: lint, test web, full test API, Chrome.
- **Typecheck web đang đỏ đúng 3 chỗ, chờ sửa**: `care-episode-model.spec.ts` thiếu `birthWeeks`; `ContraceptionDialog.tsx` và `InjectionDialog.tsx` thiếu `postpartumReason`.

## Việc kế tiếp: giao diện S9

Đã có ở `apps/web/src/features/postpartum/`: `postpartum-model.ts` (nhãn, hàm, 10 câu EPDS), `postpartum-draft.ts` (nháp phiếu, các dòng hiển thị), `postpartum.api.ts`, `postpartum.queries.ts`. Chưa nơi nào dùng, chưa có test. Còn lại:

1. **Màn khám**: thanh hồ sơ thai kỳ hiện "Đã sinh / Cách sinh / Bé" và nút "Khám sau sinh" (sinh trong 84 ngày thì gắn, quá hạn thì hộp báo, chưa có thì hộp "Sinh nơi khác" gọi `care-episodes/birth`); khối "Khám sau sinh". Khi `applicable` thì ẩn các khối khám thai (`MilestoneBlock`, `UltrasoundEncounterBlock`, `AntenatalExamBlock`, `PreviousAntenatalCard`).
2. **Hộp phiếu**: Mẹ, từng Bé, Tâm lý, Hướng xử trí (khi có dấu hiệu nguy hiểm), Kết luận; đính chính; in phiếu, in giấy chuyển tuyến; mở lượt khám cho bé.
3. **Sàng lọc**: hai câu hỏi trong `VitalSignsDialog`, hộp thang EPDS (từng câu hoặc nhập tổng, ảnh tờ giấy tải lên với `restricted`, in bản giấy), phần bị che cho người không có quyền. `RestrictedInfoDialog` cần làm mới cả phiếu sau sinh.
4. **Báo bác sĩ khi câu 10 có điểm**: phần mềm chưa có cơ chế thông báo. Dự kiến thêm một cờ ở danh sách tiếp nhận, chỉ bác sĩ được báo mới thấy, hiện "Cần gặp ngay" ở hàng đợi. Cần sửa máy chủ và thêm test.
5. **Tránh thai**: cảnh báo sau sinh và ô "Lý do vẫn dùng"; loại `PILL` cũ không cho chọn mới.
6. **Các trang khác**: tab "Sau sinh" ở Theo dõi thai kỳ, gồm bản rút gọn cho lễ tân, ghi cuộc gọi và In; mốc "Sau sinh" ở danh mục Mốc khám thai; hai mốc EPDS ở Cấu hình; lần sinh và khám sau sinh trong hồ sơ bệnh nhân.
7. **Báo cáo** `/reports/obgyn`, 4 tab, có Excel và In; bác sĩ không thấy tab Gói thai sản. Theo khuôn `features/report/vaccination`. Thêm vào Trung tâm báo cáo, menu, router. `obgyn_report` chưa xếp nhóm trong `permission-grouping.ts`.
8. **Trước khi commit**: thêm `postpartum-model.ts` vào `obgyn-drift.spec.ts`, spec web, kịch bản `scripts/ui-audit/postpartum-check.cjs`, thử rò rỉ và quyền; tài liệu gồm DECISIONS #370, CHANGELOG, `ERD-3.md` và dòng phiên bản ở `ERD.md`, SO-DO-CHUC-NANG, CURRENT, TASK, kế hoạch. Full test API một lượt trước khi push.

**Chỗ khác mockup phải báo chủ dự án**: hộp "Sinh nơi khác" có thêm ô còn sống của từng bé; danh sách quá hẹn chỉ hiện nguy cơ "Cao", không có dòng "Có thông tin hạn chế"; mốc ở tab Chất lượng lấy theo danh mục mốc thật, mẫu số là ca đã tới mốc; "Còn phải phục vụ" là số dư cuối kỳ của mọi gói còn hiệu lực. Khi làm giao diện, dự kiến thêm: sinh hiệu trong phiếu chỉ xem, sửa ở hộp Sinh hiệu; phần "Hồ sơ thai kỳ" nằm ở thanh đầu màn khám.

**Tệp tạm của phiên này** (mất thì lấy lại từ mockup đã đăng), thư mục `C:\Users\Administrator\AppData\Local\Temp\claude\s\338681012160\scratchpad`: `s9\screens.js` (chữ từng màn mockup), `s9\*.png` (ảnh), `s8x\rep.cjs` (vá file khớp đúng một lần), `t.sh` (test API), `lane.sh` (Chrome), `ci-wait.cjs` (chờ CI).

## Chỉ đạo của chủ dự án

- Test và Chrome đạt thì commit, push thẳng `master`; CI xanh thì viết bàn giao. S9 là lát cuối của gói Sản phụ khoa, chưa định lát sau.
- Mỗi lát: đưa đủ câu cần chốt để chọn, đăng mockup, chờ chữ "duyệt".
- Nút ở màn khám đổi thành "Mở phiếu siêu âm"; số đo chỉ nhập ở màn Kết quả cận lâm sàng.
- Mỗi chức năng mới phải thử rò rỉ dữ liệu (công ty khác, chi nhánh khác) và thử quyền bằng cách gọi thẳng máy chủ.

## Chờ chủ dự án trả lời

- Nguồn cho bộ liều trẻ em: tệp PDF sách WHO 2013 (NCBI Bookshelf NBK154447, trang chặn tải tự động nên cần người tải).
- Bác sĩ đọc lại câu chữ mẫu kết quả hình ảnh và lời dặn nạp sẵn (#365).
- Bác sĩ sản thẩm định ngưỡng cảnh báo sau sinh, lời dặn về nhà và cảnh báo tránh thai (S9).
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
