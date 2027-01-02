# Kế hoạch gói chức năng bổ sung: Xét nghiệm, Hình ảnh, Nhiều chi nhánh, mã bản quyền

Lập 02/01/2027. Trạng thái: **mockup đã duyệt 02/01/2027; lát 1 xong (#378), lát 2 đến 4 chưa làm.** Nền có sẵn: lớp gói theo công ty ở `docs/DECISIONS.md` #341.

## 1. Chủ dự án đã chốt (02/01/2027)

| Việc | Chốt |
|---|---|
| Chia gói cận lâm sàng | **Hai gói**: Xét nghiệm (tự làm hoặc gửi đối tác), Hình ảnh & Thăm dò (siêu âm, X-quang, điện tim, DICOM) |
| Không mua gói | Bác sĩ vẫn in được phiếu chỉ định cho người bệnh đi làm ở nơi khác |
| Sản phụ khoa không có gói | Vẫn chạy, bớt phần siêu âm và xét nghiệm làm tại chỗ |
| Khách đang chạy khi nâng cấp | Bật sẵn cả hai gói cận lâm sàng; Nhiều chi nhánh bật cho công ty đang có từ 2 chi nhánh |
| Kết quả đã có khi tắt gói | Vẫn xem và in được ở hồ sơ người bệnh |
| Tắt gói khi còn phiếu dở dang | Chặn, báo số phiếu còn lại |
| Tắt Nhiều chi nhánh khi còn từ 2 chi nhánh | Chặn tới khi còn 1 |
| Số chi nhánh | Nhập số tối đa cho từng công ty, để trống là không giới hạn; dùng chung cho SaaS và bản cài tại phòng khám |
| Hết hạn tự động ở SaaS | Chưa làm, người vận hành tắt tay |
| Bản cài tại phòng khám | **Làm mã bản quyền luôn**. SaaS không dùng mã |
| Loại mã | **Vĩnh viễn** (mua đứt) và **có thời hạn** (báo trước 30 ngày; hết hạn khoá gói bổ sung, phần cơ bản vẫn chạy) |
| Hạn nâng cấp của mã vĩnh viễn | **12 tháng kể từ ngày mua.** Quá hạn vẫn dùng bản đang chạy vĩnh viễn, đủ gói; muốn cài bản mới hơn thì gia hạn (nhập mã mới). Nâng cấp trong hạn không phải nhập lại mã |
| Gắn với máy | Mã cấp cho đúng một máy chủ. Chép sang máy khác hoặc đổi máy phải cấp lại mã. **Khoá gói bổ sung ngay**, không có thời gian dùng tạm; khám, kê đơn, thu ngân vẫn chạy |
| Khách cũ chưa có mã | Giữ gói đang dùng, chỉ nhắc, không thời hạn |
| Ai nhập mã | Chỉ Quản trị viên |
| Công cụ cấp mã | Trên máy của chủ dự án, không nằm trong gói giao khách |

## 2. Gói nào gồm gì

Dựa vào loại dịch vụ kỹ thuật đã có (`LAB`, `IMAGING`, `FUNCTIONAL`, `PROCEDURE`).

| | Gói Xét nghiệm (`lab`) | Gói Hình ảnh & Thăm dò (`imaging`) | Luôn có |
|---|---|---|---|
| Menu | Xét nghiệm, Gửi mẫu đối tác | CĐHA & Thăm dò CN | Phiếu chỉ định |
| Chỉ định làm tại phòng khám | Dịch vụ `LAB` | Dịch vụ `IMAGING`, `FUNCTIONAL` | Thủ thuật (`PROCEDURE`); mọi chỉ định ra ngoài |
| Danh mục | Chỉ số xét nghiệm, mẫu bệnh phẩm, giá đối tác | Mẫu kết quả hình ảnh | Dịch vụ kỹ thuật (lọc theo loại còn dùng) |
| Công tắc đi kèm | Quét đủ ống, Dùng đối tác xét nghiệm | Dùng tệp DICOM | |
| Sản phụ khoa | Xét nghiệm sàng lọc làm tại chỗ, NIPT gửi đối tác | Phiếu siêu âm sản phụ khoa | Hồ sơ thai, khám thai, mốc khám |

- Menu "Tra cứu kết quả" hiện khi có ít nhất một gói.
- Gói dịch vụ, gói thai sản có dịch vụ thuộc gói đang tắt: không bán mới được, báo rõ dịch vụ nào. Gói đã bán trước đó vẫn dùng hết được vì việc tắt gói đã bị chặn khi còn phiếu dở dang hoặc gói đã thu tiền chưa dùng hết.
- Báo cáo cận lâm sàng vẫn mở được để xem số liệu cũ nếu công ty đã có dữ liệu.

## 3. Cách chặn

- **Theo dịch vụ, không chỉ theo màn hình**: phiếu chỉ định chứa lẫn nhiều loại, nên máy chủ kiểm loại của từng dòng làm tại chỗ được thêm mới. Dòng cũ của phiếu đang mở không bị chặn.
- Hàng đợi, nhập, duyệt, gửi mẫu: `@RequireModulePack` như gói Tiêm chủng, HTTP 409 `MODULE_NOT_ENABLED`.
- Các đường đọc và in kết quả theo người bệnh **không** chặn theo gói; quyền và che kết quả nhạy cảm giữ nguyên.
- **Số chi nhánh** kiểm ở máy chủ khi thêm chi nhánh và khi dùng lại chi nhánh đã ngưng. Khoá dòng gói trong cùng transaction để hai người bấm cùng lúc không vượt số.
- Không có gói Nhiều chi nhánh nghĩa là tối đa 1 chi nhánh. Chỉ một nguồn số liệu, không để "có gói" và "số tối đa" mâu thuẫn.

## 4. Hai cách cấp gói

| | SaaS | Cài tại phòng khám (LAN, VPS) |
|---|---|---|
| Ai cấp | Người vận hành, ở khu quản trị nền tảng | Nhà cung cấp phát hành mã bản quyền |
| Khách tự đổi được không | Không | Không, mã có chữ ký số nên sửa là hỏng |
| Cần Internet | Có sẵn | Không |
| Hiệu lực | Ngay, nhân viên tải lại trang | Ngay sau khi nhập mã |
| Nhật ký | Nhật ký vận hành và nhật ký công ty | Nhật ký công ty |

Cả hai đi qua cùng một lớp đọc gói; màn hình và chốt chặn không cần biết đang chạy kiểu nào.

## 5. Mã bản quyền

- **Ký bằng Ed25519** có sẵn trong Node, không thêm thư viện. Khoá công khai nằm trong phần mềm; khoá bí mật chỉ ở máy của nhà cung cấp, không vào repo, không vào gói giao khách.
- **Nội dung mã**: số bản quyền, tên phòng khám, mã cài đặt, mã máy, loại mã, ngày mua, hạn nâng cấp, ngày hết hạn (nếu có), các gói, số chi nhánh tối đa, ngày cấp. Không có dữ liệu người bệnh.
- **Gắn với mã cài đặt** (sinh từ `tenant_id`) **và mã máy**. Phục hồi bản sao lưu trên chính máy đó thì mã vẫn dùng được; sang máy khác phải cấp lại mã.
- **Chưa giải quyết**: API chạy trong Docker nên không đọc thẳng được mã phần cứng, còn `.env` thì chép được. Phải chọn nguồn mã máy và bổ sung mockup (loại mã, ngày hết hạn, mã máy) trước khi viết.
- **Hạn nâng cấp so với ngày phát hành của bản mới**, không so với đồng hồ máy: bản phát hành trong hạn thì cài lúc nào cũng được. Trình cài đặt kiểm và báo TRƯỚC khi đổi bất cứ thứ gì, không để hệ thống dừng giữa chừng.
- **Mã máy không được tự đổi khi nâng cấp, khởi động lại hay cập nhật Windows/Docker**: sai máy là khoá ngay, nên nhận nhầm sẽ làm ngừng xét nghiệm, siêu âm của khách đang dùng đúng.
- **Kiểm chữ ký mỗi khi đọc gói** (có nhớ đệm), nên sửa thẳng cơ sở dữ liệu không mở được gói.
- **Nhập mã** ở trình cài đặt hoặc ở Quản trị › Cấu hình hệ thống › Bản quyền: dán chữ hoặc chọn tệp. Mã mới thay mã cũ; mã bớt gói vẫn phải qua các chốt chặn ở mục 1.
- **Chưa có mã thì phòng khám vẫn khám được**: đặt lịch, tiếp nhận, khám, kê đơn, thu ngân, kho, 1 chi nhánh. Không bao giờ khoá phần cơ bản hay dữ liệu đã có.
- **Giới hạn phải chấp nhận**: không ngăn được người có toàn quyền máy chủ sửa chính phần mềm, hoặc giả mã máy. Hai việc này ràng buộc bằng hợp đồng.
- **Rủi ro lớn nhất là khoá bí mật**: mất thì không cấp mã mới được cho bản đã giao; lộ thì người khác tự cấp được. Phải giữ hai bản ở hai nơi, có mật khẩu.

## 6. Cần đổi cơ sở dữ liệu (đã duyệt)

- `tenant_module`: thêm `limit_value` (số nguyên, trống là không giới hạn), dùng cho `multi_branch`.
- Bảng mới `tenant_license`: mã đã nhập, số bản quyền, ngày cấp, người nhập; đủ 8 cột bắt buộc, RLS theo công ty. Dữ liệu chung cả công ty, không theo chi nhánh.
- Migration bật gói cho khách đang chạy theo mục 1.

## 7. Các lát làm

1. **Xong** (#378). Hai gói Xét nghiệm, Hình ảnh: khai báo, migration, chặn ở máy chủ, ẩn ở giao diện.
2. Nhiều chi nhánh kèm số tối đa, khu quản trị SaaS.
3. Mã bản quyền: ký, kiểm, màn Bản quyền, trình cài đặt, công cụ cấp mã.
4. Kiểm trọn: cài mới, nâng cấp từ bản cũ, SaaS.

Không phát hành khi mới xong lát 1 hoặc 2, vì trình cài đặt sẽ đổi cách chọn gói ở lát 3.

**Phải thử ở mỗi lát**: công ty khác và chi nhánh khác không ảnh hưởng nhau; gọi thẳng API khi gói tắt; nâng cấp không mất menu nào; mã sửa một ký tự, mã của phòng khám khác; hai người thêm chi nhánh cùng lúc; LAN HTTP không Internet.
