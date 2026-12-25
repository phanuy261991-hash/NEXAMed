# Kế hoạch gói Nhi khoa (v1.5) — ĐÃ CHỐT 7 câu mở (04/12/2026); N0–N1 xong; N2–N6 + đợt hoàn thiện nhỏ đã vào kế hoạch (09/12/2026, mục 3b)

**Ngày lập**: 2026-10-21. **Trạng thái (04/12/2026)**: chủ dự án yêu cầu làm gói Nhi và đã chốt toàn bộ các câu mục 4 + hướng "loại phòng khám theo từng chi nhánh" — xem `docs/DECISIONS.md` #329 (câu trả lời nằm ở đó, mục 4 dưới đây giữ nguyên làm lịch sử câu hỏi). Chưa có dòng code, bảng, migration nào; kế tiếp là mockup N0 (chọn loại phòng khám) + N1 (nhập liệu nhi) chờ duyệt. Khác bản nháp ban đầu: có màn hình chọn loại phòng khám (không chỉ script), `branch.enabled_specialties` theo chi nhánh (không phải `tenant.enabled_specialties`), "Đa khoa" là một loại mặc định.

Nguồn gốc: `docs/product/multi-specialty-analysis.md` (hướng "Specialty Pack"), `docs/DECISIONS.md` #033/#058/#069/#070/#071/#072 (bản cũ ở `docs/archive/DECISIONS-001-099.md`), `docs/product/prd.md` phase v1.5. Thứ tự đã chốt từ trước: **Nhi trước, Sản sau**; viết cụ thể gói Nhi trên kernel hiện có, không dựng khung Specialty Pack tổng quát; gating tối thiểu làm cùng gói Nhi; template engine mẫu in chỉ trích xuất khi làm gói Sản; bác sĩ chuyên khoa đã thẩm định mẫu bệnh án + luồng dữ liệu (22/08/2026).

## 1. Phạm vi đã chốt trong phiên 20/10/2026
- **Nhi thuần**: mỗi tenant chỉ bật 1 chuyên khoa, máy chủ tự suy `encounter.specialty`, không hỏi lễ tân. Vẫn viết để sau này thêm được chế độ chọn khi đa khoa.
- Gói Nhi bản đầu gồm 3 phần: **tăng trưởng + vòng đầu**, **tiền sử sinh**, **liều thuốc theo cân nặng (PRE-06)**.
- **Chưa làm** (đã đổi 09/12/2026): sổ tiêm chủng, mẫu bệnh án nhi (Tầng 3 — mẫu in) và hồ sơ quản lý dài hạn nay là N4–N6, xem mục 3b. Gói Sản vẫn làm sau Nhi, trích xuất phần dùng chung lúc đó.
- Bước kế tiếp đã chọn: khảo sát code + lập kế hoạch (tài liệu này), rồi mới làm mockup cho chủ dự án duyệt.

## 2. Hiện trạng code (đã kiểm 20/10/2026)
- `encounter.specialty` có (mặc định `general`) nhưng chỉ đọc, chưa ai ghi. Chưa có `tenant.enabled_specialties`. `packages/core/src/specialty/registry.ts` chỉ là khung tối thiểu.
- `vital_sign` có `weight_gram`, `height_mm`; **chưa có vòng đầu**.
- `calculateAgeMonths` đã có (`packages/shared/src/patient.ts`, do liên thông đơn thuốc làm); tuổi hiển thị vẫn theo năm.
- `vital-sign-thresholds.ts` ghi rõ KHÔNG làm percentile tăng trưởng WHO.
- Kê đơn có liều có cấu trúc theo buổi (`dose_morning/noon/afternoon/evening`, bước ¼, `Decimal(5,2)`); `drug.concentration` là chuỗi tự do (chưa có hàm lượng quy ra mg); chưa có quy tắc liều nhi.
- `TrendChart` (`apps/web/src/shared/ui/TrendChart.tsx`) chỉ có một dải thấp/cao và trục theo điểm — không đủ cho biểu đồ WHO nhiều đường percentile theo tuổi.
- Người giám hộ trẻ dưới 72 tháng đã có (liên thông đơn thuốc).

