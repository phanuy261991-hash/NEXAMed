# Kê đơn theo Thông tư 26/2025/TT-BYT: rà soát và kế hoạch

Rà ngày 26/12/2026 bằng cách đọc mã nguồn. **Trạng thái: mockup Đợt 1 và 2 đã duyệt (https://claude.ai/artifact/RYVNCMNdsVJbeMc8LDHMXe), Đợt 1 và 2 xong, tới Đợt 3. Tiến độ ở mục 5.**

Căn cứ: nguyên văn Thông tư 26/2025/TT-BYT (30/06/2025, hiệu lực 01/07/2025, thay các Thông tư 52/2017, 18/2018, 04/2022, 27/2021), bản PDF ở https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/7/26-byt.pdf, và bản đặc tả chủ dự án gửi. Hai nguồn khác nhau thì theo Thông tư.

## 1. Kết quả đối chiếu

| Yêu cầu | Căn cứ | Mã trong đặc tả | Hiện trạng | Kết luận |
|---|---|---|---|---|
| Số định danh, CCCD, hộ chiếu (nếu có) | Đ6.2 | VAL-PAT-01 | In khi có; cho ẩn hoặc in dòng chấm khi thiếu | Đạt |
| Nơi cư trú | Đ6.3 | VAL-PAT-02 | Có in, nhưng thiếu vẫn ký được; ẩn được ở mẫu in | Thiếu |
| Trẻ dưới 72 tháng: số tháng tuổi, cân nặng, người đưa trẻ | Đ6.4 | VAL-PAT-03 | In cân nặng và "Người giám hộ" (lấy từ Người thân). Không in số tháng tuổi. Thiếu vẫn ký được | Thiếu |
| Một đơn cho một lần khám | Đ4.2 | VAL-RX-01 | Mỗi lượt khám một đơn hiệu lực, có ràng buộc ở CSDL | Đạt |
| Tách đơn thường, N, H | Đ3, 7, 9 | VAL-RX-02 | Tự tách khi ký, chỉ khi bật chế độ mã đơn "Chuẩn Bộ Y tế". Tắt thì mọi thuốc nằm chung một đơn | Một phần |
| Người kê có chứng chỉ hoặc giấy phép | Đ2 | VAL-RX-03 | Có ô số giấy phép ở tài khoản, lúc ký không kiểm | Thiếu |
| Tên thuốc theo INN | Đ6.5 | VAL-DRUG-01 | In đúng tên trong danh mục, không ghép hoạt chất và hàm lượng. Dữ liệu để ghép đã có (`drug_ingredient`) | Thiếu |
| Thuốc độc ghi trước | Đ6.6 | VAL-DRUG-02 | Có phân loại "Độc", không sắp thứ tự; dòng đơn chưa có cột thứ tự | Thiếu |
| Liều mỗi lần, số lần trong ngày | Đ6.6 | VAL-DRUG-03 | Kê theo buổi; bắt buộc có liều khi ký | Đạt |
| Đường dùng | Đ6.6 | VAL-DRUG-03 | Có ở danh mục, không đưa vào đơn và bản in | Thiếu |
| Thời điểm dùng | Đ6.6 | VAL-DRUG-03 | Chỉ nằm trong ô hướng dẫn tự do, bỏ trống được | Một phần |
| Số ngày dùng | Đ6.6 | VAL-DRUG-03 | Có với thuốc theo buổi; dòng "Khi cần" không có số ngày | Một phần |
| Số lượng dưới 10 có số 0; đơn N ghi thêm bằng chữ | Đ6.7 | VAL-DRUG-04 | Đúng, nhưng quản trị tắt được ở mẫu in | Một phần |
| Tối đa 30 ngày; 90 ngày với bệnh thuộc Phụ lục VII | Đ6.8 | VAL-DRUG-05 | Không giới hạn số ngày, chưa có danh mục Phụ lục VII | Thiếu |
| Sửa đơn bằng đơn mới thay thế | Đ6.9 | Mục 2, 3C | Đơn đã ký bị khoá ở CSDL; sửa tạo bản mới có lý do và nhật ký | Đạt |
| Đơn N bệnh cấp tính tối đa 7 ngày | Đ7.2 | không nêu | Không kiểm | Thiếu |
| Đơn N chỉ dùng ở cơ sở có giường bệnh | Đ7.1 | không nêu | Không kiểm, phòng khám nào cũng kê được | Thiếu |
| Cam kết dùng thuốc gây nghiện (Phụ lục IV) | Đ7.3 | không nêu | Chưa có mẫu in | Thiếu |
| Ung thư: 3 đợt, mỗi đợt tối đa 10 ngày | Đ8.1 | không nêu | Bản in có một dòng "Đợt" để viết tay | Một phần |
| Đơn H: cấp tính tối đa 10 ngày, dài ngày tối đa 30 ngày | Đ9.2, 9.3 | không nêu | Không kiểm | Thiếu |
| Đơn N, H lập 3 bản | Đ7.1, 9.1 | không nêu | Số liên in đặt chung cho mọi loại đơn | Một phần |
| Biên bản nhận lại thuốc N, H (Phụ lục VI) | Đ12.6b | không nêu | Sổ Thuốc nhận lại, in 2 bản (28/12/2026) | Đạt |
| Khuyến cáo thời hạn mua thuốc, lĩnh trong 5 ngày | Đ12.8c, 12.9b | `recommended_purchase_within_days` | Chưa có | Thiếu |
| Mã đơn 14 ký tự `xxxxxyyyyyyy-z` | Phụ lục I | mục 2 | Đúng dạng. 7 ký tự giữa là số đếm tăng dần, Thông tư ghi "giá trị ngẫu nhiên" | Một phần |
| Mẫu đơn Phụ lục I–III | Đ3 | không nêu | Thiếu dòng "Khám bệnh lại xin mang theo đơn này"; nhãn khác mẫu ("Bác sĩ kê đơn", "Địa chỉ", "Người giám hộ") | Một phần |
| Kê đơn điện tử có **ký số**; phòng khám phải thực hiện trước 01/01/2026 | Đ10, 13.3b | mục 3B | Chỉ có chữ ký logic, chưa ký số | Thiếu, lớn nhất |
| Gửi đơn lên Hệ thống đơn thuốc quốc gia ngay sau khám | Đ12.6d | `SYNCED_NATIONAL` | Đã có hàng chờ, gửi lại, đính chính. Mặc định tắt, chưa thử với cổng thật | Một phần |
| Gửi đơn hoặc mã đơn điện tử cho người bệnh | Đ12.6đ | không nêu | Chỉ có bản in kèm mã vạch | Một phần |
| Lưu đơn, trích xuất được | Đ11, 12.6e | không nêu | Không xoá cứng | Đạt |

Ngoài ra: mã nguồn còn dẫn Thông tư 52/2017 đã hết hiệu lực ở bản in, cấu hình mẫu in và chú thích.

## 2. Chỗ đặc tả khác Thông tư hoặc không nên theo

- **Cảnh báo 10 ngày với bệnh cấp tính (VAL-DRUG-05)**: Thông tư không đặt mức này cho đơn thường. Mức 10 ngày chỉ dành cho đơn H, đơn N là 7 ngày.
- **Chứng chỉ "còn hiệu lực" (VAL-RX-03)**: Điều 2 chỉ yêu cầu có chứng chỉ hoặc giấy phép và là bác sĩ hoặc y sĩ. Phần mềm chưa lưu ngày hết hạn.
- **Cảnh báo thai kỳ, cho con bú (VAL-OBGYN-01)**: không thuộc Thông tư. Phần mềm chưa có dữ liệu thai kỳ và danh mục chống chỉ định theo thai kỳ, nên là một chức năng riêng.
- **Trạng thái và API (mục 2, 3)**: không đổi theo. Phần mềm đã tách ba việc ký, gửi cổng, phát thuốc ở ba nơi riêng, đủ các tình huống đặc tả nêu. Gộp thành một chuỗi trạng thái sẽ phải sửa schema đã chốt mà không thêm khả năng nào.

## 3. Kế hoạch

**Đợt 1. Kiểm tra lúc ký** (một hàm thuần ở `packages/core`, dùng chung cho ký và đính chính; trả đủ các lỗi trong một lần, mỗi lỗi có đường tới chỗ sửa)
1. Nơi cư trú; trẻ dưới 72 tháng đủ cân nặng và người đưa trẻ, nhập được ngay ở màn kê đơn.
2. Số ngày: 30 ngày; 90 ngày khi có chẩn đoán thuộc Phụ lục VII và bác sĩ xác nhận bệnh ổn định; đơn N 7 ngày và H 10 ngày với bệnh cấp tính.
3. Danh mục Phụ lục VII (252 dòng) nạp sẵn, chỉ đọc. Cột mã ICD trong PDF bị lệch dòng khi trích chữ, phải đối chiếu từng dòng với bản PDF. Mã thay khớp in là `Z69.64`, `Z69.65`, nghi là lỗi in của `Z96.6`, cần người có chuyên môn xác nhận.
4. Dòng "Khi cần" thêm số ngày dùng tối đa. Cần migration.
5. Số chứng chỉ hoặc giấy phép của người ký.

**Đợt 2. Nội dung đơn và bản in**
1. Tên thuốc: một hoạt chất in "paracetamol (Panadol) 500mg"; nhiều hoạt chất, sinh phẩm in tên thương mại. Chụp tên vào dòng đơn lúc ký để đơn cũ không đổi. Cần migration.
2. Cột thứ tự cho dòng đơn; thuốc độc lên đầu.
3. Đường dùng lấy từ danh mục, sửa được theo dòng; thời điểm dùng có lựa chọn nhanh.
4. Bản in theo Phụ lục I–III: số tháng tuổi, người đưa trẻ, dòng cuối đơn, thời hạn mua thuốc. Mục bắt buộc không cho tắt ở Quản lý mẫu in.
5. Đổi mọi chỗ dẫn Thông tư 52/2017 sang Thông tư 26/2025.
6. Phiếu hướng dẫn dùng thuốc, nhãn thuốc, bệnh án và gói gửi cổng dùng tên thuốc và đường dùng mới (thứ tự tên theo mục 4, điểm 14).

**Đợt 3. Thuốc gây nghiện, hướng thần, tiền chất** (làm đủ, vì phòng khám của khách có kê cả hai)
1. Công tắc "Được kê đơn N", mặc định tắt, kèm lời nhắc Điều 7.1: đơn N chỉ dùng ở cơ sở **có giường bệnh**. Phòng khám không có giường bệnh thì phải hỏi Sở Y tế trước khi bật.
2. Ba đợt điều trị, 3 liên cho đơn N và H, bản cam kết (Phụ lục IV), biên bản nhận lại thuốc (Phụ lục VI).
3. Tách đơn N, H kể cả khi chưa bật chế độ mã chuẩn.

**Đợt 4. Liên thông** (phụ thuộc bên ngoài)
1. Ký số: để sau v1 (đã chốt); cổng ký và cột dữ liệu đã để sẵn.
2. Thử với cổng đơn thuốc quốc gia bằng tài khoản thật, sau đó mới nhắc phòng khám bật.
3. Hỏi đơn vị vận hành: mã 7 ký tự tăng dần có được nhận không. Đính chính: tài liệu của cổng ghi đơn đã gửi thì phải tạo đơn mới; đã làm 31/12/2026 (#372).
4. Gửi mã đơn cho người bệnh (mã QR trên bản in, sau đó tới tin nhắn). Chủ dự án chốt 31/12/2026: chưa thêm mã QR.

Đợt 1 và 2 cần mockup được duyệt trước khi viết mã. Bốn câu hỏi chi nhánh: đơn theo chi nhánh như hiện nay; danh mục Phụ lục VII và công tắc chung cả công ty. Mỗi đợt có test gọi thật cho từng quy tắc, ca công ty khác và chi nhánh khác.

## 4. Chủ dự án đã chốt (26/12/2026)

1. Đơn sai quy định: **chặn ký**, báo đủ lỗi một lần.
2. Tên thuốc: **hoạt chất kèm tên thương mại**, app tự ghép từ danh mục.
3. Bác sĩ chưa khai số giấy phép: **bản đầu cảnh báo, bản sau chặn**.
4. Khách **có kê cả đơn N và H**, nên làm đủ Đợt 3.
5. Ký số: **để sau v1**. Hệ quả: đơn in ký tay vẫn dùng được, nhưng phần kê đơn điện tử chưa đủ theo Điều 10 và Điều 13.3b; không được giới thiệu với khách là đã đáp ứng.
6. Cảnh báo thai kỳ, cho con bú: **làm riêng sau Đợt 2**, có kế hoạch và mockup riêng.

Chốt thêm khi xem mockup (26/12/2026; đây là trả lời câu hỏi, mockup vẫn chờ duyệt):

7. Danh sách lỗi hiện **ngay trên nút Ký**, mỗi lỗi có nút tới chỗ sửa.
8. Đơn N và H: **bác sĩ chọn "Cấp tính" hoặc "Dài ngày" cho từng đơn**, không chọn sẵn, chưa chọn thì chưa ký được.
9. Thời điểm dùng **bắt buộc**, thêm lựa chọn "Không phụ thuộc bữa ăn"; thuốc "Khi cần" dùng câu dặn thay thế.
10. Dòng khuyến cáo mua thuốc **in sẵn 5 ngày**, chỉnh được từ 1 đến 5 ngày hoặc tắt ở Quản lý mẫu in.
11. Bảng thuốc trên bản in áp cho cả đơn thường, N và H: giữ cột "Tên thuốc", "Liều dùng", "Số ngày", "SL"; **bỏ cột "Hướng dẫn"**, câu hướng dẫn (gồm đường dùng, thời điểm dùng) in một dòng ngang ngay dưới tên thuốc.
12. Mockup Đợt 1 và 2 **đã duyệt** (26/12/2026). Làm xong thì ghi vào `docs/SO-DO-CHUC-NANG.md` một đoạn các thông tư, quy định phần mềm đã đáp ứng.
13. **Đơn mẫu lưu luôn đường dùng và thời điểm dùng** của từng thuốc (ngoài mockup, chốt 26/12/2026), để áp đơn mẫu không phải chọn lại.
14. Thứ tự tên của thuốc một hoạt chất **tách theo nơi dùng** (chốt 26/12/2026): đơn in, bệnh án, gói gửi cổng ghi "paracetamol (Panadol) 500mg" (Điều 6 khoản 5a chỉ cho thứ tự này); nhãn thuốc và phiếu hướng dẫn cho người bệnh ghi "Panadol (paracetamol) 500mg"; ô tìm, chọn thuốc giữ tên thương mại.

Chốt cho Đợt 3 (26/12/2026, mockup **đã duyệt**: https://claude.ai/artifact/VPzm9ZafYrqsG21X8458Er):

15. Đơn N "Dài ngày" (tối đa 30 ngày, 3 đợt, mỗi đợt tối đa 10 ngày) **chỉ khi có chẩn đoán ung thư**; chẩn đoán khác thì chặn ký, tối đa 7 ngày.
16. **Mỗi đơn N một bản cam kết** (Phụ lục IV); chưa có thì chưa ký được đơn.
17. Công tắc "Được kê đơn N" mặc định tắt; khi nâng cấp **tự bật cho phòng khám từng ký đơn có thuốc gây nghiện**, và đưa người đã ký các đơn đó vào danh sách được kê để không bị chặn đột ngột.
18. **Chỉ người trong danh sách** mới kê được đơn N; danh sách này dùng để in danh sách chữ ký mẫu (Điều 7 khoản 4).
19. Phát đợt 2, 3 ngoài khoảng 1 đến 3 ngày trước ngày bắt đầu: **cho phát, bắt ghi lý do**.
20. Họ tên và số giấy tờ của người nhận thuốc **chỉ bắt buộc với đơn N**.
21. Thuốc N, H nhận lại ghi vào **sổ riêng ngoài tồn kho**, trạng thái Chờ huỷ hoặc Đã huỷ.
22. Người bệnh ung thư nằm tại nhà (Điều 8 khoản 2, Phụ lục V): **không làm**, vì chỉ dành cho cơ sở có giường điều trị nội trú.

## 5. Tiến độ Đợt 1

- [x] Bản in, bệnh án, nhãn thuốc: liều ghi kèm đơn vị, bỏ cột Hướng dẫn.
- [x] Hàm thuần `evaluatePrescriptionCompliance` và danh mục Phụ lục VII ở `packages/core/src/prescription`, có test. Đơn "Y" không bị giới hạn số ngày vì Thông tư chỉ áp dụng cho thuốc hoá dược, sinh phẩm (Điều 1).
- [x] Migration: số ngày tối đa cho dòng "Khi cần" (nới hai CHECK `*_dose_mode_check`); cột người đưa trẻ, xác nhận ổn định, cấp tính hoặc dài ngày của đơn N và H trên `prescription`; mở rộng trigger bất biến sau ký.
- [x] API: `compliance` trong phản hồi đơn nháp; chặn khi ký và đính chính; bổ sung địa chỉ, cân nặng, người đưa trẻ; đọc danh mục Phụ lục VII.
- [x] Giao diện theo mockup màn 1, 2, 3, 8.
- [x] Sửa các ca test và script kiểm ký đơn vì bệnh nhân thử chưa có địa chỉ; ca công ty khác, chi nhánh khác, phân quyền.

## 6. Thiết kế và tiến độ Đợt 3

Chi nhánh: công tắc, danh sách người được kê chung cả công ty; đợt điều trị, cam kết theo đơn nên theo chi nhánh của lượt khám; phiếu phát theo kho; sổ nhận lại có `branch_id`.

- [x] **Lát 1, dữ liệu và luật kiểm** (26/12/2026): chia đợt, ngày được lĩnh, số lượng từng đợt ở `packages/core/src/prescription/narcotic-course.ts`; bốn mã lỗi mới, trong đó luật “Dài ngày chỉ cho ung thư” đã áp dụng ngay, ba điều kiện còn lại (bật đơn N, danh sách, cam kết) nối vào bước ký ở lát 2. Migration `20261228100000_prescription_tt26_narcotic` (ERD v2.29). **Không có bảng đợt điều trị**: chỉ lưu ngày bắt đầu trên đơn, đợt luôn tính lại từ đó.
- [x] **Lát 2, ký và đính chính** (26/12/2026): bước ký kiểm đủ ba điều kiện của đơn “N” (đã bật, có trong danh sách, có cam kết đã nhận bản ký). Tách tờ “N”, “H” kể cả khi chưa bật mã chuẩn, mã tờ là mã đơn nội bộ kèm đuôi `-N`, `-H`, không vào hàng chờ liên thông. API cam kết `GET`/`PUT /encounters/:id/prescription/narcotic-commitment`. Ngày bắt đầu đặt được từ hôm nay đến 5 ngày sau, chốt lúc ký. Đính chính giữ mã, đợt và cam kết. **Chưa đóng gói giao khách trước khi xong lát 4**: đơn “N” đã bị chặn khi thiếu điều kiện mà chưa có màn để lập cam kết (lát 3), bật công tắc (lát 4).
- [x] **Lát 3, màn kê đơn và bản in** (27/12/2026, mockup 1 đến 6): bảng đợt, đặt lại ngày bắt đầu, lập cam kết và in 2 bản, đính kèm bản đã ký, đơn “N”, “H” 3 liên, đính chính thêm thuốc gây nghiện. Khác mockup một chỗ: nhãn N, H dùng ô vuông có sẵn. Kiểm: `scripts/ui-audit/narcotic-prescription-check.cjs`.
- [x] **Lát 4, cấu hình** (27/12/2026, mockup 7, 8): công tắc, danh sách người được kê, in chữ ký mẫu, bảng số liên. API `GET`/`PUT /clinic-settings/narcotic-prescription`, quyền `clinic_config`, gửi phần thay đổi của danh sách để hai người cùng sửa không ghi đè nhau. Khác mockup: bảng phân loại thuốc giữ nguyên cột Căn cứ, Mặc định và ô chọn đang có; danh sách chữ ký mẫu theo khổ giấy của mẫu Đơn thuốc.
- [x] **Lát 5, quầy thuốc** (27/12/2026, mockup 9): `POST /inventory/issues` nhận thêm `narcotic` (đợt, người nhận, lý do), không thêm quyền hay đường dẫn mới. Đợt đã phát tra theo **lượt khám** chứ không theo dòng đơn, vì đính chính tạo dòng đơn mới. Đơn “N” ký trước khi có chia đợt (không có ngày bắt đầu) phát như đơn thường. Thêm so với mockup: nút chọn "Đơn “N”" / "Thuốc khác" khi đơn có cả hai, chọn lô khi còn nhiều lô, dòng đợt sắp phát ở hàng đợi. Số giấy tờ luôn nhập tay từ giấy tờ người nhận đưa, không điền sẵn. Kiểm: `scripts/ui-audit/narcotic-dispense-check.cjs`.
- [x] **Lát 6, thuốc nhận lại** (28/12/2026, mockup 10 đến 12): sổ, biên bản Phụ lục VI, Excel và in, quyền `controlled_drug_return.read`/`create`/`destroy`. API `/inventory/controlled-returns`. Các lần cấp cùng thuốc cùng lô gộp một dòng, tính theo **lượt khám** nên đính chính đơn vẫn nhận lại được. Khác mockup: ô ngày và trạng thái nằm trong nút lọc như các danh sách khác, không lọc ngày sẵn để thuốc chờ huỷ cũ không bị khuất; hàm lượng đứng liền tên thuốc như trên đơn; lý do Tử vong thì chỉ người đại diện nộp được. Kiểm: `scripts/ui-audit/controlled-return-check.cjs`.
- [x] Kiểm: ca công ty khác, chi nhánh khác, phân quyền từng vai trò; Chrome qua IP LAN; ca phòng khám đang kê N trước nâng cấp không bị chặn.
