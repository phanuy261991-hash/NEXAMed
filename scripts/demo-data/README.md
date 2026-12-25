# Dữ liệu mẫu: phòng khám nội khoa người lớn

Dựng công ty "Phòng khám Đa khoa Hòa Hưng" — phòng khám **nội khoa, chỉ khám người lớn** (Nội tổng quát, Tim mạch, Nội tiết, Tiêu hóa, Hô hấp) — với dữ liệu sạch: tên, địa chỉ, lý do khám, chẩn đoán đều là dữ liệu mẫu nhất quán, KHÔNG có chữ "test"/"demo" và không rải ngẫu nhiên kiểu thử nghiệm. Chỉ gọi API HTTP, không ghi cơ sở dữ liệu bằng SQL.

**Nguyên tắc**: dữ liệu mẫu phải sạch. Các kịch bản kiểm giao diện (`scripts/ui-audit/`) KHÔNG được chạy trên công ty này vì chúng tạo dữ liệu thử (tiền tố `KIEM…`) mà hệ thống không cho xoá; hãy chạy chúng ở công ty thử riêng.

## Dựng lại toàn bộ bằng MỘT lệnh

```
node scripts/demo-data/rebuild-demo.mjs --yes
```

⚠ Xoá sạch cơ sở dữ liệu dev (volume Postgres cổng 5433) và `apps/api/storage`, rồi dựng lại từ đầu: migration → công ty mới → nền → cận lâm sàng → bệnh nhân/lịch hẹn/khám hôm nay → kho thuốc → hồ sơ khám cũ → xét nghiệm theo thời gian (`--skip-labs` để bỏ bước cuối). Cần Docker đang chạy, đã `pnpm install` và `pnpm --filter @nexamed/api build`. Xong thì API chính chạy ở cổng 3001 và `apps/web/public/config.json` trỏ vào công ty mới. Ngày dựng chính là "hôm nay": chạy trong giờ làm việc (08:30–17:00) để danh sách khám hôm nay đủ trạng thái.

## Dựng từng bước (công ty đã có)

Thứ tự: `seed-demo-base.mjs` (nền: hồ sơ phòng khám, tầng, khoa, phòng, ca, nhân sự, kho; cần công ty vừa tạo bằng `db:seed:pilot-tenant`, quản trị `hoangnam` đã đổi mật khẩu lần đầu) → `seed-demo-paraclinical.mjs` (xét nghiệm, chỉ số + khoảng tham chiếu, siêu âm, X-quang, điện tim) → `seed-demo-clinic.mjs` → `seed-demo-pharmacy.mjs` → `seed-demo-history.mjs` → `seed-demo-labs.mjs`. Cần đặt `DEMO_TENANT_ID` (id công ty). Mọi script chạy lại được (cái đã có thì bỏ qua).

`seed-demo-clinic.mjs` dựng 170 bệnh nhân người lớn (18–82 tuổi), lịch hẹn các ngày tới, và **danh sách bệnh nhân khám hôm nay** (đã hoàn tất, đang khám, đang chờ, đã thu tiền) theo giờ máy lúc chạy:
- `--days=5` số ngày lịch hẹn kể từ hôm nay (mặc định 5, bỏ Chủ nhật)
- `--patients=170` tổng số bệnh nhân
- `--no-reception` chỉ dựng lịch hẹn, không dựng danh sách tiếp nhận hôm nay
- `--wait-demo` (chụp màn hình hàng chờ) thêm 9 người chờ khám với thời gian chờ 4/8/13/19/26/33/47/62/88 phút, đặt ngưỡng "Chờ lâu" 30 phút (các ca ≥ 30 phút hiện nhãn đỏ). Chỉ chạy MỘT lần mỗi ngày, trong giờ làm việc, rồi chụp ngay.

Xem trên trình duyệt: `pnpm --filter @nexamed/web build`, đặt `apps/web/dist/config.json` thành `{ "apiBaseUrl": "", "tenantId": "<id công ty>" }`, rồi `cd apps/web && VITE_DEV_API_PROXY=http://localhost:3001 pnpm exec vite preview --port 4173` (hoặc `pnpm dev`, dùng `apps/web/public/config.json`). Đăng nhập `giamdoc` / `HoaHung@2026` (đủ mọi quyền).

