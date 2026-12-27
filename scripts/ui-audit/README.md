# Kiểm giao diện (đa kích thước màn hình + độ đậm chữ)

Hai script Playwright chạy trên Chrome thật. Xem quy tắc ở `.claude/docs/ui-guidelines.md` mục 15 (đa kích thước) và mục 16 (độ đậm), quyết định ở `docs/DECISIONS.md` #240.

> **Cảnh báo**: nhiều kịch bản ở đây TỰ TẠO dữ liệu thử (tiền tố `KIEM…`) mà hệ thống không cho xoá. KHÔNG chạy chúng trên công ty mẫu Hòa Hưng (dữ liệu sạch, xem `scripts/demo-data/README.md`); dùng một công ty thử riêng.

## Chuẩn bị
1. `pnpm dev` (web 5173 + API 3001) và DB dev có dữ liệu mẫu.
2. Cài `playwright-core` ở MỘT thư mục tạm (không đưa vào repo): `npm i playwright-core@1.49.1`, rồi đặt `PLAYWRIGHT_CORE=<thư-mục-tạm>/node_modules/playwright-core`.
3. Có Chrome (đặt `CHROME_PATH` nếu không ở đường dẫn Windows mặc định).

## Chạy
```
node scripts/ui-audit/layout-audit.cjs     # ~53 trang × 10 cỡ màn hình: cuộn ngang, cuộn dọc cả trang (phần tử `absolute`/`sr-only` thiếu tổ tiên `relative`), tràn phải, chữ bị cắt, bó hẹp, trang trắng, lỗi JS → ui-audit-out/report.json + ảnh
ONLY=inventory/transfers,suppliers node scripts/ui-audit/layout-audit.cjs   # chỉ vài trang (không có / đầu)
node scripts/ui-audit/weight-audit.cjs     # font-weight THẬT theo vai trò (tiêu đề, đầu cột, ô bảng, nhãn, nút, giá trị trong ô nhập): mong đợi KHÔNG có giá trị >= 700; ô nhập = 400 (#246)
```
Biến môi trường: `UI_AUDIT_EXTRA` (thêm trang cần dữ liệu riêng, dạng `/nhan|/duong-dan,...`), `UI_AUDIT_WEB`, `UI_AUDIT_API`, `UI_AUDIT_TENANT`, `UI_AUDIT_USER`, `UI_AUDIT_PASS`, `UI_AUDIT_OUT`. Chạy TUẦN TỰ một phiên đăng nhập (refresh token xoay vòng — không chạy hai bản cùng lúc). Mặc định dùng tài khoản dev của tenant test cố định.

## Phạm vi chưa phủ
Tab/pill con trong trang, hộp thoại, trạng thái có dữ liệu lớn, trang cần dữ liệu riêng chưa có ở tenant dev.

## Tab Hình ảnh & Tài liệu (#299, 14/11/2026)

- `patient-document-check.cjs` — rỗng, tải lên nhiều tệp (kể cả tệp quá 15 MB), xem theo ngày/theo loại, thư mục tự tạo, xem lớn, xoá có lý do, lỗi tải danh sách, mất mạng khi tải lên, lễ tân chỉ thấy hợp đồng và giấy tờ. Cũng kiểm ảnh lớn tự thu nhỏ, trùng tên tệp và gửi lại sau mất mạng (không tạo tệp thứ hai). Kỳ vọng 32/32. Dữ liệu thử tiền tố KIEMTAILIEU.
- `patient-document-reference-check.cjs` — giai đoạn 2: ảnh kết quả cận lâm sàng đã duyệt, thẻ BHYT, ảnh đại diện hiện dạng dòng tham chiếu chỉ đọc (nhãn nguồn, cột Nguồn, "Mở kết quả" kể cả khi mất mạng, không Sửa/Xoá), tắt "Áp dụng BHYT" thì ẩn, lễ tân chỉ thấy giấy tờ. Dữ liệu dựng bằng API thật (không ghi thẳng CSDL), tiền tố KIEMGD2. Kỳ vọng 31/31.
- `patient-document-settings-check.cjs` — giai đoạn 3: khối "Hình ảnh & Tài liệu" ở Cấu hình chung (công tắc, dung lượng đã dùng, lỗi tải kèm Thử lại), ảnh tải lên có ảnh thu nhỏ (lưới dùng ảnh nhỏ, xem lớn dùng ảnh gốc), tắt công tắc thì tab biến mất (quản trị và lễ tân) và máy chủ trả 409, bật lại còn đủ tệp. Thêm kịch bản ảnh thu nhỏ BÙ (tệp cũ → trình duyệt tự gửi ảnh nhỏ → lần mở sau dùng ảnh nhỏ). Tiền tố KIEMGD3; cuối chạy trả công tắc về như cũ và khoá tài khoản thử. Kỳ vọng 25/25.

