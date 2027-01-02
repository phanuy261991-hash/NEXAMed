# Sơ đồ chức năng NEXAMed

Phần mềm hiện làm được gì, nằm ở đâu, cần bật gì mới dùng được. Cập nhật lần cuối: 31/12/2026, theo bản `0.11.0`.

File này chỉ ghi chức năng **đã chạy được**. Việc đang làm xem `docs/TASK.md`, lý do của từng quyết định xem `docs/DECISIONS.md`. Cách bổ sung khi có tính năng mới ở [mục 7](#7-cách-cập-nhật-file-này).

## 1. Toàn cảnh

```mermaid
flowchart LR
  LH["Lịch hẹn"] --> TN["Tiếp nhận"] --> KB["Khám bệnh"]
  KB <--> CL["Cận lâm sàng"]
  KB --> KD["Kê đơn"]
  KB --> TC["Tiêm chủng"]
  CL --> TH["Thu ngân"]
  KD --> TH
  KB --> TH
  TC --> TH
  BN["Hồ sơ bệnh nhân"] --- TN
  LV["Lịch làm việc"] --- LH
  TH --> SQ["Sổ quỹ, thu chi, ví"]
  TH --> KH["Kho thuốc và vật tư"]
  NC["Nhà cung cấp, công nợ"] --> KH
  GI["Bảng giá và gói"] --- TH
  SQ --> BC["Tổng quan và báo cáo"]
  KH --> BC
```

Danh mục, phân quyền và cấu hình áp dụng cho mọi nhóm trên.

| Mã | Nhóm chức năng | Số chức năng | Ai dùng chính |
|---|---|---|---|
| TQ | [Tổng quan](#tq-tổng-quan) | 4 | Mọi vai trò |
| LH | [Lịch hẹn và tái khám](#lh-lịch-hẹn-và-tái-khám) | 8 | Lễ tân |
| TN | [Tiếp nhận và hàng đợi](#tn-tiếp-nhận-và-hàng-đợi) | 10 | Lễ tân, điều dưỡng |
| BN | [Hồ sơ bệnh nhân](#bn-hồ-sơ-bệnh-nhân) | 12 | Lễ tân, bác sĩ |
| KB | [Khám bệnh](#kb-khám-bệnh) | 28 | Bác sĩ |
| KD | [Kê đơn thuốc](#kd-kê-đơn-thuốc) | 16 | Bác sĩ |
| CL | [Cận lâm sàng](#cl-cận-lâm-sàng) | 10 | Bác sĩ, kỹ thuật viên |
| TC | [Tiêm chủng](#tc-tiêm-chủng) | 11 | Bác sĩ, điều dưỡng |
| TH | [Thu ngân](#th-thu-ngân) | 10 | Thu ngân |
| SQ | [Sổ quỹ, thu chi, ví](#sq-sổ-quỹ-thu-chi-ví) | 6 | Thu ngân, quản lý |
| KH | [Kho thuốc và vật tư](#kh-kho-thuốc-và-vật-tư) | 14 | Thủ kho |
| NC | [Nhà cung cấp và công nợ](#nc-nhà-cung-cấp-và-công-nợ) | 5 | Kế toán, thủ kho |
| LV | [Lịch làm việc](#lv-lịch-làm-việc) | 6 | Nhân viên, quản lý |
| GI | [Bảng giá và gói dịch vụ](#gi-bảng-giá-và-gói-dịch-vụ) | 4 | Quản lý |
| BC | [Báo cáo](#bc-báo-cáo) | 10 | Quản lý |
| DM | [Danh mục](#dm-danh-mục) | 6 | Quản trị |
| QT | [Quản trị và an toàn dữ liệu](#qt-quản-trị-và-an-toàn-dữ-liệu) | 13 | Quản trị |
| HT | [Triển khai và nhiều công ty](#ht-triển-khai-và-nhiều-công-ty) | 4 | Kỹ thuật, nhà vận hành |
| | **Tổng** | **177** | |

Một "chức năng" ở đây là một việc người dùng làm trọn được, không phải một màn hình hay một nút.

## 2. Đường đi của một bệnh nhân

```mermaid
flowchart LR
  A["Đặt lịch hẹn"] --> B["Tiếp nhận"]
  A2["Đến trực tiếp"] --> B
  B --> C["Đo sinh hiệu, vào hàng đợi"]
  C --> D["Bác sĩ khám, chẩn đoán"]
  D --> E{"Cần thêm?"}
  E -->|"Xét nghiệm, chụp"| F["Lấy mẫu, làm, duyệt kết quả"] --> D
  E -->|"Tiêm vắc-xin"| G["Ký chỉ định, tiêm, theo dõi"]
  E -->|"Thuốc"| H["Kê đơn, ký đơn"]
  D --> K["Hoàn tất khám, hẹn tái khám"]
  H --> I["Thu ngân"]
  F --> I
  G --> I
  I --> L["Phát thuốc, trừ kho"]
  K --> M["Nhắc hẹn"] --> A
```

Lúc nào thu tiền (trước hay sau khi làm cận lâm sàng, phát thuốc) tuỳ cấu hình của phòng khám, xem [mục 4](#4-công-tắc-bật-tắt).

Trạng thái lượt khám chỉ đi một chiều:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> SCHEDULED
  SCHEDULED: Đã đặt lịch
  CHECKED_IN: Đã tiếp nhận
  IN_CONSULTATION: Đang khám
  COMPLETED: Hoàn tất
  CANCELLED: Đã huỷ
  NO_SHOW: Không đến
  SCHEDULED --> CHECKED_IN
  CHECKED_IN --> IN_CONSULTATION
  IN_CONSULTATION --> COMPLETED
  SCHEDULED --> CANCELLED
  SCHEDULED --> NO_SHOW
  CHECKED_IN --> CANCELLED
  IN_CONSULTATION --> CANCELLED
```

Riêng nút "Trả về hàng chờ" ở màn khám đưa người bệnh về lại hàng đợi khi bác sĩ mở nhầm.

## 3. Chi tiết từng nhóm

Cột **Điều kiện**: để trống là luôn có. "Công tắc" là mục bật tắt ở Cấu hình hệ thống ([mục 4](#4-công-tắc-bật-tắt)). "Gói Tiêm chủng" và "Chi nhánh Nhi" xem [mục 5](#5-gói-bổ-sung-và-loại-phòng-khám). Ngoài các điều kiện này, mỗi người chỉ thấy chức năng mà vai trò của họ được cấp quyền.

### TQ. Tổng quan

Menu: Tổng quan (`/`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| TQ-01 | Tổng quan chủ phòng khám | Doanh thu, lượt khám hôm nay, 7 ngày, tháng này, so với kỳ trước | |
| TQ-02 | Tổng quan lễ tân | Lịch hẹn hôm nay, khách đang chờ, khám mới và tái khám, bác sĩ nghỉ còn vướng lịch | |
| TQ-03 | Tổng quan bác sĩ | Bệnh nhân đang chờ tôi, kết quả mới chưa xem, hẹn tái khám của tôi | |
| TQ-04 | Tổng quan thu ngân | Phiếu chờ thu, tiền trong két, tiền thu theo giờ và phương thức. Ẩn số tiền mặt khi ca chưa chốt nếu bật khai trước | |

### LH. Lịch hẹn và tái khám

Menu: Tiếp nhận và Đặt lịch › Lịch hẹn (`/appointments`), Hẹn tái khám (`/follow-ups`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| LH-01 | Đặt lịch hẹn | Nhân viên đặt theo bác sĩ và khung giờ, ghi nguồn đặt và loại lịch hẹn | |
| LH-02 | Xem lịch dạng lưới và danh sách | Theo ngày, theo bác sĩ, biết bác sĩ nào có ca hoặc nghỉ | |
| LH-03 | Dời, sửa, huỷ, đánh dấu không đến | Huỷ phải có lý do | |
| LH-04 | Tự đánh dấu không đến | Quá giờ hẹn một khoảng thời gian thì hệ thống tự chuyển | Công tắc |
| LH-05 | Chặn đặt ngoài ca bác sĩ | Chỉ đặt được trong ca bác sĩ đã đăng ký | Công tắc |
| LH-06 | Chỉ xem chi tiết lịch mình tạo | Lịch của người khác hiện khung giờ nhưng che thông tin | Công tắc |
| LH-07 | Danh sách hẹn tái khám | Lọc sắp đến, quá hạn, xuất Excel | Công tắc |
| LH-08 | Ghi nhận lần nhắc hẹn | Nhân viên gọi rồi ghi kết quả từng lần. Phần mềm chưa tự gửi tin nhắn | Công tắc |

### TN. Tiếp nhận và hàng đợi

Menu: Tiếp nhận và Đặt lịch › Tiếp nhận bệnh nhân (`/reception/new`), Bệnh nhân trong ngày (`/reception`); Khám bệnh › Hàng đợi khám (`/reception/doctor-queue`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| TN-01 | Tiếp nhận từ lịch hẹn | Chuyển lịch hẹn thành lượt khám | |
| TN-02 | Tiếp nhận khách đến trực tiếp | Tìm hồ sơ cũ hoặc tạo mới, chọn dịch vụ khám, bác sĩ, phòng | |
| TN-03 | Cảnh báo trùng hồ sơ | So theo số điện thoại, CCCD, họ tên và ngày sinh | |
| TN-04 | Ưu tiên khám | Chọn lý do ưu tiên. Gợi ý ưu tiên trẻ dưới 2 tháng | Phần gợi ý: công tắc |
| TN-05 | Ghi sinh hiệu | Mạch, huyết áp, nhiệt độ, cân nặng, chiều cao... Vòng đầu cho trẻ dưới 6 tuổi | Vòng đầu: chi nhánh Nhi |
| TN-06 | Bệnh nhân trong ngày | Danh sách, trạng thái, tìm và lọc, xuất Excel | |
| TN-07 | Hàng đợi khám | Bác sĩ thấy ai đang chờ, chờ bao lâu, cảnh báo chờ lâu | |
| TN-08 | Đổi bác sĩ | Chuyển lượt khám đang chờ sang bác sĩ khác | |
| TN-09 | Trạng thái bác sĩ | Đang nhận bệnh, tạm nghỉ, đóng ca. Nhắc đóng ca của ngày trước | |
| TN-10 | Chọn chuyên khoa của lượt khám | Điền sẵn theo tuổi và giới, lễ tân đổi được | Chi nhánh bật từ hai loại phòng khám |

### BN. Hồ sơ bệnh nhân

Menu: Hồ sơ Bệnh nhân › Danh sách bệnh nhân (`/patients`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| BN-01 | Tạo, sửa, tìm hồ sơ | Tìm theo tên không dấu, số điện thoại, mã bệnh nhân | |
| BN-02 | Nhập bệnh nhân từ Excel | Xem trước, báo dòng lỗi rồi mới ghi | |
| BN-03 | Gộp hồ sơ trùng | Chuyển lượt khám, ví, gói tiêm về một hồ sơ | |
| BN-04 | Tiền sử và dị ứng | Bệnh nền, tiền sử gia đình, dị nguyên. Hiện cảnh báo ở màn khám | |
| BN-05 | Thẻ BHYT | Lưu thẻ, chụp thẻ, in số thẻ trên giấy tờ. Không tính chi trả | Công tắc |
| BN-06 | Lịch sử khám | Xem lại từng lần khám, kể cả ở chi nhánh khác | |
| BN-07 | Kết quả cận lâm sàng | Xem mọi kết quả và biểu đồ diễn biến chỉ số | |
| BN-08 | Diễn biến sinh hiệu | Bảng và biểu đồ qua các lần khám, in được | |
| BN-09 | Hồ sơ bệnh án | Xem và in, xuất PDF đúng mẫu bệnh án ngoại trú MS 15/BV-01 của Bộ Y tế, từng lượt hoặc toàn bộ lượt khám theo khoảng ngày; bệnh nhi tự có tiền sử sinh và mũi đã tiêm | |
| BN-10 | Hình ảnh và tài liệu | Lưu phim, ảnh, giấy tờ, hợp đồng theo thư mục, gom sẵn ảnh từ cận lâm sàng | Công tắc |
| BN-11 | Tiền sử sinh | Tuần thai, cân nặng lúc sinh, cách sinh | Chi nhánh Nhi |
| BN-12 | Biểu đồ tăng trưởng WHO | Cân nặng, chiều cao, vòng đầu theo tuổi, có Z-score, in được | Chi nhánh Nhi |

Tab Ví tạm ứng xem SQ-05, tab Tiêm chủng xem TC-05 và TC-08.

### KB. Khám bệnh

Mở từ Hàng đợi khám (`/encounters/:id`). Menu Sản phụ khoa, chỉ có ở chi nhánh bật loại này: Theo dõi thai kỳ (`/pregnancy-follow-ups`), Theo dõi phụ khoa (`/gyn-follow-ups`), Sổ khám thai (`/antenatal-register`), Gói thai sản (`/maternity-packs`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| KB-01 | Khám và ghi bệnh án | Lý do khám, bệnh sử, khám các cơ quan, có gợi ý câu mẫu | |
| KB-02 | Chẩn đoán ICD-10 | Chọn mã trong danh mục Bộ Y tế, chẩn đoán chính và kèm theo | |
| KB-03 | Gợi ý mã ICD-10 | Gợi ý từ chữ bác sĩ gõ, bác sĩ bấm chọn từng mã | Công tắc |
| KB-04 | Xem nhanh lần khám trước | Tiền sử, đơn cũ, kết quả cũ, diễn biến chỉ số ngay tại màn khám | |
| KB-05 | Điều trị và hẹn tái khám | Hướng điều trị, lời dặn có mẫu sẵn, ngày hẹn | |
| KB-06 | Ghi vật tư đã dùng | Gợi ý theo định mức dịch vụ, trừ kho | |
| KB-07 | Ảnh trong lượt khám | Đính ảnh lâm sàng, xem ảnh các lần trước | Công tắc |
| KB-08 | Thuốc bệnh nhân đang dùng | Ghi cả thuốc mua ngoài, dùng để xét tương tác | |
| KB-09 | Hoàn tất và ký | Sau khi ký thì không sửa đè được | |
| KB-10 | Đính chính sau khi ký | Tạo bản mới có lý do, giữ nguyên bản gốc | |
| KB-11 | Mở khẩn hồ sơ không thuộc quyền | Phải ghi lý do, có thời hạn, lưu vào nhật ký | |
| KB-12 | Hồ sơ thai kỳ | Mở, kết thúc, mở lại; gom các lượt khám của một thai kỳ. Tính ngày dự sinh và tuổi thai theo kinh cuối, siêu âm, IUI, chuyển phôi; gợi ý đổi khi siêu âm lệch nhiều; đa thai; mức nguy cơ. Kết quả tự ghi vào tiền sử. Tuổi thai hiện ở hàng đợi, màn khám, phiếu chỉ định, đơn thuốc | Mở hồ sơ: chi nhánh Sản phụ khoa |
| KB-13 | Tiền sử sản phụ khoa | Kinh nguyệt, tránh thai, phẫu thuật, từng lần mang thai, PARA tự tính; che phá thai, bệnh lây qua đường tình dục, HIV với người không có quyền, cả trên bản in | Ghi: chi nhánh Sản phụ khoa |
| KB-14 | Phiếu khám phụ khoa | Ghi kết quả khám, đánh dấu vị trí trên hình vẽ, ký cùng bệnh án, đính chính, in kèm bệnh án | Lượt Sản phụ khoa, người bệnh nữ |
| KB-15 | Tạo hồ sơ bé sau sinh | Tạo hồ sơ bệnh nhân cho từng bé từ kết quả sinh, điền sẵn ngày sinh, cân nặng, mẹ là người giám hộ | Hồ sơ thai kỳ đã sinh; chi nhánh có Nhi khoa thì ghi luôn Tiền sử sinh |
| KB-16 | Phiếu khám thai | Điều dưỡng ghi trước cân nặng, huyết áp, protein niệu; bác sĩ ghi tim thai, ngôi thai, kết luận, dặn dò. Chỉ số bất thường hiện đỏ. Xem diễn biến các lần khám. In phiếu khám thai kèm dấu hiệu nguy hiểm, tóm tắt thai kỳ, phiếu đếm cử động thai | Lượt gắn hồ sơ thai kỳ |
| KB-17 | Mốc khám thai | Nhắc mốc sàng lọc đang tới, đã qua; tự nhận khi có kết quả; đánh dấu làm nơi khác hoặc từ chối; thêm chỉ định, gợi ý ngày hẹn | Hồ sơ thai kỳ đang mở; danh mục "Mốc khám thai" |
| KB-18 | Theo dõi thai kỳ | Danh sách đang mang thai, lỡ hẹn, sắp tới mốc, sắp sinh; ghi cuộc gọi. Lễ tân chỉ thấy tuổi thai và việc cần hẹn | Chi nhánh Sản phụ khoa |
| KB-19 | Sổ khám thai | 29 cột theo mẫu A3/CSYT, in A3, xuất Excel; che HIV, giang mai, phá thai với người không có quyền | Chi nhánh Sản phụ khoa |
| KB-20 | Siêu âm sản phụ khoa | Sáu mẫu có ô số: thai sớm, độ mờ da gáy, hình thái, tăng trưởng thai, phụ khoa, nang noãn. Tự tính tuổi thai, cân nặng ước tính, bách phân vị; câu mô tả, kết luận tự điền; gợi ý đổi ngày dự sinh ở thai sớm. Nhập ở màn Kết quả cận lâm sàng, mở nhanh được từ màn khám | Dịch vụ đã gắn mẫu ở DM-04 |
| KB-21 | Biểu đồ tăng trưởng thai | Cân nặng ước tính, chu vi đầu, chu vi bụng, lưỡng đỉnh, xương đùi trên đường chuẩn WHO tuần 14 đến 40; đa thai vẽ từng thai; in riêng hoặc kèm phiếu siêu âm | Hồ sơ thai kỳ có siêu âm |
| KB-22 | Chặn ghi giới tính thai | Chữ chỉ giới tính trong kết quả bị tô đỏ, không duyệt được; ảnh và tệp phải được người duyệt xác nhận. Phần mềm không đọc chữ trong ảnh | Tự áp cho kết quả về thai |
| KB-23 | Phá thai an toàn | Hồ sơ năm bước cho thuốc và hút chân không đến hết 12 tuần; chặn khi thiếu tư vấn, cam kết, người giám hộ với người dưới 18 tuổi. In giấy cam kết, đơn của người giám hộ, hướng dẫn về nhà. Kết quả tự ghi vào tiền sử. Danh sách khám lại, ghi cuộc gọi. Chỉ người được xem thông tin hạn chế mới thấy; dịch vụ có tên kín ở quầy và giấy in | Công tắc theo chi nhánh, mặc định tắt |
| KB-24 | Tầm soát cổ tử cung | Kết quả HPV, tế bào, VIA, soi, giải phẫu bệnh trên một dòng thời gian; ghi được kết quả nơi khác. Gợi ý việc tiếp theo và ngày hẹn, bác sĩ xác nhận hoặc sửa | Chi nhánh Sản phụ khoa; dịch vụ xét nghiệm đã khai loại tầm soát ở DM-04 |
| KB-25 | Tránh thai | Vòng, que cấy, thuốc tiêm: loại, lô, ngày hết hạn tự tính; thuốc uống. Cảnh báo khi mới sinh hoặc đang cho con bú. Tiêm trễ quá mức phải ghi cách loại trừ thai. Trừ kho vẫn theo phiếu xuất kho | Chi nhánh Sản phụ khoa |
| KB-26 | Thủ thuật | Phiếu đặt và tháo vòng, que; soi, sinh thiết; điều trị cổ tử cung; thủ thuật khác. Cảnh báo khi viêm cấp, chặn đặt vòng và cấy que khi đang mang thai. Theo dõi sau thủ thuật, ký, đính chính, in giấy cam kết và phiếu. Phiếu đã ký vào bệnh án in | Dịch vụ loại Thủ thuật ở DM-04 |
| KB-27 | Theo dõi phụ khoa | Người đến hạn tầm soát, thay vòng, que, tiêm mũi tiếp; ghi cuộc gọi, in danh sách. Lễ tân và quản trị viên chỉ thấy ngày cần hẹn | Chi nhánh Sản phụ khoa |
| KB-28 | Che mã bệnh nhạy cảm | HIV, bệnh lây qua đường tình dục, phá thai và mã phòng khám thêm: người không có quyền thấy "Có thông tin hạn chế" ở màn khám, hồ sơ, danh sách, Sổ khám, bệnh án in. Đơn thuốc và phiếu chỉ định in ghi đủ. Không che được chữ bác sĩ tự gõ | Quyền xem thông tin hạn chế; danh mục ở DM-03 |
| KB-28 | Gói thai sản trả trước | Bán gói khám và cận lâm sàng có số lượt theo tuần thai, thu một lần; tự trừ lượt khi tiếp nhận hoặc chỉ định; đổi gói, đổi lượt, huỷ và hoàn phần chưa dùng; in báo giá, phiếu theo dõi, xuất danh sách. Mỗi thai kỳ một gói. Có sẵn một gói mẫu chưa bật, chưa có giá | Chi nhánh Sản phụ khoa |
| KB-29 | Khám sau sinh | Phiếu cho mẹ và từng bé đến hết 12 tuần, gắn vào hồ sơ thai kỳ đã sinh hoặc tạo nhanh khi sinh nơi khác. Dấu hiệu nguy hiểm phải ghi hướng xử trí. In phiếu, giấy chuyển tuyến; đính chính có lý do | Chi nhánh Sản phụ khoa |
| KB-30 | Sàng lọc trầm cảm sau sinh | Hai câu hỏi nhanh, thang EPDS trên máy hoặc nhập từ bản giấy; hai mốc điểm sửa được ở Cấu hình. Có ý nghĩ tự hại thì hàng đợi của bác sĩ hiện "Cần gặp ngay". Che với người không có quyền | Chi nhánh Sản phụ khoa |
| KB-31 | Theo dõi sau sinh | Tab "Sau sinh" ở Theo dõi thai kỳ: ai đến hẹn hoặc quá hạn, ghi cuộc gọi, đặt lịch, in. Lễ tân chỉ thấy ngày cần hẹn | Chi nhánh Sản phụ khoa |

### KD. Kê đơn thuốc

Trong màn khám, mục Kê đơn thuốc

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| KD-01 | Kê đơn theo buổi | Liều sáng, trưa, chiều, tối, tự tính số lượng; chọn đường dùng, thời điểm dùng; đổi thứ tự thuốc | |
| KD-02 | Kê thuốc ngoài danh mục | Gõ tên tự do | Công tắc |
| KD-03 | Đơn mẫu và chép đơn cũ | Dùng đơn thuốc mẫu (`/admin/prescription-templates`) hoặc đơn lần trước | |
| KD-04 | Cảnh báo tồn kho | Báo thiếu hàng, có thể chặn kê vượt tồn | Phần chặn: công tắc |
| KD-05 | Cảnh báo dị ứng, trùng hoạt chất | Gồm cả nhóm dị ứng chéo | |
| KD-06 | Cảnh báo tương tác thuốc | Tính cả thuốc đang dùng, có thể chặn ký | Công tắc |
| KD-15 | Cảnh báo thuốc cho thai phụ, người cho con bú | Theo giai đoạn thai lấy từ hồ sơ thai kỳ hoặc hỏi nhanh bác sĩ; tính cả thuốc đang dùng, có thể chặn ký. Chỉ báo thuốc đã có quy tắc ở DM-03; bộ quy tắc mặc định chưa có dữ liệu | Công tắc |
| KD-07 | Kiểm soát liều | Theo cân nặng, tuổi, liều tối đa, có thể chặn ký | Công tắc |
| KD-16 | Kiểm liều trẻ em theo hoạt chất | Trẻ dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng; thuốc phối hợp cần quy tắc cho đúng bộ hoạt chất. Chỉ kiểm hoạt chất đã có quy tắc ở DM-03; bộ quy tắc mặc định chưa có dữ liệu | Chung công tắc KD-07 |
| KD-08 | Ký, in, sửa đơn đã ký | In mã vạch, sửa đơn phải tạo bản mới | |
| KD-09 | Mã đơn chuẩn Bộ Y tế | Tự tách đơn thường, gây nghiện, hướng thần, Đông y; chưa bật mã chuẩn thì vẫn tách riêng tờ gây nghiện, hướng thần | Cần khai mã cơ sở |
| KD-10 | Liên thông đơn thuốc | Gửi đơn lên cổng, gửi lại khi lỗi. Đính chính đơn đã gửi thì tờ có thay đổi nhận mã mới và tự gửi. Theo dõi ở menu Liên thông › Đơn thuốc (`/prescription-interop/submissions`). Mới thử với cổng giả lập, chưa thử cổng thật | Cần khai tài khoản liên thông |
| KD-11 | Phiếu hướng dẫn dùng thuốc | In phiếu chữ lớn cho người nhà: từng thuốc uống buổi nào, bao nhiêu, mấy ngày, thuốc nào chỉ dùng khi cần. In ở màn khám sau khi ký đơn hoặc ở quầy sau khi phát thuốc | Công tắc |
| KD-12 | Kiểm đơn theo Thông tư 26/2025 | Khoá ký khi thiếu nơi cư trú, cân nặng hoặc người đưa trẻ dưới 72 tháng, số ngày dùng, đường dùng, thời điểm dùng; khi vượt số ngày cho phép. Bổ sung ngay trong màn kê đơn | |
| KD-13 | Đơn in đúng mẫu Bộ Y tế | Đơn thường, đơn N, đơn H theo Phụ lục I, II, III Thông tư 26/2025: tên hoạt chất kèm tên thương mại, thuốc độc xếp đầu, câu thời hạn mua thuốc. Đơn N, H in 3 liên | |
| KD-14 | Đơn thuốc gây nghiện (đơn N) | Chia đợt điều trị tối đa 10 ngày kèm ngày được lĩnh, đặt lại ngày bắt đầu; lập cam kết của người bệnh hoặc người đại diện, in 2 bản, đính kèm bản đã ký; thiếu điều kiện thì khoá ký. Quầy thuốc phát từng đợt, ghi họ tên và số giấy tờ người nhận, lý do khi phát ngoài ngày. Khai người được kê và in danh sách chữ ký mẫu ở Cấu hình hệ thống › Loại đơn thuốc | Công tắc |

### CL. Cận lâm sàng

Menu: Cận lâm sàng › Xét nghiệm (`/paraclinical/lab`), CĐHA & Thăm dò CN (`/paraclinical/imaging`), Phiếu chỉ định (`/paraclinical/orders`), Tra cứu kết quả (`/paraclinical/results`), Gửi mẫu đối tác (`/paraclinical/partner`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| CL-01 | Chỉ định làm tại phòng khám | Chọn dịch vụ lẻ hoặc theo gói, tự lên tiền. Dịch vụ thuộc gói chưa mua tự vào nhóm ra ngoài | Theo gói của từng loại dịch vụ |
| CL-02 | Chỉ định làm bên ngoài | In phiếu, không tính tiền | |
| CL-03 | Lấy mẫu và in tem | Chia ống theo loại mẫu, in tem mã vạch, quét ống, lấy lại mẫu hỏng | Gói Xét nghiệm |
| CL-04 | Nhập kết quả xét nghiệm | Tự đánh dấu cao thấp theo tuổi và giới | Gói Xét nghiệm |
| CL-05 | Nhập kết quả chẩn đoán hình ảnh, thăm dò | Mẫu mô tả sẵn, đính ảnh, in. Siêu âm sản phụ khoa có ô số riêng, xem KB-20 | Gói Hình ảnh & Thăm dò |
| CL-06 | Tệp DICOM | Đính tệp gốc và xem ngay trên trình duyệt | Gói Hình ảnh & Thăm dò, công tắc |
| CL-07 | Duyệt và đính chính kết quả | Bác sĩ thấy ngay kết quả đã duyệt | Gói của loại dịch vụ |
| CL-08 | Gửi mẫu cho đối tác | Lập đợt gửi, nhận tệp kết quả, duyệt, trả lại mẫu. Kết quả về thai (NIPT) phải xác nhận tệp không ghi giới tính mới duyệt được | Gói Xét nghiệm, công tắc |
| CL-09 | Tra cứu phiếu chỉ định | Theo ngày, bệnh nhân, trạng thái | |
| CL-10 | Tra cứu kết quả | Xem và in lại. Kết quả HIV, giang mai che với người không có quyền ở hồ sơ, màn khám và bản in | Che: khai ở Chỉ số xét nghiệm |

### TC. Tiêm chủng

Menu: Tiêm chủng › Hàng đợi tiêm (`/vaccination/queue`), Bán gói tiêm (`/vaccination/packs`), Theo dõi sau tiêm (`/vaccination/watch`), Kế hoạch vắc-xin (`/vaccination/plan`). Cả nhóm cần **Gói Tiêm chủng**.

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| TC-01 | Danh mục vắc-xin và lịch mũi | Nạp sẵn 16 vắc-xin trẻ em theo Bộ Y tế, sửa được | |
| TC-02 | Tư vấn và bán gói tiêm | Ghép mũi theo tuổi, in báo giá, giữ hàng | |
| TC-03 | Đổi ngày, đổi sản phẩm trong gói | Tự tính tiền thu thêm | |
| TC-04 | Tự đặt lịch hẹn cho các mũi | Tạo lịch hẹn thật theo ngày dự kiến | Công tắc |
| TC-05 | Gói tiêm đã mua | Theo dõi mũi đã tiêm và còn lại ở hồ sơ bệnh nhân | |
| TC-06 | Chỉ định tiêm | Bác sĩ chọn mũi lẻ hoặc mũi trong gói, ký tách khỏi hoàn tất khám | |
| TC-07 | Hàng đợi và ghi mũi tiêm | Chọn lô, trừ kho, ghi lý do nếu không tiêm được | |
| TC-08 | Sổ tiêm chủng | Mũi đã tiêm, mũi tiêm nơi khác, mũi kế tiếp, in sổ | |
| TC-09 | Theo dõi sau tiêm | Đếm giờ theo dõi, ghi phản ứng, in phiếu xác nhận | |
| TC-10 | Kế hoạch vắc-xin | Tính nhu cầu, trừ liều sắp hết hạn, đặt hàng, lập bảng dự toán | |
| TC-11 | Liên thông tiêm chủng quốc gia | Tự gửi mũi đã ký lên hệ thống quốc gia, nhắc thông tin còn thiếu, gửi lại khi lỗi. Theo dõi ở menu Liên thông › Tiêm chủng (`/vaccination-interop/submissions`). Mới thử với máy chủ giả lập, chưa thử hệ thống thật | Công tắc, cần tài khoản do Sở Y tế cấp |

### TH. Thu ngân

Menu: Thu ngân › Danh sách cần thu (`/billing`), Phiếu chốt ca (`/billing/cashier-shifts`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| TH-01 | Thu tiền | Tiền mặt có lưới mệnh giá, chuyển khoản và hình thức khác, có phím tắt | |
| TH-02 | Thu gộp nhiều phiếu | Khám, cận lâm sàng, thuốc của một khách trong một lần, in phiếu tổng hợp | |
| TH-03 | Trả bằng ví | Trừ ví, nạp thêm tại chỗ | Trả một phần ví, một phần tiền: công tắc |
| TH-04 | Giảm giá | Theo phần trăm hoặc số tiền | |
| TH-05 | Hoàn tiền | Toàn bộ hoặc từng dòng, phải có lý do; thuốc “N”, “H” không nhập lại kho | |
| TH-06 | Khách không làm dịch vụ | Bỏ dịch vụ chưa làm, tính lại hoặc hoàn tiền | |
| TH-07 | Cho nợ, thanh toán sau | Khám trước, thu sau | Công tắc |
| TH-08 | Mở ca, chốt ca, bàn giao | Đếm theo mệnh giá, đối chiếu lệch, để lại vốn ca sau. Có chế độ khai trước mới hiện số | Công tắc |
| TH-09 | Nhiều thu ngân cùng lúc | Mỗi người một ca, một két riêng | Công tắc |
| TH-10 | Quản lý phiếu chốt ca | Duyệt, xử lý chênh lệch, đồng bộ lại số, in | |

### SQ. Sổ quỹ, thu chi, ví

Menu: Sổ quỹ & Thu chi › Phiếu thu / Phiếu chi (`/cash-book/vouchers`), Sổ quỹ (`/cash-book/ledger`), Báo cáo dòng tiền (`/cash-book/report`), Ví tạm ứng (`/cash-book/wallets`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| SQ-01 | Lập phiếu thu, phiếu chi | Các khoản ngoài khám bệnh, in phiếu | Duyệt phiếu chi: công tắc |
| SQ-02 | Chuyển tiền giữa các quỹ | Quỹ tiền mặt, ngân hàng, két thu ngân | |
| SQ-03 | Sổ quỹ | Từng chứng từ và số dư luỹ kế | |
| SQ-04 | Báo cáo dòng tiền | Thu, chi, tồn quỹ theo kỳ | |
| SQ-05 | Ví tạm ứng | Nạp trước, tự trừ khi khám, tất toán, mở lại ví | |
| SQ-06 | Tổng hợp ví toàn phòng khám | Ai còn bao nhiêu, xuất Excel | |

### KH. Kho thuốc và vật tư

Menu: Quản lý kho › Thuốc & Vật tư (`/admin/catalog-pharmacy`), Tồn kho (`/inventory/balances`), Phiếu nhập kho (`/inventory/receipts`), Phát thuốc (`/inventory/dispense`), Phiếu xuất kho (`/inventory/issues`), Thuốc nhận lại (`/inventory/controlled-returns`), Kiểm kê (`/inventory/counts`), Điều chuyển kho (`/inventory/transfers`), Yêu cầu cấp hàng (`/inventory/requests`), Đơn đặt hàng NCC (`/inventory/purchase-orders`), Báo cáo Nhập-Xuất-Tồn (`/inventory/reports/stock-ledger`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| KH-01 | Danh mục thuốc, vật tư, vắc-xin | Nhiều đơn vị quy đổi, hoạt chất, giá bán, nhập và xuất Excel | |
| KH-02 | Nhập kho | Theo lô và hạn dùng, chiết khấu, có duyệt; hàng trả lại tìm phiếu xuất gốc theo thuốc, lô, khoa, người bệnh | Thuốc gây nghiện, hướng thần, tiền chất trả lại phải có phiếu gốc |
| KH-03 | Tồn kho và hạn dùng | Tồn theo lô, cảnh báo cận hạn | |
| KH-04 | Phát thuốc theo đơn | Mặc định lấy ở kho chính, gợi ý lô gần hết hạn trước, chặn lô đã hết hạn, phát nhiều lần; đính chính đơn vẫn nhớ phần đã phát | Công tắc "Có kho thuốc" |
| KH-05 | In nhãn thuốc | Nhãn dán túi thuốc có cách dùng | |
| KH-06 | Xuất kho khác | Dùng nội bộ, trả nhà cung cấp, xuất huỷ | |
| KH-07 | Kiểm kê | Đối chiếu thực tế, tự sinh phiếu bù chênh lệch | |
| KH-08 | Điều chuyển kho | Gửi, kiểm nhận, xử lý hao hụt, kể cả giữa chi nhánh | |
| KH-09 | Yêu cầu cấp hàng | Kho dưới xin kho trên, gợi ý hàng sắp hết | Công tắc |
| KH-10 | Đơn đặt hàng nhà cung cấp | Lập, duyệt, nhận hàng nhiều lần | |
| KH-11 | Thẻ kho | Lịch sử từng lần nhập xuất của một mặt hàng | |
| KH-12 | Báo cáo nhập xuất tồn | Đầu kỳ, nhập, xuất, cuối kỳ, hao hụt điều chuyển (`/inventory/reports/transfer-shrinkage`) | |
| KH-13 | Định mức vật tư theo dịch vụ | Khai một lần, tự gợi ý khi khám | |
| KH-14 | Thuốc nhận lại | Nhận lại thuốc gây nghiện, hướng thần, tiền chất người bệnh không dùng hết; in biên bản 2 bản, để riêng chờ huỷ, không vào tồn kho; ghi đã huỷ | |

### NC. Nhà cung cấp và công nợ

Menu: Quản lý nhà cung cấp › Nhà cung cấp (`/suppliers`), Công nợ nhà cung cấp (`/suppliers/debts`), Phiếu thanh toán NCC (`/suppliers/payments`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| NC-01 | Hồ sơ nhà cung cấp | Thông tin, phiếu nhập, phiếu trả hàng | |
| NC-02 | Theo dõi công nợ | Tự ghi từ phiếu nhập và trả hàng, khai nợ đầu kỳ | |
| NC-03 | Thanh toán và thu hoàn | Trả ngay lúc nhập hoặc trả sau, nhận tiền hoàn | |
| NC-04 | Điều chỉnh và chốt kỳ | Phiếu điều chỉnh có duyệt, đối chiếu và khoá kỳ | |
| NC-05 | Đối tác xét nghiệm | Bảng giá gửi mẫu, bảng kê mẫu đã gửi, công nợ đối tác | Công tắc |

### LV. Lịch làm việc

Menu: Lịch làm việc › Lịch làm việc của tôi (`/work-schedule/mine`), Lịch làm việc nhân viên (`/work-schedule/staff`)

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| LV-01 | Tự đăng ký ca | Đăng ký cả tháng rồi gửi duyệt | Công tắc |
| LV-02 | Xếp ca cho nhân viên | Theo nhân viên hoặc theo ca, chép tuần, nhập và xuất Excel | |
| LV-03 | Duyệt đăng ký ca tháng | Duyệt hoặc trả lại | |
| LV-04 | Xin nghỉ | Có duyệt, báo lịch hẹn bị ảnh hưởng | |
| LV-05 | Đổi ca với đồng nghiệp | Gửi đề nghị, người kia đồng ý | |
| LV-06 | Khoá bảng ca và số ngày nghỉ tối thiểu | Khoá tháng cũ, kiểm mỗi tuần nghỉ đủ ngày | Cấu hình |

### GI. Bảng giá và gói dịch vụ

Menu: Bảng giá (`/admin/price-lists`); gói dịch vụ ở Danh mục Cận lâm sàng

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| GI-01 | Giá gốc | Giá từng dịch vụ, thuốc, vật tư. Dịch vụ khám có nhiều loại giá, dịch vụ khám và kỹ thuật hẹn được ngày đổi giá | |
| GI-02 | Bảng giá có thời hạn | Khuyến mại theo ngày, giảm phần trăm hoặc giá mới, có độ ưu tiên | |
| GI-03 | Nhập và xuất bảng giá Excel | Xem trước rồi mới ghi | |
| GI-04 | Gói dịch vụ | Ghép dịch vụ khám và kỹ thuật, giá cố định hoặc chiết khấu | |

### BC. Báo cáo

Menu: Báo cáo › Trung tâm báo cáo (`/reports`). Mọi báo cáo đều xuất Excel và in được. Báo cáo gộp nhiều chi nhánh cần quyền xem toàn công ty.

| Mã | Nhóm báo cáo | Gồm | Điều kiện |
|---|---|---|---|
| BC-01 | Báo cáo ngày (`/reports/daily`) | Lượt khám, tiền thu theo phương thức, phiếu chưa thu, các ca | |
| BC-02 | Doanh thu (`/reports/revenue`) | Theo kỳ; theo nhóm và dịch vụ; theo phương thức; phiếu chưa thu; theo thu ngân và chốt ca | |
| BC-03 | Bác sĩ (`/reports/doctors`) | Hiệu suất; cơ cấu kê đơn và chỉ định; giờ làm việc. Xem được số của mọi bác sĩ nên mặc định chỉ quản lý có quyền | |
| BC-04 | Bệnh nhân (`/reports/patients`) | Mới và cũ; tuổi, giới, địa bàn; không quay lại; tỷ lệ quay lại trong 30 đến 365 ngày, tách theo hẹn và tự quay lại | |
| BC-05 | Chuyên môn (`/reports/clinical`) | Cơ cấu chẩn đoán ICD-10; mùa bệnh theo tháng, so cùng kỳ năm trước; cận lâm sàng | |
| BC-06 | Tiêm chủng (`/reports/vaccination`) | Mũi đã tiêm; sổ tiêm chi tiết; không tiêm và phản ứng; gói và mũi đến hạn | Gói Tiêm chủng |
| BC-07 | Thuốc và vật tư (`/reports/pharmacy`, `/reports/service-consumption`) | Đã phát; lãi gộp; thuốc kiểm soát đặc biệt; chi phí vật tư theo dịch vụ, khách, vật tư, chi nhánh | |
| BC-08 | Toàn hệ thống (`/reports/system`) | So sánh chi nhánh; xếp hạng; tổng hợp tháng; khám chéo chi nhánh | Quyền toàn công ty |
| BC-09 | Khám bệnh và vận hành (`/reports/operations`) | Sổ khám bệnh; giờ cao điểm; thời gian chờ; huỷ và không đến; tái khám; nguồn đặt lịch | |
| BC-10 | Chất lượng và tuân thủ (`/reports/quality`) | Lượt khám chưa hoàn tất; liên thông đơn thuốc | |
| BC-11 | Sản phụ khoa (`/reports/obgyn`) | Thai phụ theo tháng dự sinh; chất lượng theo dõi; phụ khoa; gói thai sản. Tab gói thai sản cần quyền xem doanh thu | Chi nhánh Sản phụ khoa |

### DM. Danh mục

Menu: Quản trị

| Mã | Chức năng | Gồm | Điều kiện |
|---|---|---|---|
| DM-01 | Danh mục dùng chung (`/admin/catalog`) | Địa giới, dân tộc, nghề nghiệp, nguồn khách, loại tiếp nhận, hình thức thanh toán, loại thu chi, loại lịch hẹn... | "Cách sinh": có chi nhánh Nhi |
| DM-02 | Tổ chức và Nhân sự (`/admin/catalog-organization`) | Khoa/phòng, học vị, chức danh, trạng thái và hình thức làm việc | |
| DM-03 | Chuyên môn (`/admin/catalog-clinical`) | ICD-10, bệnh được kê trên 30 ngày, từ viết tắt chẩn đoán, mã bệnh hạn chế xem, dị nguyên, tương tác thuốc, thuốc cho thai phụ, liều trẻ em, loại tránh thai, dịch vụ khám, mẫu lời dặn (công ty mới có sẵn 5 mẫu) | Vắc-xin, gói tiêm: Gói Tiêm chủng |
| DM-04 | Cận lâm sàng (`/admin/catalog-paraclinical`) | Dịch vụ kỹ thuật (xét nghiệm, hình ảnh, thăm dò, thủ thuật), chỉ số xét nghiệm, gói dịch vụ, mẫu bệnh phẩm, mẫu kết quả. Công ty mới có sẵn 12 dịch vụ xét nghiệm, 4 dịch vụ hình ảnh và điện tim kèm mẫu kết quả, chưa có giá và khoảng tham chiếu | |
| DM-05 | Danh mục kho (`/admin/catalog-warehouse`) | Kho, hoạt chất, nhóm dị ứng chéo, nhóm thuốc, đường dùng, hãng và nước sản xuất... | |
| DM-06 | Nhập danh mục từ Excel | Thuốc, vật tư, dịch vụ kỹ thuật, hoạt chất, tương tác thuốc, thuốc cho thai phụ, liều trẻ em, giá đối tác xét nghiệm | |

### QT. Quản trị và an toàn dữ liệu

Menu: Quản trị › Cấu hình hệ thống (`/admin/system-config`), Danh mục Tổ chức và Nhân sự, Mẫu in, Nhật ký hoạt động

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| QT-01 | Tài khoản nhân viên | Tạo, khoá, mở khoá, đặt lại mật khẩu, gán chi nhánh, ảnh chữ ký | |
| QT-02 | Vai trò và phân quyền | 7 vai trò có sẵn, tự tạo thêm vai trò, chọn quyền từng chức năng | |
| QT-03 | Đăng nhập an toàn | Chặn dò mật khẩu, lịch sử đăng nhập, đổi mật khẩu (`/change-password`) | |
| QT-04 | Nhật ký hoạt động (`/admin/activity-log`) | Ai làm gì, lúc nào, không sửa xoá được, xuất Excel | |
| QT-05 | Nhiều chi nhánh | Dữ liệu tách theo chi nhánh, chuyển chi nhánh trên thanh đỉnh (`/choose-branch`). Chưa bật ở khách thật | Có từ 2 chi nhánh mới hiện |
| QT-06 | Thông tin phòng khám, giờ làm, tầng phòng, ca | Logo, giấy phép, bàn khám, phòng tiêm | |
| QT-07 | Mẫu in (`/admin/print-templates`) | Chỉnh khổ giấy, tiêu đề, nội dung của 25 loại giấy tờ; khai Sở Y tế và người ký cho bệnh án; soạn dấu hiệu cần đi khám ngay cho phiếu hướng dẫn dùng thuốc | |
| QT-08 | Mẫu mã phát sinh | Quy tắc mã bệnh nhân, phiếu thu, đơn thuốc... | |
| QT-09 | Công tắc chức năng | Bật tắt theo cách làm của phòng khám, xem mục 4 | |
| QT-10 | Sao lưu dữ liệu | Hẹn giờ, chọn nơi lưu, sao lưu ngay, cảnh báo khi quá hạn | Bản cài tại phòng khám |
| QT-11 | Kiểm tra bản cập nhật | Báo có bản mới, chưa tự cập nhật từ trong phần mềm | Bản cài tại phòng khám |
| QT-12 | Mã hoá dữ liệu nhạy cảm | CCCD, số thẻ BHYT được mã hoá, cảnh báo khi khoá có vấn đề | |
| QT-13 | Chế độ xử lý nhanh | Một người kiêm nhiều việc, bớt bước chuyển màn | Công tắc |

### HT. Triển khai và nhiều công ty

| Mã | Chức năng | Làm được gì | Điều kiện |
|---|---|---|---|
| HT-01 | Chạy trong mạng nội bộ | Mở bằng địa chỉ IP máy chủ, không cần Internet | |
| HT-02 | Trình cài đặt `nexamed-setup` | Cài mới, nâng cấp, quay lui, chọn gói. Ba kiểu: tại phòng khám, VPS, SaaS | |
| HT-03 | Nhiều công ty trên một máy chủ | Mỗi công ty một tên miền phụ, dữ liệu tách hẳn. Hạ tầng thật chưa dựng | Kiểu SaaS |
| HT-04 | Khu quản trị nền tảng | Tạo, khoá, mở khoá công ty, bật gói, đăng nhập có OTP, không xem được dữ liệu bệnh nhân | Kiểu SaaS |

## 4. Công tắc bật tắt

Vị trí: Quản trị › Cấu hình hệ thống. Mỗi phòng khám tự chọn. Đây là các công tắc ảnh hưởng đến chức năng ở mục 3.

| Công tắc | Mặc định | Ảnh hưởng |
|---|---|---|
| Tự đánh dấu "Không đến" | Tắt | LH-04 |
| Chặn đặt lịch ngoài ca | Tắt | LH-05 |
| Chỉ xem chi tiết lịch hẹn do mình tạo | Tắt | LH-06 |
| Dùng danh sách Hẹn tái khám | Bật | LH-07, LH-08 |
| Gợi ý ưu tiên trẻ dưới 2 tháng | Tắt | TN-04 |
| Bắt buộc CCCD từ 18 tuổi | Bật | BN-01 |
| Áp dụng BHYT | Tắt | BN-05 |
| Dùng Hình ảnh & Tài liệu | Bật | BN-10, KB-07 |
| Dùng tệp DICOM | Tắt | CL-06 |
| Gợi ý mã ICD-10 | Tắt | KB-03 |
| Cho phép kê thuốc ngoài danh mục | Tắt | KD-02 |
| Chặn kê vượt tồn | Tắt | KD-04 |
| Cảnh báo tương tác thuốc / chặn ký | Bật / Tắt | KD-06 |
| Cảnh báo thuốc cho thai phụ / chặn ký | Bật / Tắt | KD-15 |
| Thực hiện phá thai đến hết 12 tuần (theo chi nhánh) | Tắt | KB-23 |
| Kiểm soát liều / chặn ký | Bật / Tắt | KD-07, KD-16 |
| Phiếu hướng dẫn dùng thuốc | Bật | KD-11 |
| Được kê đơn “N” | Tắt, tự bật nếu trước đó đã kê thuốc gây nghiện | KD-14 |
| Làm cận lâm sàng trước khi thu tiền | Tắt | CL-01 |
| Bắt buộc quét đủ ống khi lấy mẫu | Tắt | CL-03 |
| Dùng đối tác xét nghiệm | Tắt | CL-08, NC-05 |
| Tự đặt lịch hẹn cho mũi tiêm | Tắt | TC-04 |
| Liên thông tiêm chủng / gửi lên hệ thống quốc gia | Tắt / Tắt | TC-11 |
| Trả hỗn hợp ví và tiền | Tắt | TH-03 |
| Thanh toán sau | Tắt | TH-07 |
| Yêu cầu mở ca trước khi thu tiền | Bật | TH-08 |
| Khai tiền mặt trước, chưa hiện số hệ thống | Bật | TH-08, TQ-04 |
| Nhiều thu ngân cùng lúc | Tắt | TH-09 |
| Thủ quỹ riêng | Tắt | SQ-02 |
| Phiếu chi phải được duyệt | Tắt | SQ-01 |
| Có kho thuốc | Bật | KH-04 |
| Tách hoá đơn tiền thuốc riêng | Tắt | TH-01 |
| Dùng yêu cầu cấp hàng | Bật | KH-09 |
| Nhân viên tự đăng ký ca | Bật | LV-01 |
| Chế độ xử lý nhanh | Tắt | QT-13 |

## 5. Gói bổ sung và loại phòng khám

Hai thứ này khác nhau: **gói** áp cho cả công ty và là thứ tính tiền (gói Xét nghiệm, Hình ảnh & Thăm dò không tắt được khi còn phiếu chưa xong), **loại phòng khám** chọn theo từng chi nhánh, bật được nhiều loại cùng lúc và không tính tiền.

| | Bật ở đâu | Thêm chức năng |
|---|---|---|
| Gói Xét nghiệm | Trình cài đặt, hoặc Khu quản trị nền tảng với SaaS | CL-01 cho xét nghiệm, CL-03, CL-04, CL-07, CL-08. Không có gói: vẫn in phiếu chỉ định ra ngoài, kết quả cũ vẫn xem và in được |
| Gói Hình ảnh & Thăm dò | Như trên | CL-01 cho siêu âm, X-quang, thăm dò; CL-05, CL-06, CL-07, KB-20 |
| Gói Tiêm chủng & vắc-xin | Trình cài đặt, hoặc Khu quản trị nền tảng với SaaS | Cả nhóm TC, BC-06 |
| Loại Khám tổng quát | Mặc định của chi nhánh | Không thêm. Phòng khám có khám nhi hoặc sản thì đánh dấu thêm loại tương ứng |
| Loại Nhi khoa | Cấu hình chi nhánh | BN-11, BN-12, vòng đầu ở TN-05, cân nặng nhập tới 10 g, báo cáo mùa bệnh và tỷ lệ quay lại mở sẵn "Dưới 16 tuổi" |
| Loại Sản phụ khoa | Cấu hình chi nhánh | KB-12: mở hồ sơ thai kỳ, lượt khám mới tự gắn vào hồ sơ đang mở; KB-13 đến KB-22, KB-24 đến KB-31, BC-11; KB-23 khi bật thêm công tắc phá thai |

## 6. Giới hạn hiện tại

**Mới có từ bản `0.11.0`, bản `0.10.3` trở về trước không có:** BC-06 (báo cáo Tiêm chủng), TC-10 (kế hoạch vắc-xin), TC-11 (liên thông tiêm chủng) và nhóm menu Liên thông, màn thu tiền mới có thu gộp và phím tắt (TH-01, TH-02), bệnh án in đúng mẫu Bộ Y tế (BN-09), phiếu hướng dẫn dùng thuốc (KD-11), tab "Tỷ lệ quay lại" (BC-04) và "Mùa bệnh" (BC-05), kiểu bảng danh sách mới.

**Chưa có ở bản `0.11.0`:** KD-12, KD-13, KD-16, TN-10, KB-12 đến KB-31, BC-11 và loại Sản phụ khoa, che kết quả HIV và giang mai ở CL-10, đường dùng và thời điểm dùng ở KD-01, danh mục bệnh được kê trên 30 ngày.

**Phần mềm chưa làm:**

- Lấy lịch sử tiêm từ hệ thống tiêm chủng quốc gia về.
- Bệnh nhân tự đặt lịch qua mạng, tự gửi SMS hoặc Zalo nhắc hẹn.
- Tính chi trả BHYT, nối cổng giám định BHYT.
- Chữ ký số có chứng thư (hiện ký bằng tài khoản đăng nhập).
- Nối máy xét nghiệm (LIS), kho ảnh PACS, nối thẳng máy chụp.
- Bảng giá theo nhiều đối tượng, trả góp hoặc công nợ của bệnh nhân.
- Báo cáo riêng để bác sĩ tự xem số của mình (Tổng quan bác sĩ chỉ có số trong ngày).
- Báo cáo lãi lỗ toàn diện (mới có lãi gộp thuốc và vật tư).
- Hồ sơ quản lý dài hạn cho bệnh mạn tính (mới có hồ sơ thai kỳ, KB-12).

## 7. Cách cập nhật file này

Làm cùng lúc với tính năng, trước khi báo xong:

1. **Chức năng mới**: thêm một dòng vào đúng nhóm ở mục 3, lấy số tiếp theo của nhóm (ví dụ `KH-14`). Không dùng lại số cũ.
2. **Sửa chức năng có sẵn**: sửa đúng dòng đó. Chỉ sửa giao diện hay sửa lỗi thì không cần đụng file này.
3. **Bỏ chức năng**: xoá dòng, ghi lý do ở `docs/CHANGELOG.md`.
4. **Có công tắc hoặc gói mới**: thêm vào mục 4 hoặc 5.
5. **Chức năng từng nằm ở mục 6** nay đã làm: chuyển khỏi mục 6. Khi phát hành bản mới, dọn danh sách "chưa có ở bản đã giao".
6. Sửa số đếm ở bảng mục 1 và ngày cập nhật ở đầu file. Có nhóm hoàn toàn mới thì thêm vào sơ đồ mục 1.

Cách viết một dòng: tên chức năng là việc người dùng làm được, mô tả một câu theo lời của phòng khám. Không ghi tên bảng, tên API, số quyết định hay tiến độ.

## 8. Quy định đã áp dụng

Các văn bản của Bộ Y tế mà phần mềm đang theo, và phần còn thiếu của từng văn bản. Khi giới thiệu với khách phải nói cả cột cuối.

| Văn bản | Phần mềm đã làm | Chưa đủ |
|---|---|---|
| Thông tư 26/2025/TT-BYT, kê đơn thuốc ngoại trú | Chặn ký khi đơn thiếu nơi cư trú, cân nặng hoặc người đưa trẻ dưới 72 tháng, đường dùng, thời điểm dùng, số ngày dùng. Giới hạn số ngày kê, gồm 252 dòng bệnh được kê trên 30 ngày (Phụ lục VII); đơn N dài ngày chỉ cho người bệnh ung thư. Ghi tên hoạt chất, xếp thuốc độc lên đầu, in theo Phụ lục I, II, III | Chưa có chữ ký số nên **đơn điện tử chưa đáp ứng Điều 10**; đơn in vẫn ký tay. Đơn N, H đã in 3 liên; đơn N có chia đợt, bản cam kết và phát thuốc theo đợt có ghi người nhận; có sổ và biên bản nhận lại thuốc (Phụ lục VI). Chưa khai số giấy phép hành nghề thì chỉ nhắc |
| Quyết định 808/QĐ-BYT, liên thông đơn thuốc | Mã đơn, gói dữ liệu, gửi và gửi lại lên cổng | Mới thử với cổng giả lập |
| Thông tư 32/2023/TT-BYT, mẫu hồ sơ bệnh án | Bệnh án ngoại trú đúng mẫu MS 15/BV-01 (Phụ lục XXVIII) | Các mẫu ngoại trú Răng Hàm Mặt, Y học cổ truyền, Phục hồi chức năng |
| Thông tư 23/2025/TT-BYT, sổ khám thai A3/CSYT | Sổ khám thai đủ 29 cột, in A3 và xuất Excel | Chưa có các sổ khác của Thông tư |
| Quyết định 1139/QĐ-BYT, chăm sóc trước sinh | Nội dung khám thai, lịch khám 6 lần, mốc sàng lọc và dấu hiệu nguy hiểm nạp sẵn, phòng khám sửa được | Mốc và ngưỡng cảnh báo chờ bác sĩ sản thẩm định |
| Quyết định 1359/QĐ-BYT, phá thai an toàn | Dùng thuốc và hút chân không đến hết 12 tuần: tuổi thai, tư vấn, cam kết, theo dõi sau thủ thuật, khám lại | Không có nong và gắp; câu chữ giấy cam kết chờ bác sĩ, pháp lý đọc |
| Quyết định 1359/QĐ-BYT, phần tránh thai | Loại vòng, que, thuốc tiêm và thời hạn đi kèm phần mềm; xử lý khi tiêm trễ | Chưa có thuốc uống, triệt sản; nguy cơ và lời dặn của thủ thuật chờ bác sĩ đọc |
| Quyết định 3792/QĐ-BYT, dự phòng ung thư cổ tử cung | Gợi ý việc tiếp theo và thời gian hẹn theo từng kết quả tầm soát | Bác sĩ sản chưa thẩm định |
| Thông tư 13/2025/TT-BYT, bệnh án điện tử | Bệnh án đã ký không sửa đè được, sửa phải tạo bản mới có lý do, mọi thay đổi có lưu vết | Chưa có chữ ký điện tử có chứng thư (mốc 31/12/2026) |
| Thông tư 10/2024/TT-BYT, tiêm chủng bắt buộc | Nạp sẵn 16 vắc-xin trẻ em và lịch mũi | Chưa nạp vắc-xin uốn ván cho phụ nữ có thai |
| Thông tư 20/2017/TT-BYT, thuốc kiểm soát đặc biệt | Phân loại thuốc gây nghiện, hướng thần, tiền chất, thuốc độc; tờ gây nghiện, hướng thần luôn tách riêng khi ký | Chưa có mẫu báo cáo gửi cơ quan quản lý |

Mã bệnh dùng danh mục ICD-10 của Bộ Y tế, không cho nhập mã tự do.
