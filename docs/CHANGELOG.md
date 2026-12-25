# Changelog — NEXAMed

Định dạng dựa theo [Keep a Changelog](https://keepachangelog.com/). Ghi theo ngày, mới nhất ở trên.

## 25/12/2026 (phần 2) — Lưu phân quyền trên máy chậm

- Lưu ma trận phân quyền không còn có thể lỗi khi máy chủ bận: ghi gộp vài truy vấn thay vì hơn 100 truy vấn nối tiếp (#350).

## 25/12/2026 — In bệnh án đúng mẫu MS 15/BV-01 của Bộ Y tế (N5)

- In một lượt khám nay ra đúng hai trang mẫu MS 15/BV-01, dữ liệu điền vào từng ô; áp cho mọi phòng khám. Bệnh nhi dưới 16 tuổi tự có tiền sử sinh và mũi đã tiêm ở "Bản thân", cả bản in lẫn tab Hồ sơ bệnh án (#348).
- Quản lý mẫu in, bản mẫu Bệnh án: khai tên Sở Y tế, vai trò và họ tên người ký; màn xem trước dùng chính trang mẫu của bản in.
- Mã tỉnh và dân tộc trên bản in là mã chính thức, không phải mã nội bộ của danh mục.
- Kiểm bằng `scripts/ui-audit/medical-record-form-check.cjs` (PDF thật, qua IP LAN).

## 24/12/2026 (phần 9) — Kế hoạch gói Nhi thêm N7, N8, N9

- Đưa vào kế hoạch (chưa viết mã): báo cáo mùa bệnh và tỷ lệ bệnh nhi quay lại, phiếu hướng dẫn dùng thuốc cỡ chữ lớn, liên thông tiêm chủng quốc gia (#347). Ghi kết quả tìm mẫu bệnh án nhi của Bộ Y tế cho N5.

## 24/12/2026 (phần 8) — Tổng quan bác sĩ bỏ khối "Sắp có"

- Bỏ khối "Báo cáo của tôi – Sắp có". Người có quyền xem báo cáo Bác sĩ thấy khối có liên kết mở báo cáo; bác sĩ thường không thấy khối nào, vì trang đó có số của mọi bác sĩ (chủ dự án chốt).

## 24/12/2026 (phần 7) — Sơ đồ chức năng

- Thêm `docs/SO-DO-CHUC-NANG.md`: chức năng hiện có theo nhóm, đường đi của bệnh nhân, công tắc, gói và giới hạn, rà từ mã nguồn. `CLAUDE.md` thêm quy tắc cập nhật file này khi thêm, bỏ hoặc đổi chức năng.

## 24/12/2026 (phần 6) — Sửa số Khám mới, Tái khám và chỗ lộ tiền mặt khi chốt ca

- Báo cáo ngày và Tổng quan lễ tân luôn ghi "Khám mới 0, Tái khám 0". Nguyên nhân: báo cáo đếm theo mã `RT_NEW`/`RT_RETURN`, trong khi danh mục Loại tiếp nhận dùng `KHAM_MOI`/`TAI_KHAM`; test cũ cũng dùng mã sai nên không bắt được. Nay hai bên dùng chung hằng số ở `packages/core/src/reference-catalog/system-codes.ts`, có test chặn lệch mã với danh mục khởi tạo.
- Chốt ca bước 1 khi bật khai tiền trước: bỏ phần trăm sau số phi tiền mặt, vì từ đó tính ngược ra được số tiền mặt đang ẩn.
- Tổng quan thu ngân khi bật khai tiền trước và ca chưa chốt: ẩn các số trong khối két (trừ vốn đầu ca) và số tiền từng phương thức. Ẩn mọi phương thức vì chỉ ẩn dòng tiền mặt thì lấy tổng trừ ra được. Tắt công tắc hoặc không có ca mở thì hiện như cũ.
- Chủ dự án chốt: lượt "Khám theo hẹn" và "Khám sức khoẻ" không tính vào Khám mới hay Tái khám, nên hai ô cộng lại có thể nhỏ hơn số Tiếp nhận.

## 24/12/2026 (phần 5) — Dữ liệu mẫu thu ngân và chốt ca

- Bộ dựng mới `scripts/demo-data/seed-demo-cashier.mjs`: hai ca của hai thu ngân, phiếu chờ thu, phiếu thuốc để hoàn một dòng. Cách chạy ở `scripts/demo-data/README.md`.
- Sửa `seed-demo-history.mjs`: mã chuyển khoản `TRANSFER` không có trong danh mục nên báo cáo hiện chữ thô; nay dùng `BANK_TRANSFER`.
- Lỗi "Khám mới 0, Tái khám 0" thấy trong đợt này: đã sửa ở phần 6.

## 24/12/2026 (phần 4) — Dữ liệu mẫu gửi mẫu đối tác, sửa khung trang nhà cung cấp

- Bộ dựng mới `scripts/demo-data/seed-demo-lab-partner.mjs`: 2 đối tác, 8 phiếu giao mẫu, kết quả PDF, công nợ. Cách chạy ở `scripts/demo-data/README.md`.
- Sửa trang chi tiết nhà cung cấp: bảng dài tràn ra ngoài khung tab. Nguyên nhân: khung bị ép vừa chiều cao màn hình (`h-full` + `min-h-0`); nay khung cao theo nội dung. Đo ở 1280, 1920 và 2560: bảng nằm trọn trong khung ở tab Mẫu đã gửi và Sổ công nợ.

## 24/12/2026 (phần 3) — Đo nốt phần còn nợ của #340, sửa lỗi xuất Excel khi máy bận

- **Sửa lỗi xuất Excel báo 500 khi máy bận.** Nguyên nhân: transaction dùng hạn mặc định 5 giây của Prisma mà vừa đọc cả danh mục vừa dựng file. Đo với 2.148 mặt hàng: 9 lượt xuất cùng lúc hỏng cả 9. Nay transaction chỉ đọc dữ liệu và ghi nhật ký, có hạn 120 giây như đường nhập; file dựng sau khi đóng. 14 lượt cùng lúc đều đạt; khi máy đang chạy nặng việc khác, 9 lượt cùng lúc cũng đạt (chờ khoảng 31 giây). Sửa ở xuất/file mẫu của Thuốc & Vật tư, Tương tác thuốc, Dịch vụ kỹ thuật, Giá trả đối tác, Bảng giá, Bệnh nhân, Hoạt chất, Lịch làm việc. Test chặn tái phạm: `excel-build-outside-transaction.spec.ts`.
- **Mở trang nhanh hơn trên máy yếu**: mã của trang đang mở được tải song song với khôi phục phiên, và trang đã tải thì hiện ngay, không chớp khung chờ. Danh sách hơn 2.000 thuốc ở CPU chậm 4 lần: 1.647–3.281 ms còn khoảng 1.700–2.450 ms.
- Sửa hiển thị: tên bệnh nhân bị cắt ở Gửi mẫu đối tác; nhãn chỉ số bất thường đè sang cột bên ở Kết quả cận lâm sàng của bệnh nhân; cột tên ở Ca làm việc bị ép hẹp ở màn 768px.
- Đã đo bằng dữ liệu thật ở công ty thử (dựng bằng `audit-seed.cjs` mới): danh mục thuốc 26/26, vật tư 18/18, nhập Excel bảng giá 29/29, gửi mẫu đối tác (gửi 30/30, nhận kết quả 36/36, chờ duyệt 13/13, giá 33/33, bảng kê 28/28, PDF 9/9, cấu hình 40/40), tiền gói tiêm 90/90, Diễn biến 40/40, biểu đồ sinh hiệu 26/26; Kết quả CĐHA, Mẫu lời dặn, Ca làm việc, Cập nhật phần mềm 0 lỗi.
- Test: API 2.938 đạt, web 1.155 đạt, typecheck và lint 0 lỗi.
- Giới hạn còn lại: mỗi lần nhập tối đa 2.000 mặt hàng, nên phòng khám có nhiều hơn không nhập lại nguyên file xuất ra được, phải chia nhỏ. Không migration, chưa có trong `0.10.3`.

## 24/12/2026 (phần 2) — Bảng kiểu mới, đợt 7 (cuối): Giá, Lịch làm việc, Báo cáo, Tiêm chủng, Liên thông (#340)

- Bảng giá (danh sách, chi tiết), Gói dịch vụ, Đăng ký ca, Đơn xin nghỉ, Đổi ca, Liên thông đơn thuốc, Sổ khám bệnh, Sổ tiêm chủng, tab Chỉ định tiêm, Gói tiêm, bảng đếm tờ tiền và khu quản trị nền tảng sang kiểu mới. #340 xong toàn app.
- Cột thay đổi (không bỏ thông tin): Sổ khám bệnh từ 12–13 cột còn 7, hết cuộn ngang ở màn 1280 (bản in và Excel vẫn đủ từng cột); Bảng giá gộp mã, số mặt hàng, ghi chú dưới tên; Gói dịch vụ còn 7 cột; Đơn xin nghỉ gộp "Ngày nghỉ · Ca"; danh sách công ty gộp "Quy mô".
- Bảng lưới của báo cáo giữ tiêu đề nền trắng, kẻ hàng và dòng cộng rõ hơn. Trang Tổng quan giữ phong cách riêng (`ui-guidelines.md` mục 18), không đổi.
- Sửa lỗi có sẵn: chữ của nút gạt hai lựa chọn đè lên tiêu đề bảng khi cuộn; nút bị xuống dòng ở màn 768px tại Bảng giá, Gói tiêm, Liên thông.
- Kịch bản kiểm: `app-table-check.cjs` thêm phần `pricing`, `schedule`, `misc` (dữ liệu giả lập); `operations-report-check.cjs` theo hộp Bộ lọc hiện tại và chọn được công ty; `vaccine-pack-template-check.cjs` đổi tên gói tạo ra để không lẫn với gói mẫu của các kịch bản khác.
- Test: web 1154/1154; Chrome LAN: 17 màn 0 lỗi, tiêu đề 21 tab báo cáo 0 lỗi, báo cáo vận hành 57/57, báo cáo tiêm chủng 61/61, chỉ định tiêm 33/33, bán gói tiêm 57/57. Chưa chạy được `price-list-import-check.cjs`: công ty thử không có dịch vụ khám để dựng tệp Excel, nên bảng kết quả nhập Excel bảng giá chưa được đo lại. Chi tiết bảng giá ở màn 1280 vẫn cuộn ngang trong khung (bảng nhập liệu, như trước). Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 24/12/2026 — Bảng kiểu mới, đợt 6 nhóm Bệnh nhân, Khám, Tiếp nhận, Lịch hẹn (#340)

- Danh sách bệnh nhân, Lịch sử khám, Kết quả CLS, sinh hiệu, tăng trưởng, bảng tệp, Bệnh án, đơn thuốc ở màn khám, Tiếp nhận, Bệnh nhân trong ngày, Lịch hẹn, Hẹn tái khám, thẻ BHYT và hộp đóng lượt khám ngày cũ sang kiểu mới.
- Cột thay đổi (không bỏ thông tin): Lịch sử khám gộp "Chi phí · Thu tiền", chi nhánh luôn hiện dưới tên bác sĩ khi công ty nhiều chi nhánh (bỏ cột tuỳ chọn "Chi nhánh"); Lịch hẹn gộp "Loại · Nguồn" và "Bác sĩ · Người tạo"; bảng tệp gộp "Nguồn · Chi nhánh" và "Ngày tải · Người tải"; Bệnh nhân trong ngày chỉ ghi giờ, ngày đầy đủ hiện khi rê chuột.
- Sửa lỗi có sẵn: chữ 10px ở ô sinh hiệu nâng lên 11px; nút "Xem phiếu kết quả" trong bệnh án bị cắt ở màn 768 và 1024px.
- Test: web 1154/1154; Chrome LAN: 18 màn, 0 lỗi; hộp Nhập Excel 5 màn, 0 lỗi; gói Nhi N-HT (có danh sách lịch hẹn) đạt hết. Chưa đo tab Kết quả CĐHA của bệnh nhân (không có dữ liệu); chưa chạy lại `patient-progress-check.cjs`, `patient-vitals-chart-check.cjs` vì chúng ghi nhật ký in thật vào công ty mẫu. Chỉ đổi web, không migration, chưa có trong `0.10.3`.
- CI đỏ sau đợt 5 do test công nợ nhà cung cấp dùng phiếu ghi ngày cứng 24/09/2026, từ 24/12 rơi khỏi khoảng 90 ngày mặc định của danh sách. Test nay truyền rõ khoảng ngày; phần mềm không lỗi.

## 23/12/2026 (phần 8) — Bảng kiểu mới, đợt 5 nhóm Cận lâm sàng (#340)

- Hàng đợi Xét nghiệm và CĐHA, trang nhập kết quả, hộp lấy mẫu, Phiếu chỉ định, Tra cứu kết quả, Gửi mẫu đối tác (ba tab, ba hộp thoại, bảng đối chiếu), tab Chỉ định và Kết quả ở màn khám, Dịch vụ kỹ thuật, Chỉ số xét nghiệm, Mẫu kết quả sang kiểu mới.
- Bảng quá nhiều cột được gộp thành ô hai dòng, không bỏ thông tin. Gửi mẫu đối tác trước đây phải cuộn ngang (1.000–1.450px), nay vừa màn 1280.
- Sửa lỗi có sẵn: danh sách Chỉ số xét nghiệm có mã đè lên tên; ô tuổi ở khoảng tham chiếu tràn sang ô bên cạnh; ba hộp thoại đối tác cao hơn màn hình thấp nên mất nút cuối; chi tiết Chỉ số xét nghiệm ở máy tính bảng dọc bị ép cột và cắt nút Lưu (nay danh sách nằm trên, chi tiết nằm dưới).
- Kịch bản kiểm: `app-table-check.cjs` thêm phần `paraclinical`, `orders`, `labPartner`; `lib-screen-sweep.cjs` nay bắt cả nút, ô nhập bị khung cha cắt mất mép phải.
- Chưa chạy lại được các kịch bản `lab-partner-*-check.cjs` (chỉ sửa bộ chọn dòng) vì không còn dữ liệu mẫu gửi đối tác; phần này đo bằng phản hồi giả lập. Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 23/12/2026 (phần 7) — Bảng kiểu mới, đợt 4 nhóm Quản trị (#340)

- Nhật ký kiểm toán, Tài khoản, Lịch sử đăng nhập, Vai trò & Phân quyền, Chi nhánh, Khoa, Phòng, Ca làm việc, Mã nghiệp vụ, Loại đơn thuốc, Mẫu lời dặn, Dị nguyên, ICD-10, Địa danh, Cập nhật phần mềm và bảng trong mọi hộp Nhập Excel sang kiểu mới.
- Ma trận quyền vừa màn 1280 mà không phải cuộn ngang; bảng Chi nhánh gộp mã, địa chỉ và điện thoại thành ô hai dòng, không bỏ thông tin.
- Đã đo với danh mục 2.164 mặt hàng (nạp lại 2.100 `KIEMBULK` vào công ty thử): danh sách thuốc 25/26, ô tìm thuốc 9/9, ô chọn trong sáu form kho 31/31. Mục chưa đạt: CPU chậm 4 lần, dòng đầu hiện sau 3,4 giây (ngưỡng 2,5). So 7 lượt với bản trước khi đổi bảng thì trung vị 2,57 và 2,46 giây, tức gần như không đổi.
- Kịch bản kiểm: mới `app-table-check.cjs`; `drug-form-pickers-check.cjs` chờ đúng kết quả của từ khoá và tự điền hộp thông tin Phiếu xuất kho.
- Chưa đo bằng Chrome vì công ty thử không có dữ liệu: Mẫu lời dặn, Ca làm việc, Cập nhật phần mềm. Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 23/12/2026 (phần 6) — Bảng kiểu mới, đợt 3 nhóm Danh mục thuốc (#340)

- Thuốc & Vật tư (danh sách, tồn theo lô, thẻ kho, lịch sử giao dịch, bảng liều mẫu và quy tắc liều), Kho, Nhà cung cấp, Đơn thuốc mẫu, Tương tác thuốc sang kiểu bảng mới. Danh sách thuốc từ 10 cột còn 7 (gộp ô hai dòng, không bỏ thông tin) và có nút "Xem". Tên thuốc không cắt bớt.
- Bảng danh mục dùng chung (`ReferenceCatalogPane`), bảng giá trong form Dịch vụ khám và bảng vật tư tiêu hao cũng đổi, nên các trang Danh mục dùng chung, Chuyên môn, Cận lâm sàng, Tổ chức và Nhân sự có kiểu mới ở những mục này.
- Sửa lỗi có sẵn: thẻ kho trong chi tiết thuốc ghi ngày theo giờ UTC dạng năm-tháng-ngày (giao dịch trước 7 giờ sáng lệch một ngày), nay theo giờ Việt Nam kèm giờ phút; tên sản phẩm vắc-xin bị cắt cụt ở "Vắc-xin & lịch tiêm" và cột sản phẩm ở tab Tiêm chủng của bệnh nhân; bảng "Lịch tiêm" có tiêu đề lệch canh với ô và ô số quá hẹp; ô chọn trong form Dịch vụ khám bị cắt chữ ở màn hẹp.
- Kịch bản kiểm: mới `drug-catalog-table-check.cjs` (chỉ đọc) trên khung chung `lib-table-audit.cjs`; sửa bốn kịch bản cũ lệch với giao diện hoặc dữ liệu hiện tại.
- Test: web 1154/1154; Chrome LAN: bảng 0 lỗi (thuốc, kho, vắc-xin ở công ty thử; danh mục dùng chung ở công ty mẫu), kiểm soát liều 43/43, vật tư tiêu hao 53/53, tương tác thuốc 24/24, sản phẩm vắc-xin 13/13, thêm nhanh mặt hàng 25/25. Chỉ đổi web, không migration, chưa có trong `0.10.3`.
- Chưa kiểm được: quy mô trên 2.000 mặt hàng (`drug-catalog-scale-check.cjs` đã sửa theo cột mới nhưng chưa chạy, công ty thử không còn dữ liệu lớn). `supply-catalog-check.cjs` đạt 16/17, phần nhập lại Excel của kịch bản chưa theo hộp nhập nhiều bước.

## 23/12/2026 (phần 5) — Phím tắt cho 6 màn dùng cả ngày (#346)

- Khám bệnh, Hàng đợi khám, Tiếp nhận, Bệnh nhân trong ngày, Thu ngân, Phát thuốc có phím tắt, nhãn phím hiện ngay trên nút hoặc trong ô tìm (ẩn ở màn cảm ứng). Thu ngân và Phát thuốc chọn dòng được bằng ↑ ↓ rồi Enter.
- Sửa lỗi có sẵn: bấm "Lưu tiếp nhận" hai lần nhanh tạo hai lượt khám, vì nút nhả khoá giữa các bước lưu; nay khoá cả chuỗi bước.
- Mở hộp tìm bệnh nhân ở Tiếp nhận thì con trỏ vào sẵn ô Họ tên; tiếp nhận xong hoặc phát thuốc xong bấm Enter để đi tiếp.
- Dùng chung: `useRowCursor`, `RowCursorHint`, `InputKeyHint`; `DataTable`/`WindowedTable` thêm `cursorKey`; `CollapsibleSearch` thêm `hotkey`; `useHotkeys` nhận `dialogRef` cho phím của hộp thoại và nhận ra cả hộp thoại cũ chưa khai `role`.
- Test: web 1154; Chrome LAN: phím tắt 23/23 (kịch bản mới hotkeys-check.cjs), bảng tiền và bảng kho 0 lỗi, phím màn thanh toán 16/16. Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 23/12/2026 (phần 4) — Khung thu: ví tạm ứng, lưới tiền mới, phím tắt (#346)

- Nạp thêm vào ví ngay tại khung thu chọn được phương thức nạp (trước đây luôn ghi tiền mặt). Nút "Ví tạm ứng" luôn hiện, kể cả khi bệnh nhân chưa có ví; không dùng được thì mờ kèm lý do.
- API: câu báo thiếu quỹ khi nạp ví nói rõ thiếu quỹ tiền mặt hay quỹ ngân hàng. Không migration.
- Lưới 9 mệnh giá mới có số tờ đã bấm; phím tắt F1–F4, F7–F9, Ctrl+P, Enter. Thu xong còn phiếu chờ thì "Thu tiếp" là nút chính.
- Sửa lỗi có sẵn: bấm "Lưu tạm" khi có nhiều phiếu thì ô tiền khách đưa bị xoá (các phiếu tải lại lệch nhịp nên lựa chọn đổi trong chốc lát); nay ghim lựa chọn trước khi lưu.
- Dùng chung: `useHotkeys`, `Kbd`, `ShortcutHelpDialog`; `PrintButton` thêm `shortcut`.
- Test: API 2936; Chrome LAN thanh toán: mọi ca đạt (ca 2 chạy lại riêng vì trang tải quá 30 giây ở lượt đầy đủ), thêm ca nạp chuyển khoản, chưa có ví, bàn phím. Chưa có trong `0.10.3`.

## 23/12/2026 (phần 3) — Bảng kiểu mới, đợt 2 nhóm Kho (#340)

- Mọi bảng ở Quản lý kho (danh sách, chi tiết, form soạn phiếu, khung kiểm nhận/xử lý/nhận lại hàng, nhãn thuốc, báo cáo kho) sang kiểu mới. Bảng quá 7 cột được gộp thành ô hai dòng, không bỏ thông tin; bảng nhập liệu kẻ ô đầy đủ.
- Dùng chung: `WindowedTable` (cuộn ảo), `DataTable` thêm `entry` (bảng nhập liệu) và tự hiện tooltip cho chữ bị cắt; `features/inventory/line-cells.tsx` (dòng gộp lô, nút xoá dòng).
- Sửa lỗi có sẵn: chi tiết đơn đặt hàng không hiện Đơn giá và Thành tiền khi đơn không ở bước nhận hàng, "Tổng dự kiến" in thừa chữ "đ".
- Kịch bản kiểm: mới `inventory-table-check.cjs` (chỉ đọc) và `lib-table-measure.cjs`; sửa năm kịch bản cũ (đơn đặt hàng, yêu cầu cấp hàng, ngày sản xuất, bảng tiền, tiền gói tiêm) theo giao diện hiện tại.
- Test: web 1148; Chrome LAN: bảng kho 0 lỗi ở hai công ty, đơn đặt hàng 38/38, yêu cầu cấp hàng 26/26, ngày sản xuất 15/15, bảng tiền 0 lỗi, tiền gói tiêm 89/90 (ca còn lại do kịch bản chưa cuộn bảng cuộn ảo, đã sửa và chạy riêng đạt). Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 23/12/2026 (phần 2) — Màn thanh toán hoá đơn mới, thu gộp nhiều phiếu (#346)

- Màn chi tiết hoá đơn (lượt khám và gói tiêm) thành hai cột: bảng mọi phiếu của lượt khám, khung thu bên phải. Tích nhiều phiếu rồi thu một lần, in một chứng từ. Ví thiếu thì nạp thêm hoặc trừ hết ví rồi thu phần còn thiếu ngay tại khung. Viết lại các hộp thoại hoàn tiền, hoàn thuốc, hoàn tiêm chủng, bỏ dịch vụ.
- API mới `pay-batch`, `topup-and-pay-batch`; thêm `collectedByName` và lý do hoàn tiêm chủng. Không migration.
- Sửa lỗi có sẵn: hai hộp thoại hoàn thuốc và bỏ dịch vụ thiếu tên cho trình đọc màn hình; sau khi hoàn, bỏ dịch vụ hoặc sửa chiết khấu, màn hình đợi số mới rồi mới đóng hộp thoại; thẻ ở hồ sơ bệnh nhân bị xuống dòng trong nút ở màn 768.
- Dùng chung: `CashTenderPills` đổi thành `CashTenderPad`; `ActionMenu` thêm `wide`.
- Test: API 2930 đạt trong lượt đầy đủ, 6 ca của `stock-count-http.spec.ts` đỏ do bước chuẩn bị quá 5 giây (máy thiếu RAM), chạy riêng đạt 22/22; web 1150, core 1117, shared 173; Chrome LAN: thanh toán 53/53 (kịch bản mới `invoice-payment-check.cjs`), tiền gói tiêm 89/90 (ca còn lại lệch 2px viền trong bảng tự cuộn, đã nới ngưỡng, chưa chạy lại), bán gói 57/57, đổi sản phẩm 39/39, hoàn tiêm chủng 26/26, vật tư tiêu hao 53/53, bảng tiền 0 lỗi. Chưa có trong `0.10.3`.

## 23/12/2026 — Bảng danh sách kiểu mới, đợt 1 nhóm tiền (#340)

- 24 bảng ở Thu ngân, Ca thu ngân, Sổ quỹ & Thu chi, Ví, Công nợ NCC và Quỹ chuyển sang `DataTable`/`table-style.ts`. Bảng quá 7 cột được gộp thành ô hai dòng, không bỏ thông tin. Chi tiết hoá đơn có dòng "Cộng".
- Dùng chung: `DataTable` thêm `fill`, `bare`, `minWidth`, `tail`, `bottomBar`, cột `nowrap`; mới `TwoLineCell`, `selectionColumn`.
- Sửa lỗi có sẵn: Sổ quỹ không báo gì khi không tải được danh sách quỹ; danh sách Ví hiện "Chưa có bệnh nhân nào" cùng lúc với thông báo lỗi.
- Kịch bản kiểm mới `money-table-check.cjs` (chỉ đọc). Chỉ đổi web, không migration, chưa có trong `0.10.3`.

## 22/12/2026 (phần 6) — Kế hoạch vắc-xin tính theo lô, đồng bộ bảng báo cáo (#345)

- Liều hết hạn trước khi dùng tới không còn được tính là dùng được: áp cho số cần đặt, bảng dự toán, "Còn bán được" và hai cảnh báo thiếu hàng. Màn, hộp chi tiết và Excel báo số liều sẽ hết hạn. Không migration.
- Tiêu đề bảng ở mọi báo cáo và Trung tâm báo cáo bỏ viết hoa; chip bộ lọc ở Kế hoạch vắc-xin chuyển xuống dưới nút "Bộ lọc". Các bảng Kế hoạch và Báo cáo Tiêm chủng vừa khung ở màn 1280.
- Kịch bản kiểm: thêm `lib-screen-sweep.cjs` (10 cỡ 768–3840) và `report-table-header-check.cjs`; sửa hai chỗ kịch bản chờ sai mốc nên có lúc báo lỗi giả (huỷ chỉ định, menu Tiêm chủng).
- Test: core 1117, shared 173, web 1144, API 2921 đạt trong lượt đầy đủ, 1 ca quá giờ (`seed-tenant-catalogs.spec.ts`, máy thiếu RAM) chạy riêng đạt 6/6; Chrome LAN: kế hoạch 55/55, báo cáo tiêm chủng 61/61, bán gói 57/57, chỉ định 33/33, cấu hình 22/22, tiêu đề bảng báo cáo 0 lỗi ở hai công ty. Chưa có trong `0.10.3`.

## 22/12/2026 (phần 5) — Kế hoạch vắc-xin (#345)

- Màn Tiêm chủng › Kế hoạch vắc-xin: nhu cầu theo kỳ, chi tiết từng vắc-xin, tạo đơn đặt hàng theo nhà cung cấp, bảng dự toán (mã `DT`, Excel, in A4 ngang có ô ký). Cảnh báo thiếu hàng ở Bán gói tiêm và lúc ký chỉ định tiêm lẻ, không chặn. Cấu hình › Tiêm chủng thêm "Giữ hàng cho gói đã bán".
- Migration `20261222100000_vaccine_estimate` (2 bảng, ERD v2.24); quyền mới `vaccine_plan.read`, `vaccine_plan.estimate`; API `/api/v1/vaccine-plan/*`. Bảng báo cáo chung có thêm `headerNode`, `indent`.
- Test: API HTTP 12; Chrome LAN `vaccine-plan-check.cjs` 46/46, `vaccine-pack-sale-check.cjs` 56/56, `vaccination-order-check.cjs` 32/32, `vaccination-config-check.cjs` 21/21 (hai script cũ được sửa theo menu và hồ sơ hiện tại). Chưa có trong `0.10.3`.

## 22/12/2026 (phần 4) — Báo cáo Tiêm chủng (#344)

- Trang Báo cáo › Tiêm chủng 4 tab, có Excel và In; 4 mục ở Trung tâm báo cáo; quyền mới `vaccination_report.read` (tự cấp cho quản lý phòng khám khi API khởi động sau nâng cấp). API `/api/v1/reports/vaccination/*`. Không migration.
- Dùng chung: `common/report-cursor.ts` (tách từ Sổ khám bệnh), bản in báo cáo có `landscape` (A4 ngang) và ô nhiều dòng, danh mục báo cáo có `modulePack`.
- Test: core 6, API HTTP 12 (số liệu, ranh giới tuổi, đính chính, chi nhánh, công ty khác, quyền, Excel, gói tắt), web 8; Chrome LAN `vaccination-report-check.cjs` 57/57 (4 cỡ màn hình). Chưa có trong `0.10.3`.

## 22/12/2026 (phần 3) — Phát hành `0.10.3`

- Tag `v0.10.3` (`9f3f18ad`, bản dựng 554): 3 lỗi ở phần 2. Gói giao khách `giao-khach-0.10.3` thay `0.10.2`.
- Kiểm: luồng hoàn tiền mũi tiêm lẻ đã thao tác trọn trên bản cài mới từ zip `0.10.2`; bước Sao lưu của trình cài đặt kiểm trên gói `0.10.3-beta.1`. Gói `0.10.3` chính thức chưa cài thử.

## 22/12/2026 (phần 2) — Sửa 3 lỗi tìm ra khi thao tác tay trên bản cài đóng gói

- Báo cáo ngày và Doanh thu theo kỳ: thiếu dòng/cột "Tiêm lẻ" nên các nhóm không cộng ra "Tổng ghi nhận". Thứ tự nhóm nay suy ra từ bảng nhãn (`Record` đủ khoá), có test chặn.
- Trình cài đặt: máy không có ổ `D:` bị chặn ở bước Sao lưu (mặc định đoán `D:\NEXAMed-backup`). Script khởi động chọn ổ NTFS có thật (không có thì ổ hệ điều hành); thông báo không ghi được thư mục không còn lộ dòng thô của Docker.
- Hoá đơn tiêm chủng: tiêu đề bảng là "Mũi tiêm lẻ bác sĩ chỉ định" thay cho "Dịch vụ đã chỉ định (Tiếp nhận)".

## 22/12/2026 — Phát hành `0.10.2`

- Tag `v0.10.2` (`ac43806c`, bản dựng 550): lát 4d hoàn tiền mũi tiêm lẻ + sửa bố cục màn Bán gói tiêm. Gói giao khách `giao-khach-0.10.2` thay `0.10.1`.
- Đã cài thử bản beta `0.10.2-beta.1` (bản dựng 548) nâng cấp từ `0.10.1` trên bản cài dev: có sao lưu, dịch vụ khoẻ. Gói chính thức chưa cài thử; luồng hoàn tiền chưa thao tác tay trên bản cài đóng gói.

## 19/12/2026 — Lát 4d: hoàn tiền mũi tiêm lẻ "Không tiêm được" (N4, #341)

- Thu ngân hoàn tiền từng mũi tiêm lẻ đã thu mà điều dưỡng ghi "Không tiêm được": nút "Hoàn tiền tiêm chủng" ở chi tiết hoá đơn → hộp chọn mũi + "Hoàn về" (phương thức đã thu hoặc tự chia). Hoàn một phần giữ hoá đơn "Đã thu". Nhãn "Chờ hoàn tiền" ở danh sách Thu ngân và trên dòng hoá đơn. Dùng quyền "Khách không làm dịch vụ", không đổi schema.
- API `GET/POST /billing/invoices/:encounterId/vaccination-refund`; lỗi mới `VACCINATION_REFUND_BLOCKED` (409), `INVOICE_REFUND_METHOD_INSUFFICIENT` (422). Test: core 10, API HTTP 7 (luồng đủ, một phần, "Hoàn về", mũi đã tiêm bị chặn, quyền, cô lập chi nhánh/công ty, gói tắt). Kiểm Chrome LAN `vaccination-refund-check.cjs` 25/25 (3 cỡ màn hình, lỗi 500/503/409 tiếng Việt). Chưa có trong bản phát hành — đi cùng `0.10.2`.

## 18/12/2026 (phần 5) — Màn Bán gói tiêm: nới khoảng cách dưới tab, thanh nút dính đáy

- `VaccinePackConsultTab`: nhãn "1 · Người mua gói" không còn dính sát thanh tab (`pt-6`); dàn nút Huỷ/Lưu nháp/In/Chốt gói thành thanh `sticky bottom-0` có viền trên, luôn thấy mà không cần cuộn (nội dung ngắn thì nằm sát đáy nhờ `mt-auto`). Kiểm Chrome LAN 1280/1920/2560: nhãn cách tab 13px, thanh nút ở đáy cả trước và sau khi cuộn. Chưa có trong `0.10.1` — đi theo bản phát hành kế tiếp.

## 18/12/2026 (phần 4) — Phát hành `0.10.1`

- Tag `v0.10.1` (`7256bfd9`, bản dựng 544): sửa khối "Gói chức năng bổ sung" ở trình cài đặt (phần 3). Gói giao khách `giao-khach-0.10.1` thay `0.10.0`.
- Kiểm ca thật: bản demo `0.10.1-beta.1` (bản dựng 542) chép đè lên bản cài dev đang chạy `0.10.0-beta.1` → trước nâng cấp khối gói hiện câu nhắc nâng cấp (Chrome thật), bấm Nâng cấp xong 33 giây, sau nâng cấp `/api/modules` đọc được (không lỗi), app LAN báo `0.10.1-beta.1`, migration 4c đã áp.

## 18/12/2026 (phần 3) — Sửa trình cài đặt: khối "Gói chức năng bổ sung" báo lỗi khi chưa nâng cấp

- **Lỗi**: chép gói 0.10.0-beta.1 đè lên bản cài 0.9.8-beta.2 rồi mở trình cài đặt → khối "Gói chức năng bổ sung" báo "Không đọc/đổi được gói chức năng: Container …-migrate-run-… Created". **Nguyên nhân**: khối chạy `db:set-tenant-modules` bằng ảnh ĐANG CHẠY (bản cũ chưa có script này), và thông báo lấy dòng cuối stderr — là dòng tiến trình Docker nên che lỗi thật (`Missing script`).
- **Sửa** (`apps/setup`): chờ nâng cấp (bản trong gói khác bản đang chạy) thì không chạy script, khối ghi "Nâng cấp lên NEXAMed X xong thì xem và đổi gói tại đây", đổi gói bị chặn kèm câu tương tự; lệnh hỏng thì bỏ dòng tiến trình Docker, `Missing script` → "bản đang chạy chưa có chức năng này, hãy nâng cấp hệ thống trước". Test chặn tái phạm: 2 ca mới ở `service-modules.spec.ts`. Gói 0.10.0 / 0.10.0-beta.1 đã dựng còn lỗi hiển thị này (bấm Nâng cấp xong thì khối chạy đúng).

## 18/12/2026 (phần 2) — Phát hành `0.10.0`

- Tag `v0.10.0` (`898d8e00`, bản dựng 539), ghi chú `apps/api/release-notes/0.10.0.json` (Nhi N0–N3, Tiêm chủng N4 lát 1–4c, ví tạm ứng, tương tác thuốc). Gói giao khách nén bằng tar (dấu `/`), kèm SHA-256 + hướng dẫn. Bản demo máy dev `0.10.0-beta.1` (bản dựng 537, không tag).
- CI `e4d934aa` đỏ ở `auth-concurrency.spec` (30 lượt đăng nhập, bể 3 kết nối, hết giờ chờ trên máy CI quá tải); chạy riêng 3 lượt ở máy dev đều đạt, CI commit phát hành xanh — test chập chờn theo tải, chưa sửa.

## 18/12/2026 — N4 lát 4c: Theo dõi sau tiêm + sổ tiêm ở hồ sơ (`docs/DECISIONS.md` #341)

- **Menu "Tiêm chủng › Theo dõi sau tiêm"**: mũi vừa tiêm hôm nay của phòng đang trực (chọn được "Tất cả phòng tiêm"), đếm ngược số phút; "Gọi & hoàn thành" khi đủ giờ, "Về trước giờ" bắt buộc lý do. Ghi tình trạng sau tiêm (Bình thường / Phản ứng nhẹ / Phản ứng cần xử lý + mô tả).
- **Phiếu xác nhận sau tiêm** in được ngay khi hoàn thành và in lại ở sổ: mã `XN-000001` (mã nghiệp vụ mới), dặn dò chung + dặn dò riêng của vắc-xin, chữ ký người nhà và điều dưỡng.
- **Tab "Tiêm chủng" ở hồ sơ** có pill "Sổ mũi tiêm" (mặc định, ai mở được hồ sơ cũng xem) và "Gói tiêm đã mua": Mũi kế tiếp gợi ý theo ngày sinh (Đến hạn / Quá hạn / Sắp đến / Chưa đến) + "Hẹn" mở Đặt lịch nhanh loại Tiêm chủng; sổ mũi tiêm; "Xem" chi tiết + lịch sử đính chính; "In sổ tiêm chủng".
- **"Ghi mũi đã tiêm nơi khác"** và **đính chính sổ** (bắt buộc lý do) cần quyền mới "Ghi sổ tiêm" (cấp sẵn Bác sĩ, Điều dưỡng, Quản trị). Mũi tại phòng khám chỉ đính chính giờ, vị trí, tình trạng — ở chi nhánh đã tiêm.
- **Cấu hình › Tiêm chủng** thêm "Thời gian theo dõi sau tiêm" (15–120 phút, mặc định 30) và "Dặn dò chung sau tiêm"; danh mục vắc-xin thêm ô "Dặn dò sau tiêm".
- Gộp hồ sơ chuyển cả mũi nơi khác. Nâng cấp: chạy `db:seed` để cấp quyền mới cho vai trò mặc định.
- Kiểm: API `vaccination-record-http.spec.ts` 8 ca (gồm chi nhánh khác + công ty B → 404, tắt gói → 409), core `vaccination-book.spec.ts` 6 ca, Chrome LAN `scripts/ui-audit/vaccination-watch-check.cjs` 50/50.
- Sửa CI đỏ sau push: `packages/shared/src/vaccine.spec.ts` chưa tính trường mới `postVaccinationAdvice` (trống → null). Nguyên nhân: trước push chỉ chạy test core/web/API, sót shared; test nay kiểm cả dặn dò trống và có chữ. Trước push chạy `pnpm test` ở gốc (như CI), không chạy riêng từng gói.

## 18/12/2026 — N4 lát 4b: Hàng đợi tiêm + Ghi mũi tiêm (`docs/DECISIONS.md` #341)

- **Loại phòng "Phòng tiêm"** ở Cấu hình phòng khám › Tầng phòng (khi bật gói Tiêm chủng); bàn tiêm là Bàn/Ghế của phòng. Phòng tiêm không hiện ở chọn phòng khám của bác sĩ.
- **Menu "Tiêm chủng › Hàng đợi tiêm"** (quyền mới "Thực hiện tiêm", cấp sẵn Điều dưỡng và Quản trị): chọn phòng + bàn trực hôm nay (bàn có người bị khoá), bảng Chờ tiêm (chỉ mũi đã ký + đã thu; đếm số bệnh nhân chưa thu ở chân bảng), Đang tiêm tại phòng, Hoàn thành hôm nay. "Gọi vào"/"Tiêm" nhận ca về bàn mình, "Trả lại hàng đợi".
- **Hộp "Ghi mũi tiêm"**: lô FEFO chọn sẵn, đổi lô bắt lý do, giờ tiêm trong hôm nay, vị trí tiêm; "Ký & bắt đầu theo dõi" ghi sổ tiêm (khoá) + Phiếu xuất kho "Xuất tiêm chủng" trừ đúng lô. **"Không tiêm được"** (Sốt / Người nhà từ chối / Hoãn / Khác): mũi gói về gói, mũi lẻ đã thu → "Không tiêm · chờ hoàn tiền".
- Tab "Chỉ định tiêm" ở màn khám hiện "Đã tiêm HH:mm" / "Không tiêm". Gói đã có mũi tiêm không hoàn/đánh dấu chưa thu cả gói được; mũi đã tiêm không đổi ngày. Phiếu "Xuất tiêm chủng" không huỷ ở danh sách phiếu xuất.
- Kiểm: API `vaccination-queue-http.spec.ts` 6 ca (gồm chi nhánh khác + công ty B → 404, tắt gói → 409), Chrome LAN `scripts/ui-audit/vaccination-queue-check.cjs` 35/35.

## 17/12/2026 — N4 lát 4a: Chỉ định tiêm ở màn khám (`docs/DECISIONS.md` #341)

- **Tab "Chỉ định tiêm"** ở màn khám (khi bật gói Tiêm chủng): lần đầu mở tự điền mũi gói đến hạn hôm nay, bỏ mũi nào phải ghi lý do (mũi giữ ngày dự kiến). Thêm mũi tiêm lẻ (mũi thứ mấy tự tính theo sổ, sửa được), thêm mũi từ gói đã mua (chưa tới ngày thì chỉ được khi đủ tuổi + khoảng cách), tiêm lẻ khi còn mũi trong gói đã thu phải ghi lý do.
- **"In & ký phiếu chỉ định tiêm"** tách khỏi Hoàn tất khám: ký xong tiền tiêm lẻ vào Thu ngân ngay (hoá đơn khám chờ thu, không thì hoá đơn "Tiêm chủng" riêng), không bắt buộc chẩn đoán. Thêm mũi sau khi ký = phiếu bổ sung; không chỉ định lại vắc-xin đã ký cùng lượt. Hoàn tất khám bị chặn khi còn nháp có mũi.
- **"Huỷ chỉ định"** từng mũi đã ký chưa thu, bắt buộc lý do: gỡ dòng tiền, mũi gói về gói. Đã thu thì khoá (hoàn tiền ở lát 4d).
- **"Tạo gói nhanh tại đây"**: chốt gói cho bệnh nhân đang khám + thêm mũi hôm nay vào chỉ định một lần (cần quyền Bán gói tiêm).
- **Phiếu chỉ định tiêm in** có mã vạch số phiếu. Mã nghiệp vụ mới "Mã phiếu chỉ định tiêm" (`CĐT-000001`).
- **Nhóm doanh thu "Tiêm lẻ"** ở Tổng quan, Doanh thu, Báo cáo ngày, Toàn hệ thống (màn hình, Excel, in). Sửa: tiền thu thêm "Đổi sản phẩm" trước tính nhầm vào nhóm Khám.
- Kiểm: API `vaccination-order-http.spec.ts` 7 ca (gồm cô lập chi nhánh/công ty), Chrome LAN `vaccination-order-check.cjs` 30/30.

## 17/12/2026 — N4 lát 3b mục 7: lịch hẹn Tiêm chủng cả ngày + công tắc "Tự đặt lịch hẹn thật" (`docs/DECISIONS.md` #341)

- **Công tắc "Tự đặt lịch hẹn thật"** ở Cấu hình phòng khám › Tiêm chủng (mặc định tắt): thu tiền gói xong tự đặt lịch hẹn cả ngày cho mọi mũi; bật lên đặt luôn cho mũi từ hôm nay của gói đã thu; tắt thì giữ lịch đã đặt.
- **Màn Lịch hẹn**: dải "Tiêm chủng cả ngày: N lượt" trên lưới, panel phải liệt kê lượt tiêm (tuổi, mũi x/y, sản phẩm, nguồn); lịch cả ngày không nằm trong lưới bác sĩ, ở Danh sách hiện "Cả ngày", bác sĩ "—".
- **Chi tiết lịch**: dòng Mũi tiêm, Gói (dẫn tới hồ sơ), Bác sĩ "Chọn lúc tiếp nhận"; nút "Dời lịch" mở hộp "Dời lịch tiêm" — đổi luôn ngày dự kiến các mũi, lý do bắt buộc.
- **Đặt lịch nhanh** loại "Tiêm chủng" (khi bật gói Tiêm chủng): giờ "Cả ngày", không chọn bác sĩ. Tiếp nhận lịch cả ngày thì chọn bác sĩ khám sàng lọc.
- Đổi ngày mũi ở hồ sơ → lịch đi theo; hoàn tiền / thu nhầm → huỷ lịch của gói. Tab Tiêm chủng ở hồ sơ ghi "Đã đặt lịch hẹn" dưới ngày mũi.
- Lịch thường thiếu bác sĩ giờ trả 422 `APPOINTMENT_DOCTOR_REQUIRED` (trước 400).
- Kiểm: `vaccine-pack-appointment-http.spec.ts` (8 ca, gồm chi nhánh khác + công ty B + công ty tắt gói), `no-show.spec.ts` (lịch cả ngày), Chrome LAN `scripts/ui-audit/vaccination-appointment-check.cjs` 23/23.

## 17/12/2026 — N4 lát 3b mục 6: tự huỷ gói tiêm chưa thu + mục "Tiêm chủng" ở Cấu hình phòng khám (`docs/DECISIONS.md` #341)

- **Cấu hình phòng khám › Tiêm chủng** (chỉ hiện khi bật gói Tiêm chủng): "Số ngày giữ gói chờ thanh toán" và 'Báo "Sắp đến" trước ngày dự kiến', mặc định 7, 1–30 ngày, Enter để lưu.
- **Tự huỷ**: gói chờ thu / nháp / lần đổi sản phẩm chờ thu thêm quá hạn bị huỷ lúc 00:00 của ngày ghi trên màn (job mỗi 15 phút + sau khởi động), huỷ kèm hoá đơn chờ thu, người huỷ "Hệ thống", lý do "Quá N ngày chưa thanh toán". Hồ sơ hiện "Tự huỷ dd/mm" ở mũi chờ thu thêm.
- Tab Tiêm chủng ở hồ sơ dùng số ngày "Sắp đến" theo cấu hình (trước đây cố định 7).
- Kiểm: `vaccine-pack-auto-cancel-http.spec.ts` (mốc 00:00, công ty B, chi nhánh khác, lần đổi), Chrome LAN `scripts/ui-audit/vaccination-config-check.cjs` 20/20.
- Sửa trong lúc làm: lưu xong mục Tiêm chủng vẫn hiện số ngày cũ đến khi tải lại — giờ ghi ngay kết quả lưu vào bộ nhớ đệm.

## 17/12/2026 — N4 lát 3b mục 5c: "Đổi sản phẩm" mũi trong gói tiêm + phiếu thu thêm (`docs/DECISIONS.md` #341)

- **"Đổi sản phẩm"** ở tab Tiêm chủng của hồ sơ (gói đã thu, chi nhánh bán, quyền `vaccine_pack.sell`): chọn sản phẩm cùng vắc-xin (kèm giá hôm nay), ô "Đổi cả các mũi sau cùng vắc-xin", bảng giá cũ / giá mới / chênh, bắt buộc lý do.
  - Chênh dương → phiếu "thu thêm" ở Thu ngân; mũi hiện "Chờ thu thêm" (nền vàng, dòng "→ sản phẩm mới, khi thu thêm …"), thẻ gói ghi "+… chờ thu". Thu xong mới đổi sản phẩm, dòng phụ "đổi từ … ngày …".
  - Chênh ≤ 0 → đổi ngay, không thu, không hoàn.
  - "Huỷ đổi" (bắt buộc lý do) huỷ cả phiếu thu thêm chưa thu.
- **Thu ngân**: nhãn "Thu thêm" ở phiếu và danh sách; dải khách "Đổi sản phẩm ngày … · phiếu gốc …"; bảng "Đổi sản phẩm trong gói" ghi giá lúc bán / giá hiện tại; phiếu gói và phiếu thu thêm dẫn qua lại.
  - Hoàn cả gói hoàn kèm phiếu thu thêm đã thu, huỷ phiếu chưa thu; hộp xác nhận liệt kê từng phiếu và tổng trả lại. Phiếu thu thêm không hoàn riêng.
  - Thu nhầm phiếu thu thêm → mũi về sản phẩm cũ; phiếu gói đã có lần đổi thì không "Đánh dấu chưa thu".
  - Hoá đơn gói tiêm bỏ ô "Lý do chiết khấu" (không chiết khấu được).
- **Dữ liệu**: bảng `vaccine_pack_change`, cột `invoice_line.source_vaccine_pack_change_id` (ERD v2.19). Migration `20261216120000_vaccine_pack_change`.
- **API** `GET /vaccine-packs/:id/items/:itemId/change-preview`, `POST …/change`, `POST …/cancel-change`; hoá đơn trả thêm `packTopUp`, `createdAt`, dòng `vaccinePackChange`.
- **Sửa kèm**: Esc trong ô chọn đang mở danh sách chỉ đóng danh sách, không đóng hộp thoại.
- Kiểm:
  - test core 6 ca mới; test API 5 ca (`vaccine-pack-change-http.spec.ts`: chênh theo giá lẻ, chờ thu → thu → áp, thu nhầm, chặn huỷ thu phiếu gói / hoàn riêng phiếu thu thêm, hoàn cả gói kèm phiếu thu thêm, đổi ngay khi rẻ hơn, huỷ đổi, phiên bản cũ, điều dưỡng 403, chi nhánh khác / công ty khác 404, che tiền chi nhánh không được gán);
  - Chrome qua IP LAN, công ty thử, có ghi: 39/39 (`scripts/ui-audit/vaccine-pack-change-check.cjs`, gồm lỗi xem trước 500, lưu 503 / 409, huỷ đổi 409, điều dưỡng, 1280/1920/2560); kiểm font mọi màn Tiêm chủng kể cả 4 màn mới: đạt.

## 16/12/2026 — N4 lát 3b mục 5b: tab "Tiêm chủng › Gói tiêm đã mua" ở hồ sơ bệnh nhân (`docs/DECISIONS.md` #341)

- **Tab mới "Tiêm chủng"** ở hồ sơ bệnh nhân (khi bật gói Tiêm chủng): mỗi gói một thẻ gồm giá, trạng thái thanh toán, tiến độ, hạn dùng, nút In và bảng mũi (vắc-xin, sản phẩm, mũi, lịch, tình trạng Dự kiến / Sắp đến / Quá hẹn).
  - Gói đã thu còn hạn + gói chờ thu ở trên; gói hết hạn / đã hoàn ở mục thu gọn "Gói đã kết thúc".
  - Hiện gói của mọi chi nhánh; chi nhánh không được gán thì che tiền.
  - "Bán gói tiêm" mở màn bán chọn sẵn bệnh nhân; "Sửa gói" (gói chờ thu) mở đúng gói.
- **"Đổi ngày" một mũi** của gói đã thu: bắt buộc lý do, chặn ngày quá sớm / sau hạn dùng và báo ngày sớm nhất, mũi sau tự lùi và được liệt kê trước khi lưu; ghi nhật ký "Đổi ngày mũi trong gói tiêm".
- **Quyền mới `vaccine_pack.read`** ("Xem gói tiêm đã mua"): mặc định Lễ tân, Bác sĩ, Điều dưỡng, Quản lý phòng khám. Lấy mã mới cần `pnpm db:seed`.
- **Bản in gói đã thu**: tiêu đề "DANH SÁCH GÓI TIÊM CHỦNG", thêm số hoá đơn, ngày thu, hạn dùng.
- **API** `GET /vaccine-packs/patient/:patientId`, `GET /vaccine-packs/:id/items/:itemId/reschedule-preview`, `POST /vaccine-packs/:id/items/:itemId/reschedule`.
- **Bỏ dòng chú thích chép từ mockup** ở màn Bán gói tiêm (giữ dòng trạng thái, cảnh báo, ghi chú trong hộp xác nhận, điều khoản tờ in).
- **Màn lỗi (bổ sung sau khi chủ dự án nhắc)**: hộp "Đổi ngày" gặp xung đột / gói vừa đổi trạng thái có nút "Tải lại dữ liệu mới"; lỗi xem trước có "Thử lại"; "Sửa gói" mở gói không còn / chi nhánh khác → màn thông báo toàn trang có nút "Về hồ sơ bệnh nhân". Kịch bản Chrome thêm 3 ca (409, 404 điều hướng, 500 xem trước): 38/38.
- Kiểm:
  - test API 5 ca (che tiền chi nhánh khác, công ty khác, đổi ngày/chặn/khoá lạc quan, quyền);
  - test core + web;
  - Chrome qua IP LAN, công ty thử, có ghi: tab mới 32/32 (`scripts/ui-audit/vaccine-pack-patient-check.cjs`, gồm lỗi 503/500, điều dưỡng, kỹ thuật viên xét nghiệm, 1280/1920/2560/3440); màn bán chạy lại 54/54;
  - quét quyền 7 vai trò + vai trò tuỳ biến (`/patients`, `/vaccination`): ĐẠT.

## 16/12/2026 — N4 lát 3b mục 5a: màn "Bán gói tiêm" (`docs/DECISIONS.md` #341)

- **Menu mới "Tiêm chủng › Bán gói tiêm"** (`/vaccination/packs`, sau "Cận lâm sàng"; cần gói Tiêm chủng + quyền `vaccine_pack.sell`). Ba tab:
  - **Tư vấn gói mới**: chọn người mua (hồ sơ có sẵn hoặc khách mới), chọn gói mẫu (gói đúng độ tuổi lên đầu). Bỏ/thêm mũi, đổi sản phẩm; dòng khác mẫu tô vàng; cảnh báo mũi đã có trong gói khác. Giá, chiết khấu, hạ thêm và lịch dự kiến hiện ngay. Có Lưu nháp (Enter), In danh sách đã chốt, Chốt gói & chuyển Thu ngân.
  - **Gói chờ thanh toán**: nháp và gói chờ thu, có tìm, mở để sửa (hoá đơn chờ thu cập nhật theo), in, huỷ bắt buộc lý do.
  - **Gói đã bán hôm nay**: giờ thu, số hoá đơn (mở hoá đơn), dòng tổng.
- **Bản in "Danh sách gói tiêm chủng đã chốt"** (mockup L): người mua, các mũi, hãng và nước sản xuất, giá, điều khoản, ô ký.
- **API** `/vaccine-packs` (catalog, other-doses, danh sách, xem, tạo, sửa, huỷ) dưới `vaccine_pack.sell`, lọc theo chi nhánh; quyền đi kèm `patient.read`, `reference_catalog.read`.
- **Sửa lỗi có sẵn**: cột "Nước sản xuất" ở màn Vắc-xin và ô sản phẩm ở Gói tiêm mẫu hiện MÃ danh mục ("QG00001") thay vì tên nước — nay tra tên qua danh mục dùng chung (`useProductNameLookup`).
- Kiểm:
  - test API bán gói 12 ca, gồm chi nhánh khác và công ty khác → 404;
  - test web 25 ca;
  - Chrome qua IP LAN, công ty thử, có ghi, trọn luồng tư vấn → nháp → chốt → in → sửa → thu ở Thu ngân → đã bán, kèm lỗi 503/500 và 1280/1920/2560: 54/54 (`scripts/ui-audit/vaccine-pack-sale-check.cjs`);
  - quét quyền 7 vai trò + vai trò tuỳ biến: ĐẠT.

## 16/12/2026 — Ví tạm ứng: mở lại ví đã tất toán, chuyển số dư khi gộp hồ sơ, lịch sử thao tác ví (`docs/DECISIONS.md` #343)

- **Nạp vào ví đã tất toán**: tab Ví hiện nút "Nạp tạm ứng" cho người có quyền nạp; hộp "Mở lại ví và nạp tiền" hỏi trước, nạp xong ví mở lại. API `POST /wallet/topup` nhận `reopenClosed`; thiếu cờ vẫn 409 `WALLET_CLOSED` (Thu ngân không mở lại ví).
- **Gộp hồ sơ không còn bị chặn** khi cả hai có ví mà ví nguồn còn tiền: số dư chuyển sang ví hồ sơ giữ lại (dòng "Chuyển ra"/"Chuyển vào" kèm mã hồ sơ bên kia, không sinh phiếu quỹ), ví nguồn về 0 và khoá, ví đích đang khoá thì mở lại. Hộp "Gộp hồ sơ" báo trước số tiền. Migration 2 bước (enum + cột `transfer_wallet_id`), ERD v2.18.
- **Khối "Lịch sử thao tác ví"** dưới bảng giao dịch: nạp, cấn trừ, hoàn về ví, tất toán, mở lại ví, gộp hồ sơ, kèm người thực hiện. API mới `GET /wallet/activity` (quyền `patient.read`, đọc `audit_log`).
- Sửa kèm: hộp "Nạp tạm ứng" bấm Enter chưa lưu (nút "Lưu" chưa phải nút gửi form).
- ERD.md vượt 80 KB: cắt lịch sử phiên bản v1.93 → v2.13 sang `docs/archive/ERD-lich-su-phien-ban-v1.93-v2.13.md`.
- Kiểm: test API gộp hồ sơ + ví (28 ca, gồm ví đích đang hoạt động/đang khoá, công ty khác không đọc được lịch sử); Chrome qua IP LAN, công ty thử, có ghi: 12/12.

## 16/12/2026 — N4 lát 3b mục 4: quyền "Bán gói tiêm" (`docs/DECISIONS.md` #341)

- **Quyền mới `vaccine_pack.sell`** ("Bán gói tiêm"): mặc định Lễ tân, Bác sĩ, Quản lý phòng khám (Toàn bộ), Điều dưỡng không. Vai trò hệ thống của công ty đã cài tự nhận quyền khi API khởi động. Màn Vai trò & Phân quyền có nhóm mới "Tiêm chủng" (Danh mục vắc-xin, Gói tiêm). Chưa có API/menu dùng quyền này: menu "Tiêm chủng › Bán gói tiêm" làm cùng màn bán (mục 5).
- Kiểm: test RBAC core + nhóm quyền web + 4 tệp test phân quyền API (40 ca); Chrome qua IP LAN, công ty thử, chỉ đọc: 4 vai trò đúng mặc định, 14/14.

## 15/12/2026 — Sửa lỗi Thu ngân "mở ca xong không tự thu tiếp" + kiểm ca thật tiền gói tiêm (#341)

- **Lỗi (có từ 04/09/2026)**: chưa có ca, bấm "Thu tiền & In phiếu" → hộp "Mở ca" → mở ca xong phiếu KHÔNG được thu (phải bấm lại lần 2), dù màn hình hứa tự chạy tiếp. Nguyên nhân: `onSuccess` của hộp Mở ca gọi `handlePay()` trong closure cũ còn `openShift = null`, cổng mở ca bật lại hộp (đã ẩn) rồi thoát. Sửa: gọi lại với cờ `shiftJustOpened` bỏ qua cổng (`InvoiceDetailPage.tsx`); áp dụng cho mọi hoá đơn (khám và gói tiêm).
- **Lỗi kèm theo ở đường thu bằng ví**: mở ca xong trước đây chạy `handlePay` (thu theo phương thức thường) thay vì thu ví; và bấm "Xác nhận nạp & thu" khi chưa có ca thì hộp Mở ca nằm SAU hộp "Nạp tiền & thu ngay", không bấm được. Sửa: thao tác chờ lưu loại `pay-wallet` + số nạp, đóng hộp nạp khi bật hộp Mở ca, mở xong tự nạp + thu bằng ví.
- **Bảng Doanh thu theo kỳ** có thêm cột "Gói tiêm" nhưng khung bảng giữ 1180px → dòng tràn khỏi khung ở màn 1280 (viền/nền đứt ở cột cuối); nay khung nới theo số nhóm. Bảng "Phiếu chưa thu" tràn 6px (có từ trước) nới 760 → 780.
- **Kiểm ca thật** (Chrome qua IP LAN, công ty thử): 4 gói A–D (thu tiền mặt sau khi mở ca / chuyển khoản / thu rồi hoàn / lỗi 503 để chưa thu) + gói E thu bằng ví sau khi mở ca; đối chiếu Tổng quan = Doanh thu = Báo cáo ngày, Sổ quỹ, Báo cáo dòng tiền trên màn hình + API + Excel + in; 11 màn × 4 cỡ (1280/1920/2560/3440) — 69/69 đạt. Kịch bản: `scripts/ui-audit/vaccine-pack-money-check.cjs` + `vaccine-pack-seed.cjs`.
- **Danh sách Thu ngân ở 1280** (có từ trước): khung tối thiểu 1300px trong khi bảng chỉ còn ~1014px khi menu trái mở → phải cuộn ngang mới thấy Trạng thái / Thao tác. Thu cột cố định theo nội dung thật, khung tối thiểu 1000px; Bệnh nhân giãn trước, Khoa giãn ít. Kiểm 1280/1366/1920/2560/3440 × menu mở/thu gọn, dữ liệu thật + dữ liệu dài nhất (tên dài, 125.000.000 đ, hai nhãn trạng thái): không cuộn ngang, không tràn ô.
- **Gộp hồ sơ bệnh nhân bỏ sót gói tiêm**: hoá đơn có lượt khám tự đi theo lượt khám, nhưng hoá đơn "Gói tiêm" (không lượt khám) và gói tiêm đã bán vẫn nằm ở hồ sơ nguồn sau khi gộp → hồ sơ đích không thấy gói, còn tiền gói vẫn gắn hồ sơ đã gộp. Sửa: `PatientMergeService` chuyển cả hai trong cùng transaction (mọi chi nhánh, mọi trạng thái; chi nhánh của hoá đơn giữ nguyên), nhật ký ghi thêm `movedPackInvoiceCount`, `movedVaccinePackCount`. Test chặn: `patient-merge-http.spec.ts` (gói 2 chi nhánh + gói đã huỷ, gói của bệnh nhân khác và tenant khác không bị đụng).
- **Gộp hồ sơ: ví tạm ứng** (`docs/DECISIONS.md` #342): đích chưa có ví thì chuyển nguyên ví nguồn (số dư + lịch sử); cả hai có ví mà ví nguồn còn tiền thì chặn (`PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE`, 409, kèm số tiền); ví nguồn hết tiền thì ở lại hồ sơ nguồn. Hộp "Gộp hồ sơ" báo trước, khoá nút xác nhận và có nút mở ví hồ sơ trùng (trang hồ sơ nhận `?tab=wallet`). Test: 4 trường hợp ví + ca tenant khác + khoá phiên bản ví.
- Dữ liệu mẫu chụp bài 7 (kê đơn): `scripts/demo-data/seed-demo-prescribing.mjs` — bệnh nhân dị ứng Penicillin, hai thuốc cùng hoạt chất Paracetamol, lượt khám cũ có đơn đã ký, 3 đơn mẫu.
- Dữ liệu mẫu chụp bài 8 (cận lâm sàng): `scripts/demo-data/seed-demo-paraclinical-queue.mjs` — ca chưa chỉ định, hàng đợi xét nghiệm 4 trạng thái có ống mẫu, kết quả nhập dở có chỉ số bất thường, hàng đợi CĐHA và phiếu siêu âm đã đính ảnh.

## 15/12/2026 — N4 lát 3b mục 2b: tiền gói tiêm trong Tổng quan và báo cáo (`docs/DECISIONS.md` #341)

- **Nhóm "Gói tiêm"** ở Tổng quan chủ phòng khám (thực thu theo nhóm, phiếu chưa thu), Doanh thu theo kỳ / theo dịch vụ / phiếu chưa thu, Báo cáo ngày, Toàn hệ thống — màn hình, Excel và in. Gói ghi nhận theo ngày thu; gói đã hoàn không ghi nhận. Nhóm chỉ hiện khi công ty bật gói Tiêm chủng hoặc có tiền gói tiêm.
- **Sổ quỹ** tách dòng "Thu tiền gói tiêm" / "Hoàn tiền gói tiêm"; Báo cáo dòng tiền có nhóm "Thu tiền gói tiêm". Tổng quan thu ngân mở đúng hoá đơn gói chưa thu.
- **Kiểm**: `vaccine-pack-revenue-http.spec.ts` 8 ca (Tổng quan khớp Doanh thu theo kỳ, báo cáo ngày, Toàn hệ thống, sổ quỹ, chi nhánh khác, công ty B ẩn/hiện nhóm); API báo cáo + sổ quỹ + thu ngân 390 đạt; core báo cáo 156 đạt; web 164 đạt; `typecheck` + `lint` sạch.

## 15/12/2026 — N4 lát 3b mục 1 + 2a: gói tiêm đã bán + hoá đơn "Gói tiêm" ở Thu ngân (`docs/DECISIONS.md` #341)

- **Bảng gói đã bán** `vaccine_pack`, `vaccine_pack_item` (ERD v2.16) + logic giá gói và ngày dự kiến từng mũi ở `packages/core` (chưa có màn bán — mục 5).
- **Hoá đơn loại "Gói tiêm"** (ERD v2.17): không có lượt khám, một dòng cho cả gói. Thu ngân hiện hoá đơn gói với nhãn "Gói tiêm" và số phiếu `GT-…`; chưa thu thì hiện ở tab "Chưa thu" mọi ngày kể từ ngày chốt gói; tìm được theo số phiếu gói. Màn chi tiết `/billing/pack/:id`: thu tiền mặt/chuyển khoản/ví, huỷ thu, hoàn tiền cả gói, in phiếu thu (ghi "Gói tiêm: GT-… · tên gói"); không chiết khấu, không huỷ lượt khám / bỏ dịch vụ / in gộp.
- **Thu đủ kích hoạt gói** trong cùng giao dịch: gói "Đã thanh toán", hạn dùng = ngày thu + số tháng, ngày dự kiến tính lại từ ngày thu; huỷ thu đưa gói về "Chờ thanh toán"; hoàn tiền → "Đã hoàn tiền". Nhật ký hoạt động có "Thu tiền / Huỷ thu tiền / Hoàn tiền gói tiêm".
- Phiếu trong ca, ví tạm ứng mở đúng hoá đơn gói. **Chưa tính vào** doanh thu, báo cáo ngày, Tổng quan, sổ quỹ tách nhóm (mục 2b).
- **Kiểm**: `pack-invoice-http.spec.ts` 9 ca (gồm chi nhánh khác + công ty B → 404); spec billing/ca thu ngân/ví/vắc-xin 207 đạt; web 207 đạt; `typecheck` + `lint` + `db:check-schema` sạch.

## 14/12/2026 — N4 lát 3b bước nền: hoá đơn lưu thẳng chi nhánh + bệnh nhân (`docs/DECISIONS.md` #341)

- **Không đổi hành vi người dùng.** Hoá đơn có thêm `branch_id` (chi nhánh thu) và `patient_id`, điền từ lượt khám; CSDL bắt buộc khớp lượt khám (FK 4 cột), không trỏ chéo công ty. Thu ngân, sổ quỹ, chốt ca, ví tạm ứng, Tổng quan và các báo cáo doanh thu/ngày/thuốc/bác sĩ/chất lượng lọc chi nhánh theo cột mới — chuẩn bị cho hoá đơn "Gói tiêm" không có lượt khám.
- **Kiểm**: full API 2800 đạt (gồm 7 ca mới chống lệch chi nhánh/bệnh nhân/công ty ở CSDL, `invoice-branch-integrity.spec.ts`); `typecheck` + `lint` + `db:check-schema` sạch.

## 14/12/2026 — N4 lát 3a: Gói tiêm mẫu theo độ tuổi (`docs/DECISIONS.md` #341)

- **Màn "Gói tiêm"** (Danh mục Chuyên môn, chỉ khi bật gói Tiêm chủng): danh sách gói mẫu theo độ tuổi bên trái, form bên phải — tên, từ/đến tuổi, cách tính giá (tổng các mũi trừ chiết khấu % hoặc giá cố định), mức người bán được hạ thêm, hạn dùng gói, bảng mũi (vắc-xin, sản phẩm mặc định hoặc "Chọn khi bán", mũi, mốc tiêm, đơn giá). Tổng và giá gói tính ngay theo bảng giá hôm nay; dòng "Chọn khi bán" lấy giá thấp nhất, ghi "từ …" và "tạm tính".
- **Bảng mới** `vaccine_pack_template`, `vaccine_pack_template_item` (migration `20261214100000`, chung cả công ty). API `GET/POST /vaccine-pack-templates`, `PUT /vaccine-pack-templates/:id`; tên trùng → 409; mũi không có trong lịch hoặc sản phẩm không thuộc vắc-xin → 400. Dùng quyền Danh mục vắc-xin.
- Hàm `percentOff` (giá sau chiết khấu %, làm tròn nửa lên) chuyển về `shared/format/currency.ts`, dùng chung với form Gói dịch vụ.

## 14/12/2026 — N4 lát 2d: Nạp sẵn lịch tiêm chủng mở rộng của Bộ Y tế (`docs/DECISIONS.md` #341)

- **Công ty bật gói Tiêm chủng được nạp sẵn 16 vắc-xin trẻ em (11 bệnh)** theo Điều 1 Thông tư 10/2024/TT-BYT: nguồn `BYT`, mỗi mục ghi rõ mục của thông tư ở `source_ref`; bác sĩ đối chiếu rồi sửa/tạm tắt tuỳ phòng khám.
- Nạp khi: tạo công ty ở Khu quản trị SaaS, bật gói qua `PUT /platform/tenants/:id/modules`, hoặc chạy `db:seed:pilot-tenant` / `db:set-tenant-modules`. Tạo nếu thiếu, không ghi đè mục đã sửa, chạy lại an toàn.
- **Không nạp**: lịch uốn ván cho phụ nữ có thai (4 trường hợp theo tiền sử) và vắc-xin dịch vụ ngoài chương trình — nhập tay.

## 12/12/2026 — N4 lát 2c: Giao diện danh mục vắc-xin + lịch tiêm + loại mặt hàng "Vắc-xin" (`docs/DECISIONS.md` #341)

- **Màn "Vắc-xin & lịch tiêm"** (Danh mục Chuyên môn, chỉ khi công ty bật gói Tiêm chủng): thêm/sửa vắc-xin, bảng sản phẩm (gắn/gỡ mặt hàng kho loại Vắc-xin), bảng lịch mũi (mũi, nhắc lại, từ tuổi, tuổi khuyến nghị, cách mũi trước, ghi chú). Lỗi lưu giữ nguyên dữ liệu đang nhập; lỗi tải có Thử lại.
- **Form "Thêm mặt hàng"** có loại Vắc-xin (bắt buộc số đăng ký + nước SX, luôn theo lô). **Tồn kho** có ô lọc "Loại" khi gói bật; API `GET /inventory/balances` + Excel + bản in nhận `itemType`. Nhãn "Vắc-xin" không còn ngắt hai dòng ở cột Loại.
- **Kiểm**: web 1089 ca, shared 173, core 1055; API vaccine + inventory + drug đạt; `typecheck` + `lint` + `db:check-schema` toàn cục sạch; Chrome LAN thật bằng `scripts/ui-audit/vaccine-catalog-check.cjs` và `vaccine-product-check.cjs` (công ty thử riêng, gói bật + tắt). Chưa chạy full API; chưa nạp lịch BYT (danh mục vắc-xin đang trống).

## 12/12/2026 — N4 lát 2b: Loại mặt hàng "Vắc-xin" + sản phẩm vắc-xin (API, chưa có giao diện) (`docs/DECISIONS.md` #341)

- **Loại mặt hàng kho thứ 3 "Vắc-xin"** (`drug_item_type` thêm `VACCINE`): bắt buộc quản lý theo lô + số đăng ký lưu hành, không đổi loại sau khi tạo. **Không xuất hiện ở kê đơn, bán lẻ, phát thuốc** (hàng "bán được" loại hẳn vắc-xin). Bảng giá xếp chung nhóm Thuốc; báo cáo kho/tiêu hao/Thuốc & Vật tư ghi nhãn "Vắc-xin" riêng (trước đây nhãn chỉ có Thuốc/Vật tư).
- **Bảng nối mới** `vaccine_product` (migration `20261212151000`): `POST /vaccines/:id/products` nối, `DELETE /vaccines/:id/products/:drugId` gỡ; mỗi mặt hàng chỉ thuộc một vắc-xin (409 `VACCINE_PRODUCT_ALREADY_LINKED`); `GET /vaccines` trả kèm danh sách sản phẩm.
- **Kiểm**: `vaccine-product-http` 13 ca; drug/pricing/báo cáo thuốc/tiêu hao/tồn kho (222 ca API) + web report/drug/service-consumption (212 ca) đạt; `typecheck` + `lint` + `db:check-schema` sạch. Chưa chạy full API, chưa có UI nên chưa kiểm Chrome.

## 12/12/2026 — N4 lát 2a: Danh mục vắc-xin + lịch mũi (API, chưa có giao diện) (`docs/DECISIONS.md` #341)

- **Hai bảng mới** `vaccine`, `vaccine_dose` (migration `20261212140000`, dữ liệu chung cả công ty); API `GET/POST/PATCH /vaccines`, `PUT /vaccines/:id/doses` — chỉ dùng được khi công ty bật gói "Tiêm chủng" (tắt → 409). Quyền mới `vaccine_catalog.read` (điều dưỡng, bác sĩ, quản trị) / `manage` (quản trị).
- **Lịch mũi kiểm chặt**: số mũi liên tục từ 1, mũi nhắc lại sau mũi cơ bản, tuổi khuyến nghị ≥ tối thiểu; tên vắc-xin không trùng (409 `VACCINE_DUPLICATE_NAME`).
- **Chốt lại tiền mũi tiêm** (chủ dự án 12/12/2026): thu tiền theo chỉ định, trừ kho + chọn lô lúc tiêm; không còn "dịch vụ tính tiền" gắn vắc-xin.
- **Kiểm**: shared 11, API `vaccine-http` 13 ca, ma trận quyền + nhãn nhật ký, core 1055; `typecheck` + `lint` + `db:check-schema` sạch. Chưa chạy full API, chưa có UI nên chưa kiểm Chrome.

## 12/12/2026 — N4 lát 1: "Gói chức năng bổ sung" theo công ty (`docs/DECISIONS.md` #341)

- **Lớp công tắc gói theo công ty**: bảng mới `tenant_module` (migration `20261212130000`); gói tắt thì ẩn menu/tab trên web và API trả 409 `MODULE_NOT_ENABLED` (`@RequireModulePack`). Hiện có gói `vaccination` (Tiêm chủng & vắc-xin); chưa có màn N4 nào dùng. Tắt gói chỉ ẩn, dữ liệu đã ghi vẫn giữ.
- **Bật/tắt ở bốn nơi** (cùng một hàm ghi, có nhật ký): bước "Gói chức năng bổ sung" của trình cài đặt (LAN/VPS) và khối "Gói chức năng bổ sung" ở bước "Bản đang chạy" của hệ thống đã cài; panel ở trang chi tiết công ty (khu quản trị SaaS, `PUT /platform/tenants/:id/modules`); script `db:seed:pilot-tenant` (`TENANT_MODULES`) và `db:set-tenant-modules` (`TENANT_ID` + `TENANT_MODULES`).
- **Kiểm**: API `tenant-module-http` 5 ca, `tenant-module.helper.spec` 3 ca, ma trận quyền, nhãn nhật ký; setup 152; web 1082; `typecheck` + `lint` + `db:check-schema` sạch. Chrome LAN: `setup-modules-check.cjs` 37/37, `platform-modules-check.cjs` 25/25 (máy chủ giả bằng route, DB không đổi).

## 12/12/2026 — Gói Nhi N-HT: tuổi tham chiếu theo ngày/tháng, gợi ý ưu tiên trẻ sơ sinh, Loại lịch hẹn (`docs/DECISIONS.md` #339)

- **Khoảng tham chiếu xét nghiệm**: mỗi đầu tuổi chọn Ngày/Tháng/Năm (ví dụ 0–28 ngày, 1–11 tháng); khoảng cũ giữ nguyên nghĩa (năm). Kết quả tự chọn khoảng đúng theo ngày sinh, khoảng hẹp hơn thắng. Migration `20261212110000`.
- **Gợi ý ưu tiên trẻ dưới 2 tháng tuổi**: công tắc ở Cấu hình chung (mặc định TẮT); bật thì Tiếp nhận hiện dải nhắc + nút "Đặt ưu tiên"/"Bỏ qua", không tự gán.
- **Loại lịch hẹn**: danh mục mới (Khám bệnh, Tái khám, Dinh dưỡng, Tiêm chủng, Khác — thêm/sửa/ẩn được ở Danh mục dùng chung); chọn khi Đặt lịch nhanh (không bắt buộc), cột "Loại" + bộ lọc ở chế độ Danh sách, hiện ở chi tiết lịch; dời lịch giữ loại. Migration `20261212120000`.
- **Kiểm**: core lab 21 test, API thêm `reception-infant-priority-http` (3), `appointment-type-http` (6) và ca đơn vị tuổi; Chrome LAN `nhi-ht-check.cjs` đạt (ghi giả bị chặn, DB không đổi).

## 12/12/2026 — Thuốc bệnh nhân đang dùng + giải thích cảnh báo dị nguyên (`docs/DECISIONS.md` #338)

- **Thuốc đang dùng**: nút viên thuốc kèm số thuốc ở tab Kê đơn mở hộp "Thuốc đang dùng · {tên BN}": thuốc trong đơn đã ký còn ngày dùng (tự động) + thuốc ngoài phòng khám nhập tay (Thêm / Ngừng dùng). Bảng mới `patient_external_medication` (migration `20261212100000`), API `GET /patients/:id/current-medications`, `GET …/external-medications/options`, `POST …/external-medications`, `POST …/external-medications/:id/stop`; quyền mới `patient_external_medication.read`/`manage`; gộp hồ sơ chuyển dòng sang hồ sơ đích.
- **Kiểm tương tác gộp thuốc đang dùng** (công tắc thứ ba "Kiểm cả thuốc bệnh nhân đang dùng", mặc định bật): chỉ báo cặp có ít nhất một thuốc của đơn đang kê; mỗi cảnh báo ghi nguồn từng thuốc. Cảnh báo dị nguyên có dòng giải thích (hoạt chất / tên khác / nhóm dị ứng chéo); chú thích cạnh nút Ký đơn.
- **Kiểm**: API `current-medication-http.spec` 10 ca (thêm → cảnh báo, công tắc tắt, Ngừng dùng + 409, hết hạn, đơn đã ký lượt trước, cặp cũ không báo, gợi ý không dấu, dữ liệu sai, phân quyền + công ty khác, gộp hồ sơ); 422 ca API liên quan, core/shared xanh; Chrome LAN `scripts/ui-audit/current-medication-check.cjs` đạt hết (dữ liệu giả chặn trong trình duyệt, CSDL không ghi). Việc cần làm sau `db:seed` ở máy dev để có quyền mới.

## 11/12/2026 — Excel nhập/xuất Tương tác thuốc và nhập Hoạt chất (`docs/DECISIONS.md` #338)

- **Tương tác thuốc**: nút "Xuất Excel" (cần `drug_interaction.read`, ghi nhật ký `drug_interaction.exported`; xuất MỌI cặp kèm cột Nguồn/Trạng thái) và "Nhập Excel" (cần `drug_interaction.manage`) ở màn danh mục. Chỉ tạo cặp tầng "Phòng khám"; cặp đã có (cả Bộ Y tế, cả đã tắt) vào "Đã có sẵn" kèm nguồn; hoạt chất/nhóm tra theo TÊN (hoặc tên khác), nhóm viết kèm "(nhóm)", nhiều mục ngăn bằng ";"; không tự tạo danh mục. Ghi trong MỘT transaction qua `DrugInteractionService.createInTx`.
- **Hoạt chất**: nút "Nhập Excel" ở màn Hoạt chất (cần `reference_catalog.manage`, không có nút Xuất): cột Tên*, Mã ATC, Nhóm dị ứng chéo, Tên khác, Mã BYT, Tên đầy đủ chuẩn; trùng tên hoặc tên khác (kể cả đã ẩn) → "Đã có sẵn" kèm tên mục đang có; mã HC tự cấp qua `ReferenceCatalogService.createInTx`.
- Bảng xem trước hiện TÊN CHÍNH đã khớp danh mục (kèm "Trong file: …" khi chữ gõ khác); tên lạ báo lỗi kèm "Gần giống: …" (hàm thuần `suggestClosestNames` ở `packages/core`, tối đa 3 gợi ý, 150 lần/file) — chỉ gợi ý, không tự thay.
- **Kiểm Chrome LAN (11/12/2026)**: `scripts/ui-audit/drug-interaction-import-check.cjs` đạt hết cho cả hai hộp (file mẫu, xem trước, tab Đã có sẵn, "Trong file: …", "Gần giống", CSV dòng lỗi, file rỗng, 500, mất mạng, độ đậm, 5 cỡ màn hình); không ghi CSDL, đếm lại bảng đúng như trước.
- **Lỗi đã sửa khi chạy thử**: xuất rồi nhập lại file xuất báo 31 dòng lỗi vì cặp Bộ Y tế có tên chưa nằm trong danh mục hoạt chất (Tamoxifen, Sumatriptan…) hoặc danh sách tên đồng nghĩa ("Ciclosporin; Cyclosporin; Ciclosporin A"), và hai cặp khác nhau cùng khoá chuẩn hoá bị báo "lặp trong file". Nay chữ gõ trùng một cặp ĐÃ CÓ thì là "Đã có sẵn", và kiểm "đã có" đi trước kiểm "lặp trong file". Test chặn tái phạm: `drug-interaction-import-http.spec.ts` ca "nhập lại FILE XUẤT nguyên vẹn".
- Kiểm: API `drug-interaction-import-http.spec` 18 ca, `active-ingredient-import-http.spec` 15 ca, core `suggest-names.spec` 4 ca; `tsc` + ESLint web/API/core/shared. **Chưa kiểm Chrome LAN cho hai hộp nhập.** Không migration; thêm nhãn nhật ký `drug_interaction.imported/exported`, `active_ingredient.imported`.

## 11/12/2026 — Màn danh mục "Tương tác thuốc" (`docs/DECISIONS.md` #338)

- Pill "Tương tác thuốc" ở Danh mục Chuyên môn (`features/drug-interaction/`, quyền xem `drug_interaction.read`, thêm vào `CLINICAL_CATALOG_PILL_PERMISSIONS`): khung "Cấu hình kiểm tra tương tác" (2 công tắc, người có `clinic_config.update`), tìm không dấu + lọc nguồn, bảng 5 cột (cặp BYT mờ + "Đã tắt" khi tạm tắt), hộp Thêm/Sửa cặp (mỗi bên MỘT hoạt chất hoặc MỘT nhóm dị ứng chéo, Mức, Khuyến cáo, "Lưu và nhập tiếp"), hộp "Tạm tắt cặp" (lý do bắt buộc), Bật lại, Xoá cặp phòng khám. Thêm `shared/ui/ToggleSwitch.tsx`.
- Chưa làm trong mockup: công tắc "Kiểm cả thuốc bệnh nhân đang dùng" (cùng đợt "Thuốc đang dùng") — đang ẩn. Nút Nhập/Xuất Excel đã làm ở mục "Excel nhập/xuất Tương tác thuốc và nhập Hoạt chất" ngay trên.
- Kiểm: `pnpm exec tsc` web + ESLint sạch; Chrome LAN `scripts/ui-audit/drug-interaction-check.cjs` đạt hết (chặn mọi yêu cầu ghi nên không ghi vào công ty). **Bẫy đã gặp**: mẫu glob `'**/api/v1/drug-interactions**'` của Playwright KHÔNG khớp `/drug-interactions/<id>/disable` nên bản đầu của script đã Tạm tắt THẬT 3 cặp BYT ở công ty mẫu (đã Bật lại qua API, version các cặp đó = 3 và có nhật ký tạm tắt/bật lại); script nay dùng regex + dừng ngay nếu thấy yêu cầu ghi lọt qua.

## 11/12/2026 — Cảnh báo dị nguyên (PRE-03) so thêm hoạt chất CÓ CẤU TRÚC

- `packages/core/src/prescription/warnings.ts` `findAllergyMatches`: ngoài tên thuốc và ô chữ `activeIngredient`, so thêm `ingredientNames` (hoạt chất có cấu trúc `drug_ingredient`) — như PRE-02. **Nguyên nhân**: bệnh nhân dị ứng Amoxicillin, kê thuốc có hoạt chất cấu trúc Amoxicillin nhưng tên thương mại và ô chữ hoạt chất khác ("Augmentin"/"Amox/Clav") thì KHÔNG báo. **Chặn tái phạm**: core `warnings.spec.ts` +2 ca; API `prescription-http.spec.ts` +1 ca (thuốc cấu trúc, tên + ô chữ không chứa tên dị nguyên). Không đổi schema/giao diện.
- Còn giới hạn đã biết (chưa làm, cần bảng ánh xạ hoạt chất ↔ nhóm thuốc): dị ứng theo NHÓM (Penicillin ↔ Amoxicillin), tên gọi khác (Aspirin ↔ Acid acetylsalicylic), gõ sai chính tả, hoạt chất khác cách viết hàm lượng ("Paracetamol" ↔ "Paracetamol 500mg").

## 11/12/2026 — Chấm số sidebar, cột STT kết quả cận lâm sàng, seed ca chụp bài 5 + bài 6, nhãn "Đính chính hồ sơ khám" (`docs/DECISIONS.md` #337)

- Sidebar (`shared/layout/Sidebar.tsx`): chấm số cạnh mục menu (vd "Hàng đợi khám") cao cố định 20px, chữ 12px, số căn giữa — bản cũ chữ 10px, không có chiều cao nên số nhỏ và lệch.
- Bảng "Kết quả cận lâm sàng của lượt khám" (`ClinicalOrderResultsBlock.tsx`): thêm cột STT, nới cột Mã 104 → 128px (mã `XN…` 12 ký tự bị tràn và cắt ở mép khung). Kiểm Chrome thật.
- Dữ liệu mẫu: `scripts/demo-data/seed-demo-photoshoot.mjs` (README mục "Ca chụp màn khám bệnh") — hàng đợi bs.quocviet + hàng chờ chung, ca đang khám có kết quả đã duyệt, ca có nhãn "Có kết quả mới" (`--rearm` bật lại sau khi đã mở tab kết quả). Chạy lại không tạo trùng. Bẫy: `PUT clinical-orders` phải gửi kèm `id` của dòng đã lưu, nếu không dòng đã thu tiền bị coi là bị gỡ (409).
- Nhật ký (`infrastructure/persistence/audit-log.helper.ts`): `writeAuditLog` truyền `occurredAt: new Date()` — giờ dòng nhật ký theo giờ ứng dụng (Prisma `@default(now())` do engine đặt nên đồng hồ giả của seed không lùi được). Chạy thật: trùng giờ máy chủ, lệch vài ms.
- Nhật ký: nhãn `clinical_note.amended` "Đính chính ghi chú khám" → "Đính chính hồ sơ khám" (`packages/shared/src/audit/action-labels.ts`); ô "Trước/Sau khi sửa" dịch khoá mã mục (`REGIONAL_EXAM`, `CONCLUSION`, `PLAN`... , `treatmentPlan`) sang tiếng Việt (`features/audit/field-labels.ts`, thêm ca spec); `PLAN` = "Nội dung điều trị" cho khớp màn khám. Tài liệu `data-model.md` sửa "Chuẩn đoán" → "Chẩn đoán".
- Dữ liệu mẫu: `scripts/demo-data/seed-demo-signed-record.mjs` (bài 6) — lượt khám đã ký lùi 6 ngày, đính chính có lý do, nhật ký nhiều ngày/nhiều tài khoản có dòng XEM và dòng "Sửa hồ sơ bệnh nhân"; cần API phụ cổng 3002 có `fake-clock.cjs`; trạng thái đọc từ nhật ký nên chạy lại không ghi thêm dòng XEM. Bẫy: `PUT clinical-orders` phải gửi `id` dòng đã lưu.

## 11/12/2026 — Excel nhập/xuất quy tắc liều (`docs/DECISIONS.md` #336)

- Excel Thuốc & Vật tư: sheet mới "Quy tắc liều" + 3 cột cuối sheet "Thuốc & Vật tư" (Hàm lượng tính liều mg · Hàm lượng trong mỗi · Bước liều); file mẫu 7 sheet, xuất đủ và nhập lại được. Thuốc ĐÃ CÓ: ô trống giữ nguyên, có dòng quy tắc thì thay cả bộ, không có thì giữ quy tắc cũ; ghi nhật ký `drug.dose_control_imported`. Kiểm lại cùng luật form thuốc (chồng khoảng tuổi, thiếu hàm lượng); lỗi báo đúng sheet/dòng/cột. Liều mẫu kiểm theo Bước liều của thuốc (lưới ¼ luôn hợp lệ). Không đổi DB.
- shared/core: `parseImportDoseStep`, `parseImportDoseRuleKind`, `parseImportDoseAgeUnit` + bảng nhãn; phản hồi xem trước thêm `doseRuleCount` (dòng hợp lệ), `doseUpdateRows`; phản hồi commit thêm `doseUpdatedCount`.
- Web (`features/drug/`): hộp nhập thêm cột "Quy tắc liều", cột "Cập nhật" ở tab "Đã có sẵn", chân hộp và bước Kết quả nhắc số thuốc được cập nhật; file chỉ cập nhật vẫn bấm Nhập được; ô số "Đã có sẵn, bỏ qua" đổi thành "Đã có sẵn". Phần thuần ở `drug-import-model.ts`.
- Quyền + giao diện (chủ dự án giao quyết 11/12/2026): cập nhật thuốc CÓ SẴN qua Excel cần thêm `drug.update` (thiếu → dòng lỗi "cần quyền sửa thuốc", thuốc mới vẫn nhập với `drug.create`); nhãn "Đã có sẵn" + cột "Cập nhật" chỉ hiện khi file có thuốc được cập nhật (`ExcelImportDialog` nhận `tileLabels`/`existingColumns` dạng hàm). Test: API `drug-import-http.spec` 42/42, web 1074 ca, `drug-dose-import-check.cjs` đạt hết (thêm ca "thuốc có sẵn không kèm dữ liệu liều → hộp y như trước").
- Sửa lỗi khi kiểm Chrome: tiêu đề cột "Cập nhật" bị căn giữa, chữ "Thay bằng N quy tắc" xuống dòng (cột có `className` thì mất `text-left` mặc định của `RowTable`). Test chặn tái phạm: `drug-dose-import-check.cjs` (đo bảng ở tab Đã có sẵn).
- Sửa lỗi: full API đỏ 1 ca `audit-labels-coverage.spec` vì action mới `drug.dose_control_imported` chưa có nhãn tiếng Việt ở nhật ký — nguyên nhân: thêm action ghi nhật ký mà quên `packages/shared/src/audit/action-labels.ts`; nay có nhãn "Cập nhật quy tắc liều của thuốc từ Excel". Test chặn tái phạm: chính `audit-labels-coverage.spec.ts`. Không thêm quyền mới nào (đã đối chiếu: 157 quyền/60 nhóm đều có nhãn tiếng Việt).
- Kiểm: API `drug-import-http.spec` 41/41 (thêm 6 ca), web 1073 ca (thêm `drug-import-model.spec` 6 ca), `scripts/ui-audit/drug-dose-import-check.cjs` đạt hết qua Chrome thật (IP LAN HTTP). Full API một lượt: 2670 đạt, 1 bỏ qua, 1 đỏ (ca nhãn nhật ký ở trên — đã sửa và chạy lại riêng đạt; không chạy lại toàn bộ), `pnpm typecheck` + `lint` + `db:check-schema` toàn cục sạch.

## 10/12/2026 (phần 3) — N3 UX kê đơn: dải "Nhập nhanh" + bước liều 0,1 mL (`docs/DECISIONS.md` #335)

- DB: migration `20261210110000_dose_grid_twentieth` — lưới liều 1/20 (CHECK `prescription_item_dose_grid_check`, `prescription_template_item_dose_grid_check`, `*_dose_mode_check`, `drug_dose_preset_dose_check`); `ERD-3.md`, `ERD.md` v2.07.
- shared/core: đổi tên theo lưới mới (`doseToUnits`, `doseAmountSchema`, `unitsPerBaseUnit`…); mới `isDoseOnDrugGrid`, `areItemDosesOnDrugGrid` (¼ luôn hợp lệ, thuốc bước 0,1 nhận thêm bội của 0,1).
- API: kiểm bước liều khi lưu đơn nháp/đính chính, đơn thuốc mẫu và liều mẫu của thuốc (400 tiếng Việt); form thuốc mở bước `0,1 (thuốc nước mL)`.
- Web: dải "Nhập nhanh" (`DoseQuickBand`, `dose-quick-fill.ts`): Mỗi lần × Số lần hoặc Cách nhau N tiếng × Số ngày tự rải vào bốn buổi; khung vàng "quá dày/không chia đều" + "Chuyển sang Khi cần"; Enter đi Mỗi lần → Số lần → Số ngày → Hướng dẫn dùng; con trỏ nhảy vào "Mỗi lần" sau khi thêm thuốc; bỏ hàng dãy liều gợi ý cũ.
- Sửa lỗi: (1) thuốc ĐẦU TIÊN của đơn mất con trỏ — nguyên nhân: đơn đổi id từ `new` nên các dòng nạp lại từ máy chủ với khoá mới, ô vừa focus bị dựng lại; nay giữ khoá dòng theo `drugId` khi nạp lại. (2) `timesFromGapHours(5)` trả "không chia đều" thay vì "quá dày" (so số lần đã làm tròn xuống); nay so `24 / gap > 4`. Test chặn tái phạm: `dose-quick-fill.spec.ts`, `quick-band-check.cjs`. (3) Excel nhập liều mẫu: lưới schema nới sang 1/20 nên liều 0,3 lọt qua bước xem trước (full API đỏ 1 ca `drug-import-http` "Liều mẫu"); nay `drug-import.service.ts` kiểm thêm `isDoseOnDrugGrid` bước ¼ (Excel chưa có cột bước liều). Test: ca đó trong `drug-import-http.spec.ts`.
- Kiểm: shared 159 ca, web encounter + drug 160 ca, API `prescription-dose-control-http.spec` 19 ca (có cô lập công ty), `scripts/ui-audit/quick-band-check.cjs` đạt toàn bộ qua Chrome thật (IP LAN HTTP, 1280/1920/2560). `pnpm typecheck` + `pnpm lint` sạch.

## 10/12/2026 (phần 2) — N3 "Kiểm soát liều khi kê đơn" cho mọi thuốc (`docs/DECISIONS.md` #334)

- DB: bảng `drug_dose_rule` (quy tắc liều theo khoảng tuổi/cân nặng, chung cả công ty), `drug.dose_strength_mg/per` (hàm lượng), `drug.dose_step_milli` (bước liều); `ERD-3.md`, `ERD.md` v2.06.
- Lõi `packages/core`: `evaluateDoseCheck` (cảnh báo vượt liều/trần ngày, chống chỉ định theo tuổi, cộng dồn mg/ngày giữa các dòng cùng thuốc, gợi ý liều làm tròn theo bước, nhắc cân nặng thiếu/cũ) + `findOverlappingDoseRules`; port `DOSE_RULES_READER_PORT` (module đơn thuốc đọc module thuốc qua port, gọi TRƯỚC khi mở transaction).
- API: form thuốc nhận hàm lượng, bước liều, quy tắc (thay cả bộ; chồng khoảng/thiếu hàm lượng → 422); `prescription.doseCheck` ở chi tiết lượt khám; "Bỏ qua cảnh báo này" dùng cơ chế #228 (khoá `dose:<mã>:<thuốc>:<quy tắc>`, ghi nhật ký); ký/đính chính bị chặn khi phòng khám bật chặn (422 `PRESCRIPTION_DOSE_VIOLATION`); hai công tắc cấu hình `prescriptionDoseControlEnabled` (mặc định bật) và `prescriptionDoseBlockEnabled` (mặc định tắt). Lỗi đọc quy tắc không chặn ký (`unavailable`).
- Web: khối "Kiểm soát liều" ở form Thuốc (hàm lượng, bước liều, bảng quy tắc, hộp "Thêm quy tắc liều" có "Xem thử" và báo chồng khoảng), khối chỉ đọc ở chi tiết thuốc, hai công tắc ở Cấu hình thanh toán (lưu lỗi giữ vị trí cũ + Thử lại), cảnh báo/gợi ý/"Áp dụng"/khung đỏ/dòng xanh ngay dưới dòng thuốc ở màn kê đơn, nhắc cân nặng kèm nút mở Sinh hiệu, Ký đơn khoá kèm tên thuốc bị chặn.
- Kiểm: web 1052 ca, core `dose-check.spec` 25 ca, API `prescription-dose-control-http.spec` 12 ca (có cô lập 2 công ty), `scripts/ui-audit/dose-control-check.cjs` (Chrome thật qua IP LAN HTTP; form, hộp quy tắc, công tắc, kê đơn, chế độ chặn, thiếu cân nặng, độ đậm chữ ≤ 600, 1280/1920/2560) đạt toàn bộ; quét quyền theo vai trò: chỉ quản trị phòng khám ghi được quy tắc/công tắc, các vai trò khác 403.
- Chưa làm (đã báo chủ dự án): bước liều 0,1 chưa mở ở giao diện (cần lưới liều dòng đơn mịn hơn ¼); Excel nhập/xuất quy tắc (đợt riêng); cách nhập liều liền mạch hơn ở màn kê đơn (cần mockup riêng).

## 10/12/2026 — Gói Nhi khoa N2: giao diện biểu đồ tăng trưởng WHO (`docs/DECISIONS.md` #333)

- Web: tab "Tăng trưởng" ở hồ sơ bệnh nhân (thẻ Z, biểu đồ WHO tự vẽ SVG `GrowthChart`, bảng các lần đo, dải 0–5/5–19 tuổi, tuổi hiệu chỉnh cho bé sinh non, đủ trạng thái trống/thiếu giới tính/lỗi); khung "Tăng trưởng" + hộp biểu đồ ở màn khám; các khung cột trái màn khám thu gọn được và nhớ theo từng người; hộp sinh hiệu hiện Z-score khi gõ + cảnh báo số đo bất thường; in A4 "Biểu đồ tăng trưởng".
- API/shared: điểm ghi nhật ký in "Diễn biến" nhận thêm `kind = 'GROWTH'` (chỉ đếm số biểu đồ); OpenAPI + kiểu web sinh lại.
- Kiểm: web 1021 ca, shared 156, core 982, `growth-check.cjs` (Chrome thật qua IP LAN) đạt toàn bộ.
- Sửa lỗi: nút "In biểu đồ" bấm không mở hộp in (từ lần bấm thứ hai trở đi, và ở màn khám). Nguyên nhân: `GrowthPrintView` đặt cờ `fired` trước khi hẹn giờ 150 ms; đường chuẩn đã có trong bộ nhớ đệm nên effect chạy ngay lúc mount, StrictMode (dev) huỷ hẹn giờ rồi effect chạy lại thấy cờ đã đặt nên không hẹn lại. Cách xử lý: đặt cờ TRONG hàm hẹn giờ, effect chỉ phụ thuộc `settled`, `onReady` đọc qua ref. Kiểm Chrome thật: bấm 3 lần liên tiếp ở tab hồ sơ và ở hộp biểu đồ màn khám đều gọi `print()` (mã cũ chỉ lần đầu).

## 09/12/2026 — Gói Nhi khoa N1: vòng đầu, tiền sử sinh, tuổi theo tháng/ngày (`docs/DECISIONS.md` #331)

- Migration `20261209090000_pediatric_birth_history`: `vital_sign.head_circumference_mm` + bảng 1–1 `patient_birth_history` (FORCE RLS, theo bệnh nhân). Quyền mới `patient_birth_history.read/update` (lễ tân, bác sĩ, quản trị) — cần `db:seed` rồi khởi động lại API để đồng bộ vào vai trò.
- API `GET/PUT /patients/:patientId/birth-history`; vòng đầu trong sinh hiệu lúc Tiếp nhận và ở `POST /reception/encounters/:id/vital-signs`; ghi chỉ ở loại Nhi (409 `SPECIALTY_NOT_ENABLED`); gộp hồ sơ chuyển tiền sử sinh; OpenAPI + kiểu web sinh lại.
- Web: thẻ/khung/hộp Tiền sử sinh, khối ở Tiếp nhận, ô Vòng đầu, chip màn khám, cân nặng 2 số lẻ ở Nhi; tuổi mới (dưới 1 tháng "N ngày", 1–12 tháng "X tháng Y ngày", 12–36 tháng "N tháng") ở hồ sơ/hàng đợi/màn khám/cận lâm sàng/sổ khám bệnh/phiếu in; `ageLabel` thêm vào DTO không có ngày sinh. Làm mới phiên sau khi đổi loại chi nhánh.
- "Cách sinh" là danh mục quản lý được (`BIRTH_DELIVERY_METHOD`, migration `20261209100000_birth_delivery_method_catalog`): 3 mục có sẵn, thêm/sửa/ẩn ở Danh mục dùng chung (mục này chỉ hiện khi công ty có chi nhánh Nhi); sau khi kéo về cần `db:deploy` + `db:seed`.
- Kiểm: API `patient-birth-history-http.spec.ts` 12/12 (cô lập công ty khác + chi nhánh khác loại, khoá lạc quan, gộp hồ sơ, vòng đầu), spec chống lệch web↔shared; nhóm API report/clinical-order/paraclinical/encounter/patient/reception 865/865; web 1001/1001; shared + core xanh. Chrome thật qua IP LAN `scripts/ui-audit/birth-history-check.cjs` (thêm/sửa bằng Enter, kiểm khoảng, mất mạng + 409 + xung đột giữ dữ liệu, Tiếp nhận ghi thật, màn khám) tất cả đạt; `birth-history-font-check.cjs`: mọi phần tử ở 5 vùng vẽ bằng Be Vietnam Pro; quét quyền 7 vai trò (patients/encounters/reception) đạt.

## 08/12/2026 (phần 2) — Gói Nhi khoa N0b: chọn loại phòng khám lúc cài đặt và lúc tạo công ty SaaS (`docs/DECISIONS.md` #330)

- Mockup `N0b` (https://claude.ai/artifact/2SudMymCSuhV8YjCfESbk9) chủ dự án duyệt 08/12/2026 sau 4 câu chốt: nhãn "Loại phòng khám", chọn sẵn Đa khoa, chỉ áp cho chi nhánh ĐẦU TIÊN, kiểu SaaS của trình cài đặt không có ô này.
- Backend: `createPlatformTenantRequestSchema` thêm `specialty` (mặc định `general`); `seedDefaultRolesForTenant`/`ensureDefaultBranch` nhận loại và ghi `branch.enabled_specialties` của chi nhánh mặc định lúc TẠO tenant; `db:seed:pilot-tenant` đọc biến `TENANT_SPECIALTY` (`general`|`pediatric`, lạ thì dừng trước khi tạo gì).
- Trình cài đặt (`apps/setup`): ô "Loại phòng khám" ở bước Thông tin (kiểu Tại phòng khám và VPS), dòng "Loại phòng khám" ở bước Xem lại, truyền `TENANT_SPECIALTY` cho lệnh tạo phòng khám; `validateSpecialty` (bỏ trống = Đa khoa, giá trị lạ = lỗi ô `specialty`).
- Web: tách `SpecialtyPicker` (dùng chung form Sửa chi nhánh và trang Thêm công ty của khu quản trị nền tảng).
- Lỗi tìm ra khi kiểm Chrome thật: (1) trang Thêm công ty trắng vì web import GIÁ TRỊ `DEFAULT_SPECIALTY_ID` từ `@nexamed/shared` (web chỉ được `import type` — typecheck/lint không bắt), sửa dùng literal `'general'`; (2) `platform.api.ts` hiện thẳng thông điệp thô của máy chủ ở lỗi 5xx (vd. `ECONNREFUSED ...`), nay đi qua `friendlyApiMessage` (#255).
- Kiểm: API `platform-saas-http.spec.ts` 18/18 (thêm ca Nhi khoa + loại lạ + công ty khác không đổi), setup 140/140, web nhóm `branch`+`platform` 26/26; Chrome thật qua IP LAN `scripts/ui-audit/setup-specialty-check.cjs` 16/16 (máy chủ cài đặt thật + dịch vụ giả) và `scripts/ui-audit/platform-specialty-check.cjs` 15/15 (route giả, không ghi dữ liệu; lỗi 503 giữ dữ liệu, 4 cỡ màn hình, phông).

## 08/12/2026 — Gói Nhi khoa N0: chọn loại phòng khám theo chi nhánh (`docs/DECISIONS.md` #329, #330)

- Backend: cột `branch.enabled_specialties` (mặc định `{general}`), `PATCH /branches/:id` nhận `enabledSpecialties`, đóng dấu `encounter.specialty` lúc Tiếp nhận, nhật ký `branch.specialty_changed`, phiên `auth/me` trả loại của từng chi nhánh. Spec `branch-specialty-http.spec.ts` 11/11 (cô lập công ty B + chi nhánh khác).
- Web (Khu quản trị → Cấu hình hệ thống → Chi nhánh): cột "Loại" ở bảng (cột Thao tác cố định bên phải để không bị đẩy ra ngoài ở màn 1280), khối 2 thẻ chọn Đa khoa / Nhi khoa ở form Sửa, hộp xác nhận "Đổi loại" (chỉ áp cho lượt khám mới). Form Thêm chưa có khối này vì API tạo chi nhánh chưa nhận trường. Nhãn chốt là "Loại" (chủ dự án bỏ chữ "phòng khám").
- Kiểm: typecheck + lint sạch, API đầy đủ 2620 đạt, web nhóm `branch` 22/22, shared 5/5; Chrome thật qua IP LAN `scripts/ui-audit/branch-specialty-check.cjs` 25/25 (đổi loại thật, lỗi 503/409 giữ dữ liệu không lộ mã thô, khổ 1280–2560 không cuộn ngang); đo font `branch-specialty-font-check.cjs` 19/19 (Be Vietnam Pro, độ đậm ≤ 500); quét quyền 7 vai trò trang Cấu hình hệ thống đạt.
- Sửa script `role-access-sweep.cjs`: `UI_AUDIT_TENANT` thắng `/config.json` của máy chủ dev (trình duyệt từng đăng nhập nhầm công ty) và KHÔNG báo ĐẠT khi có vai trò không đăng nhập được (trước đây báo "ĐẠT" suông khi cả 7 vai trò đều lỗi đăng nhập).
- Tài liệu: `docs/ERD-3.md` mục 3.28, `docs/ERD.md` v2.04.

## 04/12/2026 (phần 3) — Phát hành `0.9.9`

- Bản beta `0.9.9-beta.1` dựng trước (ghi chú beta chỉ ở máy dev), cài mới vào sandbox Docker qua `nexamed-setup` và kiểm Chrome thật: đặt mật khẩu lần đầu xong 0 yêu cầu API lỗi (trước sửa: 22 lỗi 403), Loại thu chi 11 dòng, 0 lỗi JS. Sau đó viết `apps/api/release-notes/0.9.9.json`, `node scripts/release.mjs 0.9.9` (commit `29fa6fe3`, tag `v0.9.9`), push; gói giao khách dựng từ tag (bản dựng 479), ZIP + SHA-256 + hướng dẫn ở `giao-khach-0.9.9`.
- Bài học đóng gói: `ZipFile.CreateFromDirectory` của PowerShell 5.1 ghi đường dẫn bằng `\` trong ZIP (Linux/NAS giải nén ra tên tệp sai); ZIP giao khách tạo bằng `tar.exe -a -c -f` (dấu `/`, như bản `0.9.8`). Lần push đầu `master` + tag cùng lúc bị GitHub từ chối tạm thời (`commit_refs_rules`), push riêng từng phần thì qua.
- Dọn dung lượng: gỡ sandbox/ảnh/gói beta, container và volume Docker cũ, 3,3 GB build cache. Nén file ổ ảo Docker (`docker_data.vhdx`) cần quyền Administrator + `diskpart` (phiên làm việc không có quyền), chủ dự án tự nén: 29,2 → 27,9 GB (ít vì sau lần dọn trước đã dựng lại ảnh `0.9.8`/`0.9.9` và build cache; muốn thu nhỏ nhiều hơn thì xoá ảnh `nexamed-*:0.9.8` rồi nén lại).

## 04/12/2026 (phần 2) — Sửa: đổi mật khẩu lần đầu xong, Tổng quan báo "Bạn cần đổi mật khẩu" (`docs/DECISIONS.md` #328)

- Nguyên nhân: `changePassword()` ở `apps/web/src/features/auth/auth.api.ts` không đặt token mới vào client (khác `login`/`refresh`/`switchBranch`) nên các yêu cầu kế tiếp còn gửi token cũ và bị 403 `PASSWORD_CHANGE_REQUIRED` tới khi tải lại trang. Có từ #305 (cả bản `0.9.8`). Sửa một dòng + spec `auth.api.spec.ts` (đỏ trước, xanh sau). Chỉ web, không migration.
- Kiểm cài mới thật qua `nexamed-setup` (gói `0.9.9-beta.1` dựng từ mã hiện tại, sandbox Docker riêng, HTTP qua IP LAN): công ty mới có đủ dữ liệu mẫu #326 (12/12 danh mục đúng số dòng, 3 dòng hệ thống của Loại thu chi), không lỗi JS/5xx. Sandbox, ảnh `0.9.9-beta.1` và gói đã gỡ.

## 04/12/2026 — Máy chủ chặn ẩn/đổi chiều/đổi mã 3 loại thu chi hệ thống (`docs/DECISIONS.md` #327)

- `PATIENT_ADVANCE`, `SUPPLIER_DEBT_PAYMENT`, `SUPPLIER_REFUND`: `DELETE`/`PATCH isActive=false`, `PATCH direction`, `PATCH code` khác mã cũ → 422 `REFERENCE_CATALOG_SYSTEM_ITEM`; vẫn đổi được tên + thứ tự, vẫn khôi phục được dòng đã lỡ ẩn. Web ẩn nút "Xoá" ở các dòng này. Hằng số + hàm `isSystemReferenceCatalogItem` ở `packages/core/src/reference-catalog/system-codes.ts`. Không migration, không `db:seed`.
- Test: core +2, API 7 ca mới (cô lập công ty B, đối chiếu seed ↔ hằng số, đột biến 4/4 bị bắt), 103 test liên quan xanh, typecheck + lint toàn cục sạch, Chrome IP LAN 37/37.

## 03/12/2026 (phần 5) — Kiểm Chrome dữ liệu mẫu danh mục (#326) + sửa hiển thị dòng hệ thống của "Loại thu chi"

- Kiểm Chrome thật qua IP LAN HTTP trên 2 công ty mới (CSDL tạm, đã xoá): `scripts/ui-audit/starter-catalog-check.cjs` **36/36** — đủ số dòng/tên của 11 danh mục ở đúng màn hình, Hình thức điều trị 0 dòng, thêm/ẩn một dòng, Học vị/Chức danh trong form tài khoản, công ty B không thấy dòng của A, đăng nhập lần đầu qua bước đặt mật khẩu.
- Phát hiện (có từ trước #326): 3 dòng hệ thống của "Loại thu chi" (`PATIENT_ADVANCE`, `SUPPLIER_DEBT_PAYMENT`, `SUPPLIER_REFUND`, không có chiều thu/chi vì code tự đặt chiều khi lập phiếu ví/công nợ NCC) bị hiện là "Chi tiền", và mở "Sửa" gán sẵn "Chi tiền" → lưu là dòng đó lọt vào form lập phiếu tay. Đã sửa ở `ReferenceCatalogPane.tsx`: dòng hệ thống hiện nhãn "Hệ thống", form Sửa không có ô "Loại" và không gửi `direction`. Kiểm Chrome: 3 dòng nhãn "Hệ thống", lưu giữ nguyên vẫn "Hệ thống", form Phiếu chi/Phiếu thu không liệt kê loại hệ thống, dòng mẫu (TC…) vẫn sửa được chiều.
- Ẩn một dòng hệ thống KHÔNG làm hỏng phiếu tự sinh: thử thật (ẩn `PATIENT_ADVANCE` rồi nạp ví + tất toán ví) vẫn ra phiếu `PTU…`/`PCU…`; báo cáo dòng tiền đọc cả mục đã ẩn nên vẫn có tên loại. Lớp chặn phía máy chủ đã làm hôm sau (mục 04/12/2026 ở trên).

## 03/12/2026 (phần 4) — Dữ liệu mẫu ban đầu cho danh mục nhỏ (`docs/DECISIONS.md` #326)

- Công ty MỚI có sẵn: Nguồn khách hàng (13), Loại tiếp nhận (4), Hình thức khám (15), Lý do ưu tiên (12), Học vị (10), Chức danh (11), Loại thu chi (8), Loại mẫu bệnh phẩm (8, kèm màu nắp), Vị trí lưu kho (4), Nước sản xuất (12), Hãng sản xuất (120). Chỉ công ty tạo mới (trình cài đặt, Khu quản trị SaaS, script dev); công ty đang chạy không đổi. Không có mặt hàng có giá, không nạp Hình thức điều trị. Không migration, không `db:seed`.

## 03/12/2026 (phần 3) — Phát hành `0.9.8` + dữ liệu mẫu tab "Hình ảnh & Tài liệu"

- Phát hành `0.9.8`: tag `v0.9.8` (`331884a2`), gói giao khách dựng từ tag, ZIP 1,05 GB + SHA-256 + hướng dẫn cài ở `giao-khach-0.9.8`. Gồm Lịch hẹn mới (#322, #323), Lịch làm việc mới (#324), Danh mục Thuốc & Vật tư cho kho lớn (#325) và các việc từ `0.9.7`. Cần `db:deploy` (migration `20261202090000_data_scope_created`) + `db:seed` + khởi động lại API.
- Thêm `scripts/demo-data/seed-demo-documents.mjs`: dữ liệu mẫu cho tab "Hình ảnh & Tài liệu" của bệnh nhân Nguyễn Văn Hùng (11 tệp trên 4 ngày, thư mục tự tạo, 3 hợp đồng/giấy tờ, 1 ảnh đính ở lượt khám hôm nay).

## 03/12/2026 (phần 2) — Luyện kiểu SaaS trên máy ảo (`docs/Deploy-SaaS.md`)

- Cài kiểu "Hệ thống SaaS" bằng bộ cài `0.9.7` trên máy ảo Ubuntu Server 26.10 (tên miền giả `nexamed.test`, chứng chỉ wildcard tự ký có cả `nexamed.test` và `*.nexamed.test`), mở bộ cài qua `--tunnel`. Đạt: kích hoạt OTP, đăng nhập `admin.nexamed.test`, tạo công ty `phongkham01`, khách đăng nhập `phongkham01.nexamed.test` và đặt mật khẩu mới, khoá/mở khoá công ty, hai loại tài khoản không dùng chéo được. Chưa kiểm: đặt lại mật khẩu quản trị công ty, thay chứng chỉ wildcard, DNS wildcard + chứng chỉ hợp lệ trên hạ tầng thật.
- Ghi vào tài liệu: lỗi `DNS_PROBE_FINISHED_NXDOMAIN` khi mã công ty trên thanh địa chỉ khác dòng trong file hosts.

## 03/12/2026 — Hướng dẫn triển khai Linux/NAS/VPS từng bước (`docs/Deploy-Linux-VPS.md`)

- Kiểm bộ cài `0.9.7` trên máy ảo VirtualBox (Ubuntu Server 26.10, Docker Engine), cả hai kiểu đều đạt: (1) "Tại phòng khám" (HTTP + IP `192.168.56.101`, không Caddy, cổng 443 đóng, máy chủ khởi động lại tự lên); (2) "VPS" với tên miền giả `nexamed.test` và Caddy `local_certs` (sửa Caddyfile lúc bước xin chứng chỉ, cần `sudo` vì `.env` quyền root), đăng nhập được qua HTTPS. Nâng cấp `0.9.7` → `0.9.8-beta.2` rồi Quay lui về `0.9.7` (kiểu LAN) cũng đạt. "Dọn gói cũ" cũng đạt (dọn 1 bản cũ, xoá 21,2 MB, giữ bản đang chạy + bản mới trong gói). Chưa kiểm: NAS thật, Let's Encrypt thật.
- Chốt hướng triển khai: máy chủ trong LAN (Linux, NAS, VPS đặt trong LAN) dùng kiểu "Tại phòng khám" (HTTP + IP); VPS ngoài Internet dùng kiểu "VPS" (HTTPS, tên miền thật).

## 02/12/2026 (chiều) — Danh mục Thuốc & Vật tư chạy được ở kho hơn 2.000 mặt hàng (`docs/DECISIONS.md` #325)

- Danh mục tải theo lô 100 mặt hàng khi cuộn (tìm/lọc ở máy chủ, thanh "Đang hiển thị X / Y dòng"), thay vì tải cả danh sách 2 MB; trang đầu 112 KB, 30–90 ms. Gõ ô tìm khi đã tải nhiều dòng không còn đứng hình (dòng bảng tách thành thành phần `memo`). Lỗi tải lô kế không còn thay cả bảng bằng khung lỗi.
- Ô chọn thuốc khi kê đơn/đơn mẫu chỉ tìm khi đã gõ, hiện tối đa 50 kết quả kèm "Đang hiện 50 / N"; trước đây chưa gõ gì vẫn tải cả danh sách và gửi mọi id lên hỏi tồn kho (hỏng ở kho đủ lớn).
- `GET /drugs` nhận `limit`/`cursor` (không truyền = như cũ). Test: API +3 ca (đột biến bắt), Chrome thật localhost + IP LAN 26/26 và 9/9.
- Cùng cách sửa cho ô tìm mặt hàng ở Phiếu nhập/xuất, Điều chuyển, Kiểm kê, Yêu cầu cấp hàng, Đơn đặt hàng NCC, Phát thuốc: mở trang không còn tải cả danh sách, gõ mới tìm và hiện tối đa 50 kết quả kèm "Đang hiện 50 / N". Kiểm kê chỉ tải đủ danh mục khi mở "Thêm theo nhóm".

## 02/12/2026 — Lịch làm việc: thiết kế lại lưới của tôi + nhân viên (`docs/DECISIONS.md` #324)

- Lịch của tôi: Tuần là danh sách theo ngày (ca bật/tắt như nút, tổng giờ bên phải), Tháng là lịch + ngăn bên theo ngày; chọn nhiều ngày có thanh áp dụng nền tối; dải chỉ số phẳng. Lịch nhân viên: Theo nhân viên (chip ca nền nhạt cùng màu ca, hàng "Số người làm") và Theo ca (bấm ô sửa người, hàng "Chưa có ca"); điều hướng theo tuần thay vì tháng, Xuất Excel có hộp chọn tháng. Chỉ giao diện, không đổi API/migration/quyền.
- Test: web 975 đạt (+22), typecheck + lint sạch, Chrome thật localhost và IP LAN 37/37, quét quyền 7 vai trò ĐẠT.

## 01/12/2026 (phần 8) — Lịch hẹn: phạm vi "Do tôi tạo" bật/tắt theo phòng khám (`docs/DECISIONS.md` #323)

- Công tắc mới ở Cấu hình hệ thống › Lịch hẹn (mặc định TẮT). Bật: ma trận Vai trò & Phân quyền có thêm mức "Do tôi tạo" cho xem/sửa/huỷ lịch hẹn; vai trò đó vẫn thấy ô bận nhưng họ tên, SĐT, mã, nguồn, lý do lịch người khác tạo bị xoá ngay ở máy chủ; mở/sửa/huỷ lịch người khác bị chặn (403 có thông báo), vẫn Tiếp nhận được (ghi nhật ký). Danh sách có cột "Người tạo".
- Migration `20261202090000_data_scope_created` (thêm giá trị enum). Test: API 13 ca mới + nhóm liên quan 407, web 961, Chrome thật 25/25 (localhost + IP LAN).

## 01/12/2026 (phần 7) — Giao diện Lịch hẹn thiết kế lại (`docs/DECISIONS.md` #322)

- Thanh công cụ có số đếm theo trạng thái thay chú giải màu; tiêu đề cột bác sĩ gạch xanh kèm số lịch và tên ca; thẻ lịch hẹn nền nhạt viền mảnh, trạng thái bằng chữ nhỏ góc phải; danh sách có nhãn "Trễ hẹn"; panel Đặt lịch nhanh chia 3 khối. Chỉ giao diện, không đổi dữ liệu.
- Test: web 6/6, Chrome thật 27/27.

## 01/12/2026 (phần 6) — Dữ liệu mẫu nội khoa người lớn, dựng sạch bằng một lệnh (`docs/DECISIONS.md` #321)

- Cơ sở dữ liệu dev được xoá và dựng lại: phòng khám Hòa Hưng là nội khoa chỉ khám người lớn (5 khoa nội), 174 bệnh nhân 18–82 tuổi, 102 lượt khám hôm nay (70 người đang chờ) đủ trạng thái, kho thuốc/vật tư có tồn, danh mục xét nghiệm/siêu âm/X-quang/điện tim, 4 bệnh nhân có hồ sơ khám cũ và biểu đồ xét nghiệm. Không còn dữ liệu rải kiểu test.
- Lệnh mới `node scripts/demo-data/rebuild-demo.mjs --yes` dựng lại tất cả; thêm `seed-demo-base.mjs` và `seed-demo-paraclinical.mjs`; chỉnh các bộ dựng cũ theo nội khoa người lớn.

## 01/12/2026 (phần 5) — Cảnh báo dị ứng thanh đỏ đặc + pill thông tin bệnh nhân (`docs/DECISIONS.md` #320)

- Banner dị ứng ở hồ sơ bệnh nhân và màn khám đổi sang thanh nền đỏ đặc, chữ trắng, chip trắng (không còn nền hồng nhạt viền hồng nhạt). Dòng Mã BN / giới / tuổi / SĐT dùng pill viền mảnh nền trắng (`InfoPill`) cho cả hai màn.
- Sửa: danh sách "+N" không còn đóng ngay khi vừa rê chuột vừa bấm; pill địa chỉ dài không tràn khung ở màn hẹp.
- Test: web 957 đạt, Chrome thật localhost và IP LAN 33/33.

## 01/12/2026 (phần 4) — Biểu đồ sinh hiệu ở hồ sơ bệnh nhân (`docs/DECISIONS.md` #319)

- Thẻ "Sinh hiệu theo lượt khám" ở hồ sơ có nút chuyển Bảng / Biểu đồ: biểu đồ 6 đại lượng, khoảng 3/12 tháng/Tất cả, nút mắt mở lượt khám, "In biểu đồ" (cả 6 biểu đồ, có nhật ký in). Mặc định vẫn là Bảng; người không có quyền xem lâm sàng chỉ thấy bảng. Dùng lại API và bản in của hộp "Diễn biến", không migration.
- Test: web +2, Chrome thật localhost và IP LAN 26/26. Thêm test đột biến cho truy vấn sinh hiệu (xoá mềm) ở API.

## 01/12/2026 (phần 3) — Hộp "Chọn phòng làm việc hôm nay" làm lại (`docs/DECISIONS.md` #318)

- Hộp chọn phòng của bác sĩ đổi sang lưới thẻ: mỗi phòng một thẻ có tên, tầng và bác sĩ khác đang dùng hôm nay; từ 8 phòng có ô tìm (cả theo tầng); Enter hoặc bấm đúp để xác nhận; lỗi lưu hiện ngay trong hộp và giữ lựa chọn. Máy chủ trả thêm tầng và tên bác sĩ khác đang dùng (không migration).
- Test: API +1 ca (có công ty B + chi nhánh khác + đột biến), web +9, Chrome thật localhost và IP LAN 32/32 (gồm đo font Be Vietnam Pro).
- Font: mũi tên ↑ ↓ ở nhãn Cao/Thấp thành icon (`FlagArrow`, trước đây rơi về Segoe UI) và chữ trong biểu đồ diễn biến theo cùng luật Medium trên màn hình; hộp "Diễn biến" đã kiểm Chrome thật 40/40 (`docs/DECISIONS.md` #317 bổ sung 1).

## 01/12/2026 (phần 2) — Hộp "Diễn biến" ở màn khám: chỉ số xét nghiệm + sinh hiệu + in biểu đồ (`docs/DECISIONS.md` #317, code xong, chưa kiểm Chrome)

- Màn khám có nút "Xem diễn biến" (cạnh dải sinh hiệu và ở khối Kết quả CLS) mở hộp 2 tab: Chỉ số xét nghiệm (danh sách + biểu đồ + bảng, khoảng 3/12 tháng/Tất cả, ô tích chọn chỉ số để in) và Sinh hiệu (mạch, huyết áp 2 đường, nhiệt độ, SpO2, cân nặng, BMI theo các lượt khám); trẻ dưới 13 tuổi không tô dải bình thường. In biểu đồ theo mẫu in báo cáo, không ô chữ ký, có nhật ký in.
- Máy chủ thêm `GET /encounters/by-patient/:id/vital-trend` và `POST .../progress-print` (không migration). Test: API 7 ca (có công ty B + chi nhánh khác), core +3, web +14.

## 01/12/2026 — Nhập chỉ số từ PDF đối tác (`docs/DECISIONS.md` #316)

- Kết quả PDF của đối tác nay nhập được số chỉ số cạnh PDF (tuỳ chọn): người nhận kết quả gõ số, cờ ↑ ↓ tự tính theo khoảng tham chiếu danh mục, bác sĩ đối chiếu/sửa rồi duyệt (ký cả PDF lẫn số). Danh sách có cột "Chỉ số" (Chỉ PDF / Nhập dở / Đã nhập). Kết quả đã duyệt hiện chip bất thường ở hồ sơ bệnh nhân, có điểm trên biểu đồ diễn biến, kèm tên đối tác. Không migration, không quyền mới.
- Test: API 6 ca mới (có công ty B + chi nhánh khác + đột biến), web +8, Chrome thật localhost và IP LAN HTTP.

## 30/11/2026 — Đổi font toàn app sang Be Vietnam Pro; bộ lọc ẩn vào nút "Bộ lọc" (`docs/DECISIONS.md` #314, #315)

- Font đóng gói trong app (chạy LAN không Internet), chữ đưa về tầm font cũ bằng `font-size-adjust`, chữ đậm trên màn hình dùng nét Medium; bệnh án PDF nhúng font. Menu 14px, số lớn giữ nguyên cỡ gốc.
- Sửa lỗi cột bảng bị ép hẹp có từ trước (Tồn kho, Tra cứu kết quả, Phiếu chỉ định, Thuốc & Vật tư, Nhà cung cấp, Sổ kho, Bệnh nhân) bằng hàm dùng chung `grid-columns.ts`.
- Tiếp nhận: khung bác sĩ hẹp lại, nút Đổi bác sĩ/Hủy gộp thành ⋮, ô tìm kiếm thu thành kính lúp. Bỏ hai dòng chú thích mockup thừa.
- Bộ lọc popup (`FilterPopover`, `CollapsibleSearch`) cho 29 tab báo cáo theo kỳ, Tra cứu kết quả, Phiếu chỉ định, Yêu cầu cấp hàng, Đơn đặt hàng NCC; các màn còn lại làm ở phiên sau.
- Bộ kiểm giao diện thêm kiểm font thật, chữ xuống dòng, cột quá hẹp. Test web 925 xanh, typecheck + lint sạch.
- Nút "Bộ lọc" đổi thành icon phễu (chip báo số bộ lọc đang bật); áp thêm cho Ca thu ngân, Nhật ký hoạt động, Sổ kho, Hao hụt điều chuyển, Thanh toán NCC, Bảng kê đối tác, Phiếu nhập/xuất kho, Hàng đợi cận lâm sàng, Sổ khám bệnh và chip cho 8 tab báo cáo còn thiếu. Nút ⋮ ở Tiếp nhận thành icon phẳng. Menu trái: cha 16px, con 14,5px.

## 29/11/2026 (phần 4) — Công tắc "Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi" (`docs/DECISIONS.md` #313)

- Cấu hình chung có khối "Hồ sơ bệnh nhân" với công tắc (mặc định BẬT, giữ luật cũ). TẮT: CCCD luôn tuỳ chọn ở form thêm bệnh nhân, lúc Tiếp nhận và Nhập Excel; hồ sơ đã có không bị ảnh hưởng; CCCD có ghi mà sai vẫn bị chặn. Máy chủ và form theo cùng công tắc. Không migration.
- Test: 3 ca API mới (có công ty B + đột biến), Chrome thật IP LAN 10/10.

## 29/11/2026 (phần 3) — Nhập Excel Thuốc & Vật tư có sheet "Liều mẫu"; cắt lưu trữ DECISIONS (`docs/DECISIONS.md` #312)

- File Thuốc & Vật tư thêm sheet "Liều mẫu" (Mã thuốc, Tên nhóm, Sáng, Trưa, Chiều, Tối): nhập, xuất, file mẫu và hướng dẫn đều có; lỗi nêu đúng sheet/dòng/cột; thuốc đã có không bị ghi đè. Không migration.
- Test: drug-import 4 ca mới (có công ty B + đột biến). `DECISIONS.md` cắt #296–#300 sang `docs/archive/DECISIONS-296-300.md`.

## 29/11/2026 (phần 2) — Nhập Excel Lịch làm việc nhiều bước: nhận cột theo tên, nhân viên theo mã/họ tên, Ghép tên có nhớ, trùng lịch giữ/thay/cộng thêm (`docs/DECISIONS.md` #311, đã push)

- "Nhập Excel" ở Lịch làm việc nhân viên dùng khung 4 bước dùng chung. Chọn sheet (mỗi sheet một tháng), tháng đoán từ tên sheet/dòng ghi chú và đổi được; cột nhận theo tên (Mã nhân viên, Họ tên, ngày 1…31; cột lạ bỏ qua).
- Ký hiệu ca (S, C, OFF…) và tên nhân viên chưa khớp vào bước Ghép tên, được nhớ cho tháng sau; "Bỏ các dòng này" cho ký hiệu như OFF. Nhân viên đã có ca ngày đó: chọn giữ (mặc định) / thay / cộng thêm, không ghi đè ngầm. Ô lỗi nêu địa chỉ ô.
- File mẫu thêm cột Họ tên và sheet "Danh mục ca"; file xuất có cột Họ tên. Không migration. Nhật ký `work_shift_assignment.imported`.
- Test: core +9, API 16 ca (có công ty B + đột biến), Chrome thật IP LAN 27/27.

## 29/11/2026 — Nhập Excel Bảng giá nhiều bước: ghi tên mặt hàng, Ghép tên có nhớ, bỏ dòng, thay dòng đang soạn (`docs/DECISIONS.md` #310, đã push)

- "Nhập từ Excel" ở trang Bảng giá dùng khung 4 bước dùng chung. File ghi Mã **hoặc** Tên mặt hàng; tên đúng tự khớp, tên gần giống vào bước Ghép tên (chọn mặt hàng có sẵn hoặc "Bỏ các dòng này", lựa chọn được nhớ cho lần sau); Loại giá/Đơn vị ghi tên lạ cũng ghép ở đây. Xem trước có tab "Thay dòng đang soạn" (Hiện có so với Trong file) và dòng lỗi có Cột + Giá trị + tải CSV.
- Vẫn chỉ đưa dòng vào danh sách ĐANG SOẠN, chưa lưu bảng giá. Không migration (`import_alias` domain mới `price_item`). Nhật ký `price_list.items_imported`. File mẫu có cột "Tên mặt hàng".
- Test: API nhóm nhập Bảng giá 12 ca (có công ty B + đột biến), web 912, Chrome thật IP LAN 29/29.

## 27/11/2026 (phần 3) — Nhập Excel Bệnh nhân + Mã hồ sơ cũ; danh sách tài khoản tìm ở máy chủ; sửa file mẫu (`docs/DECISIONS.md` #308, #309, đã push)

- **Nhập bệnh nhân từ Excel** (nút ở danh sách bệnh nhân): nhận cột theo tên gọi khác ("Phái", "Mã BN"...), ghép tên Dân tộc/Quốc tịch/Nghề nghiệp có nhớ, tab "Nghi trùng" tự chọn (đã có hồ sơ / trùng trong file; không tự xoá hay gộp), kết quả có khoảng mã mới cấp + bảng đối chiếu mã cũ → mã mới. Cột mới `patient.legacy_code` ("Mã hồ sơ cũ", tìm được, hiện ở đầu hồ sơ); cần `db:deploy`. Câu hỏi mở: người ≥ 18 tuổi vẫn bắt buộc CCCD khi nhập (xem #308).
- Danh sách "Quản lý tài khoản": tìm + tải theo lô 50 ở máy chủ (công ty > 100 tài khoản không còn bị bỏ sót); các màn chọn nhân sự gom đủ mọi trang. Tìm kiếm tài khoản/bệnh nhân thoát `%` và `_`.
- File mẫu: Lịch làm việc dùng mã ca thật + dòng ví dụ tự bỏ qua; hướng dẫn Bảng giá đúng #268; Thuốc & Vật tư thêm 4 cột kê liều/chia nhỏ (sửa lỗi lưu mã tạm cho đơn vị liều mới).
- Kiểm tab "Lịch sử đăng nhập" quản trị trên Docker: 22/22. Test: API/core/shared/web/setup xanh (xem #308).

## 27/11/2026 (phần 2) — Lịch sử đăng nhập theo tài khoản; IP cổng Docker ghi "Không xác định" (`docs/DECISIONS.md` #307, đã push)

- Tab "Lịch sử đăng nhập" ở Sửa tài khoản (thời điểm, kết quả, địa chỉ máy, trình duyệt; Tất cả/Thất bại; 50 dòng + Tải thêm) và khung "Đăng nhập gần đây" (10 lần) trong Thông tin tài khoản của tôi. Quyền xem tài khoản khác: `user_account.manage`. Không migration.
- Nhật ký kiểm toán không còn ghi IP cổng Docker như IP máy (ghi null, hiện "Không xác định"). IP thật ở NAS cần DSM Reverse Proxy — chưa làm.
- Chưa kiểm Chrome tab quản trị (xem #307).

## 27/11/2026 — Nhập Excel: bước "Ghép tên" có nhớ cho Thuốc & Vật tư và Dịch vụ kỹ thuật; sửa lỗi xem trước file lớn trên máy chủ yếu (`docs/DECISIONS.md` #306 bổ sung)

- Tên chưa khớp danh mục không còn tự tạo ngầm: bước 2 "Ghép tên" cho chọn mục có sẵn (được nhớ, lần nhập sau tự ghép) hoặc "Tạo mới". Bảng mới `import_alias` (migration `20261127100000_import_alias`; môi trường khác cần `db:deploy`), chung cả công ty.
- Nhập giá trả đối tác chuyển sang khung 4 bước dùng chung (tab Thay đổi/Không đổi/Lỗi).
- Sửa: xem trước/ghi file nhập 2.000 dòng báo lỗi 500 trên máy chủ chậm (hạn giao dịch 5 giây) — nay 120 giây.
- Kiểm thật bằng Chrome + file Excel thật + đọc DB trên: dev, PC on-prem (nâng cấp từ 0.9.7), SaaS, VPS (Caddy HTTPS), NAS tài nguyên thấp. Chưa kiểm: NAS Synology/ARM64 thật, DSM Reverse Proxy, Let's Encrypt thật.

## 26/11/2026 — Mật khẩu tạm do hệ thống sinh, chặn ở máy chủ khi chưa đổi mật khẩu; ô "Ngày tiếp nhận" hết bị cắt chữ (`docs/DECISIONS.md` #305)

- Tạo tài khoản và cấp lại mật khẩu: hệ thống tự sinh mật khẩu tạm, hiện một lần trong hộp có nút Sao chép (đóng khi chưa sao chép thì hỏi lại), luôn buộc đổi ở lần đăng nhập đầu. Bỏ ô gõ mật khẩu và ô tích "Thay đổi mật khẩu lần đầu" ở form Thêm tài khoản.
- Máy chủ chặn mọi API (403 `PASSWORD_CHANGE_REQUIRED`) cho tới khi tài khoản đổi xong mật khẩu, trừ xem thông tin phiên và đổi mật khẩu. Trước đây chỉ giao diện chuyển hướng.
- Tự đổi mật khẩu: chính sách mới (≥ 8 ký tự, có chữ và số, không chứa tên đăng nhập, không phổ biến, khác mật khẩu cũ) kèm danh sách điều kiện lúc gõ; đổi xong thiết bị hiện tại nhận phiên mới, không bị đăng xuất.
- API cũ vẫn nhận `password`/`newPassword` tường minh (script, tích hợp). Test cô lập tenant bổ sung; Chrome thật qua IP LAN HTTP 33/33.
- Đăng nhập bằng mật khẩu tạm: thẻ đăng nhập chuyển luôn sang bước "Đặt mật khẩu mới" (không hỏi lại mật khẩu hiện tại, có ô nhập lại); trang `/change-password` còn cho phiên khôi phục sau F5.
- Nhập Excel (giai đoạn 1 của `docs/product/excel-import-plan.md`): bộ đọc chung dò dòng tiêu đề trong 10 dòng đầu và nhận cột theo TÊN (bỏ dấu, không cần đúng thứ tự, có dòng ghi chú phía trên vẫn nhận); thiếu cột bắt buộc thì báo rõ tên cột; file không phải .xlsx báo câu tiếng Việt; Bảng giá dùng bộ đọc chung; Lịch làm việc báo 400 (thay vì 500) khi file hỏng. Giao diện chưa đổi.
- Nhập Excel Thuốc & Vật tư và Dịch vụ kỹ thuật (giai đoạn 2, mockup đã duyệt): hộp thoại 4 bước (File và cột → Ghép tên → Xem trước → Kết quả) — chọn file, chọn sheet (Dịch vụ kỹ thuật), bảng nhận diện cột, ba ô số, tab Đã có sẵn/Lỗi/Hợp lệ/Danh mục mới, bảng lỗi có Cột + Giá trị, nút Tải danh sách dòng lỗi (CSV), bước Kết quả có bảng tóm tắt. Bước Ghép tên làm ở giai đoạn 3 nên hiện chưa có. Máy chủ thêm `import/inspect`.
- Nhập giá trả đối tác (mockup B1/B2 đã duyệt): `POST /lab-partners/price-import/inspect`; tiêu đề tự dò và cột đối tác nhận theo mã hoặc tên (kể cả tên gần giống); xem trước liệt kê thay đổi của các dòng đúng kể cả khi dòng khác lỗi (ghi vẫn chặn khi còn lỗi); dòng lỗi có cột + giá trị. Giao diện đã sang khung 4 bước dùng chung (tab Thay đổi/Không đổi/Lỗi, chip Mới/Tăng/Giảm kèm số tiền, tải dòng lỗi CSV, kết quả có bảng tóm tắt); Chrome IP LAN 33/33 + 7 cỡ màn hình.
- Form Tiếp nhận: ô "Ngày tiếp nhận" rộng 112px → 144px, chữ "dd/mm/yyyy" không còn bị cắt ở 1280–1920px.

## 23/11/2026 — Script dựng dữ liệu mẫu để chụp ảnh giới thiệu (`scripts/demo-data/`)

- `seed-demo-clinic.mjs`: dựng công ty "Phòng khám Đa khoa Hòa Hưng" bằng API (170 bệnh nhân, 5 bác sĩ, ca làm việc, hơn 100 lịch hẹn mỗi ngày với đủ trạng thái, danh sách tiếp nhận và hàng chờ khám của hôm nay theo giờ chạy). `seed-demo-pharmacy.mjs`: thêm ~60 thuốc, 12 vật tư, 4 nhà cung cấp và nhập kho nhiều lô (có lô sắp hết hạn, mặt hàng tồn thấp). Chạy lại được, chỉ gọi API; hướng dẫn ở `scripts/demo-data/README.md`. Tài khoản toàn quyền `giamdoc` (vai trò "Quản trị toàn quyền" + `clinic_admin`: "Hàng đợi khám" khoá theo TÊN vai trò, không theo quyền).

## Các phần cũ (lưu trữ)

File này chỉ giữ thay đổi MỚI NHẤT (từ 23/11/2026). Phần cũ ở `docs/archive/` — **chỉ mở khi cần tra một mục cụ thể**:

- `docs/archive/CHANGELOG-2026-11-12-den-11-18.md` — 12/11 (phần 3) → 18/11/2026
- `docs/archive/CHANGELOG-2026-11-03-den-11-12.md` — 03/11 → 12/11/2026
- `docs/archive/CHANGELOG-2026-10-28-den-10-31.md` — 28/10 → 31/10/2026
- `docs/archive/CHANGELOG-2026-10-13-den-10-27.md` — 13/10 → 27/10/2026
- `docs/archive/CHANGELOG-2026-10-01-den-10-09.md` — 01/10 → 09/10/2026
- `docs/archive/CHANGELOG-2026-09.md` — tháng 09/2026
- `docs/archive/CHANGELOG-2026-08.md` — tháng 08/2026 (từ 07/08)

**Quy ước**: ghi thay đổi mới vào ĐẦU file này (mới nhất ở trên). Khi file này vượt ~120 KB thì chuyển các ngày cũ nhất sang `docs/archive/CHANGELOG-<kỳ>.md` mới và thêm liên kết ở đây (xem `CLAUDE.md`, mục "Quy ước tài liệu dài").
