# Triển khai NEXAMed kiểu SaaS (nhiều công ty trên một hệ thống)

Hướng dẫn từng bước. Một hệ thống tập trung, mỗi công ty một tên miền phụ `<mã>.<tên miền gốc>`, người vận hành đăng nhập ở `admin.<tên miền gốc>` bằng mật khẩu + mã OTP. Tài liệu nền: `docs/Deploy.md` mục 3.0, `docs/DECISIONS.md` #237, #238. Phần chuẩn bị máy chủ giống `docs/Deploy-Linux-VPS.md`.

**Trạng thái kiểm thử:** đã luyện trọn luồng trên máy ảo với tên miền giả (03/12/2026), xem mục "Đã kiểm / chưa kiểm" ở cuối. Trên hạ tầng thật (DNS wildcard + chứng chỉ wildcard hợp lệ) chưa kiểm.

## 0. Cần chuẩn bị

| Thứ | Ghi chú |
|---|---|
| Máy chủ Linux có Docker | Làm theo Phần 1, 2, 3 của `docs/Deploy-Linux-VPS.md` (cài Docker, chép gói, mở trình cài đặt). |
| Tên miền gốc | Ví dụ `tenmien.vn`. |
| DNS wildcard | Hai bản ghi loại A cùng trỏ về IP công khai của máy chủ: `tenmien.vn` và `*.tenmien.vn`. |
| Chứng chỉ wildcard | Hai file PEM: `.crt` (có cả chuỗi trung gian) và `.key` (không đặt mật khẩu). Chứng chỉ phải bao **cả** `*.tenmien.vn` **và** `tenmien.vn`, còn hạn. |
| Cổng | 80 và 443 mở từ Internet. Cổng 8090 của trình cài đặt KHÔNG mở ra ngoài (dùng `--tunnel`). |
| Ứng dụng xác thực | Google/Microsoft Authenticator trên điện thoại của người vận hành. |

Chứng chỉ wildcard thật thường xin bằng DNS-01 (nhà cung cấp tên miền, `acme.sh`, `certbot`...). Trình cài đặt chỉ nhận file có sẵn, không tự xin.

## 1. Mở trình cài đặt

Trong máy chủ:

```bash
cd ~/nexamed/NEXAMed-0.9.7
chmod +x nexamed-setup.sh
./nexamed-setup.sh --tunnel
```

Trên máy tính của bạn (PowerShell mới, giữ mở):

```powershell
ssh -L 8090:localhost:8090 nexa@<IP máy chủ>
```

Trình duyệt vào `http://localhost:8090`.

## 2. Điền trình cài đặt

1. **Kiểu triển khai:** chọn **Hệ thống SaaS**.
2. **Tên miền gốc:** ví dụ `tenmien.vn`.
3. **Chứng chỉ:** chọn file `.crt` và file `.key`. Trang kiểm tra ngay và hiện các tên trong chứng chỉ cùng ngày hết hạn. Lỗi thường gặp:
   - "Chứng chỉ không bao `*.tenmien.vn`" hoặc "không bao `tenmien.vn`": xin lại chứng chỉ có đủ hai tên.
   - "Khoá riêng không khớp": file `.key` không phải của `.crt` này.
   - "Không đọc được khoá riêng": khoá đang đặt mật khẩu, bỏ mật khẩu đi.
4. **Tài khoản người vận hành** (chỉ bạn): họ tên, tên đăng nhập, mật khẩu từ 12 ký tự (nhập hai lần).
5. **Sao lưu:** thư mục và giờ chạy.
6. Xem lại, bấm **Cài đặt**. Bước này tạo `.env`, Caddyfile, đặt chứng chỉ vào `certs/`, khởi động hệ thống.

## 3. Kích hoạt OTP

Ngay sau khi cài, trang hiện mã QR:

1. Mở ứng dụng xác thực trên điện thoại, quét mã QR.
2. Nhập mã 6 số đang hiện (đổi mỗi 30 giây), bấm **Xác nhận và tiếp tục**.

Làm ngay bây giờ: khu quản trị không có cách đặt lại OTP từ giao diện. Mã sai thì kiểm tra giờ trên điện thoại rồi thử mã mới.

## 4. Hoàn tất cài đặt

