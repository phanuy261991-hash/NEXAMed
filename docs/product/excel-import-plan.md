# Kế hoạch: Nhập Excel kiểu nhiều bước cho MỌI chức năng nhập (chốt 26/11/2026, `docs/DECISIONS.md` #306)

Mockup chủ dự án ĐÃ DUYỆT, phải bám sát, không tự ý đổi thiết kế:
- Khung 4 bước + nhập bệnh nhân: https://claude.ai/artifact/Nypee788fFHAGrmJz11mck
- Biến thể Bảng giá / Giá trả đối tác / Lịch làm việc: https://claude.ai/artifact/AHQ6QQDV8E5Kwj4oyjtfyd

Nguồn tham khảo: SaiGonYoung `apps/api/src/documents/document-import.*`, `DocumentImportPage.tsx`.

## Phạm vi (6 chỗ)
Thuốc & Vật tư, Dịch vụ kỹ thuật, Bảng giá, Giá trả đối tác, Lịch làm việc, **Bệnh nhân (mới)**. Chỗ nhập mới sau này cũng dùng khung này.

## Giai đoạn
| GĐ | Nội dung | Phụ thuộc |
|---|---|---|
| 1 | **Nền đọc file**: dò dòng tiêu đề (10 dòng đầu, theo tên bỏ dấu, thứ tự cột tuỳ ý), chọn sheet + số dòng từng sheet, kiểm đuôi/`PK`/hỏng/quá cỡ bằng câu tiếng Việt, gom price-list + work-shift về bộ đọc chung, gom hằng giới hạn dung lượng | Không migration |
| 2 | **Khung web 4 bước** dùng chung (`stepper`, ba ô số, tab Nghi trùng/Lỗi/Hợp lệ/Danh mục mới, bảng lỗi có Cột + Giá trị, nút Tải danh sách dòng lỗi, bước Kết quả có bảng tóm tắt); áp cho Thuốc & Vật tư, Dịch vụ kỹ thuật, Giá trả đối tác | GĐ1 |
| 3 | **Ghép tên có nhớ** (`import_alias`, migration, RLS) cho Thuốc & Vật tư + Dịch vụ kỹ thuật (hãng, đơn vị, nhóm...) | GĐ2 |
| 4 ✅ (27/11/2026, #308) | **Nhập Bệnh nhân**: cột bắt buộc Họ tên/Ngày sinh/Giới tính/SĐT; trường mới `patient.legacy_code` ("Mã hồ sơ cũ", tuỳ chọn, tìm kiếm được); nghi trùng (trong file / với hồ sơ có sẵn); bảng đối chiếu mã cũ → mã mới; quyền + nhật ký; bệnh nhân dùng chung cả công ty (không `branch_id`) | GĐ2, GĐ3 |
| 5 ✅ (29/11/2026, #310) | **Bảng giá** (ghép mặt hàng theo tên, đưa vào danh sách ĐANG SOẠN, hiện dòng bị thay) | GĐ2, GĐ3 |
| 6 ✅ (29/11/2026, #311) | **Lịch làm việc** (đọc tháng từ file, ghép ký hiệu ca + nhân viên theo tên, xử lý trùng lịch đã có: giữ/thay/cộng thêm; lịch tách theo chi nhánh) | GĐ2, GĐ3 |
| 7 ✅ (29/11/2026, #308/#309/#312) | **Sửa file mẫu** (xem dưới) | độc lập |

## Việc sửa file mẫu (kiểm 26/11/2026, nhập lại nguyên file mẫu từ API thật)
- Thuốc & Vật tư: thêm cột "Cho phép chia nhỏ" (#241) và nhóm "Cách kê liều" (#267: kiểu kê liều, đơn vị liều, liều/đơn vị cơ sở, liều mẫu); hiện nhập Excel nhận mặc định ngầm. Cập nhật cả file xuất.
- Lịch làm việc: ví dụ/hướng dẫn ghi mã ca `WO-XXXXXXXX`, mã ca thật dạng `CA00001`; dòng ví dụ chưa tự bỏ qua (nhập lại nguyên mẫu báo 1 lỗi).
- Bảng giá: hướng dẫn nói "Dịch vụ khám/kỹ thuật: tên Loại giá" — từ #268 chỉ Dịch vụ khám có Loại giá, cần đối chiếu lại với dịch vụ kỹ thuật.
- Mẫu Thuốc/DVKT/Giá trả đối tác/Bảng giá còn lại khớp nguồn cột và nhập lại nguyên mẫu không lỗi.

## Quy tắc xuyên suốt mỗi giai đoạn
Bám mockup từng phần tử; mã gọn, dùng lại thành phần chung; kiểm tenant (spec có tenant B + chi nhánh khác, báo ngay đầu tổng kết); Chrome thật qua IP LAN HTTP; thử mọi cỡ màn hình (360, 390, 768, 1280, 1536, 1920, 2560); quét quyền; lỗi dẫn về thông báo cụ thể (#255); xuất/in không áp dụng (không phải báo cáo).