## Kho thuốc & vật tư

`node scripts/demo-data/seed-demo-pharmacy.mjs` thêm khoảng 65 thuốc nội khoa người lớn (kháng sinh, giảm đau, hô hấp, tim mạch, mỡ máu, đái tháo đường, tiêu hoá, dị ứng, vitamin...), 12 vật tư y tế, 4 nhà cung cấp, rồi nhập kho nhiều lô có hạn dùng (có vài mặt hàng tồn thấp và vài lô sắp hết hạn để trang cảnh báo có dữ liệu). Chạy sau khi đã dựng công ty bằng `seed-demo-clinic.mjs`; chạy lại không tạo trùng.

## Dữ liệu cho tab "Hình ảnh & Tài liệu"

`seed-demo-documents.mjs` (chạy sau `seed-demo-history.mjs`) dựng 11 tệp trên 4 ngày tải, thư mục tự tạo, 3 hợp đồng/giấy tờ và 1 ảnh đính ở lượt khám hôm nay cho bệnh nhân Nguyễn Văn Hùng. Ngày tải do máy chủ ghi nên phải chạy API phụ cổng 3002 nạp `fake-clock.cjs` (lệnh ở đầu tệp). Ảnh/PDF do Chrome vẽ, chỉ minh hoạ. Chạy lại không tạo trùng.

## Lưu ý về giờ

Danh sách "Bệnh nhân trong ngày" và hàng chờ dựng theo giờ máy lúc chạy (giờ chờ tính từ lúc tiếp nhận), nên chạy ngay trước khi chụp, tốt nhất trong giờ làm việc 08:30–17:00. Lịch hẹn các ngày sau luôn ở tương lai nên chụp lịch hẹn lúc nào cũng đẹp.

## Gửi mẫu cho đối tác xét nghiệm

`seed-demo-lab-partner.mjs` (chạy sau `rebuild-demo.mjs`) bật công tắc gửi mẫu đối tác và dựng: 2 đối tác tên tự đặt, 8 dịch vụ có giá trả riêng từng đối tác, 8 phiếu giao mẫu trong tháng (đã duyệt, chờ duyệt, chưa có kết quả), kết quả PDF, một lần thanh toán, và 6 mẫu ở "Chờ gửi" để mở hộp lập phiếu.

1. Chạy API phụ cổng 3002 nạp `fake-clock.cjs` (lệnh ở đầu tệp), vì giờ gửi và giờ duyệt do máy chủ ghi.
2. Chạy script với `DEMO_TENANT_ID`, `DEMO_API`, `FAKE_CLOCK_FILE`. Cuối lượt chạy, script in mã phiếu, mã bệnh nhân và đường dẫn từng màn.
3. Tắt API phụ.

Chạy lại không tạo trùng. Bản in phiếu giao mẫu chỉ lấy được lúc lập phiếu: mở hộp "Gửi mẫu đi", bấm "In phiếu giao mẫu", rồi "Huỷ" để giữ 6 mẫu cho lần sau. "Ngày tải" của tệp PDF là ngày chạy script.

## Thu ngân và chốt ca

`seed-demo-cashier.mjs` (chạy sau `rebuild-demo.mjs`, sau 13:30 của ngày chụp) bật "yêu cầu mở ca" và "khai tiền mặt trước khi thấy số hệ thống", rồi dựng: ca sáng của `letan.thuha` đã chốt khớp, ca chiều của `letan.ngoctram` đang mở với 10 phiếu thu (tiền mặt và chuyển khoản), một phiếu cận lâm sàng chờ thu, một phiếu thuốc 4 dòng đã thu.

1. Chạy API phụ cổng 3002 nạp `fake-clock.cjs` (lệnh ở đầu tệp).
2. Chạy script. Cuối lượt chạy, script in tiền mặt dự kiến của từng ca, mã phiếu và đường dẫn.
3. Tắt API phụ.

Chạy lại trong ngày không tạo trùng, ca chiều đã chốt cũng không mở thêm. Ngày khác muốn có ca mới thì dựng lại bằng `rebuild-demo.mjs --yes`. Phiếu thu chi tính vào ca theo giờ ghi thật, nên phiếu trả tiền đối tác của `seed-demo-lab-partner.mjs` chạy cùng buổi chiều sẽ làm giảm tiền mặt dự kiến của ca chiều.

