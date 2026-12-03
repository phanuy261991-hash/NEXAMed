# Triển khai NEXAMed trên máy chủ Linux (LAN, NAS, VPS)

Hướng dẫn từng bước, đã chạy thật trên máy ảo Ubuntu Server 26.10 + Docker Engine (03/12/2026, gói `0.9.7`): cả kiểu "Tại phòng khám" (HTTP + IP) lẫn kiểu "VPS" (HTTPS, tên miền giả + chứng chỉ nội bộ). Tài liệu tổng thể ở `docs/Deploy.md`; tài liệu này chỉ gồm các bước làm theo. Mục "Đã kiểm / chưa kiểm" ở cuối cho biết chỗ nào đã chạy thật.

## 0. Chọn kiểu cài

| Máy chủ đặt ở đâu | Truy cập bằng | Kiểu chọn ở trình cài đặt | Phần |
|---|---|---|---|
| Trong mạng LAN phòng khám (máy chủ Linux, NAS, VPS đặt trong LAN) | `http://<IP máy chủ>`, không HTTPS | **Tại phòng khám** | 4A |
| VPS ngoài Internet | `https://<tên miền>` | **VPS riêng của khách** | 4B |

Các phần 1, 2, 3, 5 giống nhau cho cả hai kiểu.

## 1. Chuẩn bị máy chủ

Yêu cầu: Ubuntu Server (khuyên bản LTS), 2 CPU, RAM từ 4 GB, ổ đĩa từ 30 GB, có SSH.

**1.1. Cài Docker** (SSH vào máy chủ rồi chạy):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
sudo apt-get install -y unzip
exit
```

SSH vào lại, kiểm tra:

```bash
docker version
```

Phải thấy cả "Client" và "Server".

**1.2. Kiểm tra ổ đĩa.** Ubuntu có thể chỉ dùng một nửa ổ đĩa:

```bash
df -h /
```

Cột `Avail` dưới 15 GB thì mở rộng ra hết ổ:

```bash
sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv
df -h /
```

**1.3. Tường lửa (chỉ VPS ngoài).** Mở cổng 22, 80, 443 ở tường lửa của nhà cung cấp VPS, và nếu bật `ufw`:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Cổng 8090 của trình cài đặt KHÔNG mở ra ngoài.

## 2. Chép gói cài sang máy chủ

Trên máy tính của bạn (PowerShell), thay `<IP>` bằng IP máy chủ:

```powershell
scp C:\đường-dẫn\NEXAMed-0.9.7.zip nexa@<IP>:~/
```

Trong máy chủ:

```bash
mkdir ~/nexamed
unzip -q ~/NEXAMed-0.9.7.zip -d ~/nexamed
cd ~/nexamed/NEXAMed-0.9.7 && ls
```

Cảnh báo `appears to use backslashes as path separators` là bình thường. `ls` phải thấy `nexamed-setup.sh`, `docker-compose.yml`, `images`, `VERSION`.

## 3. Mở trình cài đặt

Trong máy chủ:

```bash
chmod +x nexamed-setup.sh
./nexamed-setup.sh --tunnel
```

Giữ nguyên cửa sổ này. Mở cửa sổ PowerShell MỚI trên máy tính của bạn:

```powershell
ssh -L 8090:localhost:8090 nexa@<IP>
```

Giữ cửa sổ đó mở, rồi vào trình duyệt:

```
http://localhost:8090
```

## 4A. Kiểu "Tại phòng khám" (LAN, NAS, HTTP + IP)

1. Chọn kiểu **Tại phòng khám**.
2. **Địa chỉ truy cập:** IP máy chủ trong LAN (ví dụ `192.168.1.50`).
3. **Cổng web:** `80`. Nếu bị chiếm (NAS thường chiếm 80/443) trang tự gợi ý `8080`.
4. Điền tên phòng khám, họ tên và tên đăng nhập quản trị viên.
5. Chọn thư mục sao lưu và giờ chạy, xem lại, bấm **Cài đặt**.
6. Sang Phần 5.

Các máy khác trong LAN mở `http://<IP máy chủ>` (thêm `:8080` nếu dùng cổng 8080). Nên đặt IP cố định cho máy chủ (DHCP reservation trong router).

**Kiểm tra sau khi cài** (trong thư mục cài, trên máy chủ):

```bash
sudo docker compose ps
```

Phải thấy `api`, `web`, `postgres` và container sao lưu đang chạy, **không có `caddy`**. Từ máy khác, `http://<IP>` mở ra trang đăng nhập; cổng 443 đóng, không có HTTPS. Khởi động lại máy chủ (`sudo reboot`) thì hệ thống tự lên lại, không cần chạy lệnh.