1. Tải file khoá hệ thống (`NEXAMed-khoa-he-thong.txt`) và cất nơi an toàn. Mất khoá thì các dữ liệu mã hoá (CCCD, thẻ BHYT, mật khẩu liên thông, OTP) không đọc lại được.
2. Tick xác nhận đã lưu khoá, bấm **Hoàn tất**.

## 5. Vào khu quản trị nền tảng

Trình duyệt vào:

```
https://admin.tenmien.vn
```

Đăng nhập bằng tên đăng nhập, mật khẩu đã đặt, rồi mã OTP 6 số. Khu này chỉ quản lý công ty, không xem được dữ liệu bệnh nhân.

## 6. Tạo công ty khách

Trong khu quản trị, bấm **Tạo công ty** và điền:

| Ô | Ghi chú |
|---|---|
| Tên công ty | Tên hiển thị. |
| Mã công ty | 3–30 ký tự, chữ thường, số, gạch ngang. **Đặt một lần, không đổi được.** Quyết định luôn địa chỉ `<mã>.tenmien.vn`. |
| Người liên hệ, số điện thoại | Bắt buộc. Email tuỳ chọn. |
| Tài khoản quản trị đầu tiên | Họ tên, tên đăng nhập (từ 3 ký tự). Mật khẩu tạm tự sinh. |
| Ghi chú nội bộ | Tuỳ chọn (ví dụ thông tin thanh toán). |

Bấm **Tạo công ty**. Trang kết quả hiện địa chỉ đăng nhập và **mật khẩu tạm một lần duy nhất**: chép ngay và gửi cho khách.

Khách mở `https://<mã>.tenmien.vn`, đăng nhập bằng tài khoản quản trị đầu tiên, đặt mật khẩu mới. Thêm khách mới là thêm một dòng trong hệ thống, **không phải** tạo DNS hay chứng chỉ mới, miễn là DNS wildcard và chứng chỉ wildcard đã có từ lúc cài. Trên máy chủ thật không cần sửa file hosts (file hosts ở Phụ lục A chỉ thay cho DNS wildcard khi luyện).

Khách chỉ dùng được địa chỉ tên miền phụ `<mã>.tenmien.vn`. Tên miền riêng của khách (ví dụ `phongkham.vn`) chưa được hỗ trợ.

## 7. Quản lý công ty

Ở trang chi tiết công ty:
- **Khoá công ty / Mở khoá công ty:** tạm ngưng hoặc cho dùng lại.
- **Đặt lại mật khẩu quản trị của công ty:** hiện mật khẩu tạm một lần.
- **Gói chức năng bổ sung:** bật/tắt công tắc của từng gói (hiện có "Tiêm chủng & vắc-xin") rồi bấm "Lưu"; thấy "Đã lưu." là xong. Tắt gói chỉ ẩn chức năng, dữ liệu đã ghi vẫn giữ. Nhân viên của công ty thấy thay đổi sau khi tải lại trang. Thao tác được ghi vào nhật ký vận hành.
- Sửa thông tin liên hệ và ghi chú nội bộ. Mã công ty và tên miền phụ không sửa được.

## 8. Gia hạn chứng chỉ wildcard

Trình cài đặt không tự gia hạn. Chứng chỉ Let's Encrypt chỉ sống 90 ngày và chứng chỉ wildcard phải xin bằng DNS-01, nên nên dựng một tác vụ định kỳ (`acme.sh`, `certbot` hoặc API của nhà cung cấp tên miền) để xin bản mới rồi làm các bước dưới đây. Tác vụ tự động này chưa có trong dự án và chưa kiểm thật. Trước khi hết hạn, trong thư mục cài ở máy chủ:

1. Ghi đè hai file bằng bản mới (vẫn phải bao `*.tenmien.vn` và `tenmien.vn`, khoá khớp):

```
certs/fullchain.crt
certs/privkey.key
```

2. Nạp lại Caddy:

```bash
sudo docker compose restart caddy
```

3. Mở `https://admin.tenmien.vn` kiểm tra ổ khoá và ngày hết hạn mới.

Caddy không chạy sau khi thay: `sudo docker compose logs caddy`, đặt lại bản cũ rồi restart.

## 9. Nâng cấp

Giống `docs/Deploy-Linux-VPS.md` Phần 5: chép gói mới đè vào thư mục cài, `chmod +x nexamed-setup.sh`, chạy lại `./nexamed-setup.sh --tunnel`, làm theo trang "Bản đang chạy và bản mới".