## Ví tạm ứng

`seed-demo-cashier.mjs --wallet` (chạy sau `rebuild-demo.mjs`, giờ nào trong ngày cũng được) dựng 8 bệnh nhân có ví (`0903115520`…`27`), nạp và cấn trừ qua đúng luồng nghiệp vụ, rải nhiều ngày; bật "Cho phép thanh toán hỗn hợp" và mở ca thu ngân nếu chưa có ca. Khách A có lịch hẹn hôm nay chưa tiếp nhận, khách B có phiếu 500.000 đ chờ thu với ví còn 200.000 đ, khách C chưa tất toán.

1. Chạy API phụ cổng 3002 nạp `fake-clock.cjs`, thêm biến `FAKE_CLOCK_DB=1` (thiếu biến này thì lịch sử ví hiện giờ chạy script thay vì ngày cũ).
2. Chạy script với `--wallet`. Cuối lượt chạy, script in mã bệnh nhân, số dư và đường dẫn.
3. Tắt API phụ.

Chạy lại không sinh trùng. Khách đã tiếp nhận, thu tiền hoặc tất toán sau khi dựng thì script chỉ báo lệch, không trả về trạng thái đầu.

## Tài khoản (mật khẩu chung `HoaHung@2026`)

| Tài khoản | Vai trò |
|---|---|
| `giamdoc` | Quản trị toàn quyền (vai trò "Quản trị toàn quyền", đủ mọi quyền) |
| `chuphongkham` | Chủ phòng khám — toàn quyền như `giamdoc`, hiển thị "Chủ phòng khám Quốc Hòa" (không hiện "Giám đốc") |
| `hoangnam` | Quản lý phòng khám |
| `bs.thanhphong`, `bs.giabao`, `bs.quocviet`, `bs.maianh`, `bs.minhchau` | Bác sĩ (Nội tổng quát, Tim mạch, Nội tiết, Tiêu hóa, Hô hấp) |
| `letan.thuha`, `letan.ngoctram` | Lễ tân / thu ngân |
| `dd.kimngan`, `xn.minhkhang` | Điều dưỡng, kỹ thuật viên xét nghiệm |

Màn "Hàng đợi khám" chỉ hiện hàng đợi của chính người đăng nhập, nên muốn chụp danh sách chờ khám hãy đăng nhập bằng tài khoản bác sĩ (lần đầu trong ngày hiện hộp "Chọn phòng làm việc hôm nay": chọn một phòng rồi Xác nhận). Mỗi bác sĩ có ít nhất 8 người chờ (tuỳ chọn `--waiting=8`), 1 người đang khám và nhiều lượt đã khám.

Không dùng cho môi trường thật: mật khẩu cố định và công ty này chỉ để dùng thử và chụp ảnh.

## Bệnh nhân có hồ sơ khám cũ

`node scripts/demo-data/seed-demo-history.mjs` (chạy sau `seed-demo-clinic.mjs` và `seed-demo-pharmacy.mjs`) tạo 4 bệnh nhân người lớn Nguyễn Văn Hùng, Trần Thị Mai Lan, Lê Minh Khang, Phạm Thị Hoa với dị ứng (danh mục dị nguyên + ghi chú), bệnh nền, tiền sử gia đình và 18 lượt khám đã hoàn tất rải trong 7 tháng qua (sinh hiệu, chẩn đoán ICD-10, ghi chú khám, đơn thuốc đã ký). Ngày khám lùi qua `checkedInAt`; giờ đo sinh hiệu, ký đơn và hoàn tất khám ghi theo lúc chạy script. Chạy lại không tạo trùng bệnh nhân (tìm theo số điện thoại `0903115501`…`04`).

## Ca chụp màn khám bệnh (bs.quocviet)

