# Changelog — NEXAMed

Định dạng dựa theo [Keep a Changelog](https://keepachangelog.com/). Ghi theo ngày, mới nhất ở trên.

## 02/01/2027 — Rà soát thông báo lỗi, thiếu quyền, không tìm thấy trang

- **Biểu mẫu không còn im lặng khi danh mục tải lỗi**: phiếu nhập, xuất, kiểm kê, điều chuyển kho, thêm bệnh nhân, tiếp nhận nay ghi rõ danh sách nào chưa tải được, có "Thử lại", giữ nguyên dữ liệu đang nhập (#376).
- **Máy chủ từ chối vì thiếu quyền** thì ghi đúng lý do, không còn ghi chung "Không tải được" kèm nút "Thử lại" vô ích.
- **Liên thông đơn thuốc** không còn trắng trang khi không đọc được trạng thái; **Thông tin phòng khám** không còn vừa báo lỗi vừa hiện khung đang tải.
- **Mở hồ sơ bệnh nhân không có hoặc đường dẫn sai** thì hiện cùng màn thông báo với các chứng từ khác.
- **Quản trị viên xem được trang Theo dõi phụ khoa** và ghi cuộc gọi; chỉ thấy ngày cần hẹn, không thấy kết quả hay biện pháp tránh thai.
- Bỏ câu "Chưa có..." hiện sai khi thật ra chưa tải được: bác sĩ ở Tiếp nhận, Dị nguyên, Khoa/Phòng, Chỉ số xét nghiệm.
- **Loại phòng khám "Đa khoa" đổi tên thành "Khám tổng quát"**, kèm câu nhắc đánh dấu thêm Nhi khoa, Sản phụ khoa nếu phòng khám có khám (#377). Phòng khám đang chạy giữ nguyên loại đã chọn.
- **Hai gói chức năng mới: Xét nghiệm, Hình ảnh & Thăm dò** (#378). Phòng khám đang chạy được bật sẵn cả hai khi nâng cấp. Không có gói thì ẩn menu của gói đó, bác sĩ vẫn in phiếu chỉ định ra ngoài, kết quả cũ vẫn xem và in được. Còn phiếu chưa xong thì không tắt được gói.
- Kịch bản kiểm mới `api-failure-sweep.cjs`, `access-state-sweep.cjs`; sửa năm kịch bản báo cáo, `error-states.cjs`, `error-sweep.cjs` chạy được qua IP LAN.
- Nâng cấp cần `pnpm db:deploy` (#378).

## 31/12/2026 (phần 4) — Che mã bệnh nhạy cảm, phiếu thủ thuật vào bệnh án in

- **Che HIV, bệnh lây qua đường tình dục, phá thai** trong chẩn đoán, bệnh nền và tiền sử gia đình (#373). Người không có quyền thấy "Có thông tin hạn chế"; bác sĩ từng khám người bệnh vẫn thấy đủ, người khác mở khẩn được. Đơn thuốc và phiếu chỉ định in vẫn ghi đủ.
- **Danh mục "Mã bệnh hạn chế xem"** ở Danh mục Chuyên môn: phòng khám thêm được mã của mình, mã mặc định không bỏ được. Áp dụng ngay cho lượt khám cũ.
- **Phiếu thủ thuật đã ký vào bệnh án in**: tóm tắt trong bệnh án, nguyên phiếu ở trang kèm (#374).
- **Sửa lỗi**: người không có quyền in đơn bấm "In đơn" thì nay có thông báo.
- **Sửa lỗi**: "BS kê đơn" trên màn hình và tên bác sĩ trên đơn thuốc, phiếu hướng dẫn, phiếu chỉ định in ra là người đã ký, không phải người đang xem (#375).
- Nâng cấp cần `pnpm db:deploy`.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/restricted-diagnosis-check.cjs`.

## 31/12/2026 (phần 3) — Sửa lỗi mất phiên đăng nhập

- **Không còn bị đẩy về màn đăng nhập** khi chuyển trang nhanh, mở nhiều tab, mất mạng hoặc máy chủ khởi động lại (#371). Mất kết nối lúc mở trang thì hiện thông báo và tự vào lại khi có mạng.
- **Một máy hết phiên không kéo theo máy khác**; đủ 5 phiên thì làm mới không còn đẩy mất phiên cũ nhất.
- **Danh mục Hình thức điều trị** nạp sẵn Nội trú, Ngoại trú cho công ty mới, theo tài liệu của cổng Đơn thuốc quốc gia (#372).
- **Đính chính đơn đã gửi lên cổng**: tờ đơn có thay đổi nhận mã mới và tự gửi, mã cũ ghi "Đã thay bằng đơn mới" (#372). Cần in lại đơn cho người bệnh.
- Không cần migration.

## 31/12/2026 (phần 2) — Gói Sản phụ khoa S9: khám sau sinh, báo cáo Sản phụ khoa

- **Phiếu khám sau sinh** cho mẹ và từng bé, đến hết 12 tuần; dấu hiệu nguy hiểm phải có hướng xử trí mới hoàn tất khám được; in phiếu kèm lời dặn, in giấy chuyển tuyến; vào bệnh án MS 15 (#370).
- **Sàng lọc trầm cảm sau sinh**: hai câu hỏi ở hộp sinh hiệu, thang EPDS làm trên máy hoặc nhập từ bản giấy. Có ý nghĩ tự hại thì hàng đợi của bác sĩ hiện "Cần gặp ngay". Người không có quyền chỉ thấy "Có thông tin hạn chế".
- **Sinh nơi khác**: hỏi nhanh rồi tạo hồ sơ đã sinh và ghi vào tiền sử.
- **Tab "Sau sinh"** ở Theo dõi thai kỳ: ai đến hẹn, ghi cuộc gọi, đặt lịch, in. Hai mốc nhắc sửa được ở danh mục Mốc khám thai.
- **Tránh thai** cảnh báo khi mới sinh hoặc đang cho con bú; tách viên uống kết hợp và viên chỉ có progestin.
- **Báo cáo "Sản phụ khoa"** bốn tab: Thai phụ, Chất lượng theo dõi, Phụ khoa, Gói thai sản; có Excel và In.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (hai quyền mới).
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/postpartum-check.cjs`.

## 31/12/2026 — Gói Sản phụ khoa S8: gói thai sản trả trước

- **Bán gói thai sản**: dịch vụ khám và cận lâm sàng có số lượt, tính lại giá khi mua muộn, giữ giá chờ thu, in báo giá và phiếu theo dõi (#369). Thu một lần ở Thu ngân, trừ ví được.
- **Trừ lượt tự động** lúc tiếp nhận hoặc chỉ định, dòng "Trong gói" không phải trả; huỷ trước khi làm thì trả lượt; chuyển thu lẻ phải ghi lý do.
- **Đổi gói, đổi lượt, huỷ và hoàn tiền** phần chưa dùng; danh sách "Cần hoàn tiền" khi thai kỳ kết thúc sớm.
- **Danh mục "Gói thai sản"** kèm một gói theo lịch khám thai của Bộ Y tế, chưa bật và chưa có giá. Mục "Gói thai sản" ở Cấu hình phòng khám.
- Doanh thu có nhóm riêng "Gói thai sản" ở Tổng quan, báo cáo và sổ quỹ.
- **Nhóm menu "Sản phụ khoa"** gồm Theo dõi thai kỳ, Theo dõi phụ khoa, Sổ khám thai, Gói thai sản, tách khỏi "Khám bệnh". Chi nhánh không bật Sản phụ khoa thì không thấy nhóm này.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (hai quyền mới, gói kèm sẵn).
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/maternity-pack-check.cjs`.

## 30/12/2026 (phần 3) — Gói Sản phụ khoa S7: tầm soát, tránh thai, thủ thuật

- **Tầm soát cổ tử cung**: phân loại kết quả HPV, tế bào, giải phẫu bệnh khi nhập kết quả; dòng thời gian ở màn khám và hồ sơ; gợi ý việc tiếp theo, ngày hẹn theo Quyết định 3792, bác sĩ xác nhận (#368).
- **Tránh thai**: vòng, que, thuốc tiêm kèm lô và hạn thay; mũi tiêm trễ phải ghi cách loại trừ thai. Danh mục "Loại tránh thai" ở Danh mục Chuyên môn.
- **Thủ thuật**: loại dịch vụ mới, năm mẫu phiếu, cảnh báo và chặn khi đang mang thai, theo dõi sau thủ thuật, ký và đính chính. Hai mẫu in mới: giấy cam kết, phiếu thủ thuật.
- **Trang "Theo dõi phụ khoa"**: ai đến hạn, ghi cuộc gọi, in danh sách; lễ tân chỉ thấy ngày cần hẹn.
- Sửa lỗi: **tờ in mở từ hộp ở màn khám bị lệch, mất đầu trang**, gồm cả ba tờ in phá thai của S6.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (sáu quyền mới).
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/gyn-care-check.cjs`.

## 30/12/2026 (phần 2) — Gói Sản phụ khoa S6: phá thai an toàn

- **Hồ sơ phá thai năm bước** ở màn khám, cho thuốc và hút chân không đến hết 12 tuần; chặn thực hiện khi thiếu tư vấn, cam kết, hoặc thiếu người giám hộ với người dưới 18 tuổi (#367).
- **Công tắc theo chi nhánh**, mặc định tắt. **Tên hiển thị kín** cho dịch vụ khám ở hàng đợi, thu ngân và giấy in.
- **Ba tờ in mới**: giấy cam kết tự nguyện, đơn cam kết của người giám hộ, hướng dẫn tự theo dõi tại nhà; sửa câu chữ ở Quản lý mẫu in.
- **Tab "Khám lại sau phá thai"** ở Theo dõi thai kỳ, chỉ người có quyền thấy.
- Tệp trong Hình ảnh & Tài liệu có cờ hạn chế xem.
- Sửa lỗi: bấm In ở hộp chọn khổ giấy không còn gửi luôn biểu mẫu đang mở.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (hai quyền mới).
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/abortion-record-check.cjs`.

## 30/12/2026 — Liều trẻ em theo hoạt chất

- **Kiểm liều cho trẻ dưới 16 tuổi theo hoạt chất**, dùng khi thuốc chưa có quy tắc liều riêng: cảnh báo, gợi ý liều, chặn ký theo công tắc sẵn có. Thuốc chưa kiểm được thì ghi rõ lý do (#366).
- **Danh mục "Liều trẻ em"** ở Danh mục Chuyên môn: thêm, sửa, xoá, Nhập và Xuất Excel; bộ mặc định phải được phòng khám duyệt mới áp dụng. Bản này giao với bộ mặc định trống, phòng khám tự thêm quy tắc.
- **Form thuốc** cho biết thuốc đang được kiểm theo quy tắc của hoạt chất nào.
- Kê "Khi cần" nay cũng có dòng xanh khi liều mỗi lần nằm trong khoảng.
- Nâng cấp cần `pnpm db:deploy`. Không có quyền mới.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/ingredient-dose-check.cjs`; `dose-control-check.cjs` sửa theo Thông tư 26 và câu chữ mới.

## 29/12/2026 (phần 4) — Danh mục chuyên môn nạp sẵn

- Công ty mới có sẵn 12 dịch vụ xét nghiệm (36 chỉ số), 4 dịch vụ hình ảnh và điện tim kèm mẫu kết quả, 5 mẫu lời dặn. Không có giá và khoảng tham chiếu (#365). Công ty đang chạy không đổi.

## 29/12/2026 (phần 3) — Gói Sản phụ khoa S5

- **Cảnh báo thuốc cho thai phụ và người cho con bú** ở tab Kê đơn, theo từng giai đoạn thai, kèm lý do, thuốc thay và nguồn; kiểm cả thuốc đang dùng, có thể chặn ký (#364).
- **Tự biết tuổi thai** từ hồ sơ thai kỳ; chưa có hồ sơ thì hỏi nhanh khi đơn có thuốc cần kiểm, lượt sau nhắc lại câu trả lời cũ.
- **Danh mục "Thuốc cho thai phụ"** ở Danh mục Chuyên môn: thêm, sửa, xoá, Nhập và Xuất Excel; bộ mặc định phải được phòng khám duyệt mới áp dụng. Bản này giao với bộ mặc định trống, phòng khám tự thêm quy tắc.
- Nâng cấp cần `pnpm db:deploy`. Không có quyền mới.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/pregnancy-drug-check.cjs`.

## 29/12/2026 (phần 2) — Gói Sản phụ khoa S4

- **Siêu âm có ô số**: thai sớm, độ mờ da gáy, hình thái, tăng trưởng thai, phụ khoa, nang noãn. Tự tính tuổi thai, cân nặng ước tính, bách phân vị; câu mô tả và kết luận tự điền theo số (#363).
- **Biểu đồ tăng trưởng thai** trên đường chuẩn WHO, in được, in kèm phiếu kết quả cùng tối đa 4 ảnh.
- **Chặn ghi giới tính thai**: chữ trong kết quả bị tô đỏ và không duyệt được; ảnh, tệp (gồm NIPT từ đối tác) phải được người duyệt xác nhận.
- **Màn khám** có khối "Siêu âm thai" và nút mở thẳng màn nhập; phiếu khám thai lấy tim thai, ngôi thai, số đo từ siêu âm đã duyệt. Tóm tắt thai kỳ có bảng các lần siêu âm.
- **Danh mục Mẫu kết quả** đổi sang dạng bảng, có hộp sửa riêng, tìm không dấu.
- Màn Nhập kết quả: lời báo lỗi nằm ngay trên hàng nút nên không bị khuất; mẫu tải lỗi thì báo ra. In nhanh phiếu kết quả bị lỗi thì báo ra, trước đây im lặng.
- Nâng cấp cần `pnpm db:deploy`. Không có quyền mới.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/ultrasound-check.cjs`, `ultrasound-encounter-check.cjs`.

## 29/12/2026 — Gói Sản phụ khoa S3

- **Phiếu khám thai** ở màn khám: điều dưỡng ghi trước ở Sinh hiệu, bác sĩ ghi phần còn lại, chỉ số bất thường hiện đỏ, xem diễn biến và biểu đồ tăng cân, bề cao tử cung (#362).
- **Mốc khám thai**: tự nhận khi có kết quả, đánh dấu "Làm nơi khác" hoặc "Người bệnh từ chối", nút Thêm chỉ định, gợi ý ngày hẹn. Sửa mốc ở Danh mục Chuyên môn.
- **Trang "Theo dõi thai kỳ"**: lỡ hẹn, sắp tới mốc, sắp sinh, ghi cuộc gọi.
- **Sổ khám thai** 29 cột theo mẫu A3/CSYT, in A3 ngang và xuất Excel.
- **Giấy in**: phiếu khám thai kèm dấu hiệu nguy hiểm theo quý, tóm tắt thai kỳ, phiếu đếm cử động thai.
- **Che kết quả HIV, giang mai** ở tab Kết quả CLS, phiếu in, tệp kết quả và sổ. Phòng khám cần khai chỉ số ở ô "Dùng cho sổ khám thai" thì mới che.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (năm quyền mới).
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/antenatal-check.cjs`, `antenatal-register-check.cjs`.
- Sửa test chập chờn `controlled-drug-return-http.spec.ts`: test lùi giờ nhận 1 giây nên đỏ khi chạy đúng đầu phút. Phần mềm không đổi.

## 28/12/2026 (phần 5) — Gói Sản phụ khoa S2

- **Hồ sơ thai kỳ** có ngày dự sinh, tuổi thai, số thai, mức nguy cơ, kết quả thai kỳ. Siêu âm lệch nhiều so với kinh cuối thì phần mềm gợi ý đổi ngày dự sinh (#361).
- **Tuổi thai** hiện ở hàng đợi, Tiếp nhận, màn khám, hồ sơ bệnh nhân, phiếu chỉ định và đơn thuốc. Quá 42 tuần thì thay bằng lời nhắc cập nhật kết quả.
- **Kết thúc thai kỳ** tự ghi vào Tiền sử sản phụ khoa, xem trước PARA mới. Mở lại thì gỡ dòng đã ghi.
- **Tạo hồ sơ bé** ngay sau khi ghi kết quả sinh, hoặc làm sau; đa thai tạo từng bé.
- Nâng cấp cần `pnpm db:deploy`. Không có quyền mới.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/pregnancy-check.cjs`; `care-episode-check.cjs` sửa theo giao diện mới.

## 28/12/2026 (phần 4) — Gói Sản phụ khoa S1

- **Tiền sử sản phụ khoa** ở màn khám và hồ sơ bệnh nhân: kinh nguyệt, tránh thai, phẫu thuật, bệnh phụ khoa, từng lần mang thai, PARA tự tính.
- **Phiếu khám phụ khoa** có hình vẽ đánh dấu vị trí, ký cùng bệnh án, đính chính được, in vào bệnh án kèm trang hình vẽ.
- **Che thông tin hạn chế** (phá thai, bệnh lây qua đường tình dục, HIV) trên màn hình và bản in theo quyền người xem (#360).
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (năm quyền mới; quyền "Xem thông tin hạn chế" không cấp sẵn cho ai).
- Sửa khung báo lỗi dùng chung: nút "Thử lại" bị xuống dòng khi khung hẹp.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/obgyn-records-check.cjs`.

## 28/12/2026 (phần 3) — Gói Sản phụ khoa S0

- **Loại phòng khám "Sản phụ khoa"**, và một chi nhánh bật được nhiều loại. Trình cài đặt và màn tạo công ty có thêm lựa chọn này.
- **Ô "Chuyên khoa" ở Tiếp nhận**, chỉ hiện khi chi nhánh bật từ hai loại, điền sẵn theo tuổi và giới. Vòng đầu và bước cân nặng 10 g theo chuyên khoa của lượt.
- **Hồ sơ thai kỳ**: mở, đóng, mở lại, gắn và gỡ lượt khám ở màn khám và tab "Hồ sơ bệnh án". Tab này có thêm cách xếp "Theo hồ sơ".
- Mã mẫu bệnh án lưu cùng lượt khám lúc hoàn tất.
- Ô "Chẩn đoán bệnh (ICD-10)" ở màn khám trình bày lại cho cùng kiểu với các ô khác, bỏ khung xanh và dải vàng.
- Nâng cấp cần `pnpm db:deploy` và `pnpm db:seed` (hai quyền mới `care_episode.*`).
- Sửa lỗi có sẵn: xem "Thuốc đang dùng", "Tiền sử sinh" và "Mã hồ sơ tiêm chủng quốc gia" không được ghi vào nhật ký xem hồ sơ, vì ba controller thiếu bộ ghi nhật ký. Thêm `audit-view-coverage.spec.ts` chặn quên về sau.

## 28/12/2026 (phần 2) — Tìm phiếu xuất gốc khi nhập hàng trả lại

- **Hộp "Tìm phiếu xuất gốc"** ở phiếu nhập hoàn trả: tìm bằng tên thuốc, số lô, khoa, người bệnh hoặc mã phiếu, thấy ngay số còn trả được; chọn xong điền sẵn thuốc, lô, hạn dùng, giá vốn. Thay ô chọn cũ chỉ có 100 phiếu gần nhất.
- Thuốc “N”, “H”, tiền chất nhập hoàn trả thì bắt buộc chọn phiếu đã cấp cho khoa phòng hoặc dịch vụ (#358). Thuốc thường vẫn để trống được.
- Sửa lỗi có sẵn: huỷ phiếu xuất đã có hàng trả lại làm tồn cộng hai lần, nay bị chặn (cả phiếu tiêu hao dịch vụ).

## 28/12/2026 — Thuốc “N”, “H” người bệnh nộp lại, Đợt 3 lát 6

- **Sổ "Thuốc nhận lại"** (Quản lý kho): tìm đơn đã cấp, ghi người nộp, số lượng, tình trạng thuốc rồi in biên bản 2 bản theo Phụ lục VI. Không nhận quá số đã cấp. Thuốc nhận lại để riêng chờ huỷ, không cộng vào tồn kho. Sổ có tìm, lọc, Excel và in.
- Quyền mới: bác sĩ, điều dưỡng, quản trị xem sổ và nhận lại; chỉ quản trị ghi đã huỷ. Nâng cấp cần `pnpm db:seed` như mọi lần thêm quyền.
- Thuốc đã nộp lại thì không huỷ được phiếu xuất tương ứng, và thuốc “N”, “H”, tiền chất đã cấp không nhập lại kho được nữa (hoàn tiền ở Thu ngân, phiếu nhập hoàn trả gắn phiếu xuất bán lẻ). Tiền vẫn hoàn bình thường.
- Sửa hai lỗi có sẵn: in danh sách xong in tiếp chứng từ khác thì hai bản chồng lên nhau; ô tìm kiếm đặt sát mép trái bị khuất dưới menu.

## 27/12/2026 (phần 4) — Sửa lỗi phát thuốc và phiếu hướng dẫn

- **Đính chính đơn sau khi đã phát không còn phát lại thuốc.** Số đã phát trước đây cộng theo dòng của đơn hiện hành, mà đính chính tạo dòng mới nên về 0. Nay phần đã phát theo các bản đơn cũ của cùng lượt khám được dồn sang dòng cùng thuốc (`carryOverDispensed` ở `packages/core`), dùng chung cho hộp phát thuốc, hàng đợi và bước chặn phát vượt. Huỷ phiếu cũ thì phát lại được.
- **Lô đã hết hạn không phát được cho người bệnh**: không gợi ý, máy chủ chặn khi lưu (`STOCK_ISSUE_BATCH_EXPIRED`); hộp phát thuốc ghi riêng số tồn đã hết hạn. Lô dùng được đến hết ngày hạn dùng. Xuất huỷ và trả nhà cung cấp không đổi.
- **Kho mặc định khi phát thuốc là kho chính**, trước đây là kho đứng đầu theo tên. Kho đã ngừng hoạt động không còn trong danh sách và máy chủ từ chối phát từ kho đó.
- Phiếu hướng dẫn dùng thuốc khổ A5 có từ 4 thuốc thì chữ thu còn 92% để vừa một tờ; từ Đợt 2 tên thuốc dài hơn làm tràn sang tờ hai.
- Hạn dùng trong test phát thuốc đẩy sang năm 2096 trở đi: mốc 01/01/2027 sẽ làm test hỏng theo lịch.

## 27/12/2026 (phần 3) — Đơn thuốc “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 5

- Hộp "Phát thuốc" của đơn “N” có bảng các đợt; mỗi phiếu xuất đúng một đợt, đủ số lượng đã chia, phát lần lượt. Bắt buộc họ tên và số CCCD hoặc hộ chiếu của người nhận.
- Đợt 2, 3 phát ngoài ngày được lĩnh thì phải ghi lý do. Hai quầy cùng phát một đợt thì chỉ một phiếu được lập.
- Đơn có cả thuốc “N” và thuốc khác thì chọn từng phần để phát; thuốc “N” không phát lẫn được với thuốc khác hay như hàng mua ngoài đơn.
- Đính chính đơn sau khi đã phát đợt 1 thì đợt 1 vẫn là đã phát, đợt sau theo liều mới.
- Phiếu xuất và bản in có đợt, người nhận, lý do; hàng đợi phát thuốc nêu đợt sắp phát và ngày lĩnh. Số giấy tờ lưu mã hoá, không vào nhật ký, mỗi lần mở phiếu có ghi nhật ký xem.
- Sửa `medication-guide-check.cjs`: dữ liệu thử thiếu thời điểm dùng nên không ký được đơn từ Đợt 2.

## 27/12/2026 (phần 2) — Đơn thuốc “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 4

- Cấu hình hệ thống › Loại đơn thuốc có công tắc "Được kê đơn “N”" (mặc định tắt) và danh sách người được kê. Chỉ thêm được người đang hoạt động có quyền ký đơn; có hiệu lực ngay sau khi lưu, có ghi nhật ký.
- In danh sách chữ ký mẫu của người kê đơn thuốc gây nghiện.
- Cùng trang có bảng số liên khi in và bảng phân loại thuốc vào đơn; một nút "Lưu cấu hình" cho cả trang.
- Script kiểm giao diện không khoá được tài khoản bác sĩ thử: gọi `/users?pageSize=200` trong khi API nhận `limit`, nên chỉ thấy 20 người đầu. Đã sửa 12 script, tìm theo tên bằng `q`.

## 27/12/2026 — Đơn thuốc “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 3

- Màn kê đơn có bảng đợt điều trị của đơn “N” (từ ngày, đến ngày, số lượng, ngày được lĩnh) và nút đặt lại ngày bắt đầu.
- Lập cam kết sử dụng thuốc gây nghiện ngay trong màn kê đơn: điền sẵn từ hồ sơ, đổi được sang người đại diện, in 2 bản, đính kèm bản đã ký (có trong Hình ảnh & Tài liệu). Dùng được cả khi đính chính đơn đã ký.
- Đơn “N”, “H” in đủ 3 liên có tên nơi giữ; đơn “N” in các đợt và câu dặn ngày lĩnh thuốc. Trước khi ký có câu báo đơn sẽ tách thành mấy tờ.
- Thiếu điều kiện của đơn “N” thì khung "Chưa ký được" nêu tên thuốc và có nút xử lý; chọn “Dài ngày” cho bệnh không phải ung thư có nút đổi sang “Cấp tính”.
- Test `openapi-coverage.spec.ts` và một bước CI chặn việc thêm đường dẫn API mà quên khai trong OpenAPI; khai bù cam kết đơn “N” và đổi mã công ty.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/narcotic-prescription-check.cjs` (30 mục).

## 26/12/2026 (phần 7) — Đơn thuốc “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 2

- Đơn có thuốc gây nghiện chỉ ký được khi công ty đã bật kê đơn “N”, người ký có trong danh sách và người bệnh đã ký cam kết. Màn lập cam kết và màn cấu hình ở lát 3, 4.
- Đơn “N”, “H” in thành tờ riêng cả ở phòng khám chưa bật mã đơn chuẩn; mã tờ là mã đơn nội bộ thêm đuôi `-N`, `-H`, không gửi cổng liên thông.
- Đơn “N” có danh sách đợt điều trị kèm ngày được lĩnh, chốt lúc ký. Đính chính giữ nguyên mã, đợt và cam kết.
- Số giấy tờ của người cam kết lưu mã hoá, không vào nhật ký; mỗi lần xem có ghi nhật ký.
- Migration `20261229100000_prescription_internal_documents`, chỉ thêm cột và nới ràng buộc.

## 26/12/2026 (phần 6) — Đơn thuốc “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 1

- Đơn “N” dài ngày chỉ ký được khi có chẩn đoán ung thư (C00 đến C97); bệnh khác tối đa 7 ngày.
- Nền dữ liệu cho phần còn lại của Đợt 3, chưa có giao diện: người được kê đơn “N”, cam kết của người bệnh, phát thuốc theo đợt, thuốc nhận lại. Migration `20261228100000_prescription_tt26_narcotic`, chỉ thêm. Công ty từng ký đơn có thuốc gây nghiện được tự bật và đưa người đã ký vào danh sách.
- Sửa lỗi: xoay khoá mã hoá (`db:rotate-encryption-key`) bỏ sót tài khoản liên thông tiêm chủng và số định danh bố, mẹ, nên xoay xong không đọc lại được. Nay đã gồm đủ, có test.

## 26/12/2026 (phần 5) — Kê đơn theo Thông tư 26/2025, Đợt 2

- Dòng thuốc có thêm đường dùng (lấy sẵn từ danh mục thuốc) và thời điểm dùng; thiếu thì khoá nút Ký. Bỏ ô "Hướng dẫn dùng" và "Gợi ý thời điểm" cũ, còn ô "Hướng dẫn thêm".
- Đơn có số thứ tự, kéo hoặc dùng phím mũi tên để đổi; thuốc độc tự lên đầu và có nhãn "Độc". Đơn mẫu lưu cả đường dùng, thời điểm dùng, thứ tự.
- Đơn in theo Phụ lục I, II, III: tên hoạt chất kèm tên thương mại, tuổi theo tháng và người đưa trẻ với trẻ dưới 72 tháng, số ngày hai chữ số, câu thời hạn mua thuốc.
- Quản lý mẫu in đơn thuốc chia ba khối; mục Thông tư bắt buộc hiện nhãn "Bắt buộc" và không tắt được.
- Nhãn thuốc và phiếu hướng dẫn in tên thương mại trước, có đường dùng. Bệnh án và gói liên thông dùng tên mới.
- Lưu đơn nháp thất bại nay có câu báo ngay trong đơn; trước đây im lặng.
- Dẫn chiếu Thông tư 52/2017 đổi sang Thông tư 26/2025. Migration `20261227100000_prescription_tt26_content`, chỉ thêm cột.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/prescription-compliance-check.cjs` (48 mục).

## 26/12/2026 (phần 4) — Kê đơn theo Thông tư 26/2025, Đợt 1

- Ký đơn và sửa đơn kiểm đủ: nơi cư trú; trẻ dưới 72 tháng có cân nặng và người đưa trẻ; số ngày dùng tối đa. Thiếu thì khoá nút Ký, liệt kê hết một lần, mỗi mục có nút tới chỗ sửa.
- Tối đa 30 ngày; bệnh thuộc Phụ lục VII tới 90 ngày khi bác sĩ xác nhận bệnh ổn định. Đơn N cấp tính 7 ngày, đơn H cấp tính 10 ngày, dài ngày 30 ngày.
- Thuốc "Khi cần" có ô số ngày dùng tối đa, in trên đơn, nhãn, phiếu hướng dẫn và bệnh án.
- Danh mục Chuyên môn thêm "Bệnh được kê trên 30 ngày" (252 dòng, chỉ xem). Chưa khai số giấy phép hành nghề thì chỉ nhắc.
- Bỏ các dòng giải thích thừa còn sót từ mockup ở màn kê đơn, hồ sơ bệnh nhân, sổ chỉ định, tra kết quả và liên thông.
- Kiểm trên Chrome qua IP LAN: `scripts/ui-audit/prescription-compliance-check.cjs`.

## 26/12/2026 (phần 3) — Đơn thuốc in ghi rõ liều mỗi lần, bỏ cột Hướng dẫn

- Mọi đơn (thường, N, H) và mọi khổ giấy: cột Liều dùng ghi kèm đơn vị ("Sáng 1 viên, Tối 1 viên"), câu hướng dẫn nằm một dòng ngang dưới tên thuốc. Giấy K80 in liều dùng ở dòng riêng.
- Đơn thuốc trong PDF bệnh án và bảng đơn đã ký trên màn hình theo cùng cách trình bày.
- Nhãn dán bì thuốc cũng ghi liều kèm đơn vị: "Sáng 1 viên, Tối 1 viên, 5 ngày. Uống sau ăn".
- Không đổi: phiếu hướng dẫn dùng thuốc, dữ liệu gửi cổng liên thông.

## 26/12/2026 (phần 2) — Phát hành `0.11.0`, rà kê đơn theo Thông tư 26/2025

- Tag `v0.11.0` (`e777c3b8`, bản dựng 600), gồm mọi thay đổi sau `0.10.3`, 3 migration chỉ thêm bảng và cột. Đã dựng gói giao khách, chưa cài thử.
- Rà phần kê đơn với nguyên văn Thông tư 26/2025: chưa đủ, có kế hoạch 4 đợt ở `docs/product/prescription-tt26-plan.md` (#356). Chưa viết mã.

## 26/12/2026 — Ngày mặc định sai trước 7 giờ sáng

- "Khai nợ đầu kỳ" của nhà cung cấp điền sẵn ngày hôm qua khi mở trước 7 giờ sáng, vì lấy ngày theo UTC. Nay lấy ngày của máy trạm như hộp Thanh toán công nợ.
- Test hoàn tiền mũi tiêm đỏ ở lượt CI đêm (6 giờ 39 sáng giờ Việt Nam) cùng nguyên nhân; chức năng không sai. Test hỏi "hôm nay" phải cộng 7 giờ trước khi cắt ngày.

## 25/12/2026 (phần 8) — Rà bảng phân quyền: phạm vi "Cá nhân" áp đủ

- Thu ngân không còn gọi được tổng kết ca của thu ngân khác; bác sĩ chỉ thấy ngày chưa đóng ca của mình.
- Vai trò tuỳ biến chọn "Cá nhân" nay có tác dụng thật ở danh sách và Excel phiếu thu chi, "Xuất toàn bộ bệnh án", hàng chờ liên thông đơn thuốc. Sổ quỹ từ chối phạm vi này kèm lý do (#355).
- Bảng "Vai trò & Phân quyền" chỉ hiện các mức có tác dụng thật với từng quyền; bỏ quyền "Sửa ghi chú SOAP" không nơi nào dùng.
- Phạm vi "Cá nhân" áp cho tiếp nhận trực tiếp; "Khoa/phòng" áp cho duyệt kết quả xét nghiệm của đối tác.

## 25/12/2026 (phần 7) — "Xuất toàn bộ bệnh án" theo mẫu của Bộ Y tế, quét lại quyền

- "Xuất toàn bộ bệnh án" bỏ bố cục tự đặt: mỗi lượt khám đã hoàn tất ra một bộ đúng mẫu MS 15/BV-01 như khi in từng lượt, xếp cũ đến mới, kèm phiếu kết quả và đơn thuốc theo Quản lý mẫu in. Thêm ô chọn khoảng ngày; không có lượt nào thì báo rõ, không ra tệp trống (#354).
- Quản lý mẫu in, bản mẫu Bệnh án: bỏ ô "Tiêu đề chứng từ" vì không còn bản in nào dùng.
- Quét quyền đủ mọi màn với 7 vai trò mặc định và 70 vai trò tuỳ biến, tìm chỗ vào được màn nhưng bị từ chối dữ liệu. Bổ sung gợi ý quyền đi kèm còn thiếu cho Lịch hẹn, Hàng đợi tiêm, Yêu cầu cấp hàng và Đơn đặt hàng.

## 25/12/2026 (phần 6) — Chốt ca tách "Hoàn tiền khách" và "Chi khác"

- Bước tổng kết, màn vừa chốt xong và phiếu bàn giao ca tách dòng "Hoàn tiền mặt" thành "Hoàn tiền khách" (khám, thuốc, tiêm chủng) và "Chi khác" (trả nhà cung cấp, chi tại quầy, tất toán ví). Trước đây trả nợ nhà cung cấp hiện thành hoàn tiền, lệch với báo cáo ngày. Tiền dự kiến trong két và cách tính không đổi; ca đã chốt in lại cũng hiện đúng hai dòng.
- Nhãn "Tổng doanh thu ca" đổi thành "Thu ròng trong ca" vì số này là thu trừ chi, gồm cả nạp ví, thu khác và chi khác. Số không đổi.

## 25/12/2026 (phần 5) — Liên thông tiêm chủng quốc gia (N9) và nhóm menu "Liên thông"

- Khung kết nối Hệ thống tiêm chủng quốc gia: khai tài khoản theo chi nhánh, mũi đã ký tự vào hàng gửi, có màn theo dõi và gửi lại (#353). Mới thử với máy chủ giả; bước gửi khoá tới khi kiểm tra kết nối thành công.
- Hồ sơ bệnh nhân có khối thông tin bổ sung để gửi đi; hộp Ghi mũi tiêm nhắc số mục còn thiếu nhưng không chặn tiêm. Danh mục Vắc-xin thêm "Tên vắc-xin gửi đi" và "Kháng nguyên".
- Menu có nhóm "Liên thông" gồm Đơn thuốc và Tiêm chủng; mục "Đơn thuốc liên thông" rời khỏi Quản trị.
- Kiểm bằng `scripts/ui-audit/vaccination-interop-check.cjs` (qua IP LAN, máy chủ quốc gia giả).

## 25/12/2026 (phần 4) — Báo cáo Mùa bệnh và Tỷ lệ quay lại (N7)

- Báo cáo Chuyên môn có tab "Mùa bệnh": lượt khám theo tháng và nhóm bệnh ICD-10, so cùng kỳ năm trước. Báo cáo Bệnh nhân có tab "Tỷ lệ quay lại" trong 30, 90, 180 hoặc 365 ngày, tách theo hẹn và tự quay lại (#352).
- Cả hai lọc được theo nhóm tuổi, có Excel và In. Chi nhánh Nhi mở sẵn "Dưới 16 tuổi". Bộ chọn kỳ của hai tab này có thêm "Năm trước" và "12 tháng gần nhất".
- Kiểm bằng `scripts/ui-audit/season-return-check.cjs`; sửa hai kịch bản `clinical-report-check.cjs`, `patient-report-check.cjs` đã lỗi thời từ khi bộ chọn kỳ vào hộp Bộ lọc.

## 25/12/2026 (phần 3) — Phiếu hướng dẫn dùng thuốc (N8)

- In phiếu chữ lớn cho người nhà từ đơn đã ký: mỗi thuốc một khung bốn buổi, thuốc chỉ dùng khi cần nằm riêng, kèm lời dặn và ngày khám lại. Khổ A5 hoặc A4 (#351).
- Có nút "In hướng dẫn" ở màn khám sau khi ký đơn và ở màn phát thuốc xong. Công tắc "Phiếu hướng dẫn dùng thuốc" ở Cấu hình hệ thống, mặc định bật.
- Quản lý mẫu in có thêm bản mẫu này: chọn mục in, tự soạn "Dấu hiệu cần đi khám ngay".
- Kiểm bằng `scripts/ui-audit/medication-guide-check.cjs` (in ở cả hai nơi, A5 và A4, qua IP LAN).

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

## Các phần cũ (lưu trữ)

File này chỉ giữ thay đổi MỚI NHẤT (từ 16/12/2026). Phần cũ ở `docs/archive/` — **chỉ mở khi cần tra một mục cụ thể**:

- `docs/archive/CHANGELOG-2026-12-08-den-12-15.md` — 08/12 → 15/12/2026
- `docs/archive/CHANGELOG-2026-11-23-den-12-04.md` — 23/11 → 04/12/2026
- `docs/archive/CHANGELOG-2026-11-12-den-11-18.md` — 12/11 (phần 3) → 18/11/2026
- `docs/archive/CHANGELOG-2026-11-03-den-11-12.md` — 03/11 → 12/11/2026
- `docs/archive/CHANGELOG-2026-10-28-den-10-31.md` — 28/10 → 31/10/2026
- `docs/archive/CHANGELOG-2026-10-13-den-10-27.md` — 13/10 → 27/10/2026
- `docs/archive/CHANGELOG-2026-10-01-den-10-09.md` — 01/10 → 09/10/2026
- `docs/archive/CHANGELOG-2026-09.md` — tháng 09/2026
- `docs/archive/CHANGELOG-2026-08.md` — tháng 08/2026 (từ 07/08)

**Quy ước**: ghi thay đổi mới vào ĐẦU file này (mới nhất ở trên). Khi file này vượt ~120 KB thì chuyển các ngày cũ nhất sang `docs/archive/CHANGELOG-<kỳ>.md` mới và thêm liên kết ở đây (xem `CLAUDE.md`, mục "Quy ước tài liệu dài").
