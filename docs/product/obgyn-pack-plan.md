# Kế hoạch gói Sản phụ khoa

Lập ngày 26/12/2026. **Trạng thái: đã chốt phạm vi (mục 7). S0 xong 28/12/2026 (#359; mockup https://claude.ai/artifact/S6A9QaJ4jQFS6MmDT9s1y8). S1 xong 28/12/2026 (#360; mockup https://claude.ai/artifact/QsqF5nSSJfpL1dWzsFBdq7). S2 xong 28/12/2026 (#361; mockup https://claude.ai/artifact/J8csxBz1CT8gdVxvLZkZM8). S3 xong 29/12/2026 (#362; mockup https://claude.ai/artifact/9x7vMMXDjbpwomJMyXxzhs). S4 xong 29/12/2026 (#363; mockup https://claude.ai/artifact/4ABvMq8dSHMK2bTHW6xLjX). S5 xong 29/12/2026 (#364; mockup https://claude.ai/artifact/LSXYkkYLyfKqGZNbt2zaU7). S6 xong 30/12/2026 (#367; mockup https://claude.ai/artifact/74VMxNjYWZrYQgREU9CtfV). S7 xong 30/12/2026 (#368; mockup https://claude.ai/artifact/TWfMFfrYhNntKy6jJgRzNC). S8 xong 31/12/2026 (#369; mockup https://claude.ai/artifact/GPNT1zBgJvkebeeYrAWJU1). S9 xong 31/12/2026 (#370; mockup https://claude.ai/artifact/69HVvC1w9vRj9aRwZwKfgx).** Mỗi giai đoạn đi theo thứ tự: mockup, chủ dự án duyệt rõ ràng, viết mã, kiểm tra.

Căn cứ: tài liệu chức năng chủ dự án gửi (tham khảo, không bắt buộc theo hết), các văn bản ở mục 2, mã nguồn hiện có, và quyết định cũ: "Nhi trước, Sản sau" (#070), hồ sơ quản lý dài hạn làm cùng gói Sản (#349), cảnh báo thuốc thai kỳ làm riêng sau Đợt 2 kê đơn (#356).

## 1. Cách bật gói

Giống gói Nhi: thêm loại phòng khám **"Sản phụ khoa"** vào Cấu hình chi nhánh, cạnh "Đa khoa" và "Nhi khoa". Chi nhánh chọn loại này thì hiện các phần dưới đây; chi nhánh khác giữ nguyên.

- Mỗi phần là một "khả năng" trong bảng `SPECIALTY_CAPABILITIES`; nơi dùng tra bảng, không viết điều kiện theo tên loại.
- Chi nhánh không phải Sản vẫn **xem** được thai kỳ của người bệnh khi mở đúng hồ sơ, vì bác sĩ nào kê đơn cũng cần biết người bệnh đang mang thai.
- Tắt gói thì ẩn chỗ nhập, không mất dữ liệu.
- CSDL đã lưu loại phòng khám dạng danh sách, nên cho một chi nhánh chọn "Sản + Nhi" không phải đổi dữ liệu; chỉ sửa màn chọn. Lượt khám đang đóng dấu một loại duy nhất, phải xử lý khi chi nhánh có hai loại.

## 2. Quy định đã đối chiếu

| Văn bản | Nội dung dùng cho gói | Đã đọc nguyên văn |
|---|---|---|
| [Quyết định 1139/QĐ-BYT](https://storage-vnportal.vnpt.vn/gov-tha/6344/FileQuanTriTinTuc/QD-1139-Tai-lieu-huong-dan-cham-soc-SKSS639196186969239289.pdf) (23/04/2026) | Khám thai: lịch khám, 9 nội dung khám, PARA, cách tính ngày dự sinh, tăng cân theo BMI, mốc sàng lọc. Thay phần chăm sóc trước sinh của Quyết định 4128/QĐ-BYT | Có |
| Sổ khám thai A3/CSYT, Thông tư 23/2025/TT-BYT | Sổ khám thai 29 cột, bắt buộc ghi ở mọi cơ sở có khám thai. Khuyến khích số hoá | Mẫu sổ đọc qua Quyết định 1139 |
| [Luật Dân số 113/2025/QH15](https://cdn.thuvienphapluat.vn/uploads/khoinghiep/2025/12/22/D09_L113_Luat-Dan-so.pdf) (hiệu lực 01/07/2026) | **Cấm thông báo, tiết lộ giới tính thai nhi**, trừ trường hợp Bộ Y tế quy định; tiết lộ để phá thai bị đình chỉ hành nghề | Có |
| [Quyết định 1359/QĐ-BYT](https://qlcl.net/sites/default/files/cong-van/2026-06/Quye%CC%82%CC%81t-%C4%91i%CC%A3nh-1359-Q%C4%90-BYT.pdf) (12/05/2026) | Kế hoạch hoá gia đình; phá thai an toàn: giới hạn tuổi thai theo phương pháp, cam kết tự nguyện, dưới 18 tuổi cần thêm cam kết | Một phần |
| Mẫu bệnh án Phụ khoa, Sản khoa, Thông tư 32/2023/TT-BYT ([Phụ khoa](https://hsba.kcb.vn/rendered-reference-specifications/D32-BA-04.pdf), [Sản khoa](https://hsba.kcb.vn/rendered-reference-specifications/D32-BA-05.pdf)) | Danh sách trường PARA, kinh nguyệt | Đặc tả trường |
| [Quyết định 2818/QĐ-BYT](https://vnpa.moh.gov.vn/wp-content/uploads/2026/09/Quyet-dinh-2818.pdf) (2026), chẩn đoán trước sinh | Ký 07/09/2026, thay Quyết định 1807/QĐ-BYT. Độ mờ da gáy và Double test: 11 đến 13 tuần 6 ngày; NIPT: từ tuần 10, sau khi siêu âm; bộ ba, bộ bốn: 14 đến 21 tuần, khi chưa sàng lọc 3 tháng đầu; Thalassemia: trước 14 tuần, muộn nhất trước 21 tuần | Có, phần trước sinh |
| Quyết định 1154, 1470, 3792/QĐ-BYT (2024) | Tiền sản giật, đái tháo đường thai kỳ, ung thư cổ tử cung | Quyết định 3792: **có**, phần sàng lọc và phác đồ (30/12/2026). Hai văn bản còn lại **chưa** |

**Khác với tài liệu đã gửi:**
1. Tài liệu không nhắc lệnh cấm tiết lộ giới tính thai. Đây là rủi ro pháp lý lớn nhất của gói, phải chặn ngay từ thiết kế (S4).
2. Bệnh án ngoại trú vẫn dùng mẫu MS 15 như gói Nhi. Theo danh mục đã tra khi làm gói Nhi, Bộ Y tế không có mẫu ngoại trú riêng cho sản phụ khoa; mẫu Phụ khoa và Sản khoa dùng cho nội trú.
3. Quyết định 1139 ghi hai con số cho số lần khám thai: mục tiêu ít nhất 6 lần, lịch tối thiểu 4 lần. Phần mềm lấy lịch theo tuần thai và cho phòng khám sửa.
4. Kê đơn Thông tư 26/2025 (mục 8 của tài liệu) đã có kế hoạch riêng, không làm lại ở đây.

## 3. Phần sẵn có, dùng lại

| Cần cho gói Sản | Dùng lại |
|---|---|
| Lịch hẹn, tái khám, nhắc hẹn thủ công | Nhóm Lịch hẹn; loại lịch hẹn |
| Xét nghiệm, siêu âm, đính ảnh, DICOM, so kết quả cũ | Nhóm Cận lâm sàng, tab Hình ảnh & Tài liệu |
| Bán gói thu tiền trước, theo dõi phần đã dùng, đổi, hoàn | Cách làm của gói tiêm; ví tạm ứng, hoá đơn |
| Tiêm uốn ván, cúm cho thai phụ | Gói Tiêm chủng (nếu công ty có bật) |
| Tiền sử sinh, biểu đồ tăng trưởng của bé | Gói Nhi |
| Kiểm tương tác, dị ứng, công tắc cảnh báo hoặc chặn, bỏ qua có lý do | Nhóm Kê đơn |
| Bệnh án in đúng mẫu MS 15, ghép tiền sử vào mục III.2 | Cách làm của gói Nhi |

## 4. Các giai đoạn

Cỡ việc: S nhỏ, M vừa, L lớn.

### S0. Loại phòng khám và khung hồ sơ dài hạn (M)
- Thêm loại "Sản phụ khoa".
- **Hồ sơ quản lý dài hạn**: một hồ sơ có mở, có đóng, gom nhiều lượt khám. Thai kỳ là loại đầu tiên; thiết kế để sau này thêm bệnh mạn tính (#349).
- Tab "Hồ sơ bệnh án" gom lượt khám theo hồ sơ.

### S1. Tiền sử sản phụ khoa và phiếu khám phụ khoa (L)
- PARA 4 số (sinh đủ tháng, sinh non, sẩy hoặc phá thai hoặc thai ngoài tử cung, con hiện sống) và chi tiết từng lần mang thai trước.
- Kinh nguyệt: tuổi có kinh, chu kỳ, số ngày, lượng, đau bụng kinh, ngày kinh cuối, mãn kinh. Có ô "không nhớ ngày kinh cuối".
- Biện pháp tránh thai đã dùng, phẫu thuật và bệnh phụ khoa cũ.
- Tự điền vào mục III.2 của bệnh án in.
- **Phiếu khám phụ khoa** (chuyển từ S7 lên ngày 28/12/2026): âm hộ, âm đạo, cổ tử cung, tử cung, hai phần phụ, khí hư; hình vẽ đánh dấu vị trí. Thuộc lượt khám, theo chi nhánh của lượt.
- **Che thông tin nhạy cảm**: phá thai, bệnh lây qua đường tình dục, HIV chỉ hiện với bác sĩ điều trị và người có quyền; người khác thấy "Có thông tin hạn chế" và mở khẩn phải ghi lý do.

### S2. Hồ sơ thai kỳ (L)
- Mỗi lần mang thai một hồ sơ, tối đa một hồ sơ đang mở cho mỗi người bệnh.
- **Ngày dự sinh** theo ngày kinh cuối, siêu âm, bơm tinh trùng (IUI) hoặc chuyển phôi ngày 3, ngày 5. Lưu cách tính, người chốt, lý do đổi. Siêu âm lệch nhiều thì **gợi ý** hiệu chỉnh, bác sĩ quyết.
- Tuổi thai "24 tuần 3 ngày" hiện ở hàng đợi, màn khám, phiếu chỉ định, đơn thuốc.
- Đa thai: số thai, chỉ số ghi riêng từng thai.
- Yếu tố nguy cơ và mức nguy cơ do bác sĩ chọn, phần mềm gợi ý (tuổi từ 35, mổ lấy thai cũ, tăng huyết áp, Rh âm...). Thai nguy cơ cao có nhãn ở hàng đợi.
- Kết thúc thai kỳ: sinh (nơi sinh, cách sinh, cân nặng bé), sẩy, chấm dứt, chuyển tuyến, mất theo dõi. Sinh xong có thể tạo hồ sơ bé, liên kết mẹ và con, chuyển sang Tiền sử sinh của gói Nhi.

### S3. Khám thai và sổ khám thai (L)
- Mỗi lần khám ghi: cân nặng, huyết áp, bề cao tử cung, vòng bụng, phù, protein niệu, tim thai, ngôi thai, cử động thai. Có đủ cột của sổ A3/CSYT.
- Biểu đồ cân nặng mẹ so với mức tăng khuyến nghị theo BMI trước mang thai, huyết áp, bề cao tử cung.
- **Lịch khám và mốc sàng lọc** theo tuần thai, sửa được ở danh mục. Nạp sẵn theo Quyết định 1139:

| Tuần thai | Mốc |
|---|---|
| Sau trễ kinh 2–3 tuần | Khám lần đầu, siêu âm xác định thai |
| Từ 10 | NIPT (nếu chọn) |
| 11 đến 13 tuần 6 ngày | Khám, đo độ mờ da gáy, Double test |
| 14–21 | Triple test hoặc bộ bốn (nếu chưa sàng lọc quý I; Quyết định 2818) |
| 18–22 | Khám (18–20), siêu âm hình thái |
| 24 đến 27 tuần 6 ngày | Khám, sàng lọc đái tháo đường thai kỳ |
| 28–32 | Khám, công thức máu; anti-D nếu Rh âm |
| 36–40 | Khám, liên cầu nhóm B, bàn nơi sinh |

  Mốc đái tháo đường và liên cầu nhóm B theo thông lệ, đối chiếu lại văn bản gốc trước khi nạp.
- Màn khám hiện "mốc đang tới, mốc đã qua chưa làm". Phần mềm gợi ý chỉ định, bác sĩ bấm chọn. Quyết định 1139 yêu cầu không chỉ định nhiều xét nghiệm sàng lọc lệch bội cùng lúc nên có cảnh báo.
- **Cảnh báo đỏ**: huyết áp từ 140/90, protein niệu dương tính, tim thai ngoài khoảng, tăng cân bất thường.
- In: phiếu khám thai cho mẹ, Sổ khám thai theo mẫu A3/CSYT (Excel và In).

### S4. Siêu âm sản phụ khoa (M–L)
- **Chỉ nhập một lần (chủ dự án nêu 28/12/2026)**: ở phòng mạch ít người, bác sĩ khám cũng là người siêu âm, điều dưỡng gõ số theo lời bác sĩ đọc. Điều dưỡng nhập ở màn kết quả siêu âm, bác sĩ duyệt; phiếu khám thai tự lấy số đã duyệt của lượt đó (tim thai, ngôi thai điền sẵn và sửa được; số đo thai, nước ối chỉ hiện). Có nút "Mở phiếu siêu âm" ngay ở màn khám.
- Mẫu kết quả có ô số: thai sớm, quý I có độ mờ da gáy, hình thái, quý III, phụ khoa, nang noãn. Tự tính tuổi thai theo số đo và cân nặng ước tính.
- Biểu đồ số đo thai, **có đường chuẩn ngay bản đầu**:
  - Mỗi số đo một biểu đồ: đường kính lưỡng đỉnh, chu vi đầu, chu vi bụng, chiều dài xương đùi, cân nặng ước tính. Trục ngang là tuổi thai theo ngày dự sinh đã chốt, trục đứng là số đo.
  - Nền là các đường bách phân vị; mỗi lần siêu âm một điểm, nối thành đường. Đa thai vẽ từng thai riêng. Di chuột xem ngày, tuổi thai, số đo, khoảng bách phân vị.
  - Đổi ngày dự sinh thì các điểm tính lại tuổi thai. Ngoài khoảng tuần của bảng chuẩn thì vẫn vẽ điểm, không vẽ đường và không ghi bách phân vị.
  - Dùng lại khung biểu đồ tăng trưởng của gói Nhi (`GrowthChart`). Chỉ hiện vị trí so với đường chuẩn, không tự kết luận thai chậm tăng trưởng.
  - Nguồn dự kiến: biểu đồ của WHO (Kiserud và cộng sự, PLoS Med 2017, 14(1):e1002220). Phải mở trang bài báo để xác nhận giấy phép (bản ghi thư viện ghi CC BY 4.0), khoảng tuần, và dùng số theo bản đính chính 07/01/2021. Chỉ dùng bảng chung, không dùng bảng tách theo giới tính thai. INTERGROWTH-21st chưa tìm được điều khoản dùng trong phần mềm bán.
- **Chặn lộ giới tính thai**: không có ô giới tính thai; quét chữ trong kết luận và mô tả, thấy từ chỉ giới tính thì chặn duyệt; nhắc khi in hoặc gửi ảnh. Kết quả NIPT do đối tác trả về dạng tệp có thể ghi giới tính, nên phải có bước kiểm tệp trước khi cho in hoặc đưa người bệnh.

### S5. Cảnh báo thuốc cho thai phụ và người cho con bú (L)
- Quy tắc theo hoạt chất: bộ mặc định nạp sẵn chờ phòng khám duyệt, cộng quy tắc phòng khám tự thêm (chi tiết ở #364; dữ liệu bộ mặc định chưa có): chống chỉ định hoặc thận trọng, theo tam cá nguyệt và cho con bú, kèm lý do và nguồn.
- Lúc kê đơn: tự biết tuổi thai từ hồ sơ thai kỳ; người bệnh nữ 15–49 tuổi chưa có hồ sơ thì hỏi nhanh "đang mang thai, cho con bú?".
- Công tắc cảnh báo hoặc chặn, bỏ qua phải ghi lý do, như phần tương tác thuốc.
- Có ích cho cả phòng khám đa khoa nên bật được ở mọi loại phòng khám.

### S6. Phá thai an toàn (M)
- Hồ sơ riêng theo Quyết định 1359/QĐ-BYT: tuổi thai và cách xác định, phương pháp, tư vấn, thuốc, theo dõi, hẹn khám lại sau 2 tuần, biện pháp tránh thai sau đó.
- Kiểm tuổi thai theo phương pháp: hút chân không đến hết 12 tuần 0 ngày; nong và gắp từ 12 tuần 1 ngày đến hết 18 tuần 0 ngày; thuốc đến hết 22 tuần 0 ngày.
- Phiếu cam kết tự nguyện in ra ký tay; dưới 18 tuổi thêm cam kết theo quy định (đọc lại nguyên văn khi làm).
- Công tắc riêng, **mặc định tắt**: chỉ cơ sở được cấp phép kỹ thuật này mới bật.
- Luôn thuộc nhóm thông tin nhạy cảm; hồ sơ thai kỳ liên quan tự đóng.

### S7. Tầm soát, thủ thuật và kế hoạch hoá gia đình (L)
- **Tầm soát cổ tử cung**: kết quả Pap, HPV, soi, sinh thiết trên một dòng thời gian; hẹn lần sau theo kết quả; danh sách quá hạn tầm soát.
- **Vòng, que cấy, thuốc tiêm tránh thai**: ngày đặt, loại, lô, hạn thay; danh sách sắp đến hạn.
- Thủ thuật nhỏ: phiếu thủ thuật, phiếu cam kết in ra ký tay, vật tư theo định mức.

### S8. Gói thai sản trả trước (L)
- Gói gồm số lần khám, siêu âm, xét nghiệm theo mốc tuần thai; thu một lần hoặc trừ ví tạm ứng.
- Mỗi lần làm dịch vụ có trong gói thì trừ lượt, không thu lại; dịch vụ ngoài gói thu thêm.
- Đổi, huỷ, hoàn phần chưa dùng, kể cả khi sẩy thai hoặc chuyển nơi khác.
- Cần kiểm đủ vòng bán, thu, dùng, in, hoàn và đối chiếu tiền như gói tiêm.

### S9. Sau sinh và báo cáo (M)
- Khám hậu sản: co hồi tử cung, sản dịch, vết mổ, tuyến sữa, sàng lọc trầm cảm sau sinh, tránh thai sau sinh.
- Báo cáo (Excel và In): thai phụ theo tháng dự sinh, thai nguy cơ cao, quá hẹn khám thai, tỷ lệ khám đủ mốc, tầm soát cổ tử cung quá hạn, doanh thu và tiến độ gói thai sản.

## 5. Chức năng gợi ý thêm (không có trong tài liệu)

| Chức năng | Vì sao | Xếp vào |
|---|---|---|
| Bảng thai phụ theo tháng dự sinh | Theo cách "bảng quản lý thai sản" của Bộ Y tế; thấy ngay ai sắp sinh, ai quá ngày | S9 |
| Danh sách gọi lại thai phụ lỡ mốc | Giữ khách và giảm sót sàng lọc | S3 |
| Tóm tắt thai kỳ 1 trang để chuyển viện hoặc đi sinh | Phòng khám thường không đỡ đẻ, bệnh viện cần đủ nhóm máu, dị ứng, kết quả sàng lọc | S3 |
| Tờ dặn dấu hiệu nguy hiểm theo quý | In kèm mỗi lần khám | S3 |
| Phiếu đếm cử động thai để mẹ tự ghi | Chưa có ứng dụng cho người bệnh nên dùng giấy | S3 |
| Theo dõi nang noãn nhiều lần trong một chu kỳ | Phòng khám hiếm muộn nhẹ dùng nhiều, không cần phòng lab | S4 |
| Hồ sơ người chồng (nhóm máu, Thalassemia, tinh dịch đồ) liên kết với vợ | Cần cho Rh, Thalassemia, hiếm muộn | S2 |

## 6. Chưa đưa vào gói

| Phần | Lý do |
|---|---|
| Ứng dụng cho thai phụ, Zalo, tư vấn từ xa | Cần Internet và kênh gửi tin; dự án để sau v1 |
| Chọc hút, chuyển phôi, phòng lab IVF | Quy trình bệnh viện chuyên sâu. Chỉ lưu ngày chuyển phôi để tính tuổi thai |
| Đỡ đẻ, mổ lấy thai, giấy chứng sinh điện tử | Cần cơ sở có giường và được cấp phép |
| Nối thẳng máy siêu âm, máy CTG, LIS, PACS | Ngoài v1. Kết quả CTG đính tệp hoặc ảnh |
| BHYT chi trả, XML 130 | Ngoài v1 |
| Tự tính nguy cơ tiền sản giật, lệch bội | Thuật toán có bản quyền và trách nhiệm chuyên môn. Chỉ nhập kết quả |

## 7. Chủ dự án đã chốt (26/12/2026, #357)

1. Một chi nhánh **chọn được nhiều loại phòng khám** (ví dụ Sản + Nhi).
2. Gói **không tính tiền riêng**, giống Nhi.
3. **Bản đầu gồm phần khám thai: S0 đến S4.** S5 đến S9 làm tiếp.
4. **Phá thai làm trong gói**, thành giai đoạn riêng S6. Chủ dự án chưa nói có cần trong bản đầu không, nên đang xếp sau S4.
5. Dữ liệu thuốc cho thai kỳ, cho con bú: **phòng khám tự nhập**, không nạp sẵn.
6. Biểu đồ số đo thai: **vẽ luôn đường chuẩn ở bản đầu** (đổi cùng ngày; lúc đầu chốt chỉ vẽ số đo).
7. Ngày dự sinh theo kinh cuối: **cộng đúng 280 ngày**.
8. Che thông tin nhạy cảm: **làm ngay từ S1**.

Chốt cho S0 (27/12/2026):

9. Chi nhánh bật nhiều loại thì mỗi lượt khám vẫn mang **một loại**: phần mềm gợi ý (dưới 16 tuổi: Nhi; nữ từ 16 tuổi: Sản phụ khoa; còn lại: Đa khoa), **lễ tân đổi được**. Ô này chỉ hiện khi chi nhánh bật từ 2 loại.
10. Ba ô Đa khoa, Nhi khoa, Sản phụ khoa đều **bỏ tích được, còn ít nhất một loại** (đổi 28/12/2026; lúc đầu chốt Đa khoa luôn có sẵn). Chi nhánh bật một loại thì ẩn ô Chuyên khoa, mọi lượt mang loại đó, giống hiện nay. Gợi ý ở câu 9 chỉ chọn trong các loại đang bật; không có loại nào hợp (ví dụ nam 40 tuổi ở chi nhánh chỉ bật Nhi và Sản) thì để trống cho lễ tân chọn.
11. Hồ sơ dài hạn ở S0: **mở, đóng, gom lượt khám** với loại Thai kỳ (tên, ngày mở, ghi chú). Ngày dự sinh, tuổi thai ở S2. Bệnh mạn tính chưa làm.
12. **Bác sĩ và Quản trị** được mở, đóng hồ sơ (quyền riêng). Điều dưỡng, lễ tân chỉ thấy là có hồ sơ đang mở.
13. Lượt khám loại Sản phụ khoa **tự gắn** vào hồ sơ đang mở, bác sĩ gỡ được; lượt loại khác không tự gắn, gắn tay được.
14. Tab "Hồ sơ bệnh án" mặc định **theo thời gian**, lượt thuộc hồ sơ có nhãn; nút chuyển sang gom theo hồ sơ chỉ hiện khi người bệnh có hồ sơ dài hạn. Mỗi hồ sơ một khung, hồ sơ đã đóng thu gọn sẵn; hiện 5 lượt mới nhất và "Xem thêm", danh sách cuộn riêng trong khung, tên hồ sơ giữ ở đầu khi cuộn (mockup màn 9, 9b).
15. Hồ sơ đóng nhầm thì người có quyền đóng **mở lại được, bắt ghi lý do**; không mở lại khi đã có hồ sơ cùng loại khác đang mở.
16. Phụ khoa nằm chung trong loại "Sản phụ khoa", không tách loại riêng. **Phiếu khám phụ khoa làm luôn ở S1** (28/12/2026).
17. **Bệnh án in phải là đúng mẫu chuẩn đang dùng, dữ liệu điền vào từng ô** (28/12/2026), không dựng bố cục riêng.

Chốt cho S1 (28/12/2026; mockup https://claude.ai/artifact/QsqF5nSSJfpL1dWzsFBdq7, đã duyệt và làm xong, #360):

18. PARA **tự tính** từ các lần mang thai đã ghi; chưa ghi thì gõ tay 4 số.
19. Phần hạn chế (phá thai, bệnh lây qua đường tình dục, HIV): bác sĩ **có lượt khám với người bệnh, kể cả lượt cũ**, tự xem được. Người khác cần quyền "Xem thông tin hạn chế" hoặc mở khẩn có lý do.
20. Quyền "Xem thông tin hạn chế" lúc mới cài **không cấp cho vai trò nào**, kể cả Quản trị.
21. Người không có quyền bị **che cả PARA** khi người bệnh có mục hạn chế (số thứ ba cộng cả phá thai).
22. Bệnh án in **theo quyền người in**: có quyền thì in đủ, không có thì bỏ phần hạn chế và ghi "Có thông tin hạn chế".
23. Điều dưỡng ghi được tiền sử, kể cả mục hạn chế; lưu xong không xem lại được mục hạn chế.
24. Phiếu khám phụ khoa **không bắt buộc**, chỉ có ở lượt Sản phụ khoa của người bệnh nữ; ký bệnh án là khoá, sửa qua Đính chính.
25. Che mã bệnh nhạy cảm trong **chẩn đoán** (HIV, giang mai, phá thai) là việc riêng **sau S1**, có mockup riêng.

Chốt cho S2 (28/12/2026; mockup https://claude.ai/artifact/J8csxBz1CT8gdVxvLZkZM8, đã duyệt và làm xong, #361):

26. Siêu âm lệch ngày dự sinh theo kinh cuối thì phần mềm **gợi ý theo tuần thai**, bác sĩ bấm mới đổi, có lý do. Ngưỡng lệch theo ACOG (Committee Opinion 700, bảng 1, đã đối chiếu): quá 5 ngày khi dưới 9 tuần, quá 7 ngày từ 9 đến 15 tuần 6 ngày, quá 10 ngày từ 16 đến 21 tuần 6 ngày, quá 14 ngày từ 22 đến 27 tuần 6 ngày, quá 21 ngày từ 28 tuần. Bác sĩ sản thẩm định trước khi giao khách.
27. Tuổi thai hiện ở **cả màn hình và giấy in**: hàng đợi, màn khám, hồ sơ bệnh nhân, phiếu chỉ định, đơn thuốc.
28. Lễ tân, điều dưỡng thấy **tuổi thai và nhãn "Nguy cơ cao"**, không thấy lý do nguy cơ và ghi chú (mở rộng câu 12).
29. Mức nguy cơ **2 bậc**: Bình thường, Nguy cơ cao. Phần mềm gợi ý yếu tố, bác sĩ chọn mức.
30. Đóng hồ sơ thì **tự ghi một lần mang thai vào Tiền sử sản phụ khoa**, hộp đóng cho xem trước dòng sẽ ghi và PARA mới. Chuyển tuyến, mất theo dõi thì không ghi.
31. Kết thúc bằng phá thai: người không có quyền xem thông tin hạn chế **chỉ thấy "Đã kết thúc"** kèm "Có thông tin hạn chế".
32. Sinh xong có **nút tạo hồ sơ bé, không bắt buộc**, tạo sau cũng được, đa thai tạo từng bé; điền sẵn ngày sinh, cân nặng, cách sinh, mẹ là người giám hộ. Chi nhánh có loại Nhi thì điền luôn Tiền sử sinh.
33. **Từ 42 tuần** mà hồ sơ còn mở: ngừng hiện tuổi thai ở hàng đợi và giấy in, thay bằng nhắc "Quá ngày dự sinh, cần cập nhật kết quả". Phần mềm không tự đóng.

Chốt cho S3 (28/12/2026; mockup https://claude.ai/artifact/9x7vMMXDjbpwomJMyXxzhs, đã duyệt, xong 29/12/2026):

34. Kết quả HIV, giang mai ở Sổ khám thai và phiếu khám thai **che theo quyền** "Xem thông tin hạn chế", cả khi in và xuất Excel. Viêm gan B không che.
35. **Điều dưỡng ghi trước** cân nặng, huyết áp, protein niệu; bác sĩ ghi phần khám thai và ký. Cân nặng, huyết áp lấy từ sinh hiệu, không nhập hai lần.
36. Mốc sàng lọc **tự nhận** khi dịch vụ gắn với mốc có kết quả; bác sĩ tích tay được "Làm nơi khác", "Người bệnh từ chối", kèm ngày và ghi chú.
37. Màn khám hiện mốc đang tới kèm **nút Thêm chỉ định**; phòng khám gắn dịch vụ cho từng mốc ở danh mục. Phần mềm không tự thêm.
38. Chỉ số bất thường **hiện đỏ, không chặn** ký, kèm gợi ý xem lại mức nguy cơ. Ngưỡng chờ bác sĩ sản thẩm định.
39. Lịch khám nạp sẵn **6 lần theo Quyết định 1139**, gợi ý ngày hẹn kế tiếp, phòng khám sửa được.
40. Có **trang "Theo dõi thai kỳ"**: đang mang thai, lỡ hẹn, sắp tới mốc, sắp sinh; ghi được đã gọi. Lễ tân chỉ thấy tuổi thai và việc cần hẹn, không thấy lý do nguy cơ.
41. Giấy in: Sổ khám thai A3/CSYT (Excel và In), phiếu khám thai, **tóm tắt thai kỳ 1 trang, dấu hiệu nguy hiểm theo quý, phiếu đếm cử động thai**.
42. Khác mockup, chốt lúc duyệt: nhãn "Vòng bụng mẹ" (sổ in giữ "Vòng bụng"); **bỏ ô Nước ối**, chuyển sang kết quả siêu âm ở S4; bề cao tử cung, vòng bụng mẹ ghi được ở hộp Sinh hiệu, không bắt buộc. Số đo thai (vòng đầu, chu vi bụng thai, xương đùi) do người siêu âm nhập, ở S4.
43. Kết quả HIV, giang mai **che cả ở tab Kết quả CLS và phiếu kết quả in** với người không có quyền xem thông tin hạn chế; người nhập và duyệt xét nghiệm vẫn thấy.
44. Khối mốc ở màn khám hiện **rút gọn**. Chỉ số nào là HIV, giang mai, viêm gan B, đường huyết khai ở ô **"Dùng cho sổ khám thai"** của danh mục Chỉ số xét nghiệm.

Chốt cho S4 (29/12/2026; mockup https://claude.ai/artifact/4ABvMq8dSHMK2bTHW6xLjX, đã duyệt):

45. Số đo nhập **một chỗ**, ở màn Kết quả CLS; màn khám có nút "Mở phiếu siêu âm" mở thẳng tới đó. Phiếu khám thai tự lấy số đã duyệt.
46. Mẫu có ô số: thai sớm, độ mờ da gáy, hình thái, tăng trưởng thai, phụ khoa, **theo dõi nang noãn**. Mẫu được **nạp sẵn** cả câu mô tả và kết luận; phòng khám chọn dịch vụ cho từng mẫu.
47. **Không nhập giới tính thai**: không có ô, gõ chữ chỉ giới tính vào mô tả, kết luận thì chặn duyệt.
48. Ảnh và tệp (gồm NIPT, đi theo quy trình Gửi mẫu đối tác) phải được người duyệt **xác nhận không ghi giới tính** mới duyệt, in được.
49. Biểu đồ dùng 5 đường WHO: 5, 10, 50, 90, 95. Bảng số tuần 14 đến 40 lấy từ bài báo (PLoS Med 2017, e1002220), giấy phép CC BY 4.0, phải ghi nguồn.
50. Số đo ngoài khoảng 10 đến 90 thì tô đỏ, gợi ý xem lại mức nguy cơ, **không tự kết luận**.
51. Chỉ gợi ý đổi ngày dự sinh ở siêu âm thai sớm (theo chiều dài đầu mông).
52. In kèm phiếu: ảnh siêu âm, biểu đồ (chọn khi in); thêm bảng số đo vào Tóm tắt thai kỳ.

Chốt cho S5 (29/12/2026; mockup https://claude.ai/artifact/LSXYkkYLyfKqGZNbt2zaU7, đã duyệt): ghi ở `docs/DECISIONS.md` #364.

Chốt cho S6 (30/12/2026; mockup https://claude.ai/artifact/74VMxNjYWZrYQgREU9CtfV, đã duyệt và làm xong, #367; đã đọc nguyên văn phần Phá thai an toàn của Quyết định 1359, trang 70 trở đi):

53. Chỉ hỗ trợ **đến hết 12 tuần 0 ngày**: hút chân không và thuốc. Thai lớn hơn thì ghi chuyển tuyến; thuốc trên 12 tuần phải nhập viện nên không làm.
54. Tuổi thai quá giới hạn của phương pháp thì **chặn hẳn** bước thực hiện.
55. Công tắc **theo từng chi nhánh**, mặc định tắt.
56. Người xem **như thông tin hạn chế** (câu 19, 20): bác sĩ có lượt khám với người bệnh, người có quyền "Xem thông tin hạn chế", hoặc mở khẩn có lý do.
57. **Dưới 18 tuổi**: chưa ghi bố, mẹ hoặc người giám hộ đi cùng và chưa xác nhận đơn cam kết của người này thì chặn bước thực hiện.
58. **Giấy cam kết soạn sẵn 2 mẫu** (tự nguyện; người giám hộ), phòng khám sửa được câu chữ. Quyết định 1359 yêu cầu ký nhưng không kèm mẫu.
59. Bắt buộc tích đã ký kèm ngày giờ; **ảnh bản ký không bắt buộc**, lưu vào tab "Hình ảnh & Tài liệu" của hồ sơ bệnh nhân, chỉ người xem được hồ sơ này mới thấy.
60. Thuốc **kê ở đơn thuốc** (xuất kho, tính tiền như thường); hồ sơ chỉ ghi ngày giờ, liều, đường dùng của từng lần đã dùng.
61. Dịch vụ có thêm **tên kín do phòng khám đặt**, dùng ở hàng đợi, thu ngân và giấy in; tên thật chỉ người có quyền thấy.
62. Điều dưỡng, hộ sinh ghi phần **tư vấn và theo dõi**; bác sĩ ghi phương pháp, thực hiện, kết quả và ký.
63. Hồ sơ thai kỳ đang mở đóng **khi bác sĩ xác nhận kết quả**, rồi tự ghi vào Tiền sử sản phụ khoa. Dùng thuốc thất bại thì hồ sơ vẫn mở.
64. Khám lại: **điền sẵn sau 14 ngày**, sửa được; có danh sách quá hẹn chưa khám lại, chỉ người có quyền thấy lý do hẹn.

Chốt cho S7 (30/12/2026; mockup https://claude.ai/artifact/TWfMFfrYhNntKy6jJgRzNC, đã duyệt và làm xong, #368; đã đọc nguyên văn Quyết định 3792/QĐ-BYT ngày 17/12/2024 và phần tránh thai của Quyết định 1359/QĐ-BYT):

65. Kết quả HPV, tế bào, soi, sinh thiết nhập ở **Kết quả cận lâm sàng**, có thêm ô phân loại; duyệt xong tự lên dòng thời gian tầm soát. Kết quả nơi khác do bác sĩ ghi tay.
66. Phần mềm **gợi ý việc tiếp theo và ngày hẹn** theo Quyết định 3792, bác sĩ xác nhận, sửa được cho từng người; phòng khám không sửa bộ quy tắc.
67. Người xem được bệnh án thì xem được kết quả tầm soát. Lễ tân chỉ thấy "Đến hạn khám phụ khoa" và ngày cần hẹn.
68. Trang mới **"Theo dõi phụ khoa"**, hai tab Tầm soát và Tránh thai, ghi cuộc gọi; chỉ ở chi nhánh Sản phụ khoa.
69. Vòng, que, thuốc tiêm **chọn mặt hàng và lô từ kho**, cho gõ tay khi đặt nơi khác. Trừ kho và tính tiền vẫn theo phiếu xuất kho.
70. Các loại trong Quyết định 1359 **đi kèm phần mềm, không sửa được**; phòng khám thêm loại khác. Ngày hết hạn tự tính, bác sĩ sửa được.
71. Tiêm trễ quá mức cho phép thì **cảnh báo và phải ghi cách loại trừ thai**.
72. Điều dưỡng, hộ sinh ghi **mũi tiêm** và theo dõi sau thủ thuật; bác sĩ ghi phần còn lại và ký.
73. Bốn nhóm thủ thuật: đặt, tháo vòng và que; soi, sinh thiết, nạo ống cổ tử cung; điều trị cổ tử cung (đốt điện, laser, áp lạnh, áp nhiệt, LEEP); thủ thuật khác.
74. Thêm loại **"Thủ thuật"** vào dịch vụ kỹ thuật; chỉ định, giá, thu tiền, định mức vật tư dùng lại như cận lâm sàng.
75. Giấy cam kết **một mẫu chung**, sửa được câu chữ; chưa tích đã ký thì nhắc, không chặn. Ảnh bản ký lưu ở "Hình ảnh & Tài liệu".
76. Đang mang thai hoặc viêm âm đạo cấp thì **cảnh báo, làm tiếp phải ghi lý do**; riêng đặt vòng, cấy que khi đang mang thai thì chặn hẳn.

Chốt cho S8 (30/12/2026; mockup https://claude.ai/artifact/GPNT1zBgJvkebeeYrAWJU1, đã duyệt; dòng "Trong gói" suy từ lượt đã dùng, không ghi dòng hoá đơn 0 đồng, xem #369):

77. **Thu đủ một lần** thì gói mới dùng được. Muốn góp thì nạp dần vào ví tạm ứng rồi trừ ví.
78. Gói gồm **dịch vụ khám và cận lâm sàng** (xét nghiệm, siêu âm, thăm dò, thủ thuật), mỗi dòng có số lượt. Thuốc và vắc-xin bán riêng.
79. Mỗi lượt **gắn tuần thai chỉ để nhắc**; làm sớm hay muộn vẫn trừ lượt được.
80. **Trừ lượt lúc tiếp nhận hoặc chỉ định**, dòng hoá đơn 0 đồng có nhãn "Trong gói", không phải qua thu ngân. Huỷ trước khi làm thì trả lượt. Chuyển sang thu lẻ phải ghi lý do.
81. Mua khi thai đã lớn: người bán **bỏ các dòng đã qua, giá tính lại**. Dịch vụ đã trả tiền trước đó không tính vào gói.
82. Gói **gắn một hồ sơ thai kỳ**, dùng đến hết 6 tuần sau sinh, không chuyển sang lần mang thai sau.
83. Huỷ giữa chừng: **phần đã dùng tính theo giá trong gói** (đã giảm), hoàn phần còn lại, một cách tính cho mọi lý do.
84. Hoàn tiền dùng **quyền hoàn tiền sẵn có**, bắt buộc lý do; trả tiền mặt, chuyển khoản hoặc vào ví.
85. **Đổi gói và đổi từng lượt chưa dùng**: chênh lên thu thêm, chênh xuống giữ giá, luôn ghi lý do.
86. **Doanh thu ghi lúc thu tiền**, nhóm riêng "Gói thai sản".
87. Quyền riêng "Bán gói thai sản" cho lễ tân, bác sĩ, quản lý; trang "Gói thai sản" và lối mở nhanh từ hồ sơ thai kỳ. Tiền thu ở Thu ngân.
88. Kèm **một gói mẫu chưa bật, chưa có giá**, dựng theo lịch khám thai của Quyết định 1139.

Chốt cho S9 (31/12/2026; mockup https://claude.ai/artifact/69HVvC1w9vRj9aRwZwKfgx đã duyệt; chỗ khác mockup xem #370):

89. Lượt khám sau sinh **gắn vào hồ sơ thai kỳ đã sinh**: hồ sơ vẫn đóng, nhận thêm lượt đến hết 12 tuần sau sinh.
90. Người sinh nơi khác: **hỏi nhanh** ngày sinh, cách sinh, tuổi thai, số bé rồi tự tạo hồ sơ đã kết thúc và ghi vào tiền sử.
91. Phiếu có **đủ phần mẹ, phần bé ngắn** (bú, cân nặng, rốn, vàng da). Khám bé kỹ thì mở lượt Nhi.
92. Trầm cảm: **hai câu hỏi nhanh, dương tính mới làm EPDS**. Theo trích dẫn tìm được, bản quyền thang và mọi bản dịch thuộc Royal College of Psychiatrists, nên **cần xin phép trước khi phát hành** mười câu cho khách. Chủ dự án gửi bản Việt hoá ngày 31/12/2026 (bản do AI dịch, chưa có người chuyên môn đọc): trả lời từng câu hoặc nhập tổng điểm từ bản giấy; dưới 9 thấp, 9 đến 12 cần lưu ý, từ 13 nguy cơ cao, câu 10 có điểm thì báo khẩn. Chưa thấy điểm cắt kiểm định cho người Việt nên hai mốc sửa được ở cấu hình.
93. **Hai mốc nhắc**: tuần đầu và 6 tuần, trong danh mục Mốc khám thai, sửa được. Đã đối chiếu toàn văn Quyết định 4128/QĐ-BYT (2016) ngày 31/12/2026: khám ít nhất 1 lần trong tuần đầu và hẹn khám vào 6 tuần sau đẻ, khớp hai mốc (chi tiết và nguồn ở #370).
94. **Tab "Sau sinh"** ở trang Theo dõi thai kỳ, có ghi cuộc gọi; lễ tân chỉ thấy ngày cần hẹn. Sẩy, phá thai, thai lưu không vào danh sách.
95. Tránh thai **dùng khối của S7**, thêm cảnh báo khi mới sinh hoặc đang cho con bú; bác sĩ quyết.
96. Dấu hiệu nguy hiểm: **báo đỏ, phải ghi hướng xử trí mới ký được**.
97. Quyền như phiếu khám thai; **phần tâm lý là thông tin hạn chế**. Lễ tân không thấy phiếu.
98. In **một phiếu khám sau sinh kèm lời dặn**, kết quả vào bệnh án MS 15; không in điểm trầm cảm.
99. **Bốn báo cáo**: thai phụ (tháng dự sinh, nguy cơ cao, quá hẹn); chất lượng theo dõi (đủ mốc, kết quả sinh, khám lại sau sinh); phụ khoa (tầm soát quá hạn, thủ thuật, tránh thai); gói thai sản (bán, thu, dùng, còn phải phục vụ, hoàn).
100. Báo cáo là **một trang chia tab trong Trung tâm báo cáo**, chỉ hiện khi bật Sản phụ khoa. Bác sĩ không thấy tiền; danh sách có tên che phần nhạy cảm; xem gộp chi nhánh cần quyền báo cáo công ty.

**Sau S9 (chủ dự án chốt 31/12/2026; câu 101 xong ở #373, câu 102 xong ở #374; mockup duyệt 31/12/2026 https://claude.ai/artifact/5xtiGZx7FtxrTUzHxWxzZh):**

101. **Che mã bệnh nhạy cảm trong chẩn đoán** (câu 25) ở Hẹn tái khám và các danh sách khác; làm trước khi có phòng khám bật phần phá thai. Che HIV, bệnh lây qua đường tình dục, phá thai; người không có quyền thấy "Có thông tin hạn chế", chẩn đoán khác vẫn hiện. Che ở danh sách trên màn hình, Excel, báo cáo in và bệnh án in (theo quyền người in). Đơn thuốc, phiếu chỉ định và gói gửi cổng giữ đủ. Bệnh nền che cùng luật; quầy thuốc giữ đủ; người không có quyền lọc theo mã bị che thì không ra lượt đó. Mã mặc định cố định, phòng khám **bổ sung thêm được mã khác**, không bỏ được mã mặc định.
     - Danh mục "Mã bệnh hạn chế xem" ở Danh mục lâm sàng, theo mẫu "Loại tránh thai"; chung cả công ty; cần một bảng mới lưu mã phòng khám thêm.
     - Thêm mã nhóm (3 ký tự) thì che cả mã con. Áp dụng ngay cho lượt khám cũ.
     - Máy chủ che trước khi trả dữ liệu. Người không thấy mã bị che mà lưu bệnh nền, tiền sử gia đình hoặc chẩn đoán thì mã đó phải được giữ lại, không mất.
102. **Đưa phiếu thủ thuật vào bệnh án in**: tóm tắt trong bệnh án (ngày, tên, người làm, kết quả), nguyên phiếu ở trang kèm; chỉ lấy phiếu đã ký.

**Cách chọn mẫu in theo chuyên khoa (chủ dự án chốt 28/12/2026):**
- Một bảng "chuyên khoa → mã mẫu bệnh án" ở một chỗ, tra theo loại đã đóng dấu trên lượt khám (không theo loại hiện tại của chi nhánh). Người dùng không phải chọn mẫu lúc in.
- Cả Đa khoa, Nhi khoa, Sản phụ khoa đều ra **MS 15/BV-01**, vì Phụ lục XXVIII chỉ có bốn mẫu ngoại trú (15 chung, 16 Răng Hàm Mặt, 19 Y học cổ truyền, 29 Phục hồi chức năng). MS 04 Phụ khoa, MS 05 Sản khoa là mẫu nội trú, không dùng.
- Mã mẫu lưu cùng bệnh án lúc ký, in lại sau này vẫn ra đúng mẫu cũ.
- Khác nhau ở phần dữ liệu điền: III.2 "Bản thân" nhận PARA, kinh nguyệt, tiền sử phụ khoa; IV.2 "Các bộ phận" nhận kết quả khám phụ khoa, khám thai; IV.3 nhận siêu âm, xét nghiệm. Hình vẽ khám phụ khoa in ở trang kèm. Phần hạn chế xem không in cho người không có quyền.

**Còn mở:** ai là bác sĩ sản phụ khoa thẩm định mốc sàng lọc, ngưỡng cảnh báo và mẫu siêu âm trước khi giao khách.

## 8. Bốn câu hỏi chi nhánh

| Dữ liệu | Phạm vi |
|---|---|
| Tiền sử, hồ sơ thai kỳ, tầm soát, dụng cụ tránh thai, liên kết mẹ con | Chung công ty, đi theo người bệnh |
| Lần khám thai, phiếu khám phụ khoa, kết quả siêu âm, thủ thuật | Theo chi nhánh của lượt khám; mở đúng hồ sơ thì xem được liên chi nhánh |
| Gói thai sản đã bán, tiền | Theo chi nhánh bán; dùng được ở chi nhánh khác như gói tiêm |
| Danh mục mốc khám, mẫu siêu âm, quy tắc thuốc | Chung công ty |
| Sổ khám thai, báo cáo | Theo chi nhánh; xem gộp cần quyền báo cáo công ty |

Mỗi giai đoạn có test công ty khác, chi nhánh khác, từng vai trò; kiểm bằng Chrome qua địa chỉ IP trong mạng nội bộ. Công ty một chi nhánh thì giao diện không đổi.

## 9. Thứ tự đề xuất

1. Xong Đợt 2 kê đơn (thêm đường dùng, thời điểm dùng; S5 dựa vào phần này).
2. Bản đầu: S0 → S1 (kèm phiếu khám phụ khoa, che thông tin nhạy cảm) → S2 → S3 → S4.
3. S5 → S6 → S7 → S8 → S9. Khách bán gói thai sản nhiều thì đưa S8 lên sớm.
