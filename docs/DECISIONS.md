# Decisions — NEXAMed

Quyết định kiến trúc/nghiệp vụ đã chốt, ngoài những gì đã nằm sẵn trong `CLAUDE.md` và `.claude/docs/`. Không sửa lại quyết định cũ trong file này — nếu quyết định đổi, thêm mục mới ghi rõ "thay thế mục #N".

## Các phần cũ (lưu trữ)

File này chứa các quyết định MỚI NHẤT (từ #341, 12/12/2026). Quyết định cũ hơn nằm ở `docs/archive/` — **chỉ mở khi cần tra một số cụ thể** (tham chiếu kiểu `docs/DECISIONS.md #114` vẫn đúng: không thấy ở đây thì tìm trong archive):

- `docs/archive/DECISIONS-001-099.md` — #001–#099 (nền tảng, auth, bệnh nhân, đặt lịch, tiếp nhận, khám bệnh, thu ngân giai đoạn đầu)
- `docs/archive/DECISIONS-100-179.md` — #100–#179 (Sổ quỹ, Ví tạm ứng, Kho Thuốc GĐ1–3, chốt ca...)
- `docs/archive/DECISIONS-180-229.md` — #180–#229 (Công nợ NCC, Kho GĐ4–5, cận lâm sàng, lịch làm việc, mẫu in...)
- `docs/archive/DECISIONS-230-241.md` — #230–#241 (danh mục theo tenant, chi nhánh Đợt 1–4, SaaS, trình cài đặt, quản lý phiên bản, khoá đăng nhập, giao diện/độ đậm chữ, kê đơn liều lẻ)
- `docs/archive/DECISIONS-242-252.md` — #242–#252 (mã đơn thuốc theo Bộ Y tế + liên thông, thẻ BHYT S2-04, đo hiệu năng/bảo mật SaaS, OTP + đổi mã công ty, nét chữ ô nhập, vá thư viện, NestJS 11, tăng tốc/phân trang hai danh sách trong ngày, kiểm proxy HTTPS)
- `docs/archive/DECISIONS-253-268.md` — #253–#268 (Node 26, lỗi/mất mạng/chống ghi trùng, khoá đăng nhập thông minh, quét quyền, khoá mã hoá, cạn bể kết nối, Loại/Nhóm dịch vụ, đóng ca bác sĩ, nhãn bì thuốc, quản lý giá)
- `docs/archive/DECISIONS-269-290.md` — #269–#290 (Hồ sơ bệnh án MS 15/BV-01 + Số lưu trữ, gợi ý theo cơ quan, mẫu in Bệnh án, hộp báo lỗi, quy đổi đơn vị kho, Excel Dịch vụ kỹ thuật, hệ thống báo cáo + Tổng quan theo vai trò, Khách không làm dịch vụ, logo, Hẹn tái khám, Trung tâm báo cáo 39 báo cáo, Cập nhật phần mềm, báo cáo Bệnh nhân/Chuyên môn/Chất lượng)
- `docs/archive/DECISIONS-291-295.md` — #291–#295 (gửi mẫu xét nghiệm cho đối tác, sổ công nợ NCC có lọc ngày, nâng zod 4, CI Chromium, quét quyền params/custom)
- `docs/archive/DECISIONS-301-312.md` — #301–#312 (trình cài đặt dọn gói cũ + SemVer, màu chữ xám, tốc độ chuyển trang + force_custom_plan, mật khẩu tạm, Nhập Excel nhiều bước cho mọi chức năng, lịch sử đăng nhập, Excel Bệnh nhân/Bảng giá/Lịch làm việc/Thuốc & Vật tư)
- `docs/archive/DECISIONS-313-323.md` — #313–#323 (công tắc CCCD từ 18 tuổi, font Be Vietnam Pro, bộ lọc popup, nhập chỉ số từ PDF, hộp Diễn biến, chọn phòng làm việc, biểu đồ sinh hiệu, banner dị ứng, dữ liệu mẫu nội khoa, giao diện Lịch hẹn, phạm vi "Do tôi tạo")
- `docs/archive/DECISIONS-324-332.md` — #324–#332 (lưới Lịch làm việc, danh mục thuốc quy mô lớn, dữ liệu mẫu công ty mới, loại thu chi hệ thống, gói Nhi N0–N1 và kế hoạch)
- `docs/archive/DECISIONS-296-300.md` — #296–#300 (cạn bể kết nối, Vật tư y tế + tiêu hao theo dịch vụ + lãi gộp, Yêu cầu cấp hàng + Đơn đặt hàng NCC, tab Hình ảnh & Tài liệu GĐ1–GĐ3 + Đính ảnh + DICOM, thanh tab màn khám)
- `docs/archive/DECISIONS-333-340.md` — #333–#340 (tăng trưởng WHO, kiểm soát liều, nhật ký, hoạt chất và tương tác thuốc hai tầng, khoảng tham chiếu theo tuổi, bảng danh sách dùng chung)

**Quy ước**: chỉ ghi quyết định mới vào file này. Khi file này vượt ~150 KB thì cắt phần cũ nhất sang một file `docs/archive/DECISIONS-<từ>-<đến>.md` mới và thêm dòng liên kết ở đây (xem `CLAUDE.md`, mục "Quy ước tài liệu dài").

---

## 341 — N4 Tiêm chủng: các điểm chủ dự án chốt qua câu hỏi (12/12/2026; chủ dự án DUYỆT mockup cùng ngày bằng "chốt mockup")

Mockup: https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC (19 màn; thêm H menu "Bán gói tiêm", K tạo gói nhanh ở màn khám, L in danh sách đã chốt). Trả lời 6 giả định của bàn giao 12/12/2026:

- **Nhãn "Trong gói" / "Tiêm lẻ"** bắt buộc hiện trên MỌI dòng tiêm: chỉ định của bác sĩ, phiếu in, hàng đợi tiêm, hộp ghi mũi, theo dõi sau tiêm. Mũi vắc-xin trùng mũi còn lại của gói đã mua thì mặc định TỰ GẮN VÀO GÓI; chuyển sang tiêm lẻ phải ghi lý do.
- **Menu "Tiêm chủng"** gồm: Hàng đợi tiêm · **Bán gói tiêm** (menu riêng) · Theo dõi sau tiêm. "Bán gói tiêm": tư vấn tạo gói theo nhu cầu trên gói mẫu → người mua là bệnh nhân đã có hồ sơ (chọn trong danh sách) hoặc khách mới (tạo hồ sơ tối thiểu: họ tên, ngày sinh, giới tính, người giám hộ, SĐT) → in danh sách đã chốt → "Chốt gói & chuyển Thu ngân" (gói trạng thái Chờ thanh toán) → Thu ngân thu thì gói gán vào hồ sơ bệnh nhân. Ở màn khám bác sĩ có 3 đường: tiêm lẻ, mũi từ gói đã mua, tạo gói nhanh tại màn khám (hoặc mở menu Bán gói tiêm).
- **Quyền**: quyền riêng "Bán gói tiêm" cấp theo vai trò. **Chiết khấu**: mặc định theo gói mẫu, người bán hạ thêm trong mức tối đa gói mẫu cho phép, mỗi lần ghi nhật ký.
- **Lịch từng mũi**: mặc định CHỈ NGÀY DỰ KIẾN trong gói; có công tắc "Tự đặt lịch hẹn thật" (loại "Tiêm chủng", mặc định TẮT) cho phòng khám cần.
- **Mũi trong gói không tiêm được**: trả mũi về gói, đặt lịch lại, KHÔNG hoàn tiền. **Hoàn tiền**: tiêm lẻ hoàn theo dòng; gói chưa tiêm mũi nào hoàn CẢ GÓI; gói đã tiêm từ 1 mũi trở lên KHÔNG hoàn, các mũi còn lại chỉ BẢO LƯU (không hoàn lẻ trong gói).
- **Hạn dùng**: gói có hạn theo gói mẫu (vd 12 tháng từ ngày thanh toán), mũi bảo lưu theo hạn đó. **Gói chờ thanh toán** tự huỷ sau N ngày (cấu hình, mặc định 7; giữ lịch sử, không xoá cứng). **Gói trùng** vắc-xin với gói còn mũi: cảnh báo, vẫn cho bán.
- **Đổi sản phẩm sau khi mua gói**: chênh lên thu thêm ở Thu ngân, chênh xuống giữ nguyên giá gói (không hoàn); luôn ghi lý do. **Phòng tiêm**: giữ khái niệm phòng + bàn.
- **Phiếu xác nhận sau tiêm**: màn Theo dõi sau tiêm có nút "In phiếu xác nhận" (mockup màn M): in mũi vừa tiêm (sản phẩm, lô, giờ, vị trí, Trong gói/Tiêm lẻ), thời gian theo dõi, tình trạng sau tiêm + mô tả, chữ ký người nhà/người giám hộ và điều dưỡng. Bản ký quét lên tab "Hình ảnh & Tài liệu" của bệnh nhân (#299). Nội dung dặn dò do phòng khám cấu hình, KHÔNG tự viết lời khuyên y khoa.
- **Cấu trúc đã chốt (12/12/2026)**: (a) thêm loại mặt hàng "Vắc-xin" vào bảng `drug` + tầng "sản phẩm vắc-xin" (tên thương mại, hãng, nước SX, trỏ về vắc-xin phòng bệnh) — tái dùng thẻ kho append-only/lô/HSD/FEFO/phiếu xuất kho; (b) lớp "gói chức năng bổ sung" = bảng công tắc mô-đun THEO CÔNG TY + cột chọn gói ở trình cài đặt / SaaS (gói tắt: ẩn menu/tab, API 409; chưa làm phân gói tính tiền đầy đủ). **Thứ tự làm**: thành phần bảng dùng chung (#340) → N4 (dùng luôn thành phần mới) → đổi dần các bảng cũ.


**Lát 1 của N4 — lớp "gói chức năng bổ sung" theo công ty — ĐÃ LÀM (12/12/2026, chưa commit lúc ghi)**:

- **Dữ liệu**: bảng `tenant_module` (migration `20261212130000_tenant_module`), một dòng theo (công ty, mã gói); gói chưa có dòng hoặc đã tắt = TẮT. Mã gói khai báo ở `packages/shared/src/module-pack.ts` (hiện có `vaccination`); thêm gói = thêm một dòng ở đó và ở `apps/web/src/features/module-pack/module-pack-choices.ts`.
- **Chặn ở máy chủ**: `@RequireModulePack('<gói>')` ở controller → gói tắt trả HTTP 409 `MODULE_NOT_ENABLED` (lỗi `ModuleNotEnabledError` ở core, ánh xạ ở `domain-exception.filter.ts`). `GET /clinic/modules` cho giao diện biết gói nào đang bật; web ẩn menu/tab qua `useModulePackEnabled` / `ModulePackGate`. Chỉ ẨN, dữ liệu đã ghi vẫn giữ.
- **Ghi duy nhất một chỗ**: `infrastructure/persistence/tenant-module.helper.ts` (kèm `audit_log` hành động `tenant_module.updated`, chỉ dòng thật sự đổi). Bốn đường vào đều dùng chung hàm này: (1) tạo công ty bằng `db:seed:pilot-tenant` (`TENANT_MODULES`), (2) `db:set-tenant-modules` cho công ty đã cài (`TENANT_ID` + `TENANT_MODULES`; `TENANT_MODULES_ACTION=show` chỉ đọc), (3) `PUT /platform/tenants/:id/modules` ở khu quản trị SaaS (nhật ký nền tảng `platform.tenant_modules_changed` + nhật ký công ty), (4) trình cài đặt.
- **Trình cài đặt (LAN/VPS)**: bước mới "Gói chức năng bổ sung" giữa "Thông tin" và "Sao lưu" (không chọn sẵn gói nào; SaaS không có bước này vì nhà vận hành bật ở khu quản trị). Hệ thống ĐÃ cài: khối "Gói chức năng bổ sung" ở bước "Bản đang chạy" (đọc gói đang bật, Lưu gói không nâng cấp, không dừng dịch vụ) — cách vào này do AI chọn vì mockup không vẽ màn riêng; **chủ dự án ĐỒNG Ý (12/12/2026, "làm đi")**.
- **Khu quản trị SaaS**: panel "Gói chức năng bổ sung" ở trang chi tiết công ty (công tắc + Lưu, "Đã lưu.", lỗi giữ nguyên công tắc).
- **Đã kiểm**: API `tenant-module-http` 5 ca + `tenant-module.helper.spec` 3 ca + `platform-saas-http` + ma trận quyền (2 route mới) + nhãn nhật ký; web 1082; setup 152; `typecheck` + `lint` + `db:check-schema` toàn cục sạch (12/12/2026). Chrome LAN: trình cài đặt `setup-modules-check.cjs` 37/37 + `setup-specialty-check.cjs` 16/16; panel SaaS `platform-modules-check.cjs` 25/25 (máy chủ giả bằng route, không ghi dữ liệu). `ModulePackGate` chưa có màn dùng — kiểm Chrome ở màn N4 đầu tiên.

**Chốt thêm (12/12/2026, chủ dự án) — TIỀN CỦA MŨI TIÊM (thay phương án "Dịch vụ khám + cờ tiêm chủng" đã bị bỏ trong cùng ngày)**: sản phẩm vắc-xin KHÔNG có "dịch vụ tính tiền" riêng; chỉ nối với MẶT HÀNG KHO (`drug`, loại Vắc-xin), giá nằm ở mặt hàng (giá bán mặc định hoặc bảng giá có thời hạn) như thuốc. "Khám sàng lọc trước tiêm" vẫn là Dịch vụ khám bình thường ở Tiếp nhận (được phép giá 0 đồng). **Thu tiền tách khỏi trừ kho**: (1) bác sĩ ký chỉ định tiêm → khách đóng tiền ở Thu ngân, dòng hoá đơn lấy giá theo sản phẩm, CHỐT giá lúc ký, kho chưa đụng; (2) điều dưỡng chọn lô lúc tiêm (FEFO gợi ý, đổi lô phải ghi lý do) → bấm "Ký & bắt đầu theo dõi" mới tạo Phiếu xuất kho trừ đúng lô, phiếu này KHÔNG thu tiền (loại phiếu xuất mới "Xuất tiêm chủng", cùng khuôn `SERVICE_CONSUMPTION`/`INTERNAL_ALLOCATION`). Cần thêm MỘT nguồn dòng hoá đơn "dòng chỉ định tiêm" (ràng buộc "đúng 1 trong N nguồn" của `invoice_line` mở thêm một nguồn, như Cận lâm sàng đã làm ở #212) và xử lý ở các chỗ đang đọc nguồn dòng (hoàn tiền, báo cáo doanh thu tính từ `dueAmount`, in hoá đơn) — làm CÙNG lát chỉ định tiêm, không làm ở lát danh mục. Gói tiêm trả trước đi theo cùng mô hình (thu theo chỉ định/gói, trừ kho lúc tiêm), không cần dịch vụ riêng. Mockup N4 giữ nguyên luồng "thu tiền → hàng đợi → chọn lô lúc tiêm"; cột "Dịch vụ tính tiền" ở màn Danh mục vắc-xin (bảng Sản phẩm) BỎ khi code. Cách vào "Cấu hình gói" của trình cài đặt: chủ dự án đồng ý (đã ghi ở trên).

**Lát 2b — sản phẩm vắc-xin + loại mặt hàng "Vắc-xin" — ĐÃ LÀM phần máy chủ (12/12/2026, chưa commit)**: chủ dự án chốt (hỏi 12/12/2026): loại "Vắc-xin" là loại THỨ 3 của mặt hàng kho (`drug_item_type` thêm `VACCINE`, migration riêng `20261212150000` vì Postgres không dùng giá trị enum mới trong cùng transaction); BẢNG GIÁ xếp vắc-xin chung nhóm "Thuốc" (`itemKind` `DRUG`, không thêm nhóm), báo cáo kho ghi nhãn "Vắc-xin" riêng. Bảng nối `vaccine_product` (`vaccine_id`, `drug_id`; migration `20261212151000`; mỗi mặt hàng chỉ thuộc MỘT vắc-xin, gỡ = xoá mềm). Quy tắc: mặt hàng Vắc-xin TẠO MỚI bắt buộc quản lý theo lô + số đăng ký lưu hành (chọn lô lúc tiêm), không khai hoạt chất, KHÔNG đổi sang/khỏi loại này sau khi tạo; KHÔNG lọt vào hàng "bán được" (`sellableOnly` loại hẳn `VACCINE` — kê đơn, bán lẻ, phát thuốc không thấy vắc-xin; tiền mũi tiêm vẫn thu theo chỉ định tiêm). Mã mặt hàng dùng chung dãy `DRUG` (không thêm tiền tố VX). Xuất Excel Thuốc & Vật tư không gồm vắc-xin (mẫu nhập chỉ có Thuốc/Vật tư). API: `POST /vaccines/:id/products` (nối), `DELETE /vaccines/:id/products/:drugId` (gỡ), `GET /vaccines` trả kèm `products`; lỗi `VACCINE_PRODUCT_ALREADY_LINKED` (409). Test `vaccine-product-http.spec` 13 ca. CÒN: màn Danh mục vắc-xin + tab "Vắc-xin" ở Kho + kiểm Chrome LAN (lát 2c), nạp lịch tiêm BYT.

**Lát 2c — giao diện vắc-xin — ĐÃ LÀM (12/12/2026, chưa commit)**: (1) pill "Vắc-xin & lịch tiêm" ở Danh mục Chuyên môn (quyền `vaccine_catalog.read`, ẩn khi gói tắt, bọc `ModulePackGate`): danh sách + tìm, thêm vắc-xin (Enter lưu, "Lưu và nhập tiếp"), sửa tên/phòng bệnh/tạm tắt, bảng "Sản phẩm" (gắn mặt hàng kho loại Vắc-xin chưa thuộc vắc-xin nào / gỡ có xác nhận), bảng lịch mũi kẻ ô (lưu thay cả lịch; kiểm tại chỗ từng hàng). (2) Form "Thêm mặt hàng" ở Danh mục Thuốc & Vật tư có loại Vắc-xin khi gói bật: ẩn Phân nhóm VTYT/mã quốc gia, "quản lý theo lô" khoá bật, bắt buộc Số đăng ký + Nước SX. (3) Tồn kho: ô lọc "Loại" (Thuốc/Vật tư/Vắc-xin) chỉ khi gói bật, truyền xuống API `itemType` (cả Excel + in theo bộ lọc). **Lệch mockup đã báo chủ dự án**: bỏ cột "Dịch vụ tính tiền" (đã chốt), "Tên thương mại" = tên mặt hàng kho, cột "Dùng" chỉ đọc (tình trạng mặt hàng kho), thêm cột "Nhắc lại" ở bảng lịch, tiêu đề bảng theo #340; Cột "Lô gần hết hạn nhất (FEFO)"/panel "Lô của …" của mockup Tồn kho BỎ (chủ dự án chốt 14/12/2026): đã có sẵn view "Cảnh báo hạn dùng", tab "Tồn kho theo lô" ở Danh mục thuốc (sắp theo hạn), xuất kho chọn lô theo FEFO — vắc-xin dùng lại. Kiểm Chrome LAN thật (công ty thử riêng, gói bật/tắt): `scripts/ui-audit/vaccine-catalog-check.cjs` + `vaccine-product-check.cjs` đạt hết; bắt được và sửa lỗi nhãn "Vắc-xin" ngắt 2 dòng ở cột Loại.

**Lát 2d — nạp sẵn lịch tiêm chủng mở rộng của BYT (14/12/2026, chưa commit)**: nguồn DUY NHẤT là Điều 1 khoản 1 **Thông tư 10/2024/TT-BYT** ngày 13/06/2024 (hiệu lực 01/08/2024, thay TT 38/2017), đọc từ bản ký số trên `vanban.chinhphu.vn` (docid=210413, PDF quét 5 trang) — 16 dòng vắc-xin trẻ em cho 11 bệnh, chép đúng từng mốc, KHÔNG suy diễn. Dữ liệu thuần ở `packages/core/src/vaccine/byt-schedule.ts` (`BYT_VACCINE_SCHEDULES`, mỗi mục có `sourceRef` ghi đúng mục của thông tư), người nạp `seedTenantBytVaccines` ở `apps/api/src/infrastructure/persistence/` — "tạo nếu thiếu theo (`source='BYT'`, `source_ref`), không ghi đè, không xoá", chạy lại an toàn, gọi từ 3 chỗ sẵn có khi gói `vaccination` đang bật: tạo công ty ở Khu quản trị SaaS, `PUT /platform/tenants/:id/modules`, script `db:seed:pilot-tenant` và `db:set-tenant-modules`. Chủ dự án chốt 14/12/2026: **KHÔNG nạp lịch uốn ván cho phụ nữ có thai** (4 trường hợp theo tiền sử, một vắc-xin chỉ có một lịch mũi) — bác sĩ tự nhập; vắc-xin dịch vụ ngoài chương trình (HPV, phế cầu, cúm, thuỷ đậu, não mô cầu) không thuộc văn bản này nên phòng khám tự thêm. Bác sĩ vẫn phải đối chiếu (banner "nguồn BYT" trên màn danh mục).

**Lát 3 — gói tiêm: chủ dự án chốt qua câu hỏi (14/12/2026)**:

- **Thu tiền gói**: hoá đơn loại mới "Gói tiêm" gắn BỆNH NHÂN, không cần lượt khám (nới `invoice.encounter_id` chỉ cho loại này) + nguồn dòng hoá đơn "dòng gói tiêm". Doanh thu tính lúc thu như mọi hoá đơn; hoàn tiền/in/báo cáo đi chung đường cũ. (Nguồn "dòng chỉ định tiêm" vẫn làm ở lát chỉ định tiêm.)
- **Mũi bắt đầu**: chưa có sổ mũi tiêm nên người bán chỉnh "từ mũi" cho từng vắc-xin (mặc định theo gói mẫu); khi có sổ thì hệ thống tự gợi ý từ sổ.
- **Chi nhánh**: gói mẫu CHUNG công ty; gói bán theo chi nhánh bán (tiền thuộc chi nhánh đó). Mũi của gói TIÊM ĐƯỢC Ở MỌI CHI NHÁNH (gói đi theo bệnh nhân, trừ kho chi nhánh tiêm); chi nhánh khác thấy gói và mũi còn lại nhưng số tiền bị che.
- **Cách tính giá gói mẫu**: hai cách — "Tổng các mũi trừ chiết khấu %" và "Giá cố định". Gói riêng khác gói mẫu thì tính theo cách tổng trừ chiết khấu.
- **Dòng "Chọn khi bán"**: đơn giá hiện "từ <giá thấp nhất trong các sản phẩm của vắc-xin>", tổng/giá gói mẫu ghi "tạm tính"; giá thật chốt khi người bán chọn sản phẩm. Giá luôn lấy từ mặt hàng kho (giá bán mặc định / bảng giá có thời hạn).
- **Cấu hình** (số ngày gói chờ thanh toán tự huỷ, mặc định 7; công tắc "Tự đặt lịch hẹn thật", mặc định TẮT): khối "Tiêm chủng" ở Cấu hình phòng khám, chỉ hiện khi gói bật.
- **Quyền gói mẫu**: dùng lại `vaccine_catalog.read` / `vaccine_catalog.manage`. Quyền "Bán gói tiêm" là quyền riêng (đã chốt ở trên).

**Lát 3a — gói tiêm mẫu (xong 14/12/2026)**: bảng `vaccine_pack_template` + `_item` (ERD v2.14), API `/vaccine-pack-templates`, màn "Gói tiêm" ở Danh mục Chuyên môn (mockup G). Giá gói KHÔNG lưu, tính lúc đọc từ giá hôm nay. Lệch mockup G có chủ ý: thêm công tắc "Đang dùng" (gói ngừng bán không xoá được vì gói đã bán trỏ về); "Giá cố định" thay ô chiết khấu bằng ô "Giá gói"; nút "Huỷ" + "Lưu và nhập tiếp" khi thêm mới (quy ước form); dòng chưa có giá ghi "Chưa có giá". Lát 3b: bán gói (H), in (L), hoá đơn "Gói tiêm", gói đã mua (I), tự huỷ.

**Lát 3b — tiền gói vào sổ sách: chủ dự án chốt (14/12/2026)**. Khi tra code thấy 82 truy vấn (19 file: sổ quỹ, chốt ca, doanh thu, Tổng quan, ví…) lấy chi nhánh qua `invoice → encounter.branch_id`, nên hoá đơn gói (không có lượt khám) sẽ rơi khỏi sổ sách mà không báo lỗi. Chốt:

- **`invoice.branch_id` NOT NULL cho MỌI hoá đơn** (composite FK `(tenant_id, branch_id)`, migration điền sẵn từ lượt khám cho hoá đơn cũ), chuyển toàn bộ truy vấn lọc chi nhánh của hoá đơn/thanh toán sang cột này. Mỗi báo cáo bị đổi phải có test chốt chặn: hoá đơn gói xuất hiện đúng chi nhánh bán, chi nhánh khác không thấy.
- **Sổ quỹ / Sổ thu chi**: tách dòng và nhóm "Thu tiền gói tiêm" / "Hoàn tiền gói tiêm", cả Excel lẫn bản in.
- **Báo cáo doanh thu**: nhóm riêng "Gói tiêm", ghi nhận lúc thu (từ `dueAmount` như mọi hoá đơn); hoàn tiền trừ vào kỳ hoàn; Excel + in.
- **Kiểm bằng ca thật** (chủ dự án yêu cầu): đi trọn luồng bán → thu ở Thu ngân → in → hoàn/huỷ trên Chrome LAN + API + DB, đối chiếu số tiền ở hoá đơn, sổ quỹ, chốt ca, doanh thu, Tổng quan.
- **Bước nền XONG 14/12/2026** (ERD v2.15): kèm `invoice.patient_id` NOT NULL (hoá đơn gói gắn bệnh nhân, chốt ở trên) — cùng lối với `branch_id` cho mọi hoá đơn. FK 4 cột `(tenant_id, encounter_id, branch_id, patient_id)` → `encounter` (ON UPDATE CASCADE theo gộp hồ sơ) chặn lệch ở CSDL. Còn lại cho bước hoá đơn gói: truy vấn hoá đơn theo NGÀY đang lấy mốc `encounter.checked_in_at` (Thu ngân trong ngày, doanh thu ghi nhận, chưa thu) phải có mốc riêng cho hoá đơn không lượt khám; gộp hồ sơ phải chuyển cả hoá đơn/gói không lượt khám.

**Lát 3b — luồng bán gói: chủ dự án chốt qua câu hỏi (14/12/2026)**:

- **Nháp**: khách mới lưu nháp thì thông tin tạm (họ tên, ngày sinh, giới tính, người giám hộ, SĐT) nằm trong nháp, CHỈ tạo hồ sơ bệnh nhân lúc "Chốt gói". Nháp hiện ở tab "Gói chờ thanh toán" với nhãn "Nháp" (mọi người bán cùng chi nhánh thấy, mở lại để sửa/chốt), tự huỷ cùng hạn N ngày như gói chờ thanh toán.
- **Số phiếu `GT-…`** sinh khi lưu nháp hoặc in lần đầu (bản in L luôn có số); nháp bị huỷ thì số bỏ qua.
- **Thu ngân**: hoá đơn gói chờ thu hiện ở tab "Chưa thu" của MỌI ngày cho tới khi thu/huỷ/tự huỷ, có nhãn "Gói tiêm". **Thu đủ một lần** mới kích hoạt gói (mọi hình thức Thu ngân đang có, kể cả trừ ví); không đặt cọc.
- **Gói đã chốt chưa thu**: người bán được "Sửa" (mở lại, hoá đơn chờ thu cập nhật theo) và "Huỷ" bắt buộc lý do; giữ lịch sử.
- **Quyền "Bán gói tiêm"** mặc định: Lễ tân, Bác sĩ, Quản trị phòng khám (không cấp Điều dưỡng).
- **Tab I (Gói tiêm đã mua)**: làm ĐỦ "Sửa gói", "Đổi ngày", "Đổi sản phẩm" trong lát 3b (đổi sản phẩm chênh lên tạo hoá đơn thu thêm, chênh xuống giữ giá; luôn ghi lý do).
- **Ngày dự kiến** tính lại lúc thu: mũi đầu = muộn nhất của (ngày sinh + tuổi tối thiểu, ngày thu); mũi sau = muộn nhất của (ngày sinh + tuổi tối thiểu, mũi trước + khoảng cách tối thiểu); ngày người bán chỉnh tay giữ nếu còn hợp lệ.
- **"Sắp đến"**: số ngày CẤU HÌNH ĐƯỢC ở khối "Tiêm chủng" của Cấu hình phòng khám (mặc định 7); quá ngày dự kiến chưa tiêm hiện "Quá hẹn".
- **Tab "Gói đã bán hôm nay"** = gói đã THU TIỀN hôm nay tại chi nhánh đang xem.
- **Công tắc "Tự đặt lịch hẹn thật"**: lịch hẹn loại "Tiêm chủng" KHÔNG gán bác sĩ (bác sĩ trực hôm đó khám sàng lọc lúc tiếp nhận) và KHÔNG có giờ, chỉ đặt theo ngày. Đổi schema (chủ dự án đồng ý): `appointment.doctor_id` cho NULL CHỈ với loại Tiêm chủng (CHECK) + cờ "cả ngày". Màn Lịch hẹn hiện **dải riêng "Tiêm chủng cả ngày: N lượt" đầu ngày** (bấm mở danh sách), không chiếm ô bác sĩ; chế độ Danh sách ghi "Cả ngày" / "—"; cuối ngày chưa đến thì tính vắng mặt. **Cần mockup nhỏ cho dải này, duyệt rõ ràng rồi mới code.**

**Lát 3b mục 2a — hoá đơn "Gói tiêm" ở Thu ngân (15/12/2026, ERD v2.17)**. Tự chọn khi làm, đã báo chủ dự án:

- **Đường riêng theo id hoá đơn**: API `billing/pack-invoices/:invoiceId` (xem, thu, thu ví, nạp + thu ví, huỷ thu, hoàn, lưu tạm, in — cùng quyền đường lượt khám), web `/billing/pack/:id` dùng lại màn chi tiết hoá đơn. Loại khác / chi nhánh khác / công ty khác → 404.
- **Không chiết khấu ở Thu ngân** cho hoá đơn gói (giá gói đã chốt lúc bán, hạ thêm làm ở màn bán) — `VACCINE_PACK_INVOICE_DISCOUNT` (409). Không hoàn từng dòng (cả gói là một dòng).
- **Hoàn tiền khi hoá đơn đã thu** (không cần huỷ lượt khám); chặn "đã tiêm mũi nào" thêm cùng lát ghi nhận mũi tiêm.
- **Trạng thái gói đi theo tiền trong CÙNG transaction** qua port nhận `tx` (`VACCINE_PACK_BILLING_PORT`): thu → `PAID` + hạn dùng + ngày dự kiến tính lại từ ngày thu; huỷ thu → `PENDING_PAYMENT`; hoàn → `REFUNDED`. Gói sai trạng thái → `VACCINE_PACK_STATE` (409), thao tác tiền lùi theo.
- Báo cáo tiền (doanh thu, báo cáo ngày, Tổng quan, sổ quỹ tách nhóm) CHƯA tính hoá đơn gói — làm ở mục 2b.

**Lát 3b mục 2b — tiền gói tiêm trong báo cáo (15/12/2026)**. Không đổi schema. Tự chọn khi làm, đã báo chủ dự án:

- **Nhóm doanh thu thứ 5 "Gói tiêm"** (`VACCINE_PACK`, dòng hoá đơn có `source_vaccine_pack_id`) ở Tổng quan chủ phòng khám, Doanh thu (theo kỳ, theo dịch vụ), Báo cáo ngày, Toàn hệ thống — màn hình, Excel và bản in.
- **Ghi nhận theo ngày THU** (mốc = lần thu sớm nhất còn hiệu lực; huỷ thu thì mất mốc). Gói đã hoàn không ghi nhận, tiền hoàn trừ ở thực thu theo ngày hoàn. Gói chưa thu vào "Phiếu chưa thu" theo ngày chốt gói.
- **Nhóm chỉ hiện khi công ty bật gói Tiêm chủng HOẶC có tiền gói tiêm** trong kỳ — công ty không dùng không thấy thêm cột 0.
- **Sổ quỹ tách dòng** "Thu tiền gói tiêm" / "Hoàn tiền gói tiêm" (`VACCINE_PACK_PAYMENT`/`_REFUND`); Báo cáo dòng tiền thêm nhóm "Thu tiền gói tiêm" khi có phát sinh.
- Không tính hoá đơn gói vào: doanh thu theo bác sĩ (gói không gắn bác sĩ), "dịch vụ dùng nhiều" trên Tổng quan, cảnh báo chất lượng "phiếu chưa thu của lượt khám cũ".

**Lát 3b mục 4 — quyền "Bán gói tiêm" (16/12/2026)**: `vaccine_pack.sell` (một quyền, cột "Đặc quyền mở rộng", nhóm mới "Tiêm chủng" ở màn Vai trò & Phân quyền cùng "Danh mục vắc-xin"); mặc định Lễ tân, Bác sĩ, Quản lý phòng khám phạm vi Toàn bộ (lọc chi nhánh ở máy chủ), Điều dưỡng không. Lễ tân KHÔNG có `vaccine_catalog.read`, nên API của màn bán (mục 5) phải tự trả gói mẫu/sản phẩm dưới `vaccine_pack.sell`. **Menu "Tiêm chủng › Bán gói tiêm" và quyền đi kèm (`PERMISSION_COMPANIONS`) làm cùng màn bán ở mục 5**: menu không trỏ tới trang chưa có; quyền đi kèm lấy từ quét vai trò tuỳ biến trên màn thật.

**Lát 3b mục 5 — màn "Bán gói tiêm" (16/12/2026, chủ dự án chốt qua câu hỏi)**: chia 3 lát — **5a** màn bán 3 tab (H tư vấn, H2 chờ thanh toán, H3 đã bán hôm nay) + in danh sách (L) + menu + API; **5b** tab "Gói tiêm đã mua" ở hồ sơ (I); **5c** "Đổi sản phẩm" + hoá đơn thu thêm. Menu: nhóm riêng **"Tiêm chủng" ngay sau "Cận lâm sàng"**, hiện khi công ty bật gói Tiêm chủng VÀ có `vaccine_pack.sell`; chỉ có "Bán gói tiêm" ("Hàng đợi tiêm", "Theo dõi sau tiêm" ẩn tới khi làm). Mockup H2/H3 vẽ thêm, chủ dự án DUYỆT 16/12 (cùng canvas https://claude.ai/artifact/SRn9t99kuWYLiJZg678nNC).

**Mục 5a — tự chọn khi làm, đã báo chủ dự án**:

- **API dưới `vaccine_pack.sell`** (`/vaccine-packs`: `catalog`, `other-doses`, danh sách theo tab, xem, tạo, sửa, huỷ): catalog trả gói mẫu + vắc-xin + sản phẩm + giá (kể cả mục đã tắt, để mở lại nháp cũ), lễ tân không cần `vaccine_catalog.read`. Guard (`@RequirePermission`, `@RequireModulePack`) gắn TỪNG route — gắn ở cấp class thì guard không đọc được, trả 401. Chi nhánh khác / công ty khác → 404.
- **Giá và ngày dự kiến tính ở web để hiện ngay** (khai song song với core vì web không import giá trị từ shared); máy chủ tính lại khi lưu và khi thu — số máy chủ là số chốt.
- **Chốt gói**: khách mới thì tạo hồ sơ bệnh nhân lúc chốt dưới `vaccine_pack.sell` (không cần `patient.create`); khách mới ≥ 18 tuổi khi công ty bật "Bắt buộc CCCD" (#313) → 400. Gói chờ thu mở lại để sửa thì khoá người mua + gói mẫu; hoá đơn chờ thu cập nhật theo. Tự huỷ: hiện hạn mặc định 7 ngày, việc tự huỷ chạy ở mục 6.
- **Enter trong form = "Lưu nháp"** (không chốt): chốt đẩy hoá đơn sang Thu ngân nên phải bấm nút rõ ràng.
- `other-doses` trả thêm `latestWeightGram` (cân nặng gần nhất) cho dòng gợi ý dưới ô người mua.
- Quyền đi kèm `vaccine_pack.sell` → `patient.read` (tìm người mua), `reference_catalog.read` (tên hãng/nước sản xuất); quét vai trò tuỳ biến ĐẠT.
- **Khác mockup**: nút thao tác ở danh sách là biểu tượng (Mở / In / Huỷ, Xem / In) thay chữ, theo bảng #340; mở gói thì nút "Huỷ phiên tư vấn" đổi thành "Thôi sửa"; dòng thêm ngoài mẫu ghi "Thêm ngoài mẫu"; tiêu đề bảng không viết hoa (#340); đầu trang không hiện tên chi nhánh (công ty 1 chi nhánh không đổi giao diện).

**Mục 5b — tab "Tiêm chủng › Gói tiêm đã mua" ở hồ sơ bệnh nhân (16/12/2026, chủ dự án chốt 6 câu qua câu hỏi, mockup I)**:

- **Tab "Tiêm chủng"** chỉ hiện khi công ty bật gói Tiêm chủng và người xem có quyền xem. Bên trong tạm chỉ có "Gói tiêm đã mua (n)" + nút "Bán gói tiêm"; "Sổ mũi tiêm" ẩn tới khi làm ghi mũi tiêm.
- **Quyền mới `vaccine_pack.read`** ("Xem gói tiêm đã mua"): mặc định Lễ tân, Bác sĩ, Điều dưỡng, Quản lý phòng khám; quyền đi kèm `patient.read`, `reference_catalog.read`. "Đổi ngày" và "Sửa gói" cần `vaccine_pack.sell`.
- **Gói hiện ở hồ sơ**: trên cùng là gói đã thu còn hạn + gói chờ thu (nhãn "Chờ thu"). Gói hết hạn / đã hoàn vào mục thu gọn "Gói đã kết thúc (n)". Nháp và gói đã huỷ không hiện. Số trên nút = gói đang dùng + chờ thu.
- **Chi nhánh**: gói đi theo người bệnh nên hiện gói của MỌI chi nhánh (tên chi nhánh chỉ ghi khi công ty có từ 2 chi nhánh). Gói của chi nhánh người xem không được gán thì che giá, đơn giá, số hoá đơn; bản in bỏ cột đơn giá và phần tiền.
- **"Sửa gói"** chỉ có ở gói chờ thu, mở màn Bán gói tiêm đúng gói đó. Gói đã thu sửa từng mũi bằng "Đổi ngày"; "Đổi sản phẩm" làm ở 5c.
- **"Đổi ngày"** (bắt buộc lý do): máy chủ xem trước (`GET …/items/:itemId/reschedule-preview`). Ngày sớm hơn tuổi tối thiểu, khoảng cách với mũi trước hoặc hôm nay thì chặn và báo ngày sớm nhất. Mũi sau vi phạm khoảng cách thì tự lùi (ngày chỉnh tay giữ nếu còn hợp lệ); hộp xác nhận liệt kê trước các mũi bị lùi.
- **In**: dùng lại bản in L. Gói đã thu có tiêu đề "DANH SÁCH GÓI TIÊM CHỦNG", số hoá đơn, ngày thu, hạn dùng và ngày dự kiến hiện tại của từng mũi.
- **Tự chọn khi làm**: chỉ chi nhánh bán gói đổi ngày được (chi nhánh khác → 404). Ngày rơi sau hạn dùng gói thì chặn. Gói đã hết hạn không đổi ngày. Lý do lưu ở nhật ký thao tác (`vaccine_pack.dose_rescheduled`), không thêm cột. Tình trạng mũi: Dự kiến / Sắp đến (≤ 7 ngày) / Quá hẹn; "Đã tiêm"/"Đang theo dõi" có khi làm ghi mũi tiêm. Gói chờ thu chỉ hiện "Dự kiến" vì lịch tính lại lúc thu tiền.
- **Khác mockup**: chưa có "Sổ mũi tiêm", "Đổi sản phẩm", trạng thái "Đã tiêm"/"Đang theo dõi" (lát sau); tiến độ luôn "0 / n mũi". Dòng chú thích cuối thẻ trong mockup không đưa vào giao diện.
- **Bỏ chú thích mockup ở màn nghiệp vụ** (chủ dự án nhắc 16/12): dòng hướng dẫn/giải thích chép từ mockup không đưa vào giao diện, trừ dòng giải thích chức năng ở màn cấu hình. Đã bỏ ở màn Bán gói tiêm (gợi ý gói mẫu, khung "Gói đang tư vấn chỉ thuộc người mua này", hướng dẫn cuối trang, ghi chú khách mới, mô tả dưới 2 tab danh sách, phần giải thích trong dải "Đang sửa gói"). Giữ: dòng trạng thái, cảnh báo, thông tin người mua, ghi chú hậu quả trong hộp xác nhận, điều khoản trên tờ in.

**Mục 5c — "Đổi sản phẩm" một mũi của gói đã thu + phiếu thu thêm (16–17/12/2026, chủ dự án chốt 6 câu qua câu hỏi, mockup I2/I3/I4 ĐÃ DUYỆT)**:

- **Bảng riêng `vaccine_pack_change`** (một dòng một mũi đổi). Chênh dương → phiếu "Gói tiêm – thu thêm" ở Thu ngân: loại hoá đơn vẫn `VACCINE_PACK`, dòng hoá đơn dùng nguồn MỚI `invoice_line.source_vaccine_pack_change_id` (một phiếu gom mọi mũi của một lần đổi).
- **Sản phẩm mới chỉ áp khi thu xong** phiếu thu thêm; trước đó mũi giữ sản phẩm cũ, hiện "Chờ thu thêm". Thu nhầm ("Đánh dấu chưa thu") → mũi về sản phẩm + đơn giá cũ, lần đổi về chờ thu; mũi đã đổi tiếp sau lần đó thì chặn (`VACCINE_PACK_CHANGE_LOCKED`).
- **Tiền chênh** = giá lẻ hôm nay của sản phẩm mới − đơn giá đã chụp của mũi, KHÔNG áp chiết khấu gói. Chênh ≤ 0 → đổi ngay, không thu, không hoàn (nút "Đổi sản phẩm"). Đơn giá ghi lại cho mũi sau khi đổi = giá đã trả (lớn hơn trong hai giá), đổi sang hàng rẻ hơn không làm giảm.
- **Phạm vi**: mũi đang chọn + ô "Đổi cả các mũi sau cùng vắc-xin" (bật sẵn); bỏ qua mũi đang chờ thu, mũi đã dùng đúng sản phẩm mới. Mũi đang chờ thu không đổi tiếp được.
- **"Huỷ đổi"** (bắt buộc lý do): huỷ lần đổi chờ thu của mũi cùng mọi mũi chung phiếu thu thêm và huỷ phiếu đó; phiếu đã thu thì 409. Tự huỷ sau 7 ngày làm ở mục 6 (cột `cancel_source = 'AUTO'` để sẵn).
- **Hoàn cả gói** ở Thu ngân hoàn kèm mọi phiếu thu thêm ĐÃ THU trong cùng thao tác (lần đổi → `REFUNDED`) và huỷ phiếu thu thêm chưa thu (lần đổi → `CANCELLED`, nguồn `PACK_REFUND`). Phiếu thu thêm không hoàn riêng. Phiếu gói đã có lần đổi (chưa huỷ) thì không "Đánh dấu chưa thu".
- **Chi nhánh**: lần đổi kế thừa chi nhánh qua gói (không cột `branch_id`); chỉ chi nhánh bán gói đổi / huỷ đổi được (chi nhánh khác → 404), phiếu thu thêm thuộc chi nhánh đó. Hồ sơ ở chi nhánh không được gán che tiền chênh, số phiếu và giá sản phẩm mới.
- **Quyền**: dùng `vaccine_pack.sell` (không thêm quyền). Nhật ký: `vaccine_pack.product_change_requested`, `.product_changed` (thu xong), `.product_change_reverted` (thu nhầm), `.product_change_cancelled`.
- **Thu ngân**: phiếu thu thêm giữ tiêu đề "Phiếu thu gói tiêm" + nhãn "Thu thêm", dải khách ghi "Đổi sản phẩm ngày … · phiếu gốc …", bảng "Đổi sản phẩm trong gói" có dòng phụ "Giá lúc bán … · giá hiện tại …". Hoá đơn gói tiêm bỏ ô "Lý do chiết khấu". Hộp "Hoàn tiền gói" liệt kê thêm phiếu thu thêm đã thu và tổng trả lại. Danh sách Thu ngân ghi nhãn "Thu thêm". Hoá đơn trả thêm `createdAt`.
- **Khác mockup**: giá sản phẩm trong ô chọn nằm cuối nhãn ("… · 390.000 đ") thay vì canh phải (ô chọn dùng chung không có cột giá); dòng "đổi từ …" chỉ ghi tên sản phẩm cũ (không kèm hãng · nước); phiếu thu thêm có thêm khối "Phiếu thu gói …" phía trên (khối phiếu khác sẵn có của Thu ngân).
- **Sửa kèm**: ô chọn dùng chung (`Combobox`) bấm Esc khi danh sách đang mở chỉ đóng danh sách, không đóng hộp thoại chứa nó.

**Mục 6 — Tự huỷ gói tiêm chưa thu + mục "Tiêm chủng" ở Cấu hình phòng khám (17/12/2026, chủ dự án chốt 4 câu qua câu hỏi, duyệt bố cục)**:

- **Cấu hình theo công ty** (`tenant_setting`, không migration): "Số ngày giữ gói chờ thanh toán" (`vaccine_pack_hold_days`) và 'Báo "Sắp đến" trước ngày dự kiến' (`vaccine_dose_soon_days`), mặc định 7, mỗi ô 1–30 ngày; lưu cần `clinic_config.update`. Mục "Tiêm chủng" chỉ hiện khi công ty bật gói Tiêm chủng.
- **Mốc tự huỷ** = đầu ngày (00:00 giờ Việt Nam) của ngày ghi trên màn: gói chờ thu tính từ lúc chốt, nháp tính từ lần sửa cuối, lần đổi sản phẩm chờ thu thêm tính từ lúc đổi. Tính lúc đọc từ cấu hình hiện tại → đổi số ngày áp ngay cho mọi gói đang chờ.
- **Tự huỷ gói**: trạng thái `CANCELLED`, `cancel_source = 'AUTO'`, người huỷ trống ("Hệ thống"), lý do "Quá N ngày chưa thanh toán", huỷ kèm hoá đơn chờ thu; giữ lịch sử. **Tự huỷ lần đổi**: huỷ phiếu thu thêm chưa thu, mũi giữ sản phẩm cũ. Hồ sơ ghi "Tự huỷ dd/mm" dưới nhãn "Chờ thu thêm". Nhật ký: `vaccine_pack.auto_cancelled`, `vaccine_pack.product_change_auto_cancelled`.
- **Job** chạy mỗi 15 phút + một lần 2 phút sau khi máy chủ khởi động (máy on-prem tắt qua đêm). Mỗi gói/lần đổi một transaction riêng, khoá lạc quan → chạy thừa vô hại.
- **Khác câu chốt**: câu hỏi ghi "chạy mỗi giờ", làm mỗi 15 phút để gói huỷ gần đúng 00:00 hơn. Công tắc "Tự đặt lịch hẹn thật" chưa làm — chuyển sang lát lịch hẹn Tiêm chủng (cần mockup dải "Tiêm chủng cả ngày").

**Mục 7 — Lịch hẹn Tiêm chủng + công tắc "Tự đặt lịch hẹn thật" (17/12/2026, chủ dự án chốt 7 câu qua câu hỏi, chọn đủ phương án đề xuất; DUYỆT mockup T1–T7 cùng artifact N4; ERD v2.20)**:
- **Chốt**: (1) thu tiền gói xong thì đặt lịch cho MỌI mũi theo ngày dự kiến; (2) đặt tay lịch "Tiêm chủng" cả ngày được khi công ty bật gói Tiêm chủng; (3) danh sách "Tiêm chủng cả ngày" ở panel phải màn Lịch hẹn (dải trên lưới mở/đóng); (4) "Không đến" theo công tắc tự chuyển hiện có, với lịch cả ngày áp sau 23:59 ngày hẹn; (5) "Dời lịch tiêm" đổi luôn ngày dự kiến các mũi trên lịch (lý do bắt buộc, quyền `vaccine_pack.sell`); (6) bật công tắc → đặt lịch cho mũi từ hôm nay của các gói đã thu; (7) tắt công tắc → giữ lịch đã đặt.
- **Công tắc** ở Cấu hình phòng khám › Tiêm chủng, khoá `vaccine_auto_appointment` (chung cả công ty), mặc định TẮT; lưu ngay khi gạt.
- **Lịch cả ngày**: `appointment.is_all_day`, `doctor_id` trống (bác sĩ khám sàng lọc chọn lúc tiếp nhận), giờ ghi 00:00 giờ VN, 1440 phút, không qua kiểm ca/nghỉ phép. CHECK ở DB: cả ngày ⇔ không bác sĩ ⇔ loại `TIEM_CHUNG`; nguồn `vaccine_pack` chỉ cho lịch cả ngày và chỉ máy chủ tạo (API tạo lịch nhận `walk_in/phone/online`). Lịch thường thiếu bác sĩ → 422 `APPOINTMENT_DOCTOR_REQUIRED` (trước là 400).
- **Gom lịch**: mỗi bệnh nhân mỗi ngày MỘT lịch, gom mọi mũi (nhiều gói) có ngày dự kiến hôm đó (`vaccine_pack_item.appointment_id`). Theo chi nhánh bán gói.
- **Đi theo gói**: "Đổi ngày" mũi ở hồ sơ dời lịch theo; hoàn tiền / "Đánh dấu chưa thu" huỷ lịch còn "Đã đặt" của gói. Lịch từ gói không "Sửa lịch" (409 `APPOINTMENT_ALL_DAY_NOT_EDITABLE`), không dời bằng đường thường (409 `APPOINTMENT_MANAGED_BY_VACCINE_PACK`). Lịch cả ngày đặt tay dời được (chỉ đổi ngày, giữ dạng cả ngày).
- **Tự chọn khi làm, đã báo chủ dự án (lệch mockup)**: nguồn đặt tay giữ nhãn hiện có ("Tự đến"…), không đổi thành "Trực tiếp"; tuổi dùng `formatAgeLabel` (vd "2 tháng 9 ngày") thay vì làm tròn tháng; form "Đặt lịch nhanh" giữ khuôn khối hiện có, chỉ đổi ô Giờ → "Cả ngày" và ô Bác sĩ → "Chọn lúc tiếp nhận"; hộp xác nhận ghi "Cả ngày · ngày"; nút "Dời lịch" của lịch từ gói ẩn với người không có `vaccine_pack.sell`; Tổng quan lễ tân chỉ đếm lịch cả ngày vào tổng (không vào biểu đồ giờ / sắp đến / nghỉ phép); gộp hồ sơ không đổi `appointment.patient_id` (giữ như lịch hẹn thường).

**Lát 4 — chỉ định tiêm → hàng đợi → theo dõi → hoàn tiền (17/12/2026, chủ dự án chốt 9 câu qua câu hỏi, chọn đủ phương án đề xuất, cùng ngày đổi câu "Ký" thành 4 câu ký tách bước; mockup A/J/K/F/B/C/2/D/M/1/5/E đã duyệt 12/12)**:
- **Chia 4 lát**, mỗi lát xong–kiểm–đẩy rồi mới sang lát sau: **4a** tab "Chỉ định tiêm" ở màn khám (A, J) + in phiếu chỉ định (F) + tạo gói nhanh (K) + tiền tiêm lẻ vào Thu ngân; **4b** chọn phòng/bàn tiêm (B) + Hàng đợi tiêm (C) + Ghi mũi, chọn lô, trừ kho (2); **4c** Theo dõi sau tiêm (D) + phiếu xác nhận (M) + sổ tiêm ở hồ sơ (1) + in sổ (5); **4d** hoàn tiền (E).
- ~~Ký = Hoàn tất khám~~ → **chủ dự án đổi cùng ngày: ký chỉ định và Hoàn tất khám là 2 bước riêng**. "In & ký phiếu chỉ định tiêm" chỉ ký phiếu (lượt khám vẫn đang khám); **tiền tiêm lẻ vào Thu ngân ngay lúc ký** để bệnh nhân thu tiền và đi tiêm không chờ hoàn tất khám; ký **không** bắt buộc chẩn đoán chính (Hoàn tất khám vẫn bắt buộc như cũ, #200). Phiếu đã ký bất biến: muốn thêm mũi thì mở **phiếu bổ sung mới** (một lượt khám có thể nhiều phiếu, tối đa một phiếu nháp). Hoàn tất khám mà còn phiếu nháp có mũi → **chặn và nhắc** (nháp rỗng tự bỏ).
- **Quyền**: dùng chung quyền chỉ định cận lâm sàng ở màn khám, không thêm quyền mới.
- **Mũi gói chưa đến ngày dự kiến** chỉ định sớm được nếu đạt tuổi tối thiểu + khoảng cách với mũi trước (cùng kiểm như "Đổi ngày"); không đạt thì chặn, báo lý do.
- **Huỷ sau ký**: chưa thu tiền → bác sĩ "Huỷ chỉ định" từng dòng, bắt buộc lý do (gỡ dòng tiền chưa thu, mũi gói trả về gói, bản ký gốc giữ, ghi nhật ký); đã thu → đường hoàn tiền (4d).
- **Bỏ tick mũi đến hạn (J)**: mũi giữ trong gói, giữ ngày dự kiến (sẽ "Quá hẹn"); lý do ghi nhật ký; hẹn ngày mới bằng "Đổi ngày" ở hồ sơ.
- **Tiền tiêm lẻ**: hoá đơn khám còn chờ thu thì cộng vào đó; đã thu thì tạo hoá đơn loại mới "Tiêm chủng" của lượt khám.
- **Mũi thứ mấy của tiêm lẻ**: mặc định = số mũi cùng vắc-xin đã có trong sổ + 1 (theo lịch mũi danh mục), bác sĩ chọn lại được.
- **Doanh thu tiêm lẻ** là nhóm thứ 6 "Tiêm lẻ" (`VACCINATION`): ghi nhận theo ngày lượt khám như CLS, tính vào doanh thu bác sĩ chỉ định; chỉ hiện khi bật module Tiêm chủng hoặc kỳ có tiền (cùng luật nhóm "Gói tiêm"); áp cho Tổng quan, Doanh thu, Báo cáo ngày, Toàn hệ thống (màn hình, Excel, in).
- **Đã làm 4a (17/12/2026)**: bảng `vaccination_order` + `vaccination_order_item` (ERD v2.21), mã nghiệp vụ "Mã phiếu chỉ định tiêm" `CĐT-[Số đếm]`; tab "Chỉ định tiêm" ở màn khám (chỉ hiện khi bật gói Tiêm chủng và có quyền chỉ định), J tự điền mũi đến hạn lần đầu mở, A soạn phiếu/phiếu bổ sung, F in, K tạo gói nhanh (cần thêm quyền Bán gói tiêm, chốt gói + thêm mũi hôm nay trong MỘT transaction). Huỷ lượt khám → bỏ nháp, huỷ mũi đã ký chưa thu. Mũi gói đã chỉ định thì không "Đổi sản phẩm".
  - **Thêm khi kiểm (không có trong 9 câu)**: phiếu bổ sung KHÔNG chỉ định lại vắc-xin đã có mũi chưa huỷ ở phiếu đã ký cùng lượt khám (422, báo số phiếu) — tránh tiêm trùng trong ngày; "Tạo gói nhanh" bỏ qua mũi hôm nay của vắc-xin đó. Muốn đổi thì "Huỷ chỉ định" mũi cũ trước.
  - **Lỗi đã sửa**: số phiếu `CĐT-…` có chữ "Đ" làm vỡ mã vạch Code 128 (chỉ ASCII) → màn trắng sau khi ký. Mã vạch giờ mã hoá bản bỏ dấu (`CDT-…`), dưới mã vạch vẫn in số phiếu thật; khuôn mã lạ không mã hoá được thì bỏ mã vạch (`orderBarcodeValue`, có test). Lỗi cũ sửa kèm: dòng phiếu thu thêm "Đổi sản phẩm" từng tính vào nhóm doanh thu Khám, nay vào nhóm Gói tiêm.
  - **Lệch mockup (đã báo)**: mũi gói hiện sản phẩm chỉ đọc (đổi qua "Đổi sản phẩm" ở hồ sơ); nhãn "Trong gói" dùng tông MỚI `teal` (`bg-teal-700`, đúng xanh ngọc mockup), "Tiêm lẻ" dùng tông MỚI `dark` của `StatusBadge` (`bg-slate-600` chữ trắng, đúng mockup) — chủ dự án chốt cả hai 17/12/2026, `neutral` nhạt chỉ còn cho trạng thái vô hiệu; phiếu in dùng khổ báo cáo; lời chân bảng rút gọn vì chưa có hàng đợi tiêm (4b); lý do "Bỏ" mũi đến hạn hỏi trong hộp thoại; bảng "Huỷ chỉ định" ở phiếu đã ký là phần thêm; nút "Chuyển sang menu Bán gói tiêm" mở tab mới.
- **Lát 4b — chủ dự án chốt 8 câu (17/12/2026, chọn đủ phương án đề xuất)**: (1) **Phòng tiêm** = ô "Loại phòng: Phòng khám / Phòng tiêm" ở danh mục Phòng (thêm cột, ô chỉ hiện khi bật Tiêm chủng); bàn tiêm = "Bàn/Ghế" sẵn có của phòng. (2) **Kho trừ**: mặc định kho chính của chi nhánh, điều dưỡng chọn được kho phụ cùng chi nhánh (như Vật tư tiêu hao); lô theo kho đang chọn, gợi ý FEFO, đổi lô khác gợi ý phải ghi lý do. (3) **Vào hàng đợi** khi phiếu đã ký VÀ mũi đã thu (gói đã thu / dòng tiêm lẻ đã thu), không chờ Hoàn tất khám; mũi chưa thu hiện "Chờ thu", chưa tiêm được. (4) **"Không tiêm được"**: chọn lý do (Sốt / Người nhà từ chối / Hoãn / Khác + ghi chú); mũi gói về gói, giữ ngày dự kiến, không hoàn; mũi tiêm lẻ đã thu → "Không tiêm · chờ hoàn tiền" (hoàn ở 4d). (5) **Quyền mới "Thực hiện tiêm"** (hàng đợi + ghi mũi + không tiêm được), cấp sẵn Điều dưỡng và Quản trị. (6) **Bảng sổ tiêm riêng** (mũi đã tiêm theo BỆNH NHÂN, chung công ty; trỏ dòng chỉ định + lô + phiếu xuất kho; 4c dùng chung cho sổ tiêm ở hồ sơ và mũi tiêm nơi khác); đã ký bất biến, sửa = đính chính có lý do. (7) **Vị trí tiêm** danh sách cố định (Đùi trái/phải, Cánh tay trái/phải, Mông trái/phải, Uống, Nhỏ mũi, Khác + ghi chú); giờ tiêm mặc định lúc mở hộp, sửa được trong hôm nay, không cho giờ tương lai. (8) **"Gọi vào" = nhận ca về bàn mình** ("Đang tiêm", bàn khác thấy "Điều dưỡng khác đang tiêm"; bấm "Tiêm" khi chưa gọi cũng tự nhận ca; có "Trả lại hàng đợi"); không làm loa/màn hình gọi số; STT T01… theo thứ tự vào hàng đợi trong ngày, chỉ hiển thị.
- **Lát 4b — ĐÃ LÀM 18/12/2026** (mockup B/C/2): menu "Tiêm chủng › Hàng đợi tiêm" (quyền `vaccination.administer`), hộp "Chọn phòng tiêm làm việc hôm nay" (tự mở khi chưa trực; "Để sau" = chỉ xem), bảng Chờ tiêm / Đang tiêm tại phòng / Hoàn thành hôm nay (tự làm mới 15 giây), hộp "Ghi mũi tiêm" (lô FEFO, đổi lô bắt lý do, Phiếu xuất kho "Xuất tiêm chủng" trừ đúng lô, sổ tiêm `vaccination_record` đã ký), "Không tiêm được". Gói đã có mũi tiêm thì không hoàn/đánh dấu chưa thu cả gói (409 `VACCINE_PACK_CHANGE_LOCKED`); mũi đã tiêm không đổi ngày. Trả lời 4 câu chi nhánh: hàng đợi, phiên trực bàn, kho/lô, phiếu xuất THEO CHI NHÁNH (chi nhánh/công ty khác → 404); sổ tiêm theo BỆNH NHÂN, chung công ty (`branch_id` = nơi tiêm); công ty 1 chi nhánh giao diện không đổi. **Lệch mockup (báo chủ dự án)**: (a) thêm ô "Kho xuất" khi chi nhánh có hơn 1 kho chọn được (theo câu 2); (b) dòng giải thích ở hộp Ghi mũi bỏ vế "sang màn Theo dõi sau tiêm đếm 30 phút" (Theo dõi làm ở 4c); (c) tiêu đề cột bảng không viết hoa (ui-guidelines thắng); (d) chân bảng chỉ giữ câu đầu; (e) hàng đợi chỉ gồm phiếu chỉ định ký TRONG NGÀY; (f) dòng sản phẩm dưới tên vắc-xin hiện một dòng, rê chuột xem đủ.
- **Lát 4c — chủ dự án chốt 8 câu (18/12/2026, chọn đủ phương án đề xuất; mockup D/M/1/5)**: (1) **Thời gian theo dõi** cấu hình ở Cấu hình phòng khám › Tiêm chủng, mặc định 30 phút (15–120); số phút chụp vào mũi lúc ghi. (2) **Màn "Theo dõi sau tiêm"** mặc định mũi của phòng tiêm đang trực, chọn được "Tất cả phòng tiêm" của chi nhánh; chưa trực thì cả chi nhánh. (3) **"Về trước giờ"**: chưa đủ thời gian vẫn hoàn thành được nhưng bắt buộc lý do; sổ và phiếu xác nhận ghi số phút thực tế + "về trước giờ". (4) **Dặn dò sau tiêm**: đoạn chung ở Cấu hình › Tiêm chủng + ô riêng ở từng vắc-xin (có thì in thêm dưới đoạn chung). (5) **"Ghi mũi đã tiêm nơi khác"**: quyền mới "Ghi sổ tiêm" (cấp sẵn Bác sĩ, Điều dưỡng, Quản trị); ngày tiêm (không tương lai), vắc-xin (danh mục), mũi số, nơi tiêm (ghi tay), ghi chú; không lô/sản phẩm/tiền/kho; ghi xong khoá. (6) **"Xem" + đính chính**: chi tiết + lịch sử đính chính + in lại phiếu xác nhận; đính chính bắt buộc lý do — mũi nơi khác sửa mọi ô, mũi tại phòng khám chỉ sửa giờ tiêm, vị trí, tình trạng sau tiêm (không đổi vắc-xin/lô). (7) **"Mũi kế tiếp" gợi ý**: vắc-xin đang dùng có lịch mũi — mũi kế của loại đã tiêm dở + mũi 1 của loại chưa tiêm đã/sắp đến tuổi tối thiểu; Đến hạn = đủ tuổi + khoảng cách, Quá hạn = quá tuổi khuyến nghị, Sắp đến = trong số ngày "Báo Sắp đến". (8) **"Hẹn"** mở hộp Đặt lịch nhanh loại "Tiêm chủng" có sẵn, điền sẵn bệnh nhân + ngày + ghi chú vắc-xin · mũi; theo quyền đặt lịch hiện có.
- **Lát 4c — ĐÃ LÀM 18/12/2026** (mockup D/M/1/5): menu "Tiêm chủng › Theo dõi sau tiêm" (quyền `vaccination.administer`), hộp "Hoàn thành theo dõi" (tình trạng, mô tả, lý do về trước giờ) + phiếu xác nhận in (mã `XN-`), tab hồ sơ "Tiêm chủng" có 2 pill "Sổ mũi tiêm" (ai mở được hồ sơ cũng xem) / "Gói tiêm đã mua" (cần `vaccine_pack.read`), "Mũi kế tiếp" + "Hẹn", "Ghi mũi đã tiêm nơi khác", "Xem" + đính chính + in lại phiếu, in sổ tiêm chủng cá nhân; quyền mới `vaccination.record` "Ghi sổ tiêm"; cấu hình phút theo dõi + dặn dò chung, dặn dò riêng ở danh mục vắc-xin. Trả lời 4 câu chi nhánh: màn Theo dõi + bản theo dõi THEO CHI NHÁNH nơi tiêm (chi nhánh/công ty khác → 404), đính chính mũi tại phòng khám chỉ ở chi nhánh đã tiêm (409); sổ tiêm theo BỆNH NHÂN chung công ty; mũi nơi khác `branch_id` NULL; công ty 1 chi nhánh không hiện tên chi nhánh. **Lệch mockup (báo chủ dự án)**: (a) màn Theo dõi chỉ gồm mũi tiêm HÔM NAY; (b) nút "Về trước giờ" thay chữ "Chưa đủ thời gian"; (c) chân bảng và dòng giải thích ở hộp viết gọn (bỏ gợi ý quét mã); (d) thêm ô chọn phòng ở đầu màn Theo dõi (theo câu 2); (e) chỗ ký người nhà ghi "(Ký, ghi rõ họ tên)", không thêm "quan hệ với trẻ"; (f) Mũi kế tiếp thêm tình trạng "Chưa đến" (xám) cho mũi còn xa; (g) mũi nơi khác cột Người thực hiện "—" (người ghi sổ xem ở "Xem"); (h) đính chính tình trạng sau tiêm chỉ khi mũi đã hoàn thành theo dõi.
- **Lát 4d — chủ dự án chốt 3 câu (19/12/2026, mockup E)**: (1) **ô "Hoàn về"** có trong hộp hoàn tiền (đúng mockup); (2) **dùng chung quyền "Khách không làm dịch vụ"** (`invoice.cancel_service`), KHÔNG thêm quyền mới; (3) **nhãn chờ hoàn tiền** ở danh sách Thu ngân ("Chờ hoàn tiền" cạnh "Đã thu") + trên dòng trong chi tiết hoá đơn.
- **Lát 4d — ĐÃ LÀM 19/12/2026** (mockup E, không migration, không quyền mới): Thu ngân hoàn tiền mũi tiêm lẻ đã thu mà điều dưỡng ghi "Không tiêm được". `GET/POST /billing/invoices/:encounterId/vaccination-refund` (quyền `invoice.cancel_service`, gói `vaccination`); chỉ dòng tiêm lẻ của hoá đơn ĐÃ THU có mũi `NOT_GIVEN` hoàn được — số tiền máy chủ tự tính từ thành tiền dòng (sau giảm giá) trừ phần đã hoàn; hoàn một phần giữ hoá đơn "Đã thu", hoàn hết thành "Đã hoàn". "Hoàn về" = phương thức đã thu còn đủ số dư hoặc "Theo các phương thức đã thu" (tự chia, ví trước); phương thức không đủ → 422 `INVOICE_REFUND_METHOD_INSUFFICIENT`, dòng không hoàn được → 409 `VACCINATION_REFUND_BLOCKED`, phiên bản hoá đơn cũ → 409. Dùng lại hạ tầng hoàn một phần dòng dịch vụ (#203/#280: `invoice_refund_line`, dòng `payment` loại REFUND, sổ quỹ) nên báo cáo doanh thu không phải sửa; audit `invoice.vaccination_refunded`. Web: nút "Hoàn tiền tiêm chủng" ở chi tiết hoá đơn (qua cổng "phải có ca đang mở"), hộp thoại bảng Dòng / Thành tiền / Tình trạng / Thao tác, nhãn "Không tiêm · chờ hoàn tiền / đã hoàn" trên dòng, nhãn "Chờ hoàn tiền" ở danh sách. Câu báo huỷ mũi đã thu của `VaccinationOrderLockedError` sửa thành hướng dẫn "Không tiêm được → Thu ngân hoàn tiền".
- **Lát 4d — lệch mockup E (đã báo)**: (a) tiêu đề cột không IN HOA (theo `ui-guidelines.md`); (b) bỏ chú thích "(máy chủ tự tính)" và các ô giải thích xám; (c) dòng gói "Chỉ bảo lưu" KHÔNG nằm trong hộp — hoàn gói vẫn ở hoá đơn gói ("Hoàn cả gói", gói đã tiêm ≥1 mũi thì chỉ bảo lưu mũi còn lại); (d) nhãn "Không tiêm" dùng tông `warning` (amber-500) của `StatusBadge`, không phải amber-700; (e) "Hoàn về" chỉ liệt kê phương thức đã thu còn đủ + "Theo các phương thức đã thu". Ca biên chưa xử lý riêng: mũi đã ghi "Không tiêm được" rồi hoá đơn bị đưa về "chưa thu".

## 342 — Gộp hồ sơ bệnh nhân: gói tiêm và ví tạm ứng đi theo hồ sơ giữ lại (15/12/2026, chủ dự án duyệt hướng đề xuất)

- **Hoá đơn "Gói tiêm" + gói đã bán** chuyển sang hồ sơ đích cùng transaction gộp (mọi chi nhánh, mọi trạng thái; `branch_id` hoá đơn giữ nguyên — tiền vẫn thuộc chi nhánh đã thu). Hoá đơn có lượt khám đi theo lượt khám (FK ON UPDATE CASCADE).
- **Ví tạm ứng** (chung cả công ty, 1 ví/bệnh nhân): nguồn không có ví → bỏ qua; đích chưa có ví → chuyển nguyên ví nguồn (số dư + lịch sử, không sinh phiếu tiền); cả hai có ví mà ví nguồn hết tiền/đã tất toán → cho gộp, ví nguồn ở lại hồ sơ nguồn làm lịch sử; **cả hai có ví mà ví nguồn còn tiền → chặn** `PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE` (409, kèm số tiền): tất toán ví nguồn, nạp lại vào ví hồ sơ giữ lại rồi gộp. Hộp "Gộp hồ sơ" báo trước và khoá nút xác nhận.
- **Không làm "chuyển số dư giữa 2 ví"**: cần loại giao dịch mới trong sổ ví (đổi schema), tình huống hiếm. Làm sau nếu phòng khám thật gặp nhiều. **→ Đã thay bởi #343 (16/12/2026)**: bỏ lỗi chặn, gộp tự chuyển số dư.
- Ví nguồn luôn được khoá phiên bản trong transaction gộp để lượt nạp/trừ chạy song song không ghi tiền vào ví vừa đổi chủ.

## 343 — Ví đã tất toán: "Mở lại ví" + chuyển số dư giữa 2 ví khi gộp hồ sơ (16/12/2026, chủ dự án chọn "Làm cả hai")

- **Vấn đề**: tất toán khoá ví VĨNH VIỄN (1 ví/bệnh nhân, nạp/tất toán lại → 409 `WALLET_CLOSED`, không có thao tác mở lại) → bệnh nhân đã tất toán quay lại không nạp được nữa; gộp hồ sơ mà hồ sơ giữ lại có ví đã khoá, ví nguồn còn tiền thì bị chặn (#342) và không có đường gỡ.
- **Chốt hướng**: (1) **"Mở lại ví"** — ví đã khoá về "Đang hoạt động", số dư 0, ghi nhật ký; không sinh phiếu thu/chi nên không đổi báo cáo dòng tiền. (2) **Chuyển số dư khi gộp** — thay cho cách "tất toán ví nguồn rồi nạp lại" (cách này sinh cặp phiếu chi `PCU` + thu `PTU` cùng số tiền: tồn quỹ không đổi nhưng tổng thu và tổng chi đều tăng); cần loại giao dịch mới trong sổ ví (đổi schema, chủ dự án đồng ý), thay mục "Không làm chuyển số dư" của #342.
- **Chốt chi tiết (16/12/2026, qua câu hỏi)**: (a) **không có nút riêng** — người có quyền nạp (`patient_wallet.topup`) bấm "Nạp tiền" ở ví đã khoá → hộp xác nhận "mở lại và nạp" → mở lại + nạp trong một lần; (b) **gộp hồ sơ tự chuyển số dư** ví nguồn sang ví hồ sơ giữ lại, ví đích đang khoá thì tự mở lại; ví nguồn về 0 và khoá, ở lại hồ sơ nguồn làm lịch sử; bỏ lỗi chặn `PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE`; hộp "Gộp hồ sơ" báo trước số tiền sẽ chuyển; (c) lịch sử giao dịch ví ghi loại "Chuyển vào" / "Chuyển ra" kèm mã hồ sơ bên kia ("Gộp từ hồ sơ …" / "Gộp vào hồ sơ …") — lịch sử ví theo bệnh nhân chỉ có trên màn hình, không có Excel/in riêng; (d) **khối "Lịch sử thao tác ví"** riêng bên dưới bảng giao dịch ở tab Ví (chủ dự án yêu cầu thêm): mọi thao tác trên ví — nạp, cấn trừ, hoàn về ví, tất toán & khoá, mở lại, chuyển khi gộp — kèm thời gian, chi tiết, người thực hiện; đọc từ `audit_log` (append-only, đã ghi sẵn), không đổi schema; ai xem được tab Ví thì xem được khối này.
- **Đã làm (16/12/2026)**: nạp kèm `reopenClosed` mở lại ví (Thu ngân không gửi cờ nên vẫn 409 `WALLET_CLOSED`); gộp tự chuyển số dư (dòng `TRANSFER_OUT`/`TRANSFER_IN` + cột `transfer_wallet_id`, ERD v2.18), lỗi `PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE` đã xoá; `GET /wallet/activity` (quyền `patient.read`) đọc `audit_log` cho khối "Lịch sử thao tác ví".

## 344 — Báo cáo Tiêm chủng (22/12/2026, chủ dự án duyệt mockup: "Duyệt, làm báo cáo trước")

- **Màn**: Báo cáo › Tiêm chủng (`/reports/vaccination`), 4 tab: Mũi đã tiêm, Sổ tiêm chi tiết, Không tiêm và phản ứng, Gói và mũi đến hạn; mỗi tab có Excel và In (Sổ tiêm và Gói in A4 ngang). Mockup https://claude.ai/artifact/KTntzmreq9aCsP6dXYW8jg. Quyền riêng `vaccination_report.read`, mặc định chỉ quản lý phòng khám; gói Tiêm chủng tắt thì ẩn menu, mục ở Trung tâm báo cáo và API trả 409. Không đổi schema.
- **Chủ dự án chốt**: có số điện thoại người nhà trong Excel và bản in; gói đã hoàn không tính; 6 nhóm tuổi (dưới 2 tháng, 2–dưới 12 tháng, 12–dưới 24 tháng, 2–5, 6–17, từ 18 tuổi). Tab tồn kho vắc-xin bỏ, thay bằng màn "Kế hoạch vắc-xin" ở menu Tiêm chủng (chưa làm, chờ duyệt phần dự toán).
- **Cách tính**: chỉ mũi tiêm tại phòng khám, bản đính chính thay bản gốc. "Không tiêm" % = không tiêm / (đã tiêm + không tiêm) theo ngày ghi nhận. "Tiền gói" = tiền thật đã thu sau giảm giá, theo ngày thu. "Mũi cần gọi" tính đến hôm nay (không theo kỳ), bỏ gói hết hạn và mũi đã chỉ định/đã tiêm; mỗi danh sách tối đa 2.000 dòng.
- **4 câu chi nhánh**: mũi đã tiêm và không tiêm THEO CHI NHÁNH nơi thực hiện; tiền gói theo chi nhánh bán; mũi cần gọi theo chi nhánh của lịch hẹn, chưa hẹn thì chi nhánh bán. Gộp chi nhánh cần thêm `company_report.read`; chi nhánh khác → 404. Công ty 1 chi nhánh thì không có bảng "Theo chi nhánh" và ô Phạm vi.
- **Khác mockup**: thêm nhãn "Chưa thu tiền" cho mũi lẻ không tiêm mà hoá đơn chưa thu; bản in theo khung báo cáo chung (tiêu đề in hoa, kẻ ngang) thay cho bảng kẻ ô; chân Sổ tiêm dùng thanh cuộn tải thêm chung.
- **Bẫy**: `@RequireModulePack` cấp controller phải đứng TRÊN `@UseGuards(JwtAuthGuard, …)` (decorator chạy từ dưới lên), đặt ngược thì mọi yêu cầu trả 401.

## 345 — Kế hoạch vắc-xin: nhu cầu, đặt hàng, bảng dự toán, cảnh báo thiếu hàng (22/12/2026, chủ dự án duyệt mockup)

- **Mockup**: https://claude.ai/artifact/KTntzmreq9aCsP6dXYW8jg. Mục cuối menu Tiêm chủng (không đặt trong Báo cáo), 2 tab "Nhu cầu và đặt hàng" / "Bảng dự toán".
- **Chủ dự án chốt**: thiếu hàng thì CHỈ BÁO, không chặn bán gói hay chỉ định; giữ hàng cho mũi đến hạn trong 60 ngày (sửa được, 1–180, `vaccineStockHoldDays`); tiêm lẻ dự kiến theo trung bình 90 ngày qua, tắt được; dự phòng mặc định 10%; gói tính ở nơi đã hẹn, chưa hẹn thì nơi bán; hai quyền `vaccine_plan.read` và `vaccine_plan.estimate` (mặc định chỉ quản lý phòng khám); bảng dự toán phải in được.
- **Cách tính**: cần = mũi gói + tiêm lẻ + dự phòng (làm tròn lên); đặt thêm = max(0, cần − (tồn − sẽ hết hạn) − hàng về trong kỳ). Kỳ bắt đầu hôm nay, 30/90/180 ngày hoặc tới ngày chọn (tối đa 366), chia lát 30 ngày (60 khi kỳ trên 180). Mũi gói: gói đã thu, còn hạn, mũi chưa tiêm; quá hạn tính vào hôm nay. Hàng về: đơn chờ duyệt/đã duyệt/đã đặt/nhận một phần, trừ phần đã nhận; không tính đơn nháp. Tồn: lô chưa hết hạn ở kho đang dùng của chi nhánh. Còn bán được = tồn − mũi gói trong số ngày giữ − mũi lẻ đã ký chờ tiêm.
- **Tính theo từng lô** (chủ dự án yêu cầu cùng ngày): mỗi mũi lấy liều ở lô hết hạn sớm nhất mà còn hạn vào ngày của mũi; lô dùng được đến HẾT ngày hạn. Liều hết hạn trước khi dùng tới ("sẽ hết hạn") không tính là dùng được. Hàng đang về chưa biết hạn nên coi như dùng được tới hết kỳ. "Còn bán được" và hai cảnh báo thiếu hàng cũng chia theo lô và ngày mũi (API trả `freeLots`).
- **Thêm ngoài mockup, chủ dự án chốt giữ**: dòng "N sẽ hết hạn" dưới số Tồn; cột "Hết hạn" và dòng cảnh báo trong hộp chi tiết (chỉ hiện khi > 0); cột "Hết hạn trước khi dùng" trong Excel.
- **Đồng bộ giao diện báo cáo** (chủ dự án chốt): tiêu đề bảng của mọi báo cáo KHÔNG viết hoa, 13px (như #340); chip bộ lọc nằm dòng dưới nút "Bộ lọc" ở cả Kế hoạch vắc-xin lẫn Báo cáo. Màn của mảng khác mở từ Báo cáo (Nhật ký kiểm toán, các màn Kho, Công nợ nhà cung cấp) đổi theo đợt #340.
- **4 câu chi nhánh**: nhu cầu, dự toán và đơn THEO CHI NHÁNH (`vaccine_estimate.branch_id`); xem chi nhánh khác cần `company_report.read` và chỉ xem, id chi nhánh lạ → 404; số ngày giữ hàng chung cả công ty; công ty 1 chi nhánh ẩn ô Chi nhánh.
- **Đặt hàng**: cần thêm `purchase_order.create`; mọi đơn tạo trong MỘT transaction. Bảng dự toán chỉ chuyển "Đã đặt hàng" (khoá sửa) khi "Gửi duyệt", lưu nháp đơn thì chưa. Dự toán chụp số lúc lập, chỉ sửa số cần đặt, tên, ghi chú; không có xoá.
- **Khác mockup**: vắc-xin chưa biết nhà cung cấp gom vào một đơn cuối để người dùng chọn; "Ngày giao dự kiến" để trống; Excel và In khoá khi dự toán có thay đổi chưa lưu; bộ lọc Tình trạng chạy ở máy chủ nên 4 ô số, Excel, In theo cùng bộ lọc. Hộp "Tạo gói nhanh" ở màn khám chưa có cảnh báo tồn (mockup chỉ vẽ màn Bán gói tiêm).

## 346 — Thiết kế lại màn thanh toán chi tiết hoá đơn, thu gộp nhiều phiếu (23/12/2026, chủ dự án duyệt mockup: "Duyệt, viết mã luôn")

- **Mockup**: https://claude.ai/artifact/VaLvREgXg6HJQzxhqT1bcw (phương án A hai cột + hộp thoại).
- **Chủ dự án chốt**: bảng dịch vụ bên trái, khung thu bên phải; có thu gộp; giữ "Lưu tạm"; giữ 9 mệnh giá nhưng trình bày lại; chiết khấu đặt trong từng phiếu của bảng; "In gộp", "Khách không làm dịch vụ", "Hủy lượt khám" gom vào "Thao tác khác".
- **Thu gộp**: mọi phiếu CÙNG một lượt khám, một phương thức, tối đa 20 phiếu, trong MỘT transaction (một phiếu đổi phiên bản thì không phiếu nào bị thu). Mỗi phiếu vẫn có khoản thu riêng ở `payment` nên báo cáo, sổ quỹ, hoàn tiền không đổi. API `pay-batch` (quyền `invoice.update`), `topup-and-pay-batch` (quyền `patient_wallet.topup`). Gói tiêm vẫn thu từng phiếu.
- **Phiếu đã thu** hiện "Người thu" (`collectedByName`, chỉ có ở API chi tiết). Hoàn tiền tiêm chủng ghi được lý do, giao diện bắt buộc nhập.
- **Màn hẹp**: chỉ chia hai cột từ 1280px; dưới đó khung thu nằm dưới bảng để cột Thành tiền không bị khuất.
- **4 câu chi nhánh**: hoá đơn THEO CHI NHÁNH như cũ; phiếu chi nhánh khác → 404; không đổi schema.
- **Khác mockup**: thêm "Lưu tạm", "Thu tiếp N phiếu còn chờ", nhãn "Cần hoàn tiền"; lưới 9 mệnh giá thay 3 số gợi ý; "Từng dịch vụ" có đơn vị %/đ riêng từng dòng; hộp hoàn tiêm chủng giữ ô tích và nhãn trạng thái; hộp bỏ dịch vụ giữ danh mục lý do, ô ghi thêm và khối vật tư tiêu hao; giữ hộp xác nhận nạp ví; menu có nhãn chữ thay biểu tượng ba chấm.
- **Ví tại khung thu (23/12/2026, chủ dự án chốt)**: nạp thêm chọn được phương thức (mặc định tiền mặt), hộp xác nhận nêu phương thức đó. Nút "Ví tạm ứng" luôn hiện: chưa có ví coi như số dư 0, ví tự tạo khi nạp lần đầu; không có quyền nạp hoặc ví đã tất toán thì nút mờ kèm lý do. Phòng khám ngừng dùng phương thức ví thì chỉ người đang có ví thấy nút. Nạp không phải tiền mặt cần có quỹ ngân hàng mặc định.
- **Lưới tiền và phím tắt (23/12/2026, chủ dự án duyệt mockup cùng artifact, hàng cuối: "duyệt, viết mã luôn")**: 9 mệnh giá xếp 3×3 theo cỡ tờ tiền, ô đã bấm đổi màu và hiện số tờ; "Vừa đủ", "Xoá" lên cạnh nhãn; nút phương thức bỏ biểu tượng để gọn một dòng. Phím: F1 bảng phím tắt, F2 tiền mặt và vào ô tiền, F3 chuyển khoản, F4 ví, F7 vừa đủ, F8 lưu tạm, F9 thu và in, Ctrl+P in lại, Enter đi tiếp sau khi thu (chờ 1 giây để kịp thấy tiền trả lại). Không đặt phím cho mệnh giá, xoá, chiết khấu, hoàn tiền, huỷ.
- **Phím tắt 6 màn dùng cả ngày (23/12/2026, chủ dự án duyệt mockup cùng artifact, hàng cuối: "duyệt, viết mã luôn")**: Khám bệnh F8 lưu, F9 hoàn tất khám, Ctrl+P in đơn · Hàng đợi khám F9 gọi người đầu hàng · Tiếp nhận F3 tìm bệnh nhân cũ, F9 lưu · Bệnh nhân trong ngày F3 tìm · Thu ngân và Phát thuốc F3 tìm, ↑ ↓ chọn dòng, Enter mở, F9 xác nhận phát trong hộp. Nghĩa chung: F3 tìm, F8 lưu nháp, F9 việc chính, Ctrl+P in; riêng màn thanh toán giữ F2–F4 cho phương thức.
- **Nguyên tắc phím tắt (chủ dự án chốt)**: không lạm dụng, chỉ đặt cho việc lặp nhiều lần mỗi ca và nhanh hơn rõ rệt. Vì vậy "Mở ca" không có phím, 6 màn trên không có bảng F1, Hàng đợi khám không có F3.
- **An toàn khi bấm phím**: F9 "Hoàn tất khám" hỏi lại (bấm nút thì không, như cũ); Enter chỉ mở dòng đã chọn bằng ↑ ↓, không tự mở dòng đầu, để không mở nhầm người khi kết quả tìm chưa về.

## 347 — Gói Nhi: đưa N7, N8, N9 vào kế hoạch (24/12/2026, chủ dự án chốt)

- **Chủ dự án chốt**: đưa vào kế hoạch N7 báo cáo mùa bệnh và tỷ lệ bệnh nhi quay lại, N8 phiếu hướng dẫn dùng thuốc cỡ chữ lớn cho phụ huynh, N9 liên thông Hệ thống quản lý thông tin tiêm chủng quốc gia. Mỗi phần vẫn: mockup riêng → duyệt rõ ràng → code. Chi tiết và câu mở: `docs/product/pediatric-pack-plan.md` mục 3b.
- **N9 là nghĩa vụ**: khoản 8 Điều 25 TT 13/2026/TT-BYT (hiệu lực 01/7/2026), cơ sở dùng phần mềm riêng phải liên thông thời gian thực; hướng dẫn kỹ thuật ở Phụ lục II QĐ 96/QĐ-PB. Cần tài khoản, khai IP và tài liệu API do Sở Y tế cấp.
- **N9 làm sau**: dựng khung kết nối, khách có tài khoản thì tự nhập, giống liên thông đơn thuốc.
- **N5**: Bộ Y tế không có mẫu bệnh án ngoại trú riêng cho nhi (MS 02 là nội trú). Chủ dự án chốt dùng MS 15, tiền sử sinh và mũi đã tiêm tự điền vào "Bản thân"; bấm in phải ra ĐÚNG mẫu MS 15/BV-01 có điền dữ liệu, không dựng biểu mẫu riêng (thay bố cục in của #270). Chi tiết chờ duyệt mockup.

## 348 — In bệnh án một lượt khám ĐÚNG mẫu MS 15/BV-01, bệnh nhi dùng chung mẫu (25/12/2026, chủ dự án duyệt mockup: "duyệt, viết mã luôn, phải đảm bảo in ra được giống mockup")

Thay bố cục in của #270. Áp cho mọi phòng khám.

- **Hai trang đầu là mẫu của Bộ Y tế** (Thông tư 32/2023/TT-BYT, Phụ lục XXVIII), dữ liệu điền vào từng dòng, từng ô; không thêm mục, không đổi số thứ tự. Nội dung dài thì thu dòng 23 → 20 px rồi mới chảy sang tờ sau, không cắt chữ; nội dung ngắn thì thêm dòng chấm cho đầy tờ. Lề và font (Tinos, cùng kích thước Times New Roman, OFL) cố định theo mẫu.
- **Ô chưa có dữ liệu để trống ghi tay** (chủ dự án chốt): nơi làm việc, chẩn đoán nơi giới thiệu, Y tế/Tự đến, mã nghề nghiệp, mã ngoại kiều, huyện, số tờ "Toàn bộ hồ sơ".
- **Bệnh nhi (dưới 16 tuổi lúc khám)**: tiền sử sinh và số mũi đã tiêm tới hết ngày khám tự nối vào III.2 "Bản thân" (bản in) và hiện thành hai khối ở tab Hồ sơ bệnh án; gói Tiêm chủng tắt thì không có mũi tiêm. Trẻ dưới 3 tuổi: 2 ô ghi số năm, thêm "(14 tháng)" cạnh chữ Tuổi.
- **Quản lý mẫu in, bản mẫu Bệnh án** có khối mới: tên Sở Y tế (trống = dòng chấm), vai trò và họ tên người ký bên trái, vai trò người ký bên phải (phòng khám không có giám đốc bệnh viện). Xoá vai trò bên trái thì không in ô ký trái.
- **Logo, tiêu đề tự đặt, địa chỉ, điện thoại, lề, ghi chú cuối** chỉ áp cho phiếu kết quả và đơn thuốc kèm theo. Tiêu đề tự đặt còn dùng cho "Xuất toàn bộ bệnh án" (gộp mọi lượt, giữ nguyên bố cục cũ). Dòng "Xuất lúc, lý do xuất" chỉ in ở trang kèm; lý do vẫn ghi nhật ký như trước.
- **Dịch vụ khách không làm** ghi nối vào IV.3, theo công tắc sẵn có.
- **Mã tỉnh và dân tộc**: danh mục của hệ thống dùng mã nội bộ khác mã chính thức (TP. Hồ Chí Minh 29 ↔ 79), nên bản in quy đổi ở `packages/core/src/medical-record/official-codes.ts`. Nguồn: [mã 34 tỉnh, QĐ 19/2025/QĐ-TTg](https://thuviennhadat.vn/phap-luat/danh-muc-va-ma-so-34-tinh-thanh-viet-nam-tu-01-7-2025-690649.html), [mã dân tộc, Cục Thống kê](https://www.nso.gov.vn/phuong-phap-luan-thong-ke/danh-muc/cac-dan-toc-viet-nam/).
- **Thẻ BHYT**: thẻ 15 ký tự chia đúng 5 ô; thẻ 12 số không chia được theo ô cũ nên in liền một ô.
- **Bốn câu hỏi chi nhánh**: dữ liệu theo lượt khám (chi nhánh của lượt khám in sau tên phòng khám khi công ty từ 2 chi nhánh); tiền sử sinh, sổ tiêm, bản mẫu in là chung công ty.
- **Kỹ thuật**: màn xem trước lấy nguyên văn hai trang mẫu từ core qua tệp sinh sẵn `ms15-sample.generated.ts`; test `apps/api/src/infrastructure/pdf/ms15-sample.spec.ts` canh khớp, đổi mẫu thì chạy lại với `-u`. Dòng chấm phải vẽ bằng viền thật, ảnh nền lặp bị nhoè trong PDF.

## 349 — N6 hồ sơ quản lý dài hạn chuyển sang gói Sản phụ khoa (25/12/2026, chủ dự án chốt)

- Đưa N6 ra khỏi gói Nhi, làm cùng gói Sản phụ khoa sau này. Lý do: một thai kỳ là một hồ sơ có mở, có đóng, gom nhiều lần khám thai; còn bên nhi thì sổ tiêm (N4), tăng trưởng (N2), tiền sử sinh (N1) đã theo bệnh nhân.
- Khi làm thì thiết kế chung, để bệnh mạn tính (hen, động kinh, thận hư...) dùng được. Gói Nhi còn N8 → N7 → N9.

## 350 — Lưu ma trận phân quyền ghi theo nhóm, không ghi từng dòng (25/12/2026, lỗi tìm thấy khi chạy trọn bộ test)

- **Hiện tượng**: chạy trọn bộ test, 3 ca công nợ nhà cung cấp trả 403; chạy riêng thì đạt.
- **Nguyên nhân**: `replaceMatrix` ghi hơn 100 quyền bằng hơn 100 truy vấn nối tiếp trong một transaction. Máy bận thì vượt hạn 5 giây, transaction bị huỷ và cả lần lưu trả lỗi 500. Phòng khám dùng máy yếu cũng có thể gặp khi lưu phân quyền. Test không kiểm kết quả bước lưu nên chỉ thấy lỗi ở bước sau.
- **Cách sửa**: gom thành vài truy vấn (`updateMany` theo nhóm, một `createMany`). `role-permission.repository.spec.ts` chặn tái phạm: 200 quyền chỉ được một lần ghi.
- **Rút ra**: vòng lặp `await tx...` theo số dòng người dùng gửi lên là dấu hiệu cần gom nhóm.

## 351 — Phiếu hướng dẫn dùng thuốc chữ lớn cho người nhà (N8, 25/12/2026)

Mockup đã duyệt ("Duyệt N8, viết mã luôn"): https://claude.ai/artifact/TedhAEL1sUYp29qFvTE1h5.

- **Bố cục**: mỗi thuốc một khung bốn buổi Sáng, Trưa, Chiều, Tối, cách dùng ngay bên dưới; thuốc chỉ dùng khi cần gom vào khung riêng ở cuối. Khổ mặc định A5, chọn được A4 (chữ phóng to theo).
- **In ở hai nơi**: màn khám sau khi ký đơn, và màn phát thuốc xong. In TRỌN đơn đã ký, kể cả thuốc mua ngoài, khác nhãn thuốc (chỉ in phần thực phát).
- **Áp cho mọi phòng khám**, có công tắc `medication_guide_enabled` (mặc định bật). Dưới 16 tuổi ghi "Bé", từ 16 tuổi ghi "Bệnh nhân", tính tới ngày ký đơn.
- **Mục "Đưa bé đi khám ngay khi"**: phòng khám tự soạn ở Quản lý mẫu in, mặc định trống và không in. Phần mềm không đưa sẵn nội dung y khoa.
- **Không suy diễn**: liều, số ngày, cách dùng, lời dặn lấy nguyên từ đơn. Lời dặn ưu tiên của đơn, không có thì của lượt khám. Cuối phiếu luôn có câu "không thay đơn thuốc".
- **Quyền**: quầy phát thuốc đọc qua `GET /inventory/prescriptions/:prescriptionId/medication-guide` với quyền `stock_issue.read`, có ghi nhật ký xem.
- **Bốn câu hỏi chi nhánh**: đơn theo chi nhánh của lượt khám, đơn của chi nhánh khác trả 404; bản mẫu in và công tắc là chung công ty; công ty một chi nhánh không đổi gì.
- **Khác mockup**: nút dùng nút in chung (bấm mở hộp chọn khổ) thay mũi tên ▾; phiếu in thêm logo nếu phòng khám bật; bản mẫu vẫn có các khối chung (lề, đầu trang, ghi chú, số liên).
- **Kỹ thuật**: hai tờ in cùng nằm trên trang sẽ chồng lên nhau khi in, nên màn khám gỡ tờ đơn thuốc trong lúc in phiếu hoặc lúc hộp phát thuốc đang mở.

## 352 — Báo cáo Mùa bệnh và Tỷ lệ quay lại (N7, 25/12/2026)

Mockup đã duyệt ("Duyệt, viết mã luôn"): https://claude.ai/artifact/LVriGjdo74E7gs4Mucc9cX.

- **Vị trí**: tab "Mùa bệnh" trong báo cáo Chuyên môn, tab "Tỷ lệ quay lại" trong báo cáo Bệnh nhân. Dùng quyền sẵn có của hai trang (`clinical_report.read`, `patient_report.read`), không thêm menu. Mọi phòng khám xem được; chi nhánh Nhi mở sẵn "Dưới 16 tuổi" (khả năng `childReports` ở bảng loại phòng khám).
- **Mùa bệnh**: đếm lượt đã hoàn tất có chẩn đoán chính, theo tháng tiếp nhận (giờ Việt Nam). Gom theo khối ICD-10, đổi được sang từng mã. Lượt chưa ghi chẩn đoán đếm riêng ở ghi chú dưới bảng.
- **So cùng kỳ**: cùng khoảng ngày của năm trước. Nếu phòng khám chưa có dữ liệu đủ cả cùng kỳ thì vẫn hiện số nhưng không tính % và có ghi chú, tránh báo tăng giả. Ô "tăng nhiều nhất" chỉ xét nhóm có từ 10 lượt ở cùng kỳ.
- **Tỷ lệ quay lại**: mỗi người tính một lần, từ lượt khám đầu tiên trong kỳ; quay lại trong 30, 90, 180 hoặc 365 ngày (mặc định 90). Người chưa qua trọn số ngày đó đứng riêng, không vào mẫu số. Khám thêm trong cùng ngày không tính. Lượt quay lại ở chi nhánh khác của công ty vẫn tính.
- **Theo hẹn hay tự quay lại**: theo hẹn là đến trong khoảng 3 ngày trước hoặc sau ngày hẹn tái khám; còn lại là tự quay lại.
- **Tuổi** tính tại ngày khám, không phải tuổi hiện nay.
- **Bốn câu hỏi chi nhánh**: theo chi nhánh của lượt khám; xem gộp cần `company_report.read`; công ty một chi nhánh không đổi gì. Có ca kiểm công ty khác và chi nhánh khác.
- **Khác mockup**: Bộ lọc dùng nút phễu chung; hai tab cũ giữ tên cũ; màn hẹp hơn 1400px thì hai bảng quay lại xếp dọc; thêm ghi chú lượt chưa có chẩn đoán; chip nhóm tuổi bỏ được bằng dấu ×; bản in chỉ có bảng, không có biểu đồ.
- **Kỹ thuật**: nhóm tuổi dùng chung ở `report-age-group.ts`, có spec canh khớp giữa web, shared và SQL. Phép tính ở `packages/core/src/report/`. Biểu đồ vẽ theo bề rộng thật của khung (`useElementWidth`) để chữ không co giãn theo màn hình.

## 353 — Liên thông Hệ thống tiêm chủng quốc gia (N9) và nhóm menu "Liên thông" (25/12/2026)

Mockup đã duyệt ("duyệt N9 và nhóm liên thông"): https://claude.ai/artifact/GJFkfH4hbjGbCTQLx839Ft. Căn cứ: Thông tư 13/2026/TT-BYT, Quyết định 96/QĐ-PB (#347).

- **Nhóm menu "Liên thông"** đứng riêng, ngay trên "Quản trị", gồm "Đơn thuốc" (giữ đường dẫn cũ) và "Tiêm chủng". Bật loại nào hiện mục đó, không có mục nào thì ẩn cả nhóm; mỗi mục theo quyền riêng. Thay quyết định 20/10/2026 đặt "Đơn thuốc liên thông" trong Quản trị.
- **Bước gửi thật đang khoá**: công tắc gửi chỉ mở sau khi "Kiểm tra kết nối" thành công; đổi địa chỉ máy chủ thì phải kiểm tra lại. Mới thử với máy chủ giả, **chưa thử hệ thống thật**.
- **Phần còn phải đối chiếu với tài liệu của Sở Y tế** khi có tài khoản: tên trường đăng nhập `username`/`password` là giả định; cấu trúc trả lời lỗi; danh sách kháng nguyên; IP được phép kết nối của máy chủ tại phòng khám.
- **Tài khoản theo từng chi nhánh**; mật khẩu và token mã hoá, không trả về qua API.
- **Chỉ gửi mũi ký từ lúc bật**, mũi tiêm nơi khác không gửi. Chưa lấy lịch sử tiêm từ hệ thống quốc gia về.
- **Thiếu thông tin vẫn tiêm được**: hộp Ghi mũi tiêm nhắc "Thiếu N mục". Khối nhập bổ sung ở hồ sơ bệnh nhân chỉ hiện khi bật liên thông.
- **Vắc-xin**: phòng khám tự nhập "Tên vắc-xin gửi đi" và "Kháng nguyên"; phần mềm không đoán.
- **Khi gửi lỗi**: bị từ chối thì dừng, chờ sửa rồi bấm "Gửi lại". Mất kết nối thì tự thử lại, giãn dần, không giới hạn số lần. Thiếu thông tin hoặc lỗi tài khoản không tính là lần thử. Đăng nhập cách nhau ít nhất 15 phút, token dùng 6 giờ.
- **Đính chính sau khi đã gửi**: chuyển trạng thái "Đính chính", không tự gửi lại; phòng khám sửa trên hệ thống quốc gia.
- **Rủi ro đã biết**: hệ thống quốc gia nhận rồi nhưng trả lời quá giờ chờ thì lần thử sau có thể gửi trùng; cần hỏi cách chống trùng khi có tài liệu API.
- **Không lưu gói dữ liệu bệnh nhân** trong hàng chờ, dựng lại mỗi lần gửi. Nhật ký chỉ ghi id và kết quả.
- **Bốn câu hỏi chi nhánh**: tài khoản và hàng gửi theo chi nhánh nơi tiêm, dòng của chi nhánh khác trả 404; cấu hình chung, thông tin bổ sung của bệnh nhân và hai ô của vắc-xin dùng chung công ty; công ty một chi nhánh thì khối ghi "Tài khoản", không nhắc chi nhánh. Có ca kiểm công ty khác và chi nhánh khác.
- **Khác mockup**: ghi "thử N lần" thay "1/5"; ô đếm "Đính chính" chỉ hiện khi có; mũi chỉ thiếu thông tin vắc-xin thì hộp chỉ sang danh mục Vắc-xin; hai ô liên thông nằm trong khối chi tiết vắc-xin và hộp Thêm vắc-xin; nơi ở hiện tại thiếu thì chỉ sang sửa hồ sơ; nút thao tác có biểu tượng; tiêu đề khối và công tắc theo thành phần chung.

## 354 — "Xuất toàn bộ bệnh án" in theo mẫu MS 15/BV-01 (25/12/2026, chủ dự án chốt: "làm đi")

Thay phần "giữ nguyên bố cục cũ" của #348.

- **Hai nút in dùng chung một hàm** (`renderMedicalRecordHtml`, `EncounterService.renderMedicalRecordPdf`): mỗi lượt khám đã hoàn tất là một bộ mẫu, cũ → mới. Chỉ đơn thuốc đã ký mới in.
- **Khoảng ngày** (tuỳ chọn, giờ Việt Nam, tính cả hai đầu), ghi vào nhật ký cùng lý do. Không có lượt nào → 409 `MEDICAL_RECORD_NOTHING_TO_EXPORT`.
- **Chia đợt 25 lượt rồi ghép tệp**: in 200 lượt một lần mất 47 giây, quá hạn 30 giây của Chromium.
- **Chi nhánh**: hồ sơ theo người bệnh nên gồm lượt ở mọi chi nhánh, mỗi lượt mang tên chi nhánh của mình.
- **Quyền**: giữ `patient.export_medical_record`. Test bỏ quyền này khỏi vai trò Bác sĩ rồi gọi thật, cả hai nút đều bị chặn. Lưu ý khi viết test: API lưu ma trận chỉ đổi những dòng được gửi; bỏ quyền phải gửi `none`, không gửi thì giữ nguyên.

## 355 — Phạm vi quyền phải áp ở mọi đường đọc (25/12/2026, rà theo yêu cầu chủ dự án)

Rà 170 quyền với 716 API. Mọi API đều đòi quyền hoặc nằm trong danh sách cho phép có lý do. Lỗi nằm ở **phạm vi** ("Cá nhân", "Khoa/phòng"), không ở bật/tắt quyền.

- **Đã sửa, mỗi chỗ có test gọi thật (đỏ trước khi sửa)**: tổng kết ca của thu ngân khác (hở ngay ở vai trò Lễ tân mặc định) → 404; dải nhắc bác sĩ chưa đóng ca (hở ở vai trò Bác sĩ mặc định) → chỉ thấy của mình; danh sách và Excel phiếu thu chi, "Xuất toàn bộ bệnh án", hàng chờ liên thông đơn thuốc → "Cá nhân" chỉ gồm dữ liệu của mình.
- **Sổ quỹ với phạm vi "Cá nhân"** bị từ chối kèm lý do, vì số dư là của cả quỹ, không tách được theo người lập.
- **Giữ nguyên**: xem tồn khi phát thuốc và hàng đợi phát thuốc không lọc theo khoa (đã chốt ở đợt phân quyền kho); đơn đặt hàng chờ duyệt chỉ lọc theo khoa ở danh sách của mình.
- **Bảng quyền chỉ hiện mức có tác dụng (chủ dự án chốt 25/12)**: danh sách ở `packages/shared/src/data-scope.ts`, máy chủ trả `supportedScopes` cho bảng và từ chối mức khác (400 `DATA_SCOPE_NOT_ALLOWED`). Dữ liệu lưu từ trước với mức không có tác dụng thì hiện và chạy như "Toàn bộ"; riêng hai quyền vượt khoá (`work_shift_assignment.unlock`, `supplier_debt.unlock`) thì coi như "Không", đúng như trước nay.
- **Bỏ quyền `clinical_note.update`** khỏi bảng (chủ dự án chốt): không nơi nào kiểm, ai ghi được ghi chú thì sửa được bản chưa ký.
- **Giữ nguyên quyền mặc định (chủ dự án chốt)**: lễ tân không xem tồn ở phiếu xuất kho; bác sĩ, điều dưỡng không xem danh sách quỹ ở phiếu nhập kho.
- **Sửa thêm khi áp quy tắc này**: tiếp nhận trực tiếp và xem tên lịch hẹn để tiếp nhận theo phạm vi "Cá nhân"; duyệt kết quả xét nghiệm của đối tác theo "Khoa/phòng" như duyệt kết quả thường.
- **Chống tái phạm**: `data-scope-coverage.spec.ts` quét mọi controller; quyền không ai kiểm, API quên đọc phạm vi, hoặc ma trận mặc định dùng mức không có tác dụng đều làm test đỏ. API được miễn phải ghi lý do.

## 356 — Kê đơn theo Thông tư 26/2025/TT-BYT (26/12/2026, chủ dự án chốt 6 câu)

Bảng đối chiếu, kế hoạch 4 đợt: `docs/product/prescription-tt26-plan.md`. Thông tư 26/2025 thay Thông tư 52/2017 từ 01/07/2025; mọi quy định mới dẫn theo Thông tư 26.

- **Đơn sai quy định thì chặn ký**, trả đủ lỗi một lần, kèm đường tới chỗ sửa.
- **Tên thuốc** in "hoạt chất (tên thương mại) hàm lượng", ghép từ danh mục; thuốc nhiều hoạt chất, sinh phẩm in tên thương mại.
- **Số giấy phép của bác sĩ**: bản đầu cảnh báo, bản sau chặn.
- **Đơn N và H làm đủ** vì khách có kê. Điều 7.1 chỉ cho đơn N ở cơ sở có giường bệnh nên có công tắc, mặc định tắt.
- **Ký số để sau v1**. Phần kê đơn điện tử vì vậy chưa đủ theo Điều 10; không giới thiệu với khách là đã đáp ứng.
- **Cảnh báo thai kỳ, cho con bú** làm riêng sau Đợt 2.
- **Không theo đặc tả** ở: cảnh báo 10 ngày cho đơn thường (không có trong Thông tư), chuỗi trạng thái và API mới (ký, gửi cổng, phát thuốc đã tách riêng).

**Đợt 1 đã làm (26/12/2026)**, thêm các điểm chọn khi viết mã:

- **Quyền khi bổ sung thông tin**: lưu địa chỉ cần thêm `patient.update`, lưu cân nặng cần thêm `vital_sign.create`; máy chủ kiểm trong cùng yêu cầu. Thiếu quyền thì hộp bổ sung nói nhờ ai.
- **Số giấy phép** chỉ quản trị sửa được (quy ước sẵn có), nên nút "Khai số giấy phép" chỉ hiện với người quản lý tài khoản; bác sĩ thấy câu nhờ quản trị.
- **Nơi cư trú** đủ khi có phường, xã hoặc số nhà, đường; chỉ có tỉnh là thiếu, không bắt buộc số nhà (chủ dự án chốt 26/12/2026). **Đơn cổ truyền** không bị giới hạn số ngày vì Thông tư chỉ áp dụng cho thuốc hoá dược, sinh phẩm (Điều 1; chủ dự án chốt 26/12/2026).
- **Cân nặng nhập lúc ký** tạo dòng sinh hiệu mới, chép các chỉ số đo gần nhất để không che mất mạch, huyết áp.
- **Tên bệnh ở ô "Bệnh đang ổn định"** lấy theo chẩn đoán đã chọn, vì Phụ lục VII có nhiều dòng cùng một mã.

**Đợt 2 đã làm (26/12/2026)**:

- **Thứ tự tên theo từng loại giấy** (chủ dự án chốt): đơn in, bệnh án, gói gửi cổng ghi "paracetamol (Panadol) 500mg"; nhãn thuốc và phiếu hướng dẫn ghi "Panadol (paracetamol) 500mg" cho khớp vỏ hộp; ô tìm và chọn thuốc giữ tên thương mại.
- **Tên trên đơn và tên đường dùng chụp lại**, nên đổi danh mục không làm đổi đơn đã ký. Đơn ký trước Đợt 2 giữ tên cũ.
- **Đường dùng, thời điểm dùng thiếu thì chặn ở bước ký**, không ở CSDL. Lưu nháp thiếu vẫn được. Đơn mẫu lưu luôn hai mục này (chủ dự án chốt). Mã đường dùng của thuốc đã bị xoá khỏi danh mục thì coi như chưa chọn, không báo lỗi lưu.
- **Mục Thông tư bắt buộc luôn in**, không còn công tắc ở Quản lý mẫu in; công tắc cũ trong bản mẫu đã lưu bị bỏ qua khi đọc. Còn chỉnh được: mã bệnh nhân, cân nặng người lớn, đợt điều trị, ô người nhận thuốc, câu thời hạn mua thuốc (1 đến 5 ngày).
- **Đơn N không in câu thời hạn mua thuốc**, vì loại này mua theo từng đợt (Đợt 3).
- **Bản in bỏ "Loại đơn", "Mã cơ sở KCB", "Bác sĩ khám"** vì mẫu ở Phụ lục I đến III không có; cân nặng người lớn chưa đo thì ẩn dòng.

**Đợt 3 (đơn “N”, “H”), chủ dự án chốt 8 câu 26/12/2026**: chi tiết ở `docs/product/prescription-tt26-plan.md` mục 4, điểm 15 đến 22. Các điểm chọn khi viết mã:

- **Không lưu bảng đợt điều trị**: chỉ lưu ngày bắt đầu, đợt luôn tính lại, để đợt không lệch với số ngày trên đơn.
- **Số lượng từng đợt làm tròn lên theo luỹ kế**: không đợt nào thiếu thuốc, tổng đúng bằng số lượng trên đơn.
- **Ung thư** là mã C00 đến C97; u tại chỗ (D00 đến D09) không tính.
- **Cam kết bất biến khi đơn đã ký**, trừ bản chụp đính kèm. Đơn đã ký mà chưa có cam kết (ký trước khi có chức năng, hoặc sắp thêm thuốc gây nghiện khi đính chính) được lập một lần.
- **Mã nội bộ chỉ tách tờ khi có thuốc “N” hoặc “H”**; thuốc còn lại, gồm cả cổ truyền, nằm chung tờ mang đúng mã đơn.
- **Ngày bắt đầu đã qua thì tính lại từ ngày ký**, vì đơn nháp có thể để qua ngày.
- **Chỉ thêm được người có quyền ký đơn** vào danh sách được kê đơn “N”. Người ngừng hoạt động vẫn hiện để quản trị bỏ ra, không in vào danh sách chữ ký mẫu. Tắt công tắc không xoá danh sách.
- **Quầy thuốc phát đơn “N” mỗi phiếu đúng một đợt, đủ số lượng, lần lượt**; kho thiếu hàng thì chưa phát đợt đó, không phát một phần. Đợt đã phát gắn với lượt khám nên đính chính đơn không làm phát lại. Huỷ phiếu thì phát lại được đợt.

**Phát thuốc nói chung (27/12/2026, chủ dự án chốt)**:

- **Chặn hẳn lô đã hết hạn khi phát cho người bệnh**, không cho phát kèm lý do. Lô hết hạn chỉ còn xuất huỷ hoặc trả nhà cung cấp.
- **Kho mặc định là kho chính** của chi nhánh; tài khoản theo khoa thì là kho của khoa.
- **Đính chính giảm liều hoặc bỏ thuốc đã phát thì không tự thu hồi**: quầy thuốc huỷ phiếu cũ rồi phát lại. Phần phát dư không bù sang thuốc khác.

**Đợt 3 lát 6, thuốc nhận lại (28/12/2026)**:

- Xem sổ và nhận lại: quản trị, bác sĩ, điều dưỡng. **Ghi đã huỷ: chỉ quản trị** (chủ dự án chốt). Ghi rồi không sửa lại được.
- Theo chi nhánh; sổ riêng ngoài tồn kho, không sinh dòng thẻ kho.
- Đã nộp lại thì chặn huỷ phiếu xuất. **Thuốc “N”, “H”, tiền chất đã cấp thì không nhập lại kho** (chủ dự án chốt 28/12/2026): chặn cả ở hoàn tiền Thu ngân lẫn phiếu nhập hoàn trả lập tay có chọn phiếu xuất bán lẻ. Tiền vẫn hoàn được, thuốc lập biên bản nhận lại. Phiếu nhập hoàn trả lập tay không chọn phiếu xuất gốc: xem #358.

## 357 — Phạm vi gói Sản phụ khoa (26/12/2026, chủ dự án chốt 8 câu)

Kế hoạch: `docs/product/obgyn-pack-plan.md`.

- Là loại phòng khám theo chi nhánh, không tính tiền riêng, giống Nhi. **Một chi nhánh chọn được nhiều loại** (đổi so với #329, bản đầu chỉ cho một loại).
- Bản đầu gồm loại phòng khám và hồ sơ dài hạn, tiền sử sản phụ khoa, hồ sơ thai kỳ, khám thai và sổ khám thai, siêu âm.
- Có làm hồ sơ phá thai, thành giai đoạn riêng, công tắc mặc định tắt.
- Quy tắc thuốc cho thai kỳ, cho con bú do phòng khám tự nhập. Biểu đồ số đo thai **có đường chuẩn ngay bản đầu** (chủ dự án đổi cùng ngày), nguồn dự kiến là bảng của WHO 2017, phải xác nhận giấy phép trước khi nạp; không dùng bảng tách theo giới tính thai. Ngày dự sinh theo kinh cuối cộng đúng 280 ngày.
- Che thông tin nhạy cảm (phá thai, bệnh lây qua đường tình dục, HIV) ngay từ giai đoạn tiền sử.
- **Không có ô giới tính thai nhi và chặn lộ giới tính trong kết quả siêu âm, NIPT**, vì Luật Dân số 113/2025/QH15 cấm thông báo, tiết lộ.

## 358 — Phiếu xuất gốc của phiếu nhập hoàn trả (28/12/2026, chủ dự án chốt)

- **Thuốc “N”, “H”, tiền chất bắt buộc chọn phiếu xuất gốc** (đổi #195 cho riêng nhóm này), và phiếu đó phải là phiếu cấp cho khoa phòng hoặc dùng theo dịch vụ. Phiếu đã phát cho người bệnh thì chặn, thuốc đi qua sổ Thuốc nhận lại. Không tìm ra phiếu thì không nhập được: thuốc không rõ nguồn không đưa vào bán. Thuốc thường vẫn để trống được.
- **Tìm phiếu đi từ thuốc**, không cần mã phiếu: tên thuốc, số lô, khoa, người bệnh hoặc mã phiếu. Mỗi dòng là một lô còn trả được. Chọn xong điền sẵn thuốc, lô, hạn dùng, giá vốn. Một phiếu nhập gắn một phiếu xuất.
- Theo chi nhánh và theo kho đang chọn. Dùng quyền **lập phiếu nhập**, vì người lập phiếu có thể không có quyền xem phiếu xuất.
- Kiểm lại lúc duyệt, để bản nháp cũ không lọt qua. Còn một kẽ hở đã biết: người lập có thể chọn sai loại phiếu, ví dụ "Nhập khởi tạo"; chỉ có bước duyệt và nhật ký giữ lại.
- **Phiếu xuất đã có hàng trả lại thì không huỷ được** tới khi huỷ hoặc từ chối phiếu nhập đó. Trước đây huỷ được, tồn bị cộng hai lần.

## 359 — Gói Sản phụ khoa S0: nhiều loại phòng khám, chuyên khoa của lượt, hồ sơ thai kỳ (28/12/2026)

Mockup đã duyệt: https://claude.ai/artifact/S6A9QaJ4jQFS6MmDT9s1y8. Kế hoạch: `docs/product/obgyn-pack-plan.md`.

- **Một chi nhánh bật được nhiều loại phòng khám**, ít nhất một. Ô chọn ở màn Chi nhánh dùng dấu tích hình tròn (chủ dự án chốt).
- **Mỗi lượt khám mang đúng một chuyên khoa**, đóng dấu lúc tiếp nhận. Chi nhánh một loại thì không có ô chọn. Nhiều loại thì điền sẵn: dưới 16 tuổi là Nhi, nữ từ 16 tuổi là Sản phụ khoa, còn lại Đa khoa; loại gợi ý không được bật và không có Đa khoa thì để trống, lễ tân phải chọn. Lễ tân đổi được.
- **Hồ sơ dài hạn (`care_episode`) dùng chung cả công ty**, đi theo người bệnh. Mỗi người tối đa một hồ sơ thai kỳ đang mở. Mở hồ sơ cần chi nhánh có loại Sản phụ khoa, không mở cho giới tính nam. Lượt Sản phụ khoa mới tự gắn vào hồ sơ đang mở; lượt loại khác thì bác sĩ tự gắn.
- **Gắn và gỡ chỉ đổi liên kết, không sửa bệnh án đã ký.** Gắn cần hồ sơ đang mở; gỡ được cả khi đã đóng. Mở lại phải có lý do.
- **Quyền**: `care_episode.read`, `care_episode.manage` cho bác sĩ và quản trị. Người chỉ xem được hồ sơ bệnh nhân thấy nhãn "Đang có hồ sơ thai kỳ", không thấy tên, ghi chú hay lượt khám.
- **Mẫu bệnh án in chọn theo chuyên khoa của lượt**, mã mẫu lưu lúc Hoàn tất khám nên in lại vẫn đúng mẫu cũ. Hiện cả ba loại dùng 15/BV-01. Bảng chọn ở `packages/core/src/medical-record/record-form.ts`.
- Gộp hồ sơ bệnh nhân: hồ sơ dài hạn đi theo; hai bên cùng đang mở thì bên nguồn tự đóng kèm ghi chú.

## 360 — Gói Sản phụ khoa S1: tiền sử, phiếu khám phụ khoa, thông tin hạn chế (28/12/2026, chủ dự án chốt 8 câu)

Mockup đã duyệt: https://claude.ai/artifact/QsqF5nSSJfpL1dWzsFBdq7. Kế hoạch: `docs/product/obgyn-pack-plan.md`.

- **Tiền sử sản phụ khoa dùng chung cả công ty**, đi theo người bệnh; ghi được ở chi nhánh có loại Sản phụ khoa. PARA tự tính từ các lần mang thai; chưa ghi lần nào thì gõ tay 4 số.
- **Phiếu khám phụ khoa theo lượt khám**, không bắt buộc, chỉ có ở lượt Sản phụ khoa của người bệnh nữ. Ký cùng lúc Hoàn tất khám; sau đó sửa qua Đính chính có lý do. Bác sĩ chỉ ghi phiếu của lượt mình khám.
- **Thông tin hạn chế** gồm lần mang thai được đánh dấu (phá thai luôn bị đánh dấu, không bỏ được) và ghi chú bệnh lây qua đường tình dục, HIV. Người xem được: bác sĩ có lượt khám với người bệnh, kể cả lượt cũ; người có quyền "Xem thông tin hạn chế"; người đang mở khẩn. Quyền này **không cấp sẵn cho vai trò nào**, kể cả Quản trị.
- **Không xem được thì che cả PARA**, vì số thứ ba cộng cả phá thai. Máy chủ bỏ phần hạn chế khỏi dữ liệu trả về và chỉ báo là có, không trông vào giao diện để che.
- **Điều dưỡng ghi được mục hạn chế nhưng lưu xong không xem lại được**; ghi chú mới nối thêm vào ghi chú cũ, không ghi đè cái mình không thấy.
- **In bệnh án theo quyền người in**: không có quyền thì bỏ phần hạn chế và ghi "Có thông tin hạn chế". Đang mở khẩn thì in đủ, có nhật ký. Tiền sử vào mục III.2, kết quả khám vào mục IV.2 của mẫu 15/BV-01, hình vẽ in trang kèm.
- Gộp hồ sơ bệnh nhân: tiền sử chuyển sang hồ sơ đích khi bên đó chưa có; đã có thì giữ của đích.
- Che mã bệnh nhạy cảm trong chẩn đoán: làm sau, xong ở #373.

## 361 — Gói Sản phụ khoa S2: hồ sơ thai kỳ (28/12/2026, chủ dự án chốt 8 câu)

Mockup đã duyệt: https://claude.ai/artifact/J8csxBz1CT8gdVxvLZkZM8. Tám câu chốt ở `docs/product/obgyn-pack-plan.md`, câu 26 đến 33.

- **Ngày dự sinh** tính theo kinh cuối, siêu âm, IUI, chuyển phôi, hoặc để "Chưa xác định". Mỗi lần đổi lưu thành một dòng mới kèm lý do, không ghi đè. Siêu âm lệch quá ngưỡng ACOG 700 thì phần mềm gợi ý, bác sĩ bấm mới đổi. **Bác sĩ sản phải thẩm định ngưỡng trước khi giao khách.**
- **Tuổi thai trên giấy in tính theo ngày khám**, không theo ngày in, nên in lại vẫn ra số cũ. Người in không có `care_episode.read` thì dòng này chỉ có tuổi thai, không có ngày dự sinh.
- **Lễ tân, điều dưỡng** thấy tuổi thai và nhãn "Nguy cơ cao"; ngày dự sinh, lý do nguy cơ và ghi chú không có trong dữ liệu máy chủ trả về.
- **Từ 42 tuần** mà hồ sơ còn mở: ngừng hiện tuổi thai ở hàng đợi và giấy in, nhắc "Quá ngày dự sinh, cần cập nhật kết quả". Phần mềm không tự đóng.
- **Kết thúc thai kỳ tự ghi một lần mang thai vào tiền sử** (`patient_pregnancy.care_episode_id`); chuyển tuyến, mất theo dõi thì không ghi. Người bệnh đang dùng PARA gõ tay thì PARA mới bằng số gõ tay cộng các lần do hồ sơ thai kỳ ghi. Mở lại hồ sơ thì gỡ đúng dòng đã ghi, PARA về như cũ; hồ sơ của bé giữ nguyên.
- **Kết thúc bằng phá thai** là thông tin hạn chế (#360): người không có quyền chỉ thấy "Đã kết thúc" và "Có thông tin hạn chế".
- **Tạo hồ sơ bé** không bắt buộc, làm từng bé, điền sẵn ngày sinh, cân nặng, mẹ là người giám hộ. Chi nhánh có loại Nhi khoa thì ghi luôn Tiền sử sinh. Dùng quyền `care_episode.manage`, không đòi `patient.create`, vì bác sĩ thường không có quyền đó.
- **Không thêm quyền mới.** Hồ sơ thai kỳ vẫn chung cả công ty, đi theo người bệnh.
- Hồ sơ mở từ S0 giữ nguyên: ngày dự sinh "Chưa xác định", một thai, chưa đánh giá nguy cơ.

## 362 — Gói Sản phụ khoa S3: khám thai và sổ khám thai (29/12/2026, chủ dự án chốt 10 điểm)

Mockup đã duyệt: https://claude.ai/artifact/9x7vMMXDjbpwomJMyXxzhs. Điểm chốt ở `docs/product/obgyn-pack-plan.md`, câu 34 đến 43.

- **Phiếu khám thai theo lượt khám**, có ở lượt gắn hồ sơ thai kỳ. Cân nặng, huyết áp, protein niệu, bề cao tử cung, vòng bụng mẹ nằm ở sinh hiệu để điều dưỡng ghi trước, bác sĩ không nhập lại. Ký cùng lúc Hoàn tất khám, sau đó sửa qua Đính chính. Chỉ số bất thường hiện đỏ, không chặn ký. **Ngưỡng cảnh báo, vùng tăng cân, bề cao tử cung và mốc sàng lọc phải có bác sĩ sản thẩm định trước khi giao khách.**
- **Mốc và lịch khám** nạp sẵn theo Quyết định 1139, sửa ở Danh mục Chuyên môn, "Mốc khám thai", dùng chung cả công ty. Mốc gắn dịch vụ thì tự nhận khi có kết quả, tính lúc đọc, không lưu. Bảng `care_episode_milestone` chỉ lưu mốc đánh dấu tay "Làm nơi khác", "Người bệnh từ chối". Ở màn khám khối mốc hiện rút gọn.
- **"Theo dõi thai kỳ"** theo chi nhánh; mỗi thai phụ thuộc một chi nhánh theo dõi. Quyền riêng `pregnancy_follow_up` để lễ tân gọi hẹn mà không thấy ngày dự sinh, lý do nguy cơ. Cuộc gọi chỉ thêm dòng, không sửa.
- **Chỉ số xét nghiệm có ô "Dùng cho sổ khám thai"** (HIV, giang mai, viêm gan B, đường huyết). Phần mềm dựa vào ô này, không đoán theo tên chỉ số. **Chưa khai thì kết quả HIV, giang mai không bị che**; phòng khám phải khai trước khi dùng.
- **Kết quả HIV, giang mai là thông tin hạn chế (#360)**: che ở tab Kết quả CLS, phiếu kết quả in, tệp kết quả, sổ và giấy khám thai. Cổng đọc kết quả che mặc định, nơi gọi phải xin rõ mới được đọc đủ. Người nhập và duyệt xét nghiệm vẫn thấy ở màn làm việc của họ.
- **Sổ khám thai A3/CSYT**: 29 cột, theo chi nhánh, gồm lượt đã hoàn tất có phiếu khám thai. Máy chủ dựng và che từng ô nên màn hình, bản in và Excel giống nhau. Mở khẩn không áp dụng cho sổ, vì sổ là xem hàng loạt. Tối đa 366 ngày; màn hình và bản in 1.000 lượt, Excel 10.000 lượt. Xuất Excel có nhật ký.
- **Quyền mới**: `antenatal_exam.read`, `antenatal_exam.update`, `pregnancy_follow_up.read`, `pregnancy_follow_up.contact`, `antenatal_register.read`. Lễ tân chỉ có hai quyền `pregnancy_follow_up`. Bác sĩ ghi phiếu khám thai của lượt mình khám, nhưng đánh dấu mốc được cho mọi thai kỳ, vì mốc thuộc hồ sơ dùng chung (#359).
- **Chưa làm**: số đo thai và nước ối (S4). Che mã bệnh nhạy cảm trong chẩn đoán và bệnh nền đã xong ở #373.

## 363 — Gói Sản phụ khoa S4: siêu âm sản phụ khoa (29/12/2026, chủ dự án chốt 8 câu)

Mockup đã duyệt: https://claude.ai/artifact/4ABvMq8dSHMK2bTHW6xLjX. Điểm chốt ở `docs/product/obgyn-pack-plan.md`, câu 45 đến 52.

- **Số đo nhập một chỗ**, ở màn Nhập kết quả cận lâm sàng. Màn khám chỉ có khối "Siêu âm thai" tóm tắt và nút "Mở phiếu siêu âm" (chủ dự án đổi chữ so với mockup, để không hiểu nhầm là nhập ngay ở màn khám): gọi vào phòng rồi mở màn đó ở thẻ mới, để không mất phiếu khám đang nhập dở. Phiếu khám thai lấy tim thai, ngôi thai từ siêu âm đã duyệt của chính lượt, không đè số bác sĩ đã gõ.
- **Sáu mẫu có ô số**: thai sớm, độ mờ da gáy, hình thái, tăng trưởng thai, phụ khoa, nang noãn. Nạp sẵn một lần khi công ty có chi nhánh Sản phụ khoa, dùng chung cả công ty, phòng khám chọn dịch vụ cho từng mẫu. Mẫu có ô số chỉ người có quyền `technical_service.update` sửa; mẫu chỉ có chữ vẫn theo `result_template.manage`. Câu mô tả, kết luận tự cập nhật theo số tới khi sửa tay; còn ô chưa điền thì không duyệt được.
- **Không có ô giới tính thai.** Mô tả, kết luận, ghi chú, giá trị chỉ số có chữ chỉ giới tính thì máy chủ chặn duyệt, giao diện tô đỏ đúng chữ và khoá nút in. Có ảnh hoặc tệp thì người duyệt phải xác nhận đã kiểm; tải thêm ảnh thì phải xác nhận lại. Phần mềm không đọc được chữ trong ảnh. Áp cho cả kết quả đối tác gửi về (NIPT) và mọi xét nghiệm gửi đối tác của lượt đang theo thai kỳ.
- **Bách phân vị và biểu đồ** theo WHO (Kiserud và cộng sự, PLoS Med 2017, e1002220, CC BY 4.0, có ghi nguồn), tuần 14 đến 40, năm đường 5, 10, 50, 90, 95. Cân nặng ước tính theo Hadlock, tuổi thai theo chiều dài đầu mông theo Robinson. Ngoài khoảng 10 đến 90 thì tô đỏ, gợi ý xem lại mức nguy cơ, không tự kết luận. **Công thức, ngưỡng và câu mẫu phải có bác sĩ sản thẩm định trước khi giao khách.**
- **Gợi ý đổi ngày dự sinh** chỉ ở siêu âm thai sớm và độ mờ da gáy; mở hộp Cập nhật thai kỳ (#361) điền sẵn, bác sĩ ghi lý do rồi mới đổi.
- **Số đo lưu trên bản kết quả** (`paraclinical_result`), nên ký, bất biến và đính chính như kết quả khác. Tuổi thai và ngày dự sinh chụp lại lúc duyệt.
- **Chi nhánh**: kết quả theo chi nhánh của lượt khám; danh sách siêu âm của một thai kỳ xem được liên chi nhánh khi mở đúng hồ sơ. Mẫu chung cả công ty.
- **Không thêm quyền mới.** Lễ tân không xem được số đo của thai kỳ. Khác mockup phân quyền: quản trị phòng khám vẫn nhập và duyệt được như trước, không gỡ quyền sẵn có.
- **Đa thai**: mỗi thai một cột số đo; biểu đồ vẽ chung, có chú giải từng thai.

## 364 — Gói Sản phụ khoa S5: thuốc cho thai phụ và người cho con bú (29/12/2026, chủ dự án chốt và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/LSXYkkYLyfKqGZNbt2zaU7.

- **Quy tắc khai theo hoạt chất hoặc nhóm**, bốn ô mức: 3 tháng đầu (đến 13 tuần 6 ngày), 3 tháng giữa (14 đến 27 tuần 6 ngày), 3 tháng cuối (từ 28 tuần), cho con bú. Mỗi ô không khai, thận trọng hoặc chống chỉ định. Nguồn là bắt buộc. Chưa rõ tuổi thai thì lấy mức nặng nhất của ba giai đoạn.
- **Hai tầng quy tắc.** Tầng mặc định do NEXAMed nạp sẵn, chưa áp dụng tới khi phòng khám duyệt (chọn người duyệt là bác sĩ); duyệt rồi thì không sửa, xoá, tắt. Tầng phòng khám thêm, sửa, xoá tự do, có Nhập và Xuất Excel. Bản cập nhật đổi nội dung một quy tắc mặc định thì thêm dòng chờ duyệt, bản cũ còn áp dụng tới khi duyệt bản mới.
- **Bộ mặc định hiện CHƯA có dữ liệu; chủ dự án chốt 29/12/2026: phát hành với bộ trống**, phòng khám tự thêm quy tắc, bộ mặc định bổ sung ở bản sau. Không ghi theo trí nhớ: mỗi dòng phải tra nguồn dùng được (Dược thư Quốc gia Việt Nam 2022, nhãn thuốc FDA, tài liệu WHO về thuốc khi cho con bú) và có người chuyên môn xem. Không dùng DDInter, DrugBank, TGA. Khi chưa có bộ mặc định thì phần mềm không nhắc duyệt, chỉ ghi rõ thuốc nào chưa có quy tắc.
- **Tuổi thai** lấy từ hồ sơ thai kỳ đang mở, kể cả mở ở chi nhánh khác. Hồ sơ quá 42 tuần chưa cập nhật kết quả thì không dùng, hỏi lại. Nữ 15 đến 49 tuổi chưa có hồ sơ chỉ được hỏi khi đơn có thuốc cần kiểm; chưa trả lời vẫn ký được. Câu trả lời lưu theo lượt khám; lượt sau nhắc lại (trong 730 ngày). Chỉ bác sĩ trả lời, không đổi được khi đơn đã ký.
- **Ba công tắc**: kiểm khi kê đơn (bật), kiểm cả thuốc đang dùng (bật), chặn ký khi có thuốc chống chỉ định (tắt). Chặn thì bỏ qua phải có lý do; đổi giai đoạn thai thì phải bỏ qua lại.
- **Thuốc chưa có quy tắc** ở giai đoạn đang áp luôn được ghi ra, kèm câu "Không có cảnh báo không có nghĩa là an toàn cho thai phụ", kể cả khi đơn có cảnh báo khác.
- **Quyền**: dùng chung `drug_interaction.read`, `drug_interaction.manage`, công tắc theo `clinic_config.update`; không thêm quyền mới. Ngày dự sinh từ hồ sơ chỉ trả cho người có `care_episode.read`.
- **Chi nhánh**: quy tắc và cấu hình chung cả công ty; câu trả lời theo lượt khám nên theo chi nhánh của lượt, lần trước được nhắc lại ở chi nhánh khác vì đi theo người bệnh. Dùng cho mọi loại phòng khám.
- **Khác mockup**: hộp Nhập Excel dùng hộp nhiều bước chung của phần mềm.

## 365 — Danh mục chuyên môn nạp sẵn cho công ty mới (29/12/2026, chủ dự án giao làm)

- **Nạp lúc tạo công ty**, nối vào `seedTenantStarterCatalogs`; công ty đang chạy không bị thêm dòng nào. Chạy lại không trùng, không tạo lại dòng đã xoá. Mọi dòng phòng khám sửa, ẩn được. Dữ liệu ở `packages/core/src/reference-catalog/starter-clinical-data.ts`.
- **Xét nghiệm**: 36 chỉ số, 12 dịch vụ. Không có giá: chưa khai giá thì máy chủ không cho chỉ định làm tại phòng khám. Không có khoảng tham chiếu: ngưỡng tuỳ máy và hoá chất, phòng khám tự khai; chưa khai thì phiếu không đánh dấu cao, thấp.
- **Hình ảnh, điện tim**: 4 dịch vụ, mỗi dịch vụ một mẫu kết quả bình thường. Mẫu không đặt mặc định nên không tự điền vào phiếu.
- **Lời dặn**: 5 mẫu, không nêu thuốc hay liều. "Dấu hiệu cần đưa trẻ đi khám ngay" theo danh sách IMCI trong Quyết định 4487/QĐ-BYT.
- **Ô "đi khám ngay" ở mẫu in Phiếu hướng dẫn dùng thuốc vẫn để trống** (giữ #351): ô này in cho cả người lớn, còn danh sách có nguồn chỉ dành cho trẻ em.
- Câu chữ mẫu kết quả và lời dặn do người viết mã soạn, **cần bác sĩ đọc lại trước khi phát hành**.
- **Chi nhánh**: danh mục chung cả công ty.
- **Liều trẻ em** làm riêng, xem #366.

## 366 — Liều trẻ em theo hoạt chất (30/12/2026, chủ dự án chốt 8 câu và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/Aum75V4KWLBCXZnJkU3pgg.

- **Quy tắc khai theo hoạt chất**, áp cho người dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng (#334). Thuốc có quy tắc riêng thì chỉ dùng quy tắc riêng.
- **Thuốc phối hợp** phải có quy tắc cho đúng bộ hoạt chất, kèm hoạt chất dùng để tính liều. Không lấy quy tắc của từng hoạt chất ghép lại.
- **Hai tầng quy tắc** như #364: mặc định phải duyệt mới áp dụng, duyệt rồi thì không sửa, xoá, tắt; phòng khám thêm thì sửa, xoá tự do, có Nhập và Xuất Excel. Cùng hoạt chất và khoảng tuổi thì quy tắc phòng khám được ưu tiên. Các quy tắc phòng khám của cùng bộ hoạt chất không được chồng khoảng tuổi và cân nặng.
- **Bộ mặc định hiện CHƯA có dữ liệu**, chờ nguồn đọc được ở bản gốc và bác sĩ xem. Không ghi theo trí nhớ.
- **Đổi mg sang đơn vị liều**: ưu tiên hàm lượng tính liều đã khai ở thuốc. Chưa khai thì chỉ suy từ hàm lượng hoạt chất với viên, nang, gói; chai, lọ, ống không suy, phần mềm ghi rõ chưa kiểm được.
- **Thuốc chưa có quy tắc** luôn được ghi ra khi phòng khám đã có ít nhất một quy tắc đang áp dụng, kèm câu "Không có cảnh báo không có nghĩa là liều đúng".
- **Không thêm quyền, không thêm công tắc**: dùng `drug_interaction.read`, `drug_interaction.manage` và hai công tắc kiểm liều, chặn ký ở Cấu hình thanh toán.
- **Chi nhánh**: quy tắc chung cả công ty.
- **Khác mockup**: thêm dòng "Thuốc này chưa khai hàm lượng để tính liều…"; câu nhắc thiếu cân nặng giữ nguyên câu của #334; đơn vị nằm ở cuối ô nhập thay vì trong nhãn; hộp Nhập Excel dùng hộp nhiều bước chung; quy tắc chặn vì "Không dùng" có câu riêng ở cạnh nút ký.
- Câu cạnh nút ký khi liều bị chặn đổi cho cả quy tắc riêng của thuốc (#334): nêu việc cần làm, không còn liệt kê tên thuốc.

## 367 — Phá thai an toàn, gói Sản phụ khoa S6 (30/12/2026, chủ dự án chốt 12 câu và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/74VMxNjYWZrYQgREU9CtfV. Căn cứ Quyết định 1359/QĐ-BYT, phần Phá thai an toàn. Câu chốt 53 đến 64 ở `docs/product/obgyn-pack-plan.md` mục 7.

- **Phạm vi**: dùng thuốc và hút chân không đến hết 12 tuần 0 ngày. Quá thì chặn hẳn, chỉ còn chuyển tuyến. Không làm nong và gắp.
- **Công tắc theo chi nhánh, mặc định tắt**, chỉ hiện khi chi nhánh có loại Sản phụ khoa. Tắt thì ẩn chỗ nhập, hồ sơ cũ vẫn xem được.
- **Năm bước**: khám và phương pháp, tư vấn, cam kết, thực hiện, kết quả. Máy chủ chặn thực hiện khi thiếu tư vấn, thiếu cam kết; dưới 18 tuổi thiếu người giám hộ hoặc đơn của người giám hộ cũng chặn.
- **Ai xem**: như thông tin hạn chế (#360). Người khác chỉ thấy "Có thông tin hạn chế" và phải mở khẩn. Điều dưỡng ghi tư vấn và theo dõi, không thấy tuổi thai, phương pháp, kết quả. Lễ tân không thấy gì.
- **Hai quyền mới**: `abortion_record.update` (bác sĩ), `abortion_record.support` (bác sĩ, điều dưỡng). Xem dùng `patient_obgyn_history.read` cộng luật thông tin hạn chế.
- **Tên hiển thị kín** khai ở dịch vụ khám: có thì hàng đợi, thu ngân và giấy in dùng tên này.
- **Thuốc vẫn kê ở đơn**; hồ sơ chỉ ghi từng lần đã dùng. Lệch khoảng 24 đến 48 giờ thì cảnh báo, không chặn.
- **Ký ở bước kết quả**: ghi một lần phá thai vào tiền sử, đóng hồ sơ thai kỳ. Chưa có hồ sơ thai kỳ thì tạo một hồ sơ đã kết thúc. Còn sót hoặc thai còn tiến triển thì hồ sơ vẫn mở, đổi cách xử trí. Đã ký thì chỉ đính chính, có lý do.
- **Ảnh giấy cam kết** lưu ở "Hình ảnh & Tài liệu" với cờ hạn chế xem; không bắt buộc, nhưng bắt buộc tích đã ký kèm ngày giờ.
- **Chi nhánh**: hồ sơ, danh sách khám lại theo chi nhánh của lượt; người được xem thấy ở hồ sơ bệnh nhân kể cả hồ sơ lập ở chi nhánh khác, chỉ đọc.
- **Câu chữ hai giấy cam kết và tờ hướng dẫn về nhà do người viết mã soạn theo Quyết định 1359, cần bác sĩ và pháp lý đọc trước khi dùng thật.**
- **Khác mockup**: không tự tạo lịch hẹn ở quầy, chỉ có danh sách khám lại riêng; màn hút có thêm ô hẹn khám lại; ô siêu âm nhập được ngày, tuổi thai, kết quả; có thêm nút "Dừng hồ sơ" khi người bệnh đổi ý; thủ thuật phải lưu trước rồi mới ghi theo dõi và cho về; xem ảnh bản ký mở ở thẻ mới; danh sách khám lại nằm cạnh các tab của trang Theo dõi thai kỳ.
- **Lỗi chung đã sửa**: hộp chọn khổ giấy đặt trong một biểu mẫu thì bấm In gửi luôn biểu mẫu đó (sự kiện React nổi qua portal). Chặn ở `PrintPaperDialog`.

## 368 — Tầm soát cổ tử cung, tránh thai, thủ thuật, gói Sản phụ khoa S7 (30/12/2026, chủ dự án chốt 12 câu và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/TWfMFfrYhNntKy6jJgRzNC. Căn cứ Quyết định 3792/QĐ-BYT (dự phòng ung thư cổ tử cung) và phần tránh thai của Quyết định 1359/QĐ-BYT. Câu chốt 65 đến 76 ở `docs/product/obgyn-pack-plan.md` mục 7.

- **Tầm soát**: dịch vụ xét nghiệm khai loại tầm soát (HPV, tế bào, VIA, giải phẫu bệnh) thì màn Kết quả có ô phân loại; duyệt xong tự lên dòng thời gian. Soi và điều trị lên từ phiếu thủ thuật đã ký. Kết quả nơi khác bác sĩ ghi tay.
- **Việc tiếp theo và ngày hẹn** gợi ý theo Quyết định 3792, bác sĩ phải xác nhận mới có hiệu lực, sửa được cho từng người. Phòng khám không sửa bộ quy tắc.
- **Tránh thai**: loại của Bộ Y tế nằm trong mã (`contraception.ts`), chỉ xem; phòng khám thêm loại riêng ở danh mục. Vòng, que ghi từ phiếu thủ thuật đã ký; mũi tiêm ghi riêng, mũi sau khép mũi trước. Tiêm trễ quá mức thì phải ghi cách loại trừ thai.
- **Thủ thuật là một loại dịch vụ kỹ thuật** (`PROCEDURE`): chỉ định, giá, thu tiền, định mức vật tư dùng lại nguyên. Năm mẫu phiếu: vòng, que, soi và sinh thiết, điều trị cổ tử cung, khác. Phiếu đã ký thì chỉ đính chính, có lý do.
- **Đang mang thai thì chặn hẳn đặt vòng, cấy que**; các cảnh báo khác làm tiếp được khi ghi lý do. Chưa tích đã ký cam kết thì nhắc, không chặn.
- **Kho**: chọn mặt hàng và lô chỉ để ghi nhận; trừ kho và tính tiền vẫn theo phiếu xuất kho.
- **Sáu quyền mới**: `gyn_care.read` (bác sĩ, điều dưỡng), `gyn_care.update` và `procedure_record.update` (bác sĩ), `gyn_care.support` (bác sĩ, điều dưỡng: mũi tiêm, theo dõi sau thủ thuật), `gyn_follow_up.read` và `gyn_follow_up.contact` (thêm lễ tân). Lễ tân ở trang theo dõi chỉ thấy "Đến hạn khám phụ khoa" và ngày; máy chủ không gửi kết quả hay biện pháp.
- **Chi nhánh**: tầm soát và tránh thai đi theo người bệnh, chi nhánh nào cũng xem và ghi tiếp được. Phiếu thủ thuật ghi ở chi nhánh của lượt khám, nơi khác chỉ xem. Trang theo dõi chỉ hiện người có lần ghi mới nhất ở chi nhánh đang làm việc. Danh mục loại tránh thai chung cả công ty.
- **Nguy cơ, lời dặn và giấy cam kết của thủ thuật do người viết mã soạn, cần bác sĩ và pháp lý đọc trước khi dùng thật.** Phiếu thủ thuật vào bệnh án in từ #374.
- **Khác mockup**: thêm "Điều trị" và "VIA" ở việc tiếp theo, phân loại; thêm "Sửa việc tiếp theo", "Ngừng dùng", "Xoá ghi nhầm"; ô "Được trễ" cho thuốc tiêm phòng khám thêm; phiếu phải lưu có giờ bắt đầu rồi mới ghi theo dõi; dải gợi ý sau khi duyệt chỉ hiện với người xem được phần phụ khoa và không có ở hộp duyệt kết quả đối tác; còn lâu thì ghi "còn … năm, tháng" thay số ngày.
- **Lỗi chung đã sửa**: tờ in mở từ hộp ở màn khám bị lệch và mất đầu trang, vì nằm trong khung có vị trí riêng; ba tờ in của S6 cũng bị. Nay tờ in ẩn gắn thẳng vào thân trang (`shared/print/PrintPortal.tsx`), nhiều tờ một lần in thì bọc `PrintStack`.

## 369 — Gói thai sản trả trước, gói Sản phụ khoa S8 (31/12/2026, chủ dự án chốt 12 câu và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/GPNT1zBgJvkebeeYrAWJU1. Câu chốt 77 đến 88 ở `docs/product/obgyn-pack-plan.md` mục 7.

- **Tiền**: thu đủ một lần gói mới dùng được, tiền thu qua hoá đơn loại `MATERNITY_PACK` không gắn lượt khám, đi cùng luồng với hoá đơn gói tiêm. Doanh thu ghi lúc thu, nhóm riêng "Gói thai sản".
- **Trừ lượt** lúc tiếp nhận hoặc chỉ định. **Không tạo dòng hoá đơn 0 đồng**: nhãn "Trong gói" suy từ lượt đã dùng (`maternity_pack_usage`). Lượt khám chỉ có dịch vụ trong gói thì không có phiếu thu.
- **Một dòng dịch vụ hoặc trừ trọn, hoặc thu lẻ trọn**, không chia đôi. Chuyển thu lẻ phải ghi lý do.
- **Huỷ và hoàn**: phần đã dùng tính theo giá trong gói. Hoàn làm ở màn Gói thai sản, không hoàn trọn phiếu ở Thu ngân. Gói hết hạn vẫn hoàn được.
- **Đổi**: chênh lên có phiếu thu thêm, thu xong mới đổi; chênh xuống giữ giá.
- **Một thai kỳ một gói**; dùng đến hết 6 tuần sau sinh. Danh sách "Cần hoàn tiền" chỉ ghi hồ sơ thai kỳ đã đóng, không ghi lý do kết thúc.
- **Quyền**: `maternity_pack.sell` (quản lý, bác sĩ, lễ tân), `maternity_pack.read` (thêm điều dưỡng); hoàn dùng `invoice.refund`; gói mẫu dùng `reference_catalog.manage`.
- **Chi nhánh**: gói đã bán và tiền theo chi nhánh bán; đổi, huỷ, hoàn chỉ ở đó. Chi nhánh khác dùng được lượt, xem được số lượt, không thấy tiền. Gói mẫu chung cả công ty.
- **Menu (chủ dự án yêu cầu 31/12)**: Theo dõi thai kỳ, Theo dõi phụ khoa, Sổ khám thai, Gói thai sản vào một nhóm riêng "Sản phụ khoa", tách khỏi "Khám bệnh". Chi nhánh không bật loại Sản phụ khoa thì ẩn cả nhóm và không mời tư vấn gói. Dữ liệu người bệnh đã có (tiền sử, tuổi thai) vẫn hiện để kê đơn an toàn.
- **Khác mockup**: dịch vụ có hai khoảng tuần thành hai dòng ở màn tư vấn và sửa mẫu; "Từ tuần, đến tuần" gộp một cột, có ô Sau sinh; thêm "Trả lượt", "Chuyển thu lẻ", "Thôi sửa", "Bỏ phiên tư vấn", "Xoá gói mẫu"; gói kèm sẵn 23 lượt; tab Đã kết thúc có ô tìm và "Tất cả" gồm cả gói đã huỷ; Thu ngân giữ bảng sẵn có, nhãn nằm dưới tên dịch vụ; hồ sơ bệnh nhân có thêm thẻ "Gói thai sản". Trừ ví một phần cần công tắc "Trả hỗn hợp ví và tiền".
- **Lỗi đã sửa trong lúc làm**: Thu ngân mở theo lượt khám báo không có phiếu khi tiền khám nằm trong gói, nay mở phiếu khác của lượt đó.

## 370 — Khám sau sinh và báo cáo Sản phụ khoa, gói Sản phụ khoa S9 (31/12/2026, chủ dự án chốt 12 câu và duyệt mockup)

Mockup đã duyệt: https://claude.ai/artifact/69HVvC1w9vRj9aRwZwKfgx. Câu chốt 89 đến 100 ở `docs/product/obgyn-pack-plan.md` mục 7.

- **Hồ sơ đã sinh vẫn đóng, nhận thêm lượt khám đến hết 12 tuần (84 ngày)**. Tiếp nhận tự gắn lượt; quá hạn thì ghi như lượt phụ khoa. Sinh nơi khác thì hỏi nhanh rồi tạo hồ sơ đã kết thúc: chỉ có số tuần (`care_episode.birth_weeks`), không có ngày dự sinh, không tính vào báo cáo Chất lượng theo dõi.
- **Phiếu** ghi mẹ và từng bé còn sống, ký lúc hoàn tất khám, đính chính có lý do. Có dấu hiệu nguy hiểm thì phải ghi hướng xử trí mới hoàn tất được; máy chủ cũng chặn.
- **Sàng lọc trầm cảm là thông tin hạn chế**, để bảng riêng. Khi lượt chưa hoàn tất, người có quyền ghi sàng lọc thấy được; hoàn tất rồi thì chỉ bác sĩ từng khám người bệnh, người được cấp quyền xem thông tin hạn chế, hoặc người mở khẩn có lý do. Nhật ký không ghi điểm hay câu trả lời. Giấy in, bệnh án in và giấy chuyển tuyến không nêu điểm hay ý nghĩ tự hại.
- **Câu 10 có điểm thì phải chọn bác sĩ để báo.** Phần mềm chưa có cơ chế thông báo, nên dùng nhãn "Cần gặp ngay" ở hàng đợi, chỉ bác sĩ của lượt và bác sĩ được báo thấy. Báo bác sĩ không phụ trách lượt thì hộp nhắc gọi trực tiếp, vì hàng đợi của họ không có lượt đó.
- **Hai mốc điểm EPDS (9 và 13) sửa được ở Cấu hình phòng khám**; phiếu giữ mốc đang dùng lúc ghi.
- **Mốc nhắc sau sinh** (ngày 3 đến 7, ngày 35 đến 42) là tab thứ tư của Mốc khám thai, chung cả công ty.
- **Tránh thai**: dùng khối của S7. Cảnh báo theo số ngày sau sinh và việc cho con bú, bác sĩ ghi lý do thì làm tiếp được. Tách "Thuốc uống" thành viên kết hợp và viên chỉ có progestin; loại cũ chỉ còn ở dòng đã ghi. Hộp "Biện pháp đặt nơi khác" đổi tên thành "Ghi biện pháp tránh thai"; thuốc uống không hỏi nơi đặt, số lô.
- **Quyền**: phiếu dùng `antenatal_exam`; `postpartum_screening.record` (bác sĩ, điều dưỡng); `obgyn_report.read` (bác sĩ, quản lý), tab Gói thai sản cần thêm `revenue_report.read`. Lễ tân chỉ thấy "Hẹn khám sau sinh" và ngày ở tab Sau sinh; máy chủ không gửi lần sinh.
- **Chi nhánh**: phiếu theo chi nhánh của lượt khám; hồ sơ thai kỳ đi theo người bệnh; danh sách Sau sinh và báo cáo theo chi nhánh đang làm việc, xem gộp cần quyền báo cáo công ty.
- **Khác mockup**: hộp "Sinh nơi khác" có thêm tình trạng từng bé; nơi sinh là ô chữ; sinh hiệu trong phiếu chỉ xem, sửa ở hộp Sinh hiệu, hai câu hỏi cũng nằm ở đó; danh sách thai phụ chỉ hiện nguy cơ "Cao", không có "Có thông tin hạn chế", thêm cột Dự sinh; mốc ở tab Chất lượng lấy theo danh mục thật, mẫu số là ca đã tới mốc; "Còn phải phục vụ" là số dư cuối kỳ của mọi gói còn hiệu lực; Kỳ và Phạm vi nằm trong nút "Bộ lọc" như các báo cáo khác; giấy chuyển tuyến là mẫu đơn giản, không phải mẫu BHYT; nút "Lưu và in giấy chuyển tuyến" lưu phiếu trước rồi mới in.
- **Chưa được dùng thật tới khi**: có phép dùng thang EPDS của Royal College of Psychiatrists; bác sĩ tâm thần đọc bản dịch; bác sĩ sản thẩm định ngưỡng, lời dặn và cảnh báo tránh thai.
- **Đã đối chiếu Quyết định 4128/QĐ-BYT (31/12/2026), giữ nguyên hai mốc.** Đọc toàn văn từ [bản Word đăng lại ở một trung tâm y tế](https://ttytqc.vn/wp-content/uploads/sites/2/2018/11/huong-dan-quyet-dinh-4128-qd-byt-linh-vuc-suc-khoe-sinh-san-do-bo-y-te-ban-hanh-tailieuluat.com_.doc), không phải bản có chữ ký của Bộ Y tế. Tài liệu ghi thăm khám "ít nhất 1 lần trong vòng tuần đầu sau đẻ" và "hẹn sản phụ đến khám tại trạm vào 6 tuần sau đẻ". Tài liệu không ghi khoảng ngày: ngày 3 đến 7 và ngày 35 đến 42 là cách phần mềm đặt, bác sĩ sản vẫn nên xem.
- **4128 còn hiệu lực ở phần sau sinh, theo các văn bản đã tìm thấy**: Quyết định 1139 (2026, đã đọc Điều 3) chỉ thay phần trước khi có thai và trước khi sinh; theo kết quả tìm kiếm, Quyết định 1359 (2026) thay phần kế hoạch hoá gia đình và phá thai, Quyết định 3261 (2024) thay phần vị thành niên. Chưa thấy văn bản nào thay phần sau sinh.

## 371 — Giữ phiên đăng nhập khi mạng chập chờn hoặc chuyển trang nhanh (31/12/2026, sửa lỗi, chủ dự án giao)

**Hiện tượng**: người dùng thỉnh thoảng bị đẩy về màn đăng nhập, có khi mất phiên trên mọi máy cùng lúc.

**Bốn nguyên nhân**
1. Giao diện coi mọi lỗi lúc làm mới phiên là hết phiên, kể cả mất mạng, máy chủ đang khởi động lại, hoặc yêu cầu bị huỷ do chuyển trang.
2. Trình duyệt chưa kịp nhận cookie mới (chuyển trang giữa chừng, hai tab cùng làm mới) thì gửi lại token cũ; máy chủ coi là token bị lộ và thu hồi mọi phiên của người đó.
3. Token của phiên bị thu hồi vì lý do thường (đăng xuất, quá số phiên, đổi mật khẩu, đổi vai trò) cũng bị coi là lộ, nên một máy cũ kéo theo các máy khác.
4. Khi đã đủ 5 phiên, mỗi lần làm mới tạo phiên thứ sáu trước khi bỏ phiên cũ, nên đẩy mất phiên cũ nhất trên máy khác.

**Quy tắc mới**
- **Khoảng ân hạn 30 giây** (`REFRESH_ROTATION_GRACE_SECONDS`): token vừa xoay vòng gửi lại thì nhận đúng token kế nhiệm, không sinh phiên mới. Token kế nhiệm dựng lại được từ hash token cũ và `JWT_SECRET`, nên không lưu token gốc và không đổi schema. Các lượt làm mới đồng thời xếp hàng bằng khoá dòng.
- **Quá 30 giây** mà token đã xoay vẫn được gửi lại: vẫn coi là lộ, thu hồi mọi phiên và ghi nhật ký như trước (#019).
- **Phiên bị thu hồi vì lý do khác**: chỉ từ chối phiên đó, không đụng máy khác.
- **Giao diện chỉ coi là hết phiên khi máy chủ trả 401 hoặc 403.** Lỗi khác lúc mở trang thì hiện "Không kết nối được tới hệ thống", tự thử lại mỗi 10 giây. Lỗi khác khi đang dùng thì thao tác báo lỗi, người dùng ở nguyên trong trang.

**Đánh đổi**: ai lấy được token cũ thì có thêm tối đa 30 giây để dùng mà không bị phát hiện. Đăng xuất vẫn chặn ngay cả trong khoảng này.

**Chặn tái phạm**: các ca `#371` ở `auth.spec.ts`, `session-refresh-client.spec.ts` (web), `scripts/ui-audit/session-refresh-check.cjs` (Chrome qua IP LAN). Đặt khoảng ân hạn về 0 thì kịch bản Chrome hỏng và nhật ký có `auth.refresh_reuse_detected`.

## 372 — Đối chiếu liên thông đơn thuốc với tài liệu hướng dẫn của cổng (31/12/2026)

Phần gửi đơn đã xong từ 20/10/2026 (#242), mới thử với cổng giả lập. Nguồn đối chiếu: [Hướng dẫn sử dụng của donthuocquocgia.vn](https://donthuocquocgia.vn/huong-dan-su-dung.pdf), 101 trang; tài liệu còn dẫn Thông tư 52 và 04/2022, tức viết trước Thông tư 26/2025.

- **Hình thức điều trị chỉ có hai mã: 1 Nội trú, 2 Ngoại trú** (Phụ lục 6, mục 1.12 và 1.30). Nạp sẵn cho công ty mới; công ty đang chạy tự thêm ở Danh mục dùng chung.
- **Đơn đã gửi không sửa, không xoá được; thay đơn thì "cần tạo đơn mới"** (mục 28 điểm 1.14, Phụ lục 6 mục 1.19). **Chủ dự án chốt 31/12/2026: đính chính đơn đã gửi thì cấp mã mới và tự xếp hàng gửi.**
  - Tính theo từng tờ (C, N, H, Y): tờ có thuốc, cách dùng hoặc lời dặn thay đổi mới đổi mã. Tờ không đổi giữ mã, vẫn "Đã gửi", để không gửi trùng.
  - Mã cũ ở hàng chờ thành "Đã thay bằng đơn mới", không gửi lại được. Hộp Đính chính nhắc in lại đơn cho người bệnh.
  - Đơn chưa gửi vẫn giữ mã. Đơn đang gửi dở thì chưa cho đính chính (409, thử lại sau ít phút).
  - Tắt liên thông thì tờ đã đổi vẫn nhận mã mới nhưng không xếp hàng.
- **Chưa in mã QR lên đơn** (chủ dự án chốt 31/12/2026).
- **Chữ ký số**: tài liệu ghi chưa triển khai, chờ công văn. Thông tư 26 đã yêu cầu ký số nên vẫn phải hỏi lại.
- **Mã thuốc quốc gia**: tài liệu ghi "Cục Khám Chữa Bệnh chưa có quy định". Phần mềm đang bắt buộc đủ 20 ký tự theo Quyết định 808, thiếu là không gửi. Phải hỏi trước khi nới.
- **Mã cơ sở 5 ký tự có thể có chữ** (001 đến ZZZ); phần mềm chỉ nhận 5 chữ số. Chưa sửa vì mã này dùng chung với thẻ BHYT.
- Không thấy môi trường thử nào trong tài liệu. Các câu đã có trả lời được ghi ở `docs/product/prescription-interop-questions.md`.

## 373 — Che mã bệnh nhạy cảm và danh mục "Mã bệnh hạn chế xem" (31/12/2026)

Chủ dự án duyệt mockup 31/12/2026 (https://claude.ai/artifact/5xtiGZx7FtxrTUzHxWxzZh), yêu cầu thêm: phòng khám tự bổ sung mã ngoài danh sách mặc định.

- **Che gì**: HIV, bệnh lây qua đường tình dục, phá thai; ở chẩn đoán, bệnh nền và tiền sử gia đình. Người không có quyền thấy "Có thông tin hạn chế", bệnh khác vẫn hiện.
- **Ai thấy đủ**: bác sĩ từng khám người bệnh, người có quyền `restricted_info.read`, người đang mở khẩn hồ sơ đó (ghi lý do, nhập lại mật khẩu).
- **Che ở máy chủ trước khi trả dữ liệu**: màn khám, lịch sử khám, hồ sơ người bệnh, Hẹn tái khám, Phiếu chỉ định, Sổ khám bệnh (màn hình, Excel, bản in) và bệnh án in theo quyền của người in.
- **Giữ đủ**: đơn thuốc in, phiếu chỉ định in, gói gửi cổng đơn thuốc, quầy thuốc, báo cáo chỉ đếm số ca. Máy chủ chỉ trả chẩn đoán đủ cho người có quyền in đúng chứng từ đó, và ghi nhật ký `encounter.restricted_diagnosis_printed`. Không lấy được chẩn đoán thì báo lỗi và không in.
- **Lọc Sổ khám theo mã bị che** thì không ra lượt đó, để bộ lọc không làm lộ bệnh.
- **Lưu không làm mất mã**: người không thấy mã mà sửa bệnh nền hoặc tiền sử gia đình thì mã hạn chế được giữ lại. Chẩn đoán có mã bị che thì khoá sửa, muốn sửa phải mở khẩn.
- **Danh mục**: mã mặc định nằm trong mã nguồn (`packages/core/src/icd10/restricted.ts`), không bỏ được. Mã phòng khám thêm ở bảng `restricted_icd10_code`, bỏ được. Chung cả công ty; mã nhóm che cả mã con; áp dụng ngay cho lượt khám cũ.
- **Giới hạn**:
  - Chữ bác sĩ tự gõ (chẩn đoán sơ bộ, ghi chú, lời dặn) không che được.
  - Nhật ký đính chính chẩn đoán ghi trước bản này còn chứa mã; từ nay không ghi mã nữa.
  - Mở khẩn áp cho một hồ sơ, không mở bộ lọc theo mã ở Sổ khám.
  - Hồ sơ có mã bị che thì cả hai khối tiền sử đều báo hạn chế, vì máy chủ không cho biết mã nằm ở khối nào.
- **Lỗi có từ trước, sửa cùng đợt**: người không có quyền in bấm "In đơn" thì màn hình không báo gì. Nguyên nhân: lỗi của lệnh ghi nhận in không được bắt. Nay báo "Chưa in được đơn" kèm lý do. Kịch bản Chrome giữ ca này.
- Test: `restricted-diagnosis-http.spec.ts` (công ty khác, chi nhánh khác, quyền), `restricted-diagnosis.spec.ts` (web), `scripts/ui-audit/restricted-diagnosis-check.cjs` (Chrome qua IP LAN).

## 374 — Phiếu thủ thuật vào bệnh án in (31/12/2026)

- **Chỉ phiếu đã ký.** Bản đính chính thay bản gốc.
- **Tóm tắt** ở mục IV.5 "Đã xử lý" (ngày, tên, người làm, kết quả) và ở mục 4 của Tổng kết. **Nguyên phiếu** ở trang kèm "Phiếu thủ thuật", sau hình khám, trước phiếu cận lâm sàng; soi cổ tử cung có hình.
- Giấy cam kết và lời dặn về nhà không vào bệnh án in. Phá thai có hồ sơ riêng, không nằm ở đây.
- Chẩn đoán trên trang kèm che theo quyền người in, như #373.
- Khác mockup một chỗ: nhận định soi in theo nhãn thật của phiếu, ví dụ "Nhận định độ 1 (nhẹ)", thay cho chữ mẫu "Nghi tổn thương nhẹ".
- Tên viết tắt như "LEEP" giữ nguyên chữ hoa khi đứng giữa câu.

## 375 — Tên bác sĩ trên đơn thuốc và phiếu chỉ định là người ký, không phải người đang xem (31/12/2026)

- **Lỗi**: người khác mở đơn đã ký thì ô "BS kê đơn" ghi tên chính người đó. Đơn in lại, phiếu hướng dẫn dùng thuốc và phiếu chỉ định in từ màn khám cũng vậy.
- **Nguyên nhân**: giao diện lấy tên tài khoản đang đăng nhập, dựa trên giả định chỉ bác sĩ của lượt mở màn này. Quản lý và bác sĩ khác cũng mở được.
- **Sửa** (chủ dự án duyệt thêm trường API): đơn thuốc trả thêm `signedByName`, lấy từ `signed_by`; lệnh in phiếu chỉ định trả thêm `doctorName` của lượt khám, cùng nguồn với trang Phiếu chỉ định. Đơn nháp vẫn hiện người đang kê.
- Không đổi cơ sở dữ liệu. Đơn cũ hiện đúng ngay vì `signed_by` đã lưu từ trước.
- Test: `prescription-http.spec.ts`, `restricted-diagnosis-http.spec.ts`, `scripts/ui-audit/restricted-diagnosis-check.cjs`.

## 376 — Rà soát thông báo lỗi, thiếu quyền, không tìm thấy trang (02/01/2027, chủ dự án yêu cầu)

- **Đã quét** mọi trang và tab ở các trạng thái: máy chủ lỗi 500, mất mạng, không tải được mã trang, tài khoản không có quyền, máy chủ từ chối (403), bản ghi không có hoặc id sai dạng, đường dẫn lạ, tắt hết gói chức năng.
- **Đã đúng từ trước**: đường dẫn lạ, tài khoản không có quyền gõ thẳng đường dẫn, không tải được mã trang, lỗi khi lưu, hết phiên.
- **Lỗi tìm thấy và nguyên nhân**: biểu mẫu chỉ dùng `query.data ?? []` nên danh mục lỗi trông như danh mục trống; câu "Chưa có..." kiểm "không đang tải" thay vì "tải xong"; `ErrorBanner` nhận câu viết sẵn nên 403 cũng ghi "Không tải được"; trang Liên thông đơn thuốc không xét lỗi của lệnh đọc công tắc; id sai dạng máy chủ trả 400 nên không vào màn thông báo chung.
- **Cách sửa**: thành phần `FormDataErrorBanner` cho danh mục của biểu mẫu (ô bắt buộc mà thiếu quyền cũng báo); `ErrorBanner` nhận thêm `error`, thiếu quyền thì ghi đúng lý do và bỏ "Thử lại"; `RecordLoadError` coi 400 như không tìm thấy; hồ sơ bệnh nhân dùng chung `RecordLoadError`.
- **Quản trị viên có sẵn quyền xem và ghi cuộc gọi ở trang Theo dõi phụ khoa** (chủ dự án chốt 02/01/2027, đổi so với #368). Chưa có quyền xem bệnh án phụ khoa nên chỉ thấy ngày cần hẹn, như lễ tân. Công ty đang chạy tự nhận quyền khi API khởi động lại.
- Test: `failed-sources.spec.ts`, `scripts/ui-audit/api-failure-sweep.cjs`, `access-state-sweep.cjs`.

## 377 — Loại phòng khám "Đa khoa" đổi tên thành "Khám tổng quát" (02/01/2027, chủ dự án chốt)

- **Lý do**: "Đa khoa" dễ hiểu nhầm là đã gồm Nhi khoa và Sản phụ khoa, trong khi mỗi loại là một nhóm chức năng riêng, bật được nhiều loại cùng lúc.
- **Chỉ đổi nhãn và thêm câu nhắc** ở form Sửa chi nhánh, form Thêm công ty và trình cài đặt. Mã lưu vẫn là `general`, không migration, chi nhánh đang chạy không đổi.
- **Tiêm chủng không phụ thuộc loại phòng khám**: đó là gói bổ sung của công ty (#341), vì phòng khám không có Nhi khoa vẫn tiêm cho người lớn.
- Test: `branch-specialty.spec.ts`, `profiles.spec.ts`, năm kịch bản `*-specialty-*.cjs` và `care-episode-check.cjs`.

## 378 — Gói Xét nghiệm, Hình ảnh & Thăm dò; hướng mã bản quyền (02/01/2027, chủ dự án chốt và duyệt mockup)

Kế hoạch đủ: `docs/product/module-pack-plan.md`. Xong lát 1 (hai gói); Nhiều chi nhánh và mã bản quyền chưa viết mã.

- **Chặn theo loại dịch vụ, không theo màn hình**: `LAB` cần gói `lab`; `IMAGING`, `FUNCTIONAL` cần `imaging`; thủ thuật không cần gói. Bảng ánh xạ `SERVICE_KIND_MODULE_PACK`. Chỉ kiểm dòng làm tại chỗ thêm mới; dòng cũ của phiếu đang mở và chỉ định ra ngoài không bị chặn.
- **Đọc và in kết quả không chặn theo gói**; hàng đợi, nhập, duyệt, đính chính, lấy mẫu, gửi đối tác thì có (409 `MODULE_NOT_ENABLED`). Công nợ cũ với đối tác vẫn xem được.
- **Chặn tắt gói** (409 `MODULE_IN_USE`) khi còn phiếu chưa trả kết quả, kết quả đang đính chính, hoặc gói thai sản còn lượt của loại đó; tính mọi chi nhánh, chỉ nêu số lượng. Bị chặn thì cả lần lưu không đổi gì.
- **Nâng cấp**: migration bật sẵn hai gói cho mọi công ty đang có. Công ty tạo mới phải chọn.
- **Dữ liệu gói là CHUNG cả công ty**, không theo chi nhánh.
- **Mã bản quyền (lát 3)** chỉ cho bản cài tại phòng khám, SaaS không dùng. Hai loại: vĩnh viễn (mua đứt, được nâng cấp 12 tháng kể từ ngày mua, quá hạn vẫn dùng mãi bản đang chạy) và có thời hạn; gắn mã máy, đổi máy phải cấp lại mã và gói bổ sung khoá ngay, không có thời gian dùng tạm (chủ dự án chọn, phương án kia là 14 ngày).
- **Hai lỗi tìm thấy khi thử**: `@RequireModulePack` đặt dưới `@UseGuards(JwtAuthGuard…)` ở cấp controller thì chạy trước bước đăng nhập, mọi yêu cầu bị 401; web đoán "gói tắt" lúc chưa tải xong thì lặng lẽ xếp dịch vụ tại chỗ ra ngoài (nay coi là có gói, máy chủ chặn thật).
- Test: `paraclinical-pack-http.spec.ts`, `maternity-pack-http.spec.ts`, `platform-saas-http.spec.ts`, `scripts/ui-audit/paraclinical-pack-check.cjs`.
