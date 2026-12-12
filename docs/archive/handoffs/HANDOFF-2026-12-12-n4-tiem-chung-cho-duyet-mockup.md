# HANDOFF — chốt phiên 2026-12-12 (N-HT đã push; N4 Tiêm chủng: mockup ĐÃ DỰNG, CHỜ chủ dự án DUYỆT, chưa có dòng code nào)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, CHỈ khi chủ dự án bảo (đuôi commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`). Mockup cần chủ dự án nói RÕ "duyệt"/"làm đi" mới được code ("tiếp tục" không phải duyệt).

## 1. Đã xong và đã push
- N-HT (#339): `fb0be2c5` (tuổi tham chiếu xét nghiệm theo Ngày/Tháng/Năm, công tắc gợi ý ưu tiên trẻ <2 tháng mặc định TẮT, Loại lịch hẹn) + `333a8728` (5 spec đổi "hôm nay" sang giờ Việt Nam). Full API: 184 file / 2749 test pass. Dev server API/web ĐANG DỪNG.
- Còn treo cũ: giấy phép mã ATC (WHO) chưa xác minh (PHẢI xong trước khi giao khách); nên nhờ dược sĩ duyệt 701 cặp tương tác BYT.

## 2. N4 — Sổ tiêm chủng + kho vắc-xin: CHỜ DUYỆT MOCKUP
Mockup: https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC (slug `cdea24c2-1b70-4c42-af14-af5c9a5bb879`; 7 màn: tab Tiêm chủng, hộp Ghi mũi tiêm, Danh mục vắc-xin + lịch tiêm, Kho loại Vắc-xin, In sổ, Trình cài đặt chọn gói, SaaS bật gói + trạng thái gói tắt). Đọc lại bằng `read_file` của artifact (bản gốc sinh bằng script trong scratchpad, có thể đã mất; artifact là nguồn thật). Số liệu vắc-xin trong mockup CHỈ MINH HOẠ.
Chủ dự án đã chốt (AskUserQuestion + chỉ đạo giữa phiên):
- Lịch tiêm: nạp sẵn theo chương trình Tiêm chủng mở rộng BYT + sửa/ẩn được (cần tải nguồn chính thức, bác sĩ đối chiếu trước khi giao khách).
- Mũi tiêm thành dịch vụ tính tiền ở Thu ngân; kho trừ lô CHỈ qua Phiếu xuất kho (nguyên tắc cũ). Có "Phiếu chỉ định tiêm".
- Kho: dùng chung kho thuốc, "tách ra một LOẠI riêng" (Vắc-xin) — đụng cột loại mặt hàng của `drug` (cấu trúc đã chốt → hỏi/ghi DECISIONS trước khi đổi). Theo CHI NHÁNH.
- Sổ: tab "Tiêm chủng" ở hồ sơ BN (theo bệnh nhân, chung công ty, gồm mũi ở nơi khác), gợi ý mũi kế theo ngày sinh, tạo lịch hẹn loại Tiêm chủng từ mũi kế (bấm mới tạo), in sổ/giấy xác nhận.
- **GÓI RIÊNG** (chỉ đạo mới): "Tiêm chủng & vắc-xin" là gói chức năng bổ sung, dùng cho MỌI loại phòng khám. On-prem: `nexamed-setup` có màn "Gói chức năng bổ sung" (dùng chung cho mọi gói sau này). SaaS: nhà vận hành bật cho từng công ty ở trang quản trị. **Gói tắt = không hiển thị bất cứ thứ gì** (tab, danh mục, nhóm kho, loại hàng Vắc-xin khi thêm mặt hàng, loại lịch hẹn "Tiêm chủng", nút in) + máy chủ từ chối API (409) + màn thông báo khi mở thẳng đường dẫn. Cần dựng lớp "gói chức năng bổ sung" (danh sách gói + cờ theo công ty; điểm đặt: `tenant`/bảng riêng — chưa chọn) — đảo quy ước cũ "không dựng entitlement" (bộ nhớ `project_package_vs_clinic_type`).
Câu CÒN MỞ (hỏi chủ dự án khi duyệt): (1) loại lịch hẹn "Tiêm chủng" đã seed ở #339 phải ẩn khi gói tắt — đề xuất ẩn có điều kiện theo gói; (2) on-prem đổi gói sau cài: đề xuất chạy lại trình cài đặt chế độ "Cấu hình gói"; (3) có ghi nhiệt độ bảo quản vắc-xin (nhật ký nhập tay) không — mockup CHƯA vẽ; (4) có phần theo dõi phản ứng sau tiêm riêng không — mockup chỉ có ô ghi chú.
Bước sau khi duyệt: ghi DECISIONS (số kế tiếp #340) → bảng/ERD-3 + data-model → lớp gói → danh mục vắc-xin + seed BYT (nguồn chính thức) → sổ mũi tiêm + phiếu chỉ định → kho loại Vắc-xin → in sổ → kiểm Chrome LAN + 4 câu chi nhánh + ma trận quyền + test cô lập công ty/chi nhánh.

## 3. Bẫy máy dev
- Tệp nguồn thường là CRLF: vá bằng script Node chuẩn hoá `\r\n` (mẫu `$TEMP/ia/*.cjs`); `grep -c $'\r'` không đáng tin.
- Test API tính ngày: dùng `getVietnamDateString()` (`@nexamed/core`), đừng dùng ngày UTC (đã sửa 5 spec; còn hai ca tuổi 10/30 ở `patient-http.spec.ts` dùng UTC nhưng không sát sinh nhật). Chạy lại 5 spec trong khung 00:00–07:00 giờ VN để xác nhận hết lỗi theo giờ.
- Chạy API dev: `pnpm --filter @nexamed/api build` rồi `cd apps/api && PORT=3001 node dist/main.js`; `pnpm dev:lan` (web 5174, vào bằng IP LAN); `prisma generate` lỗi EPERM khi API đang chạy. Quyền mới: `db:seed` + khởi động lại API + đăng nhập lại. Công ty mẫu `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`).
- Mockup: `create_from_type` (Design) + `publish_files` từ thư mục scratchpad; ảnh chụp kiểm tra KHÔNG đưa vào repo. Web chỉ import KIỂU từ `@nexamed/shared`. Mục "Cần chủ dự án / cần đơn vị ngoài" giữ ở `docs/CURRENT.md`.