NAS (Synology/QNAP): cài Container Manager/Container Station và bật SSH trước, các bước còn lại như trên. Chưa kiểm trên NAS thật.

## 4B. Kiểu "VPS riêng" (HTTPS, tên miền thật)

**Chuẩn bị DNS** (trước khi cài): tạo bản ghi loại A trỏ tên miền về IP công khai của VPS, rồi kiểm tra:

```powershell
nslookup phongkham.tenmien.vn
```

Phải ra đúng IP VPS.

Ở trình cài đặt:

1. Chọn kiểu **VPS riêng của khách**.
2. **Tên miền:** tên miền thật. **Email:** email thật (nhận thư nhắc chứng chỉ).
3. Dòng tên miền ở bước kiểm tra phải **xanh**, cổng 80 và 443 xanh. Đừng tick "vẫn tiếp tục".
4. Điền tên phòng khám, quản trị viên, thư mục sao lưu, bấm **Cài đặt**.
5. Bước "Xin chứng chỉ HTTPS" chờ tối đa 3 phút. Caddy tự xin và tự gia hạn chứng chỉ Let's Encrypt, không cần làm thêm. Không xoá volume `caddy_data`.
6. Sang Phần 5.

Chưa kiểm với Let's Encrypt thật.

## 5. Sau khi cài

Trang kết quả hiện địa chỉ, tên đăng nhập và **mật khẩu tạm, chỉ hiện một lần**:

1. Chép mật khẩu tạm ra nơi an toàn.
2. Tải file bàn giao `.txt` (và file khoá hệ thống nếu trang yêu cầu).
3. Tick "đã lưu", bấm **Hoàn tất**. Trình cài đặt tự đóng.
4. Mở địa chỉ hệ thống, đăng nhập, đặt mật khẩu mới (từ 12 ký tự).

Kiểm tra hệ thống đang chạy (trong thư mục cài, cần `sudo` vì `.env` thuộc quyền root):

```bash
sudo docker compose ps
```

Nâng cấp sau này: chép gói mới, giải nén ĐÈ vào cùng thư mục cài (nơi có `.env`, trình cài đặt nhận ra "nâng cấp" nhờ file này). Gói đi từ Windows sang nên file script mất quyền chạy, phải cấp lại:

```bash
cd ~/nexamed/NEXAMed-0.9.7
chmod +x nexamed-setup.sh
./nexamed-setup.sh --tunnel
```

Rồi mở đường hầm như Phần 3 và làm theo trang "Bản đang chạy và bản mới".

## Phụ lục A. Luyện trên máy ảo VirtualBox (không có VPS thật)

Dùng khi muốn tập cài trước. Máy ảo Ubuntu Server: 2 CPU, 4 GB RAM, đĩa 30 GB, card 1 NAT, card 2 Host-only.

Tạo máy ảo bằng lệnh (PowerShell, đã có ISO Ubuntu Server):

```powershell
$vb = "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe"
& $vb createvm --name NEXAVPS --ostype Ubuntu_64 --register
& $vb modifyvm NEXAVPS --memory 4096 --cpus 2 --vram 16 --graphicscontroller vmsvga --boot1 dvd --boot2 disk
& $vb modifyvm NEXAVPS --nic1 nat --nic2 hostonly --hostonlyadapter2 "VirtualBox Host-Only Ethernet Adapter"
& $vb createmedium disk --filename "$env:USERPROFILE\VirtualBox VMs\NEXAVPS\NEXAVPS.vdi" --size 30720
& $vb storagectl NEXAVPS --name SATA --add sata --controller IntelAhci
& $vb storageattach NEXAVPS --storagectl SATA --port 0 --device 0 --type hdd --medium "$env:USERPROFILE\VirtualBox VMs\NEXAVPS\NEXAVPS.vdi"
& $vb storageattach NEXAVPS --storagectl SATA --port 1 --device 0 --type dvddrive --medium "C:\đường-dẫn\ubuntu-server.iso"
```

Cài Ubuntu (nhớ tick **Install OpenSSH server**), đăng nhập, xem IP card Host-only (`192.168.56.x`):

```bash
ip -4 a
```

Rồi làm Phần 1, 2, 3 với IP đó. Kiểu **Tại phòng khám** (4A) chạy được ngay: địa chỉ truy cập là IP Host-only, cổng web `80`, mở `http://192.168.56.101` từ máy tính.

