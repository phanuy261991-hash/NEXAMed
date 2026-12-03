# HANDOFF — Luyện cài Linux/VPS/SaaS trên máy ảo — chốt phiên 2026-12-03

`master` = `5bae1ae0` (commit mã cuối `54625875`). **Có tài liệu CHƯA commit** (xem mục 2). Mã nguồn không đổi trong phiên này.

## 1. Đã xong trong phiên
- Sửa 2 lỗi tài liệu ở `docs/CURRENT.md` (đường dẫn gói beta.2, migration mới nhất `20261202090000_data_scope_created`).
- Dựng máy ảo VirtualBox `NEXAVPS` (Ubuntu Server 26.10, 2 CPU, 4 GB RAM, 30 GB, card 1 NAT + card 2 Host-only `192.168.56.101`, SSH `nexa@`) bằng `VBoxManage`, cài Docker Engine bằng `get.docker.com`, mở rộng LVM (`lvextend -r -l +100%FREE`).
- Luyện cài bộ cài `0.9.7` trên máy ảo, tất cả ĐẠT: kiểu "Tại phòng khám" (HTTP + `http://192.168.56.101`, không Caddy, cổng 443 đóng, reboot tự lên); kiểu "VPS" (tên miền giả `nexamed.test` + Caddy `local_certs`, đăng nhập `https://nexamed.test`); nâng cấp lên `0.9.8-beta.2`; Quay lui về `0.9.7`; Dọn gói cũ.
- Viết hướng dẫn: `docs/Deploy-Linux-VPS.md` (đầy đủ, có bảng Đã kiểm/chưa kiểm) và `docs/Deploy-SaaS.md` (đầy đủ, nhưng các bước SaaS còn ghi "Chưa kiểm"). `docs/Deploy.md` PHẦN 3 có liên kết sang hướng dẫn Linux.
- Chốt hướng: máy chủ trong LAN (Linux, NAS, VPS đặt trong LAN) = kiểu "Tại phòng khám" HTTP + IP, không Caddy; VPS ngoài Internet = kiểu "VPS" HTTPS, có Caddy (trình cài đặt tự chạy, không cài tay).

## 2. Việc đang dở / chờ
1. **Luyện kiểu SaaS trên máy ảo — ĐÃ XONG cuối phiên 03/12/2026** (cài, OTP, `admin.nexamed.test`, tạo công ty `phongkham01`, khách đăng nhập, khoá/mở khoá, cô lập tài khoản đều đạt; còn dọn: xoá dòng khoá `claude-vm-luyen` trong `~/.ssh/authorized_keys` và file `/etc/sudoers.d/nexa-luyen` của máy ảo, hoặc quay snapshot `sach-co-docker`; hosts máy dev có thêm `admin.nexamed.test` và `phongkham01.nexamed.test`). Ghi chú ban đầu của việc này: đã tạo chứng chỉ wildcard tự ký `C:\VM\saas-cert\fullchain.crt` + `privkey.key` (SAN `nexamed.test`, `*.nexamed.test`, hạn 03/12/2027; để NGOÀI repo). Máy ảo đã quay về snapshot `sach-co-docker` và đang chạy, nhưng snapshot đó KHÔNG có gói cài: phải chép lại zip (`scp C:\Projects\NEXAMed-demo-package\giao-khach-0.9.7\NEXAMed-0.9.7.zip nexa@192.168.56.101:~/`), `unzip -q ... -d ~/nexamed`, rồi theo `docs/Deploy-SaaS.md` Mục 1–8 + Phụ lục A. Còn phải thêm 2 dòng vào file hosts máy dev (`admin.nexamed.test`, `phongkham1.nexamed.test` → `192.168.56.101`). Cần ứng dụng xác thực OTP trên điện thoại (hoặc nhờ tính mã từ khoá bí mật). Làm xong thì cập nhật bảng "Đã kiểm / chưa kiểm" cuối `docs/Deploy-SaaS.md`, CHANGELOG, CURRENT.
2. **Commit tài liệu** (chưa được chủ dự án cho phép): `docs/Deploy-Linux-VPS.md`, `docs/Deploy-SaaS.md`, `docs/Deploy.md`, `docs/CHANGELOG.md`, `docs/CURRENT.md`, file bàn giao này (và việc gỡ bản bàn giao cũ). Quy ước: commit + push thẳng `master`, không PR.
3. Việc chờ cũ: phát hành `0.9.8` chính thức (xem DECISIONS #301; bản beta.2 chưa có #325); Let's Encrypt thật; NAS thật; việc ngoài ở `docs/CURRENT.md` mục "Đang chờ".

## 3. Trạng thái máy dev
- VirtualBox 7.2.22, máy `NEXAVPS` đang chạy. Snapshot (cây): `sach-co-docker` → `da-cai-0.9.7-vps` (đã cài kiểu VPS, `nexamed.test`) và `da-cai-0.9.7-lan` (đã cài kiểu LAN). Máy ảo đang ở nhánh `sach-co-docker`. Máy `GiaLap` có sẵn từ trước, không đụng.
- File hosts máy dev đã có dòng `192.168.56.101  nexamed.test` (bài luyện VPS). Dùng IP Host-only `192.168.56.101`.
- Gói thử: `C:\Projects\NEXAMed-demo-package\giao-khach-0.9.7\NEXAMed-0.9.7.zip` (1.124.469.788 byte) và `...\NEXAMed-0.9.8-beta.2` (thư mục). Bản thử của chủ dự án `C:\NEXAMed-onprem-test` (cổng 8081) KHÔNG đụng.
- Container Postgres dev `nexamed-postgres-1` (cổng 5433): nếu API không kết nối được thì `docker start nexamed-postgres-1`.

## 4. Bẫy đã gặp (đọc trước khi làm)
- Gõ lệnh nhầm cửa sổ: `mkdir`/`unzip` phải chạy TRONG máy ảo (dòng nhắc `nexa@nexavps`), không phải PowerShell máy dev.
- Chép gói từ Windows sang mất quyền chạy: sau khi chép đè, phải `chmod +x nexamed-setup.sh`.
- `docker compose ...` trong thư mục cài cần `sudo` (`.env` thuộc root).
- Sửa Caddyfile kiểu VPS giả: `sed -i '0,/^{$/s//{\n\tlocal_certs/' Caddyfile` lúc bước "Xin chứng chỉ HTTPS" đang chạy, rồi `sudo docker compose restart caddy` (đã xác nhận Caddy in "certificate obtained successfully" với `issuer: local`).
- Ubuntu chỉ dùng nửa ổ đĩa khi cài LVM: phải `lvextend` (ổ gốc ban đầu chỉ 13,67 GB).
- `openssl` của Git Bash lỗi vì biến `OPENSSL_CONF` trỏ file không có: đặt `OPENSSL_CONF` về file cấu hình tạm hoặc chạy trong máy ảo.
- `VBoxManage startvm` ngay sau `snapshot take` có thể báo máy bị khoá phiên: đợi vài giây rồi chạy lại.
- Shell ăn dấu `\` trong `node -e`: ghi script bằng công cụ Write rồi chạy tệp.

## 5. Quy ước giữ nguyên
Hội thoại tiếng Việt toàn bộ. Hướng dẫn viết step-by-step, chú thích ít, MỌI câu lệnh đóng khung code. Bản bàn giao này là bản duy nhất; bản cũ đã gỡ (xem git log nếu cần).