## Kiểm các trạng thái lỗi (#255, thêm 23/10/2026)

- `error-states.cjs` — URL lạ, lưu gặp 503/mất mạng (hộp thông báo, dữ liệu form còn nguyên), lỗi nghiệp vụ 409 hiện tại chỗ, thông điệp tiếng Anh của máy chủ bị thay, hết phiên, mã khởi động hỏng → khung báo tĩnh. Kỳ vọng 15/15.
- `error-sweep.cjs` — quét MỌI route tĩnh của router, giả lập "không tải được mã trang": mỗi route phải hiện màn "Phần mềm vừa được cập nhật" trong khung ứng dụng. Kỳ vọng 47/47 (đổi theo số route).
- Cùng biến môi trường như trên + `UI_AUDIT_OUT` (nơi lưu ảnh chụp, mặc định thư mục tạm, KHÔNG để trong repo). Quy tắc xử lý lỗi cho chức năng mới: `.claude/docs/ui-guidelines.md` mục 17b.

## Thanh tab màn khám (#300, 17/11/2026)

- `consultation-tabs-check.cjs` — thanh tab màn khám không cuộn ở 1280/1366/1440/1536/1920/2560, nút "Thêm" + menu + chọn tab trong menu ở 1000 px, rất hẹp 760 px. Tạo lượt khám thử tiền tố KIEMTAB, cuối chạy khoá bác sĩ thử. Kỳ vọng 23/23.
- `encounter-images-check.cjs` — tab "Hình ảnh" + hộp "Đính ảnh" ở màn khám (#299 bổ sung 6): rỗng, hộp Đính ảnh, dán Ctrl+V, số trên tab, lọc, xem lớn, ảnh nằm ở hồ sơ bệnh nhân, bổ sung sau hoàn tất, chỉ xem thì nút mờ, lỗi tải/lỗi đính, công tắc tắt ẩn tab. Tiền tố KIEMIMG. Kỳ vọng 25/25.
- `dicom-check.cjs` — chế độ DICOM tuỳ chọn (#299 bổ sung 6): công tắc, khối "Tệp DICOM gốc" ở màn nhập kết quả, trình xem (vẽ ảnh thật, công cụ, nhiều khung), tên khác hồ sơ, kiểu nén chưa đọc được, mất mạng + Thử lại, đã duyệt, tab Hình ảnh, tệp hỏng, ảnh lớn. Dựng DICOM tổng hợp trong script. Tiền tố KIEMDCM. Kỳ vọng 41/41 (gồm dải "Tệp DICOM gốc" ở hộp Xem kết quả).

## Hiệu năng chuyển trang (#303, 18/11/2026)

- `nav-perf-audit.cjs` — chuyển SPA qua từng trang menu, hai lượt (chunk chưa có/đã có trong cache): paint, hết skeleton, số yêu cầu API/JS, yêu cầu chậm nhất, long task, endpoint chậm nhất và bị gọi lặp. `CPU=4` giả lập máy cũ, `NET_LATENCY_MS=60` (+ `NET_KBPS`) giả lập mạng trễ, `WARMUP_MS=40000` chờ tải trước lúc rảnh chạy xong rồi mới đo, `ONLY=chuoi1,chuoi2` đo vài trang (nên đo CẶP trang khác nhau để lượt 2 có nội dung đổi). Cần bản PRODUCTION: `pnpm --filter @nexamed/web build`, đặt `apiBaseUrl` rỗng ở `apps/web/dist/config.json`, chạy API (`node apps/api/dist/main.js`) + `VITE_DEV_API_PROXY=http://localhost:3001 pnpm exec vite preview --port 4173`.
- `windowed-tables-check.cjs` — các bảng cuộn ảo (Phát thuốc, Tồn kho, Sổ kho, Chất lượng): chỉ dựng ít hàng, cuộn tới cuối đúng hàng cuối, cột thẳng đầu bảng, bấm nút trong hàng, không lỗi Console.
- `api-endpoint-timing.cjs` — thời gian MÁY CHỦ của các endpoint đọc nghi chậm (gọi thẳng API, lần nguội + trung vị + KB). Chạy API production (`cd apps/api && NODE_ENV=production node dist/main.js`). Sàn đo Windows ~15 ms nên chỉ tin số > ~30 ms; đăng nhập bị giới hạn 10 lần/phút/tài khoản nên đừng gọi lặp liên tục.

## Hộp "Chọn phòng" và hộp "Diễn biến" (#318, #317, 01/12/2026)

- `room-picker-check.cjs` — hộp "Chọn phòng làm việc hôm nay": thẻ có tầng + bác sĩ đang dùng, ô tìm từ 8 phòng, chọn/Enter/bấm đúp, Bỏ qua/Esc/đóng, bắt buộc chọn ở Hàng đợi khám, Đổi phòng, lỗi 404/503, 3 cỡ màn hình, đo font thật. Tự dựng (tiền tố KIEMPHONG) và dọn dữ liệu. Kỳ vọng 32/32.
- `patient-progress-check.cjs` — hộp "Diễn biến" ở màn khám (cần `UI_AUDIT_ENCOUNTER` = id lượt khám của bệnh nhân nhiều sinh hiệu/xét nghiệm): 2 tab, khoảng thời gian, in thật (PDF), rỗng/1 lần đo/trẻ em/lỗi/mất mạng, không quyền, cỡ màn hình, đo font thật. Kỳ vọng 40/40.

- `patient-vitals-chart-check.cjs` — thẻ "Sinh hiệu theo lượt khám" ở hồ sơ bệnh nhân (#319, cần `UI_AUDIT_PATIENT` = id bệnh nhân nhiều lần đo): nút chuyển Bảng / Biểu đồ, Bảng mặc định không tải dữ liệu, khoảng thời gian, nút mắt, in thật (PDF), rỗng/1 lần đo/trẻ em/lỗi/mất mạng, lễ tân chỉ thấy bảng, cỡ màn hình, đo font thật. Kỳ vọng 26/26.

- `allergy-info-pills-check.cjs` — banner dị ứng (thanh đỏ đặc) và dòng pill thông tin bệnh nhân ở hồ sơ + màn khám (#320; cần `UI_AUDIT_PATIENT` = id bệnh nhân có ≥ 3 dị ứng và `UI_AUDIT_ENCOUNTER` = id lượt khám của họ): màu thật (Tailwind 4 trả oklch, quy về rgb), tương phản, 0/1/2/3/7 dị ứng, danh sách "+N", pill, cỡ màn hình, đo font. Kỳ vọng 33/33.

- `progress-role-sweep.cjs` — QUÉT QUYỀN cho hộp "Diễn biến" (#317) và biểu đồ sinh hiệu ở hồ sơ (#319): 7 vai trò `rl.*` × API (vital-trend, chỉ số xét nghiệm, nhật ký in) × giao diện (nút Bảng/Biểu đồ, nút "Xem diễn biến", hai tab của hộp); báo lỗi khi giao diện cho thấy nhưng API từ chối hoặc ngược lại. Cần `UI_AUDIT_TENANT` (công ty thử có `rl.*`) và web có `/config.json` cùng công ty; tự dựng bệnh nhân thử KIEMQUYEN. Kỳ vọng "KHÔNG có điểm lỗi".

## Kiểm font Be Vietnam Pro (#314, 30/11/2026)

Dùng chung `layout-audit.cjs` (cùng đăng nhập, cùng danh sách trang):
- `FONT_AUDIT=1` — mỗi loại phần tử có chữ phải khai báo Be Vietnam Pro (trừ `font-mono`) và font Chrome THẬT SỰ vẽ (CDP) không phải font khác; in số phần tử/số trang và font ngoài (ký hiệu lẻ như ✕ ↳ rơi về font hệ thống là bình thường).
- `WRAP_AUDIT=1` — chữ NGẮN (≤ 48 ký tự) xuống ≥ 2 dòng với Be Vietnam Pro mà KHÔNG xuống dòng khi ép Segoe UI, ở 1280/1366/1536/1920. `WRAP_ONLY=/,/reception` giới hạn trang; đổi `UI_AUDIT_USER` để xem Tổng quan theo vai trò.
- Kiểm bố cục thường có thêm phép đo "cột-quá-hẹp" (tiêu đề cột < 56px hoặc ô < 60px mà chữ dài).
- Git Bash: đặt `MSYS_NO_PATHCONV=1` nếu truyền biến môi trường đường dẫn kiểu `/reception`.

## Lịch hẹn "Do tôi tạo" (#323, 01/12/2026)

- `appointment-creator-scope-check.cjs` — dựng vai trò giới hạn `KIEMLETAN` + 4 tài khoản + 3 lịch bằng API rồi thao tác thật: lưới (thẻ khoá, chip, không lộ tên), hộp "Không xem được chi tiết", Tiếp nhận từ lịch người khác tạo (kể cả mất mạng), danh sách + cột Người tạo, lễ tân Toàn bộ, ma trận quyền, công tắc ở Cấu hình Lịch hẹn, tắt công tắc, 3 cỡ màn hình. TỰ TẠO dữ liệu tiền tố KIEM — CHỈ chạy ở công ty thử riêng (`db:seed:dev-tenant`), cần `UI_AUDIT_TENANT`; script tạm ghi `apps/web/public/config.json` và trả lại. Kỳ vọng 25/25.
- `work-schedule-redesign-check.cjs` — lưới "Lịch làm việc" thiết kế lại (#324): Của tôi Tuần (đăng ký/xoá ca, chọn nhiều ngày) và Tháng (ngăn bên, công tắc ca, chọn nhiều ngày), Nhân viên Theo nhân viên (chip nhạt, hàng Số người làm) và Theo ca (hộp sửa người), Xuất Excel, lỗi tải, 1280/1920. TỰ TẠO ca + đăng ký ca bằng API — CHỈ chạy ở công ty thử riêng (`db:seed:dev-tenant`), cần `UI_AUDIT_TENANT`; script tạm ghi `apps/web/public/config.json` và trả lại. Kỳ vọng 37/37.
- `work-schedule-approval-check.cjs` — banner duyệt tháng ở "Lịch của tôi" (#324 bổ sung) với tài khoản phạm vi cá nhân `rl.doctor`: Nháp → Chờ duyệt (gửi từ giao diện) → Trả lại (có lý do) → Đã duyệt; chụp Tháng + Tuần. TỰ TẠO đăng ký ca của `rl.doctor` ở tháng kiểm (mặc định cách hiện tại 2 tháng, đổi bằng `UI_AUDIT_MONTH=YYYY-MM`; MỖI LẦN CHẠY cần một tháng chưa ai gửi duyệt) — CHỈ chạy ở công ty thử riêng đã có `provision-sweep-accounts.cjs`. Kỳ vọng 13/13.
- `seed-bulk-drugs.cjs` / `drug-catalog-scale-check.cjs` / `drug-picker-scale-check.cjs` — kho thuốc LỚN (#325): dựng 2.100 mặt hàng `KIEMBULK` bằng API (công ty thử riêng, mặt hàng không xoá được, chạy lại không trùng), rồi kiểm Danh mục tải theo lô (100 dòng, cuộn tới hết không trùng/sót, tìm, lọc, liên kết sâu, ẩn/kích hoạt lại, chọn dòng, Sửa, lỗi tải đầu/lô kế + Thử lại, CPU ×4; kỳ vọng 26/26) và ô chọn thuốc (chưa gõ không gọi API, ≤ 50 kết quả + dòng "Đang hiện X / Y", địa chỉ tồn kho ngắn, lỗi tìm; kỳ vọng 9/9). Chạy trên bản PRODUCTION; qua IP LAN HTTP phải khởi động API với `COOKIE_SECURE=false` (cookie `Secure` không lưu được qua HTTP IP).
- `drug-form-pickers-check.cjs` — ô tìm mặt hàng ở form kho khi kho LỚN (#325): Phiếu nhập, Phiếu xuất, Điều chuyển, Kiểm kê, Yêu cầu cấp hàng, Đơn đặt hàng NCC — mở trang không gọi danh sách thuốc, gõ rộng → yêu cầu `limit=50`, ≤ 50 kết quả + dòng "Đang hiện 50 / N", gõ chính xác → 1 kết quả. Cần `seed-bulk-drugs.cjs`; màn nào khoá ô tìm tới khi chọn kho mà không chọn được thì ghi "BỎ QUA". Kỳ vọng 31/31.

## Dữ liệu mẫu ban đầu của danh mục nhỏ (#326, 03/12/2026)

- `starter-catalog-check.cjs` — công ty MỚI (tạo bằng `db:seed:pilot-tenant`, KHÔNG dùng công ty đang chạy): 11 danh mục đúng số dòng/tên ở đúng màn hình, Hình thức điều trị 0 dòng, Loại thu chi (8 dòng mẫu + 3 dòng hệ thống nhãn "Hệ thống", form Sửa không gán chiều, form lập phiếu tay không liệt kê loại hệ thống), Học vị/Chức danh trong form tài khoản, thêm/ẩn một dòng, công ty B không thấy dòng của A, bước đặt mật khẩu lần đầu. Cần hai công ty trong MỘT CSDL tạm (`UI_AUDIT_TENANT_A/B`, `UI_AUDIT_PASS`; chạy lại sau lần đầu thì đặt `UI_AUDIT_PASS_A/B` = mật khẩu mới). Tự tạo dòng KIEMDM nên chỉ chạy trên CSDL tạm. Kỳ vọng 37/37.

## Biểu đồ tăng trưởng WHO — gói Nhi N2 (#333, 10/12/2026)

- `season-return-check.cjs` — báo cáo Mùa bệnh và Tỷ lệ quay lại (#352): bộ lọc, kỳ, nhóm tuổi, bảng và biểu đồ ở nhiều cỡ màn hình, Excel, In (PDF ra `UI_AUDIT_OUT`), lỗi tải. Chỉ đọc, không tạo dữ liệu; đặt `UI_AUDIT_TENANT` = công ty thử nếu `config.json` trỏ công ty khác. Kỳ vọng 44/44.
- `medication-guide-check.cjs` — phiếu hướng dẫn dùng thuốc (#351): bệnh nhi và người lớn có đơn đã ký, in ở màn khám và màn phát thuốc xong (A5, A4), Quản lý mẫu in, lỗi tải, tắt công tắc; PDF ghi ra `UI_AUDIT_OUT`. Công ty thử, dữ liệu KIEMHD, trả cấu hình về cũ.
- `narcotic-prescription-check.cjs` — kiểm đơn “N”: điều kiện ký, đợt điều trị, lập và in cam kết, đính kèm, 3 liên, đính chính, màn cấu hình và danh sách chữ ký mẫu, lỗi tải và lưu. Công ty thử; trả lại công tắc và danh sách khi xong, bị ngắt giữa chừng thì phải trả tay.
- `prescription-compliance-check.cjs` — kiểm đơn theo Thông tư 26/2025: khung "Chưa ký được", hộp bổ sung (kể cả lỗi mạng, lỗi 500), số ngày tối đa, đơn N/H, bệnh ổn định trên 30 ngày, Sửa đơn, bản in, danh mục Phụ lục VII. Công ty thử, dữ liệu KIEMTT26, tài khoản bác sĩ tạm khoá lại khi xong.
- `medical-record-form-check.cjs` — in bệnh án đúng mẫu MS 15/BV-01 (#348): bệnh nhi có tiền sử sinh + mũi tiêm, tab Hồ sơ bệnh án (kể cả lỗi tải), xem trước/in thử/lưu ở Quản lý mẫu in, PDF thật ghi ra `UI_AUDIT_OUT`; tự tạo bác sĩ tạm rồi khoá lại.
- `growth-check.cjs` — tab "Tăng trưởng" (thẻ Z, biểu đồ, bảng, dải 0–5/5–19, tuổi hiệu chỉnh bé sinh non, trống/thiếu giới tính/người lớn không có tab, lỗi 503 + Thử lại, 404, đường chuẩn lỗi), in (PDF A4 + nhật ký GROWTH), màn khám (khung, thu gọn có nhớ qua tải lại, hộp biểu đồ, Z tức thời ở hộp sinh hiệu + cảnh báo bất thường), độ đậm chữ, 1280/1920/2560 px. Tự dựng bệnh nhân KIEMTT, đổi chi nhánh mặc định sang Nhi rồi trả về Đa khoa. Số đo dựng bằng `/reception/direct` mang giờ đo = lúc tạo nên mọi điểm cùng một ngày; kiểm chuỗi nhiều ngày bằng cách giả lập phản hồi `/growth/by-patient`. Cần `UI_AUDIT_WEB` = địa chỉ IP LAN hiện tại.

## Excel quy tắc liều — hộp nhập Thuốc & Vật tư (#336, 11/12/2026)

- `drug-dose-import-check.cjs` — hộp "Nhập Thuốc & Vật tư từ Excel" ở Danh mục Thuốc & Vật tư: file mẫu 7 sheet + nhận diện 5 sheet, thuốc MỚI kèm hàm lượng/bước 0,1/quy tắc, thuốc ĐÃ CÓ (ô trống giữ nguyên, thay cả bộ, file chỉ-cập-nhật vẫn bấm Nhập được), tab "Đã có sẵn" + cột "Cập nhật", chân hộp, bước Kết quả, file lỗi (sheet/cột/dòng + CSV), lỗi 500 khi xem trước, mất mạng khi nhập (không ghi nửa chừng), độ đậm chữ ≤ 600, 360/768/1280/1536/1920/2560 px. File Excel dựng từ chính file xuất của công ty thử (dùng đúng tên danh mục sẵn có nên không rơi vào bước Ghép tên). Chạy ở công ty THỬ (không phải Hòa Hưng), cần `UI_AUDIT_TENANT`; mặt hàng thử tiền tố KIEMEXCEL (không xoá được). Cần `pnpm dev:lan` + API; dừng `dev:lan` bằng `TaskStop`/`Stop-Process` thì phải trả `config.json` từ `config.json.lan-backup` bằng tay.

## Tương tác thuốc (#338, 11/12/2026)

- `drug-interaction-check.cjs` — màn danh mục "Tương tác thuốc": bảng 633 cặp BYT, tìm/lọc, hộp Thêm (hoạt chất + nhóm, hai bên trùng), 503 giữ nguyên dữ liệu, hộp Tạm tắt, lỗi tải danh sách, độ đậm chữ, 3 cỡ màn hình. KHÔNG ghi vào CSDL (chặn POST/PATCH/DELETE bằng regex và dừng nếu có yêu cầu lọt qua); chạy được trên công ty mẫu. Cần API bản build mới + `pnpm dev:lan`.
- `drug-interaction-import-check.cjs` — hai hộp "Nhập Excel" của #338 (Tương tác thuốc ở Danh mục Chuyên môn, Hoạt chất ở Danh mục kho): file mẫu, bước xem trước với dòng đúng / đã có sẵn / "Trong file: …" / lỗi "Gần giống", tab Đã có sẵn, CSV dòng lỗi, file rỗng, 500 khi xem trước, mất mạng khi nhập, độ đậm chữ, 5 cỡ màn hình. KHÔNG ghi vào CSDL: `commit` bị chặn bằng regex, yêu cầu ghi lạ dừng script (exit 2); chạy được trên công ty mẫu — sau khi chạy đếm lại `drug_interaction` và `reference_catalog` (ACTIVE_INGREDIENT).
- `current-medication-check.cjs` — "Thuốc đang dùng" ở tab Kê đơn: nút huy hiệu, hộp (đơn đã ký + ngoài phòng khám), form Thêm (bắt buộc chọn thuốc/ngày, lỗi lưu giữ dữ liệu, Enter để lưu), Ngừng dùng (409 rồi xong), mất mạng khi tải, giải thích cảnh báo dị nguyên + nguồn từng thuốc, chú thích nút Ký đơn, công tắc thứ ba, nhiều cỡ màn hình. Dữ liệu GIẢ chặn trong trình duyệt, không ghi CSDL; sau khi chạy đếm lại `patient_external_medication` (phải 0).

## Tiền gói tiêm — kiểm ca thật (#341, 15/12/2026)

- `vaccine-pack-seed.cjs` — dựng 4 gói tiêm chờ thanh toán A–D (bệnh nhân KIEM qua API; gói + hoá đơn bằng code hệ thống trong `runInTenantScope`, role `nexamed_app`). TẠM cho tới khi có màn bán gói (lát 3b mục 5). Cần API dev cổng 3001 + `apps/api/dist` mới; chạy từ `apps/api`: `node ../../scripts/ui-audit/vaccine-pack-seed.cjs <tenantId> > seed.txt`. `SEED_PACKS="E:300000"` dựng gói khác. CHỈ ở công ty thử.
- `vaccine-pack-money-check.cjs <seed.txt>` — thao tác thật trên Chrome qua IP LAN: A thu tiền mặt (chưa có ca → hộp Mở ca → mở xong PHẢI tự thu tiếp; muốn kiểm ca này thì chốt ca trước), B chuyển khoản, C thu rồi hoàn, D lỗi 503 để chưa thu; đối chiếu Tổng quan, Doanh thu (3 tab), Báo cáo ngày, Sổ quỹ, Báo cáo dòng tiền (API + màn hình + Excel + in) và quét 11 màn × 1280/1920/2560/3440 (không cuộn ngang trang, không chữ bị cắt, bảng không tràn khung). Kỳ vọng số đúng khi hôm nay công ty thử chưa có tiền nào khác. `SKIP_ACTIONS=1` chỉ đối chiếu + quét (không thu lần 2). Kỳ vọng 69/69 (lần đầu có thêm phần thao tác).

## Gói Nhi N-HT (#339, 12/12/2026)

- `nhi-ht-check.cjs` — dải gợi ý ưu tiên trẻ dưới 2 tháng ở Tiếp nhận (công tắc bật/tắt, "Đặt ưu tiên", "Bỏ qua", người lớn), công tắc ở Cấu hình chung (lỗi lưu rồi lưu được), Loại lịch hẹn ở Đặt lịch nhanh (5 loại, lỗi máy chủ giữ dữ liệu, gửi đúng mã), cột "Loại" + bộ lọc ở Danh sách (1280/1920/2560), ô Ngày/Tháng/Năm ở khoảng tham chiếu xét nghiệm. Mọi yêu cầu ghi là phản hồi giả trong trình duyệt; sau khi chạy đếm lại `appointment` của công ty mẫu.

## Chỉ định tiêm ở màn khám (#341 lát 4a, 17/12/2026)

- `vaccination-order-check.cjs` — công ty thử cố định: tạo bác sĩ `kiemcdt.bs.*`, bé KIEM có gói đã thu có mũi đến hạn hôm nay, vắc-xin "KIEM Cúm tiêm lẻ"; kiểm J (tự điền, bỏ tick cần lý do), A (7 cột, 4 đường thêm), chặn Hoàn tất khám khi còn nháp, lưu nháp lỗi 503 giữ dữ liệu, ký + bắt nội dung bản in F (mã vạch), dòng tiền tiêm lẻ ở Thu ngân, Huỷ chỉ định, K tạo gói nhanh (không thêm lại vắc-xin đã ký), lỗi tải, 3 cỡ màn hình (font, độ đậm, tràn ngang). Cuối chạy khoá tài khoản thử. Chạy: `PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-order-check.cjs`.
- `vaccination-queue-check.cjs` — công ty thử cố định: tạo phòng "KIEM Phòng tiêm *" (Bàn 1, Bàn 2), điều dưỡng `kiemhdt.dd.*`/`kiemhdt.dd2.*` (người thứ hai trực Bàn 1), bác sĩ `kiemhdt.bs.*`, bé KIEM có gói đã thu + chỉ định đã ký, 2 lô KIEMA/KIEMB, bé KIEM có mũi lẻ chưa thu; kiểm hộp chọn phòng (bàn có người bị khoá, "Để sau" chỉ xem), bảng Chờ tiêm (cột, nhãn, chân bảng chưa thu), Gọi vào lỗi 503 / thật / Trả lại, Ghi mũi tiêm (FEFO, đổi lô bắt lý do, thiếu vị trí, lỗi 503 giữ dữ liệu, ký trừ đúng lô + phiếu "Xuất tiêm chủng"), Không tiêm được, tab Hoàn thành, lỗi tải, 3 cỡ màn hình. Cuối chạy khoá tài khoản thử + ngưng mọi phòng "KIEM Phòng tiêm *". Chạy như dòng trên, thay tên script.
- `vaccination-refund-check.cjs` — công ty thử cố định: tạo phòng "KIEM Phòng tiêm HT *", điều dưỡng `kiemhft.dd.*`, bác sĩ `kiemhft.bs.*`, 2 vắc-xin KIEM (320.000 / 280.000 đ), bé KIEM có chỉ định 2 mũi tiêm lẻ đã ký + hoá đơn "Tiêm chủng" thu tiền mặt; điều dưỡng ghi "Không tiêm được" mũi A rồi kiểm Thu ngân: nhãn "Chờ hoàn tiền" ở danh sách + dòng chi tiết, nút "Hoàn tiền tiêm chủng", hộp thoại (4 cột, mũi chưa ghi bị khoá, "Số tiền hoàn", "Hoàn về"), lỗi tải 500 → Thử lại, hoàn lỗi 503/409 giữ lựa chọn, hoàn thật (hoá đơn vẫn Đã thu, nhãn biến mất), điều dưỡng gọi API → 403, font/độ đậm 3 cỡ màn hình. Cuối chạy khoá tài khoản thử + ngưng phòng thử. Chạy như dòng trên, thay tên script.
- `vaccination-report-check.cjs` — CHỈ ĐỌC (chặn mọi lệnh ghi): trang Báo cáo › Tiêm chủng với dữ liệu thật của công ty thử rồi dữ liệu giả lập đúng mockup; 4 tab, Excel, khổ in dọc/ngang, bộ lọc, cuộn tải thêm, lỗi 500, gói tắt, không quyền, 4 cỡ màn hình. Chạy như dòng trên, thay tên script.
- `vaccine-plan-check.cjs` — KHÔNG GHI (mọi lệnh ghi bị chặn hoặc giả lập): Tiêm chủng › Kế hoạch vắc-xin với dữ liệu thật của công ty thử rồi dữ liệu giả lập đúng mockup; nhu cầu, chi tiết, tạo đơn, dự toán, in, lỗi 500/403/404/409, gói tắt, không quyền, 3 cỡ màn hình. Hai cảnh báo thiếu hàng nằm trong `vaccine-pack-sale-check.cjs` và `vaccination-order-check.cjs`.
- `lib-screen-sweep.cjs` — KHÔNG chạy riêng: hàm `sweepScreens(page, { shotDir, name })` giữ nguyên màn đang mở, đổi 10 cỡ 768→3840 và trả về danh sách lỗi (tràn ngang, chữ bị cắt, hộp thoại ra ngoài màn, bảng phải cuộn ngang ở màn ≥ 1280, sai font/độ đậm/cỡ chữ). Kịch bản kiểm màn mới nên gọi hàm này.
- `money-table-check.cjs` — CHỈ ĐỌC: bảng các màn nhóm tiền (#340) ở 10 cỡ màn, canh lề, số cột, tràn ô, và giả lập API lỗi 500. Chạy cả công ty thử lẫn công ty mẫu; hai hộp thoại "Khách không làm dịch vụ", "Hoàn tiền thuốc" được giả lập phản hồi đọc khi dev không có phiếu phù hợp.
- `inventory-table-check.cjs` — CHỈ ĐỌC: bảng các màn nhóm Kho (#340): danh sách, chi tiết theo từng trạng thái, form soạn phiếu (không lưu), lỗi 500. `UI_AUDIT_PART=lists|details|forms|errors` để chạy song song. Cần công ty có phiếu ở nhiều trạng thái; chạy `purchase-order-check.cjs` và `stock-request-check.cjs` trước để có dữ liệu.
- `drug-catalog-table-check.cjs` — CHỈ ĐỌC: bảng nhóm Danh mục thuốc và các danh mục dùng `ReferenceCatalogPane` (#340), chi tiết thuốc, form Sửa thuốc, lỗi 500. `UI_AUDIT_PART=drugs|warehouse|shared|vaccine|errors` (phần `vaccine` cần `UI_AUDIT_VACCINE_PATIENT` để đo cả tab Tiêm chủng). Khung chung cho các đợt bảng sau: `lib-table-audit.cjs`.
- `audit-seed.cjs` — GHI vào công ty thử cố định qua API: dựng dữ liệu cho các kịch bản khác. `base` (dịch vụ khám, ca làm việc, mẫu lời dặn), `partner` (đối tác xét nghiệm + 4 bệnh nhân chờ gửi mẫu, bật công tắc đối tác; in `run` và id lượt khám cho `lab-partner-*-check.cjs`), `history` (bệnh nhân nhiều lần đo cho `patient-progress-check.cjs`, `patient-vitals-chart-check.cjs`). Mỗi kịch bản đối tác cần một lượt `partner` mới.
- `app-table-check.cjs` — CHỈ ĐỌC: bảng các nhóm còn lại (#340) ở ba cỡ màn. `UI_AUDIT_PART=admin|import|adminErrors|paraclinical|orders|labPartner|patients|reception|growth|pricing|schedule|misc`. Ba phần cuối giả lập máy chủ, không cần dữ liệu. Phần `patients` cần thêm `UI_AUDIT_PATIENT=<id bệnh nhân>`. Phần `paraclinical` và `orders` chạy ở công ty mẫu với `UI_AUDIT_DATE=<ngày có phiếu>`, `UI_AUDIT_ENCOUNTER=<lượt khám có chỉ định>`; phần `labPartner`, hộp lấy mẫu và phần `import` giả lập máy chủ nên không ghi dữ liệu.
- `hotkeys-check.cjs` — công ty thử (bản ghi KIEM346P*, tự khoá bác sĩ, ẩn thuốc và loại khám khi xong): phím tắt 6 màn dùng cả ngày (#346), gồm bấm dồn không ghi hai lần và phím không lọt qua hộp thoại đang mở.
- `report-table-header-check.cjs` — CHỈ ĐỌC: mọi tab của mọi trang Báo cáo ở 1280 và 1920, tiêu đề bảng không viết hoa, 13px, không tràn ô. Chạy ở công ty thử, rồi chạy thêm với công ty mẫu (`UI_AUDIT_TENANT`, `UI_AUDIT_USER`, `UI_AUDIT_PASS`) vì công ty thử trống nhiều tab. `REPORT_PAGES=/revenue,/system` chỉ chạy vài trang (Git Bash: đặt `MSYS_NO_PATHCONV=1`).
- `vaccination-watch-check.cjs` — công ty thử cố định: đặt tạm phút theo dõi 30 + lời dặn chung KIEM (trả lại cấu hình cũ cuối script), tạo phòng "KIEM Phòng tiêm *", điều dưỡng `kiemtdt.dd.*`, bác sĩ `kiemtdt.bs.*`, bé KIEM có gói đã thu + chỉ định đã ký, lô KIEMT, tiêm qua API (một mũi 40 phút trước, một mũi 3 phút trước); kiểm màn Theo dõi sau tiêm (phòng trực / tất cả phòng, Về trước giờ bắt lý do, lỗi 503 giữ dữ liệu, Gọi & hoàn thành + in phiếu), tab hồ sơ Sổ mũi tiêm / Gói tiêm đã mua, Ghi mũi nơi khác, Xem + đính chính, in sổ, Hẹn → Đặt lịch nhanh, Cấu hình › Tiêm chủng, ô dặn dò ở danh mục vắc-xin, lỗi tải, 3 cỡ màn hình. Cuối chạy khoá tài khoản thử + ngưng mọi phòng "KIEM Phòng tiêm *". Chạy như dòng trên, thay tên script.
- `vaccination-interop-check.cjs` — công ty thử cố định, dùng máy chủ quốc gia GIẢ ở 127.0.0.1 (không gọi hệ thống thật): khai tài khoản, kiểm tra kết nối, nhắc thiếu thông tin, gửi, gửi lại, đính chính và nhóm menu Liên thông (#353). Tự trả lại cấu hình, khoá tài khoản `kiemlt.*` và ngưng phòng KIEM khi xong.