## 3. Kế hoạch 4 giai đoạn (mỗi giai đoạn: mockup → chủ dự án duyệt rõ ràng → code → chạy lại toàn bộ test, báo cô lập tenant/chi nhánh ở đầu)
| GĐ | Nội dung | Ước lượng thô |
|---|---|---|
| N0 | **Gating**: `tenant.enabled_specialties`, guard tầng API (khuôn `PermissionGuard`), script `apps/api/scripts/enable-specialty.ts` (không làm màn hình quản trị, #070), đưa danh sách chuyên khoa vào phiên đăng nhập, máy chủ tự suy `encounter.specialty`; không có `if (specialty)` trong kernel | 2–3 ngày |
| N1 | **Nhập liệu nhi**: `vital_sign.head_circumference_mm`; bảng 1–1 `patient_birth_history` (cân nặng/chiều dài lúc sinh, tuổi thai, cách sinh, Apgar); hiển thị tuổi theo tháng/ngày cho trẻ nhỏ | 4–5 ngày |
| N2 | **Tăng trưởng WHO**: dữ liệu LMS (cân nặng, chiều dài/cao, BMI, vòng đầu theo tuổi), hàm tính z-score/percentile ở `packages/core`, `GrowthChart` dùng chung ở `shared/ui`, tab "Tăng trưởng" ở hồ sơ bệnh nhân, dải tóm tắt ở màn khám | 7–9 ngày |
| N3 | **Liều theo cân nặng (PRE-06)**: hàm lượng có cấu trúc cho thuốc, quy tắc liều nhi theo từng thuốc, cảnh báo ở màn kê đơn (tái dùng khuôn công tắc "cảnh báo/chặn" của Kho Thuốc GĐ5) | 7–9 ngày |

Tổng khoảng 22–28 ngày công (thô; chưa tính chờ duyệt mockup/dữ liệu; số cũ 15–20 ngày ở #070 không dùng lại — #071 mục 3.2).

## 3b. Mở rộng đã đưa vào kế hoạch (09/12/2026, `docs/DECISIONS.md` #332)
Nguồn: tài liệu chức năng phần mềm nhi khoa + Z-score do chủ dự án cung cấp (ngoài repo), đã đối chiếu với code. Chủ dự án chốt ĐƯA VÀO KẾ HOẠCH toàn bộ mục dưới; mỗi giai đoạn vẫn: mockup riêng → chủ dự án duyệt RÕ RÀNG → code. Thứ tự đề xuất (chủ dự án chỉnh được): N2 → N3 → N-HT → N4 → N5 → N6. Chưa ước lượng công, ước sau khảo sát + mockup từng giai đoạn.

**Bổ sung vào N2 (tăng trưởng WHO)**
- **Tuổi hiệu chỉnh trẻ sinh non**: hàm thuần ở `packages/core` dùng `patient_birth_history.gestational_age_weeks` (dưới 37 tuần, áp đến 24 tháng); biểu đồ và z-score dùng tuổi hiệu chỉnh khi có, luôn ghi rõ đang dùng tuổi nào.
- **Z-score đủ chỉ số**: 0–5 tuổi gồm cân nặng/tuổi, chiều dài–cao/tuổi, cân nặng/chiều dài–cao, BMI/tuổi, vòng đầu/tuổi; 5–19 tuổi gồm chiều cao/tuổi, BMI/tuổi và cân nặng/tuổi (5–10 tuổi). **Chủ dự án CHỐT làm đủ cả hai dải 0–5 và 5–19 tuổi** (09/12/2026; dữ liệu sinh bằng script nên chi phí thêm nhỏ, cân nặng/chiều cao là chỉ số chính để phát hiện gầy còm); cách bố trí các biểu đồ chốt khi duyệt mockup.
- **Dữ liệu**: Claude tải bảng LMS gốc từ `cdn.who.int` rồi sinh file bằng script, bác sĩ nhi đối chiếu vài mốc; không tự gõ số. Đã tải ĐỦ 18 tệp xlsx (nam + nữ) từ `cdn.who.int` về thư mục tạm, đã mở kiểm: 0–5 tuổi (cân nặng/tuổi, chiều dài–cao/tuổi, vòng đầu/tuổi, BMI/tuổi theo ngày 0–1856; cân nặng/chiều dài 45–110 cm; cân nặng/chiều cao 65–120 cm), 5–19 tuổi (chiều cao/tuổi, BMI/tuổi theo tháng 61–228; cân nặng/tuổi 61–120 tháng). Đã đối chiếu: SD−2 cân nặng/tuổi bé trai ngày 0 = 2,459 kg và ngày 1856 = 14,175 kg, trùng bảng công bố. Lưu ý đường dẫn: tệp cân nặng/tuổi 5–10 tuổi trên trang WHO nằm trong thư mục `weight-for-age-(5-10-years)` nhưng tên tệp ghi `hfa-...`, nội dung bên trong đúng là cân nặng/tuổi (sheet `wfa_*`). Khi code vẫn phải tải lại bằng script và để bác sĩ nhi đối chiếu vài mốc.
- **Mockup N2 (chờ chủ dự án duyệt RÕ RÀNG)**: https://claude.ai/artifact/9ZcoNSDpnqoAszhgapNcR6 (8 bảng: tab Tăng trưởng đủ tháng / sinh non / 5–19 tuổi, khung ở màn khám, hộp sinh hiệu có Z, hộp biểu đồ, các trạng thái lỗi/trống, bản in A4). Nguồn: `C:\Projects\NEXAMed-demo-package\mockup-nhi-n2`.

- **Nhãn đánh giá: theo đúng định nghĩa WHO** (chủ dự án chốt 09/12/2026, không chờ bác sĩ nhi duyệt riêng; khi code đối chiếu lại tài liệu diễn giải của WHO). 0–5 tuổi: cân nặng/tuổi dưới −2 nhẹ cân, dưới −3 nhẹ cân nặng, trên +2 cân nặng cao (cần xem thêm cân nặng/chiều dài hoặc BMI); chiều dài–cao/tuổi dưới −2 thấp còi, dưới −3 thấp còi nặng, trên +3 rất cao; cân nặng/chiều dài và BMI/tuổi dưới −2 gầy còm, dưới −3 gầy còm nặng, trên +1 nguy cơ thừa cân, trên +2 thừa cân, trên +3 béo phì. 5–19 tuổi: chiều cao/tuổi dưới −2 thấp còi, dưới −3 thấp còi nặng; BMI/tuổi dưới −2 gầy còm, dưới −3 gầy còm nặng, trên +1 thừa cân, trên +2 béo phì; cân nặng/tuổi (đến 10 tuổi) dưới −2 nhẹ cân, dưới −3 nhẹ cân nặng. Vòng đầu: WHO KHÔNG đặt tên nhãn, nên chỉ ghi mốc "Dưới −2 SD", "Trên +2 SD" (và ±3), không viết "đầu nhỏ/đầu to" để không chẩn đoán thay bác sĩ. Cờ "giá trị không thể xảy ra" của WHO (ví dụ cân nặng/tuổi dưới −6 hoặc trên +5) chỉ cảnh báo kiểm tra lại số đo, không chặn lưu.

**Bổ sung vào N3 (liều theo cân nặng)**
- **Chống chỉ định theo tuổi** (ví dụ nhóm quinolone, tetracycline, aspirin): quy tắc "tuổi tối thiểu" theo từng thuốc, PHÒNG KHÁM TỰ NHẬP, không nạp sẵn (tránh kéo theo trách nhiệm chuyên môn, đúng hướng câu 4), dùng chung công tắc cảnh báo/chặn của N3.

**N-HT — đợt hoàn thiện nhỏ** (ba việc nhỏ, một mockup gộp)
1. **Khoảng tham chiếu xét nghiệm theo tháng/ngày tuổi**: `lab_indicator_reference` hiện chỉ có `age_from_years`/`age_to_years` (năm), dải 0–1 tuổi quá thô cho sơ sinh; thêm đơn vị tuổi bằng migration forward-only, dữ liệu cũ giữ nguyên nghĩa.
2. **Gợi ý ưu tiên khám cho trẻ dưới 2 tháng tuổi** ở Tiếp nhận: dùng cờ `is_priority` + danh mục `PRIORITY_REASON` có sẵn; chỉ GỢI Ý, lễ tân bấm xác nhận (tinh thần #200: gợi ý được, tự gán không). **Có công tắc ở Cấu hình chung, mặc định TẮT** (chủ dự án 12/12/2026: phòng khám nhi khám trẻ độ tuổi này là chính, nhắc hoài không hợp lý). Đã làm — #339.
3. **Loại lịch hẹn** (bệnh lý / tái khám / dinh dưỡng / tiêm chủng…): danh mục quản lý được gắn vào `appointment` (hiện chỉ có `reason` tự do); giá trị "tiêm chủng" dùng được khi N4 xong.
- Câu mở khi làm mockup: ba việc này áp cho MỌI công ty (như tuổi theo tháng/ngày ở #331) hay chỉ chi nhánh loại Nhi; danh mục loại lịch hẹn chung công ty.

**N4 — Sổ tiêm chủng + kho vắc-xin theo lô**
- Sổ mũi tiêm điện tử THEO BỆNH NHÂN (chung công ty), gồm cả mũi tiêm ở nơi khác; lịch tiêm đề xuất theo ngày sinh + khoảng cách tối thiểu giữa các mũi.
- Danh mục vắc-xin và lịch tiêm quản lý được. Câu mở: nạp sẵn lịch theo chương trình tiêm chủng của Bộ Y tế (tải nguồn chính thức, bác sĩ đối chiếu) hay phòng khám tự nhập.
- Kho vắc-xin tái dùng kho thuốc có sẵn (lô, hạn dùng, FEFO, thẻ kho append-only), THEO CHI NHÁNH; phần mới là phiếu chỉ định tiêm và nhiệt độ bảo quản (câu mở: ghi tay hay không). Giữ nguyên tắc "chỉ Phiếu xuất kho mới sinh tiền/trừ kho".
- Câu mở: mũi tiêm có thành dịch vụ/thủ thuật tính tiền ở Thu ngân không. Liên thông hệ thống tiêm chủng quốc gia: tách thành N9.

**N5 — Mẫu bệnh án nhi (Tầng 3, mẫu in)**
- Dựng trên khuôn mẫu bệnh án hiện có (MS 15/BV-01, #269–#272); bác sĩ chuyên khoa đã thẩm định mẫu + luồng dữ liệu (22/08/2026). 
- **Kết quả tìm mẫu (24/12/2026)**: Phụ lục XXVIII Thông tư 32/2023/TT-BYT (Điều 51) có 29 mẫu bệnh án; mẫu ngoại trú chỉ có 15 (chung), 16 (Răng Hàm Mặt), 19 (Y học cổ truyền), 29 (Phục hồi chức năng), KHÔNG có mẫu ngoại trú riêng cho nhi. Mẫu "Bệnh án Nhi khoa" MS 02/BV-01 là mẫu NỘI TRÚ. Chưa tìm thấy văn bản nào thay Phụ lục XXVIII. Nguồn: [danh mục mẫu](https://nghiepvuy.medinet.gov.vn/quan-ly-chat-luong/bieu-mau-ho-so-benh-an-cua-bo-y-te-theo-thong-tu-322023tt-byt-cmobile4837-73693.aspx), [MS 02](https://admin.medinet.gov.vn//Data/soytehcm/%5Cnghiepvuy%5CAttachments/2025_8/2benh_an_nhi_khoa_21820259.pdf), [MS 15](https://admin.medinet.gov.vn//Data/soytehcm/%5Cnghiepvuy%5CAttachments/2025_8/15_benh_an_ngoai_tru_chung_21820259.pdf).
- **Chủ dự án chốt (24/12/2026)**: bệnh án nhi dùng mẫu ngoại trú chung MS 15, không thêm ô nhập. Tiền sử sinh và mũi đã tiêm có sẵn tự điền vào mục III.2 "Bản thân", cả màn hình lẫn bản in. Bản in phải là ĐÚNG mẫu MS 15/BV-01 của Bộ Y tế, dữ liệu điền vào từng ô, thay bố cục riêng của phần mềm; áp cho mọi phòng khám.
- **XONG 25/12/2026** (#348). Mockup đã duyệt: https://claude.ai/artifact/6YCaumgGXQcd9T254s5y8v.
- Chưa có trường nên để trống ghi tay: nơi làm việc, chẩn đoán và nguồn giới thiệu, mã nghề nghiệp 2 ô.

**N6 — Hồ sơ quản lý dài hạn** (câu 7 mục 4, #269) — **CHUYỂN sang gói Sản phụ khoa** (chủ dự án chốt 25/12/2026, #349); không còn thuộc gói Nhi
- Tầng dữ liệu mới giữa `patient` và `encounter` (một hồ sơ ↔ nhiều lượt khám), theo người bệnh = chung công ty; dòng thời gian tab "Hồ sơ bệnh án" thành hai tầng hồ sơ → lượt khám. Các câu mở đã ghi ở mục 4 câu 7 (bảng riêng hay nhãn trên `encounter`, ai mở/đóng, đóng rồi còn thêm lượt khám không).
- Sổ tiêm chủng là ứng viên hồ sơ dài hạn đầu tiên. Đề xuất: N4 làm sổ độc lập theo bệnh nhân, N6 sau và gắn lại; chốt khi làm mockup N4.

**N7 — Báo cáo mùa bệnh và tỷ lệ bệnh nhi quay lại** (đưa vào kế hoạch 24/12/2026, #347)
- Mùa bệnh: số lượt khám của bệnh nhi theo tháng và nhóm chẩn đoán ICD-10, so cùng kỳ năm trước, lọc theo nhóm tuổi. Tỷ lệ quay lại: số bệnh nhi khám lại trong một khoảng ngày trên tổng bệnh nhi đã khám.
- Mở rộng các báo cáo đã có ("Cơ cấu chẩn đoán ICD-10", "Bệnh nhân mới và cũ", "Bệnh nhân không quay lại"), không viết lại. Theo chi nhánh; xem gộp cần `company_report.read`. Có Excel và In.
- **Chủ dự án chốt (25/12/2026)**: hai tab mới trong trang có sẵn ("Mùa bệnh" ở Chuyên môn, "Tỷ lệ quay lại" ở Bệnh nhân), dùng quyền của hai trang đó; mọi phòng khám xem được, có lọc nhóm tuổi (chi nhánh Nhi mở sẵn "Dưới 16 tuổi"); "quay lại" chọn 30/90/180/365 ngày, mặc định 90; lượt theo hẹn có tính nhưng tách riêng với tự quay lại.
- **XONG 25/12/2026** (#352). Mockup đã duyệt: https://claude.ai/artifact/LVriGjdo74E7gs4Mucc9cX. Gom theo khối ICD-10, đổi được sang từng mã; "theo hẹn" là đến trong khoảng 3 ngày trước hoặc sau ngày hẹn.

**N8 — Phiếu hướng dẫn dùng thuốc cỡ chữ lớn cho phụ huynh** (24/12/2026, #347)
- Bản in từ đơn đã kê: tên thuốc, mỗi lần bao nhiêu, giờ uống theo buổi, số ngày, lời dặn. Không phải đơn thuốc và không thay đơn thuốc; không thêm dữ liệu lâm sàng mới, liều lấy nguyên từ đơn. Đi qua Quản lý mẫu in. Theo chi nhánh như đơn thuốc.
- **XONG 25/12/2026** (#351). Mockup đã duyệt: https://claude.ai/artifact/TedhAEL1sUYp29qFvTE1h5.

**N9 — Liên thông Hệ thống quản lý thông tin tiêm chủng quốc gia** (24/12/2026, #347)
- **Là nghĩa vụ, không phải tiện ích**: khoản 8 Điều 25 [Thông tư 13/2026/TT-BYT](https://luatnguyen.vn/van-ban-phap-luat/thong-tu-13-2026-tt-byt-cua-bo-y-te-quy-dinh-ve-hoat-dong-tiem-chung-4577.html) (hiệu lực 01/7/2026) buộc cơ sở tiêm chủng dùng phần mềm riêng phải kết nối, chia sẻ dữ liệu thời gian thực với hệ thống quốc gia. Áp cho phòng khám bật gói Tiêm chủng. Tới khi có N9, phòng khám phải nhập thẳng lên hệ thống quốc gia; cần nói rõ điều này khi bán gói.
- **Hướng dẫn kỹ thuật**: Phụ lục II [Quyết định 96/QĐ-PB](https://syt.dongnai.gov.vn/uploads/syt/news/2026_07/03-qd-pb-ban-hanh-huong-dan-niis-30.6.26.signed.pdf) (30/6/2026). REST/JSON; token hiệu lực 6 giờ, hai lần lấy cách nhau 15 phút. Văn bản chỉ mô tả hai API (đăng nhập, thêm mới đối tượng) và 44 trường; phần còn lại nằm trong tài liệu do Sở Y tế cấp.
- **Phụ thuộc bên ngoài**: từng phòng khám gửi văn bản lên Sở Y tế để xin tài khoản tích hợp, khai IP được phép kết nối và nhận tài liệu API. Máy chủ on-prem thường không có IP Internet cố định, phải tính cách xử lý.
- **Dữ liệu còn phải đối chiếu**: nhiều trường bắt buộc có thể chưa có trong hồ sơ, gồm mã tỉnh/xã của nơi sinh, nơi khai sinh, quê quán, thường trú, nơi ở hiện tại; số định danh của trẻ; kháng nguyên của vắc-xin. Họ tên bố và mẹ trùng với phần cần thêm ở N5.
- Cách làm: qua port, theo khuôn hàng chờ gửi của liên thông đơn thuốc (gửi nền, gửi lại khi lỗi, màn theo dõi); mất Internet thì vẫn tiêm và gửi sau. Mũi tiêm theo chi nhánh nơi thực hiện; tài khoản nhiều khả năng theo từng chi nhánh.
- **Chủ dự án chốt (24/12/2026)**: làm sau; dựng sẵn khung kết nối, khách có tài khoản thì tự nhập vào là kết nối, giống liên thông đơn thuốc.
- **Khung đã xong 25/12/2026 (#353)**, mới thử với máy chủ giả. Còn lại: thử thật khi có tài khoản và tài liệu API.
- Câu mở: có lấy lịch sử tiêm từ hệ thống quốc gia về không (tài liệu công khai chưa mô tả).

**Thứ tự đề xuất cho phần còn lại (chủ dự án chỉnh được)**: N5 (xong) → N8 (xong) → N7 (xong) → N9 (khung xong, chờ tài khoản thật).

**Đã nêu nhưng CHƯA đưa vào kế hoạch** (chờ chủ dự án): nhắc lịch Zalo/SMS (v1.1 sau pilot 4 tuần, `NotificationPort` đang no-op); LIS/PACS (ngoài v1, chỉ có DICOM tuỳ chọn).

## 4. Câu cần chủ dự án quyết trước khi làm mockup (CHƯA chốt)
1. **Dữ liệu WHO**: tôi tải bảng LMS công bố của WHO rồi sinh file dữ liệu bằng script (bác sĩ nhi đối chiếu mẫu vài mốc), hay chủ dự án cung cấp file (như ICD-10)? Không tự gõ số.
2. **Vòng đầu**: thêm cột vào `vital_sign` (đề xuất) hay bảng riêng?
3. **Tiền sử sinh**: bảng 1–1 riêng `patient_birth_history` (đề xuất) hay thêm cột vào `patient`?
4. **Quy tắc liều nhi**: ai nhập? Phòng khám tự nhập theo từng thuốc (liều tối thiểu/tối đa mg/kg/ngày, số lần/ngày, trần tuyệt đối), hệ thống chỉ cảnh báo (đề xuất); hay nạp sẵn bộ dữ liệu liều (kéo theo trách nhiệm chuyên môn)? Thuốc nước tính mL có nới bước liều ¼ không (4,3 mL hiện không biểu diễn được)?
5. **Tuổi theo tháng**: áp dụng cho mọi tenant khi bệnh nhân dưới 36 tháng (đề xuất, chỉ là định dạng hiển thị) hay chỉ khi bật gói nhi?
6. **Hoãn**: mẫu bệnh án nhi (Tầng 3) và sổ tiêm chủng để ngoài đợt này — xác nhận.
7. **"Mã hồ sơ quản lý dài hạn" (thêm 29/10/2026, `docs/DECISIONS.md` #269)**: chủ dự án muốn một mã hồ sơ gộp NHIỀU lượt khám để theo dõi dài hạn (sổ theo dõi thai kỳ, sổ tiêm chủng, hồ sơ quản lý bệnh mạn tính) — KHÁC "Số bệnh án từng lượt khám" đang làm ở tab Hồ sơ bệnh án. Đã chốt **để dành cho gói Nhi/Sản**, chưa làm. Cần quyết khi mở gói: đây là tầng dữ liệu MỚI giữa `patient` và `encounter` (bảng riêng, có mã sinh từ `code_sequence`, 1 hồ sơ ↔ N lượt khám) hay chỉ là một nhãn/nhóm trên `encounter`? Ai mở/đóng hồ sơ, đóng rồi còn thêm lượt khám được không? Hướng chi nhánh: hồ sơ theo người bệnh (dùng chung cả công ty) như tiền sử sinh/tăng trưởng ở mục 3 trên. Lưu ý: tầng này đụng cột trái của tab "Hồ sơ bệnh án" (dòng thời gian sẽ thành hai tầng *hồ sơ → lượt khám*), nên tab đó đã được thiết kế để chèn nhóm cha về sau.

## 5. Checklist bắt buộc khi làm (đã có quy tắc sẵn)
- 4 câu hỏi hướng chi nhánh (`CLAUDE.md`): sinh hiệu kế thừa chi nhánh qua lượt khám; tiền sử sinh + tăng trưởng theo bệnh nhân, dùng chung cả công ty (ngoại lệ xem liên chi nhánh khi mở đúng hồ sơ bệnh nhân); công ty 1 chi nhánh giao diện không đổi; test cô lập 2 chi nhánh cùng tenant.
- Mỗi bảng mới: đủ 8 cột bắt buộc, RLS + FORCE, dọn trong `tenant-fixture.ts`, nhãn audit tiếng Việt cho mọi action/entityType (#213, `audit-labels-coverage.spec.ts`), `@AuditView` cho GET chi tiết lâm sàng; sửa nhãn ở `packages/shared` phải build shared trước khi chạy test API.
- Không rò cache xuyên tenant (cache dữ liệu LMS là hằng số tĩnh, không phụ thuộc tenant — chấp nhận được; cache cấu hình chuyên khoa thì phải khoá theo `tenantId`).
- Trang mới: lazy load (chunk khởi động ≤ 500 kB), kiểm Chrome thật (web chỉ `import type` từ `@nexamed/shared`), kiểm nhiều cỡ màn hình, độ đậm chữ tối đa semibold, form có `<form>` + Enter-to-submit.
- Parameterize hoá theo props, không hard-code nhi vào component dùng chung (`ReceptionIntakeForm`, `PatientFormFields`, `VitalSignsDialog`, `EncounterConsultationPage`) — phạm vi retrofit thực tế sẽ đo ở bước khảo sát màn hình.
- Mockup phải ghi rõ câu trả lời "theo chi nhánh hay chung công ty"; sau khi mockup chốt thì bám ~95%.