## Phụ lục A. Luyện trên máy ảo (tên miền giả `nexamed.test`)

Tên miền giả không xin được chứng chỉ thật, nên tạo chứng chỉ wildcard tự ký.

**1. Tạo chứng chỉ** trên máy Linux/Mac có `openssl` (hoặc trong máy ảo rồi `scp` file về máy tính):

```bash
openssl req -x509 -newkey rsa:2048 -nodes -keyout privkey.key -out fullchain.crt -days 365 \
  -subj "/CN=nexamed.test" -addext "subjectAltName=DNS:nexamed.test,DNS:*.nexamed.test"
```

Kiểm tra:

```bash
openssl x509 -in fullchain.crt -noout -subject -enddate -ext subjectAltName
```

Phải thấy `DNS:nexamed.test, DNS:*.nexamed.test`.

**2. File hosts của máy tính** (PowerShell quyền Administrator). File hosts không hỗ trợ ký tự đại diện, nên mỗi tên một dòng:

```powershell
Add-Content C:\Windows\System32\drivers\etc\hosts "192.168.56.101  admin.nexamed.test"
Add-Content C:\Windows\System32\drivers\etc\hosts "192.168.56.101  phongkham1.nexamed.test"
```

Nếu dòng `nexamed.test` đã có từ bài luyện VPS thì giữ nguyên. Mỗi công ty tạo thêm là thêm một dòng `<mã>.nexamed.test`. Lỗi `DNS_PROBE_FINISHED_NXDOMAIN` khi mở địa chỉ công ty nghĩa là mã trên thanh địa chỉ khác dòng trong hosts (ví dụ `phongkham01` so với `phongkham1`).

**3.** Làm Mục 1 đến 8 với tên miền gốc `nexamed.test`, mã công ty `phongkham1`.

**4. Cảnh báo chứng chỉ:** chứng chỉ tự ký nên trình duyệt báo "Not secure" ở từng địa chỉ. Bấm "Nâng cao" rồi tiếp tục, làm riêng cho `admin.nexamed.test` và `phongkham1.nexamed.test`.

## Phụ lục B. Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| Trang cài đặt báo chứng chỉ không bao `*.<tên miền>` | Chứng chỉ thiếu tên wildcard hoặc tên miền gốc. Tạo/xin lại đủ cả hai tên. |
| Mã OTP báo sai | Đồng bộ giờ điện thoại (bật giờ tự động), thử mã mới. |
| Mở `https://<mã>.<tên miền>` báo không tìm thấy | Công ty chưa tạo hoặc mã gõ sai. Mã công ty không có dấu, chữ thường. |
| Mở tên miền phụ không ra gì | DNS wildcard chưa đúng (`nslookup <mã>.tenmien.vn` phải ra IP máy chủ). Khi luyện: thiếu dòng trong hosts. |
| Caddy không chạy | `sudo docker compose logs caddy`. Thường do file `certs/` sai hoặc thiếu. |
| `docker compose ...: open .env: permission denied` | Thêm `sudo`. |

## Đã kiểm / chưa kiểm

| Việc | Kết quả |
|---|---|
| Chứng chỉ wildcard tự ký (`nexamed.test`) tạo được và có đủ hai tên | Đạt (03/12/2026) |
| Cài kiểu SaaS trên máy ảo (Ubuntu Server 26.10, Docker Engine, tên miền giả `nexamed.test`, bộ cài `0.9.7`) | Đạt (03/12/2026) |
| Kích hoạt OTP, đăng nhập khu quản trị `admin.<tên miền>` | Đạt (03/12/2026) |
| Tạo công ty, khách đăng nhập `<mã>.<tên miền>` và đặt mật khẩu mới | Đạt (03/12/2026, mã công ty `phongkham01`) |
| Khoá/mở khoá công ty | Đạt (03/12/2026) |
| Tài khoản khách và tài khoản vận hành không dùng chéo được giữa hai tên miền | Đạt (03/12/2026) |
| Đặt lại mật khẩu quản trị của công ty | Chưa kiểm trên máy ảo (đã kiểm khi phát triển, xem `docs/CHANGELOG.md`) |
| Thay chứng chỉ wildcard | Chưa kiểm |
| DNS wildcard + chứng chỉ hợp lệ trên hạ tầng thật | Chưa kiểm (chờ chọn nhà cung cấp) |