`node scripts/demo-data/seed-demo-photoshoot.mjs` (chạy sau `rebuild-demo.mjs`, trong giờ làm việc): đặt tên phòng khám "Phòng khám Đa khoa Mẫu"; thêm 4 người chờ riêng + 2 người ở hàng chờ chung Khoa Nội tiết (giờ tiếp nhận rải buổi sáng, mỗi người một phút); ca A đang khám (sinh hiệu chuẩn, khám bộ phận + chẩn đoán ICD-10 để trống, Công thức máu đã duyệt có chỉ số bất thường); ca B đang khám với kết quả Chức năng gan chưa xem → nhãn "Có kết quả mới" ở Hàng đợi khám. Chạy lại không tạo trùng. Nhãn là cờ lưu trong DB (không realtime), tắt khi bs.quocviet mở tab kết quả; chụp xong chạy `--rearm` để bật lại bằng cách duyệt thêm một xét nghiệm.

## Hồ sơ đã ký + đính chính + nhật ký (bs.quocviet)

`seed-demo-signed-record.mjs` (chạy sau `rebuild-demo.mjs`): bệnh nhân mẫu Kiều Thị Thu Trang (`0903115530`), một lượt khám ĐÃ KÝ cách đây 6 ngày (E04.1), một bản đính chính có lý do (khám bộ phận + kết luận ghi nhầm thùy trái → thùy phải), nhật ký rải nhiều ngày của 3 tài khoản có dòng XEM và dòng "Sửa hồ sơ bệnh nhân". Mốc ký và giờ nhật ký do máy chủ ghi nên cần API PHỤ cổng 3002 nạp `fake-clock.cjs` (lệnh ở đầu tệp; build API phải có `occurredAt` ở `audit-log.helper.ts`, #337). Trạng thái đọc từ nhật ký nên chạy lại không ghi thêm dòng. Nhật ký không xoá được: đã lỡ ghi thừa thì chạy lại `rebuild-demo.mjs --yes`.

## Kê đơn: cảnh báo dị ứng, trùng hoạt chất, sao chép đơn, đơn mẫu (bs.quocviet)

`node scripts/demo-data/seed-demo-prescribing.mjs` (chạy sau `rebuild-demo.mjs`, trong giờ làm việc). Script dựng:

- Bệnh nhân Lương Thị Bảo Ngọc (`0903115540`), dị ứng Penicillin.
- Ba thuốc mới, mỗi thuốc tồn 300: Hapacol 650 và Panadol 500mg cùng hoạt chất Paracetamol; Amoxicillin 500mg thuộc nhóm dị ứng chéo Penicillin.
- Một lượt khám cách đây 28 ngày đã ký đơn 4 thuốc, đủ liều dùng, để chép.
- Lượt khám hôm nay đang khám: đã có chẩn đoán, đơn để trống.
- 3 đơn mẫu, tên ngắn để hộp "Đơn thuốc mẫu" không cắt chữ.

Chạy lại không tạo trùng. Đơn mẫu mang tên cũ thì được đổi tên tại chỗ. Cuối lần chạy script in mã bệnh nhân và đường dẫn màn khám.

## Cận lâm sàng: chỉ định, hàng đợi xét nghiệm, nhập kết quả, CĐHA

`node scripts/demo-data/seed-demo-paraclinical-queue.mjs` (chạy sau `rebuild-demo.mjs`, trong ngày chụp vì hàng đợi lọc theo ngày). Script dựng 8 bệnh nhân mới (số điện thoại `0903115560`…`67`):

- Một ca đang khám với bs.quocviet, chưa chỉ định gì, để tự chỉ định ở tab "Chỉ định CLS".
- Hàng đợi xét nghiệm 4 ca, ca nào cũng đã sinh ống mẫu (SID): chờ lấy mẫu · đã lấy mẫu chưa nhập · đang nhập dở Công thức máu (bạch cầu cao, huyết sắc tố thấp theo khoảng của nữ) · chờ duyệt.
- Hàng đợi CĐHA & thăm dò chức năng: điện tâm đồ + siêu âm tim, X-quang ngực chờ gọi vào phòng; siêu âm tuyến giáp chờ duyệt, có 1 ảnh minh hoạ do Chrome vẽ.

Không duyệt kết quả nào. Chạy lại không tạo trùng: mỗi bước kiểm trạng thái hiện tại rồi mới làm tiếp. Cuối lần chạy script in mã bệnh nhân, số ca theo trạng thái và tài khoản xem được hàng đợi.