**Snapshot để tập lại.** Tắt máy ảo gọn (`sudo poweroff`), rồi trong VirtualBox: `NEXAVPS` → **Snapshots** → **Take**. Nên chụp ba mốc: sau khi cài Docker + mở rộng ổ đĩa + chép gói (`sach-co-docker`), sau khi cài xong kiểu LAN, sau khi cài xong kiểu VPS. Quay về một snapshot khi muốn làm lại từ mốc đó.

**Luyện kiểu VPS (4B) với tên miền giả:**

1. Thêm vào file hosts của máy tính (PowerShell quyền Administrator):

```powershell
Add-Content C:\Windows\System32\drivers\etc\hosts "192.168.56.101  nexamed.test"
```

2. Ở trình cài đặt chọn kiểu VPS, tên miền `nexamed.test`, tick "vẫn tiếp tục" ở bước DNS, bấm **Cài đặt**.
3. Khi bước "Xin chứng chỉ HTTPS" bắt đầu chạy, mở cửa sổ SSH thứ hai vào máy ảo:

```bash
cd ~/nexamed/NEXAMed-0.9.7
sed -i '0,/^{$/s//{\n\tlocal_certs/' Caddyfile
sudo docker compose restart caddy
sudo docker compose logs caddy --tail 15
```

Log phải có `certificate obtained successfully` với `"issuer":"local"`.

4. Mở `https://nexamed.test`, chấp nhận cảnh báo chứng chỉ ("Nâng cao" rồi "Tiếp tục").

Máy khác muốn vào máy ảo: đổi card 2 sang Bridged (`VBoxManage modifyvm NEXAVPS --nic2 bridged --bridgeadapter2 "<tên card mạng>"`) và thêm dòng hosts với IP mới trên từng máy.

## Phụ lục B. Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| `mkdir`/`unzip` báo "not recognized" | Đang gõ trong PowerShell của máy tính. Phải SSH vào máy chủ trước (dòng lệnh bắt đầu bằng `nexa@...`). |
| `chmod: cannot access 'nexamed-setup.sh'` | Chưa `cd ~/nexamed/NEXAMed-0.9.7`. |
| `./nexamed-setup.sh: Permission denied` | Script mới chép đè mất quyền chạy: `chmod +x nexamed-setup.sh`. |
| `docker compose ...: open .env: permission denied` | Thêm `sudo` trước lệnh. |
| `permission denied` với Docker khi chạy `nexamed-setup.sh` | `groups` phải có `docker`. Thiếu thì `exit` rồi SSH vào lại. |
| Ổ gốc chỉ còn vài GB | Chạy `sudo lvextend -r -l +100%FREE /dev/ubuntu-vg/ubuntu-lv` (mục 1.2). |
| Bước "Xin chứng chỉ HTTPS" báo lỗi | VPS thật: kiểm tra DNS và cổng 80/443 rồi bấm Thử lại. Máy ảo luyện: làm bước 3 của Phụ lục A. |
| Quên mật khẩu quản trị | `sudo docker compose run --rm -e ADMIN_USERNAME=<tên> migrate pnpm run db:reset-admin-password` (chi tiết ở `docs/Deploy.md`). |

## Đã kiểm / chưa kiểm (03/12/2026, máy ảo VirtualBox, Ubuntu Server 26.10, gói 0.9.7)

| Việc | Kết quả |
|---|---|
| Cài Docker bằng `get.docker.com` trên Ubuntu 26.10 | Đạt |
| Kiểu "Tại phòng khám": cài, `http://<IP>` đăng nhập được, không có Caddy, cổng 443 đóng | Đạt |
| Kiểu "VPS" với tên miền giả + `local_certs`: Caddy cấp chứng chỉ nội bộ, `https://nexamed.test` đăng nhập được, cổng 80 chuyển sang 443 | Đạt |
| Khởi động lại máy chủ, hệ thống tự lên lại (kiểu LAN) | Đạt |
| Nâng cấp `0.9.7` → `0.9.8-beta.2` (kiểu LAN): tự sao lưu, áp migration, dữ liệu và đăng nhập còn nguyên | Đạt |
| Quay lui về `0.9.7` sau khi nâng cấp: schema về bản cũ, đăng nhập lại được (phiên cũ hết hạn, trang đăng nhập hiện lời nhắn) | Đạt |
| Dọn gói cũ: tệp ảnh của một bản cũ chép thêm vào `images/` hiện "Sẽ dọn", dọn xong còn giữ bản đang chạy + bản mới trong gói, bản sao lưu nâng cấp không bị xoá | Đạt |
| Let's Encrypt thật (VPS có IP công khai + tên miền thật) | Chưa kiểm |
| NAS Synology/QNAP thật | Chưa kiểm |
