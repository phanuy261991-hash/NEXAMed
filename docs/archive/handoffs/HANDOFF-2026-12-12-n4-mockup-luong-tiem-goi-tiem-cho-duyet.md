# HANDOFF — chốt phiên 2026-12-12 (N4 Tiêm chủng: mockup đã dựng lại theo luồng chốt + gói tiêm, CHỜ chủ dự án DUYỆT; thêm đề xuất thiết kế lại bảng, chờ chọn phạm vi)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, CHỈ khi chủ dự án bảo (đuôi commit: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`). Mockup cần chủ dự án nói RÕ "duyệt"/"làm đi" mới được code ("tiếp tục" không phải duyệt). **Phiên này KHÔNG sửa dòng code nào, chưa commit gì** (chỉ tài liệu + hai mockup).

## 1. Việc đầu phiên mới
Chủ dự án xem và duyệt mockup N4: https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC (slug `cdea24c2-1b70-4c42-af14-af5c9a5bb879`, 17 màn; số liệu/hãng CHỈ MINH HOẠ, có tên hãng giả). Chủ dự án từng xem nhầm bản cũ do trình duyệt giữ bản cũ: bảo họ tải lại trang. Cột trái 1–7 (tab hồ sơ, hộp ghi mũi của điều dưỡng, danh mục vắc-xin + sản phẩm, kho, in sổ, trình cài đặt, SaaS); cột giữa A–F (luồng tiêm); cột phải G–J (gói tiêm). Sau khi duyệt hỏi nốt các mục ở mục 3.

## 2. Luồng đã chốt (chủ dự án, 12/12/2026)
- Tiêm LUÔN qua khám (phòng khám nhỏ không làm tiêm chủng riêng). "Khám trước tiêm" đơn giá 0 đ nên Tiếp nhận không phải thu. Bác sĩ khám, chọn ĐÚNG SẢN PHẨM vắc-xin (hãng + nước SX, vd ho gà có 3 hãng), in và ký phiếu chỉ định tiêm = xong ca khám. Phiếu in có sản phẩm, hãng, nước SX.
- Thu ngân thu tiền mũi tiêm; chưa thanh toán thì KHÔNG vào hàng đợi tiêm. Mũi trong gói đã trả thì ký xong vào thẳng hàng đợi.
- Menu "Tiêm chủng" RIÊNG (Hàng đợi tiêm, Theo dõi sau tiêm), không chung với Xét nghiệm/CĐHA. CHỈ hiện khi gói "Tiêm chủng & vắc-xin" được bật (gói tắt: không hiện gì, API 409).
- Điều dưỡng chọn phòng tiêm + bàn làm việc đầu ngày (nhớ lần trước, đổi được); mỗi phòng 2–3 bàn/điều dưỡng. Điều dưỡng gọi tên, ghi mũi (lô FEFO của ĐÚNG sản phẩm; đổi lô phải có lý do), TỰ KÝ (không có bước bác sĩ duyệt). Theo dõi 30 phút rồi gọi tên, nhập tình trạng sau tiêm + mô tả (phản ứng cấp cứu xử lý ngoài ứng dụng, chỉ ghi); bấm Hoàn thành mới tính là hoàn thành tiêm.
- Không tiêm được (sốt, từ chối, hết vắc-xin…) thì hoàn tiền dòng đó ở Thu ngân.
- Gói tiêm: gói mẫu dùng chung theo độ tuổi (combo, giá "tổng trừ chiết khấu") → gói RIÊNG cho từng bệnh nhân tạo từ mẫu → hồ sơ bệnh nhân quản lý gói đã mua → sau thanh toán hệ thống xếp lịch từng mũi theo ngày sinh + khoảng cách tối thiểu → đến hẹn bác sĩ chọn người đó thấy mũi hôm nay + mũi kế tiếp.

## 3. Giả định tôi tự đặt — CẦN chủ dự án xác nhận/sửa
1. Lịch tự xếp = lịch hẹn thật loại "Tiêm chủng" (hay chỉ ngày dự kiến, lễ tân tự đặt?).
2. Gói thu đủ một lần; trả góp từng đợt KHÔNG vào v1 (công nợ bệnh nhân ngoài phạm vi).
3. Hoàn tiền dòng tiêm theo khuôn "Hoàn tiền thuốc" (#203, hoàn một phần theo dòng, về ví trước). CHƯA tìm thấy mô tả hoàn tiền riêng của CLS và CHƯA kiểm mã CLS có chặn hàng đợi theo thanh toán không (ghi chú memory cũ 107 ngày, chưa chắc đúng): kiểm trước khi code.
4. Đổi sản phẩm sau khi mua gói + chênh giá: thu thêm hay hoàn?
5. "Bàn tiêm" là khái niệm mới (phòng khai số bàn) — cần hay chỉ cần phòng + nhiều điều dưỡng?
6. Tình trạng sau tiêm 30 phút ghi thành bản ghi theo dõi RIÊNG nối sau bản ghi mũi đã ký (vì bản ký bất biến).
Còn mở từ trước: loại lịch hẹn "Tiêm chủng" đã seed ở #339 ẩn theo gói (đề xuất ẩn); đổi gói sau cài on-prem (đề xuất chạy lại trình cài đặt "Cấu hình gói"); nhật ký nhiệt độ bảo quản vắc-xin (chưa vẽ); theo dõi phản ứng riêng (chủ dự án: chỉ trạng thái + mô tả).

## 4. Sau khi duyệt (thứ tự)
Hỏi chủ dự án chốt HAI thay đổi cấu trúc: (a) loại mặt hàng "Vắc-xin" ở bảng `drug` (+ tầng "sản phẩm": tên thương mại, hãng, nước SX, gắn vắc-xin/phòng bệnh), (b) lớp "gói chức năng bổ sung" theo công ty (đảo quy ước cũ `project_package_vs_clinic_type`). Rồi: DECISIONS #340 → bảng/ERD-3 + data-model → lớp gói → danh mục vắc-xin + seed BYT → gói tiêm → chỉ định + phiếu in → hàng đợi/phòng tiêm/theo dõi → kho → hoàn tiền → kiểm Chrome LAN + 4 câu chi nhánh (kho/phòng/hàng đợi THEO chi nhánh; sổ, danh mục, gói mẫu CHUNG công ty) + ma trận quyền + test cô lập tenant/chi nhánh.

## 5. Đề xuất thiết kế lại bảng danh sách (chưa quyết, KHÔNG thuộc N4)
Mockup: https://claude.ai/artifact/FsBAiEF5ceNKukFrtkUYUM (slug `78616548-aaf9-4e14-958a-eb1bc4f43896`). Chủ dự án thấy bảng khó nhìn: tiêu đề lệch dữ liệu, thiếu phân tách. Nguyên nhân: quy tắc `ui-guidelines.md` mục 9f (#051: tiêu đề luôn giữa, tên/địa chỉ trái) + kẻ hàng `#f1f5f9` gần vô hình + quá nhiều cột hẹp. Đề xuất: tiêu đề canh như dữ liệu cột (chữ trái, mã/số mũi giữa, tiền + thao tác phải), kẻ hàng `#e2e8f0`, padding đồng nhất, ô hai dòng, tối đa 7 cột; phương án B kẻ ô cho bảng nhập liệu. ~130 tệp web tự dựng bảng (59 lưới CSS, 79 `<thead>`), chưa có component dùng chung. CHỜ chủ dự án chọn A (chỉ bảng mới) / B (dựng component dùng chung, đổi dần — đề xuất) / C (đổi cả app); đổi 9d/9f cần chủ dự án duyệt, rồi cập nhật `ui-guidelines.md` + DECISIONS cùng lúc. Mockup N4 vẫn vẽ bảng kiểu cũ cho đến khi chốt.

## 6. Bẫy máy dev
- Sửa mockup (loại Design): `list_files` → `read_file` với `paths` (về scratchpad) → Edit → `publish_files` `mode:"patch"` kèm `canvas.json`, `base_version` = bản vừa trả về. Bản trong scratchpad có thể mất; artifact là nguồn thật.
- Tệp nguồn thường CRLF: vá bằng script Node chuẩn hoá `\r\n`. Test API tính ngày dùng `getVietnamDateString()` (`@nexamed/core`).
- Chạy API dev: `pnpm --filter @nexamed/api build` rồi `cd apps/api && PORT=3001 node dist/main.js`; `pnpm dev:lan` (web 5174); `prisma generate` lỗi EPERM khi API đang chạy. Quyền mới: `db:seed` + khởi động lại API + đăng nhập lại. Công ty mẫu `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`). Dev server ĐANG DỪNG.
- Còn treo cũ: giấy phép mã ATC (WHO) chưa xác minh (PHẢI xong trước khi giao khách); nhờ dược sĩ duyệt 701 cặp tương tác BYT.
