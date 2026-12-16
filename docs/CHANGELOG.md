# Changelog — NEXAMed

Định dạng dựa theo [Keep a Changelog](https://keepachangelog.com/). Ghi theo ngày, mới nhất ở trên.

## 15/12/2026 — Sửa lỗi Thu ngân "mở ca xong không tự thu tiếp" + kiểm ca thật tiền gói tiêm (#341)

- **Lỗi (có từ 04/09/2026)**: chưa có ca, bấm "Thu tiền & In phiếu" → hộp "Mở ca" → mở ca xong phiếu KHÔNG được thu (phải bấm lại lần 2), dù màn hình hứa tự chạy tiếp. Nguyên nhân: `onSuccess` của hộp Mở ca gọi `handlePay()` trong closure cũ còn `openShift = null`, cổng mở ca bật lại hộp (đã ẩn) rồi thoát. Sửa: gọi lại với cờ `shiftJustOpened` bỏ qua cổng (`InvoiceDetailPage.tsx`); áp dụng cho mọi hoá đơn (khám và gói tiêm).
- **Lỗi kèm theo ở đường thu bằng ví**: mở ca xong trước đây chạy `handlePay` (thu theo phương thức thường) thay vì thu ví; và bấm "Xác nhận nạp & thu" khi chưa có ca thì hộp Mở ca nằm SAU hộp "Nạp tiền & thu ngay", không bấm được. Sửa: thao tác chờ lưu loại `pay-wallet` + số nạp, đóng hộp nạp khi bật hộp Mở ca, mở xong tự nạp + thu bằng ví.
- **Bảng Doanh thu theo kỳ** có thêm cột "Gói tiêm" nhưng khung bảng giữ 1180px → dòng tràn khỏi khung ở màn 1280 (viền/nền đứt ở cột cuối); nay khung nới theo số nhóm. Bảng "Phiếu chưa thu" tràn 6px (có từ trước) nới 760 → 780.
- **Kiểm ca thật** (Chrome qua IP LAN, công ty thử): 4 gói A–D (thu tiền mặt sau khi mở ca / chuyển khoản / thu rồi hoàn / lỗi 503 để chưa thu) + gói E thu bằng ví sau khi mở ca; đối chiếu Tổng quan = Doanh thu = Báo cáo ngày, Sổ quỹ, Báo cáo dòng tiền trên màn hình + API + Excel + in; 11 màn × 4 cỡ (1280/1920/2560/3440) — 69/69 đạt. Kịch bản: `scripts/ui-audit/vaccine-pack-money-check.cjs` + `vaccine-pack-seed.cjs`.
- **Danh sách Thu ngân ở 1280** (có từ trước): khung tối thiểu 1300px trong khi bảng chỉ còn ~1014px khi menu trái mở → phải cuộn ngang mới thấy Trạng thái / Thao tác. Thu cột cố định theo nội dung thật, khung tối thiểu 1000px; Bệnh nhân giãn trước, Khoa giãn ít. Kiểm 1280/1366/1920/2560/3440 × menu mở/thu gọn, dữ liệu thật + dữ liệu dài nhất (tên dài, 125.000.000 đ, hai nhãn trạng thái): không cuộn ngang, không tràn ô.
- **Gộp hồ sơ bệnh nhân bỏ sót gói tiêm**: hoá đơn có lượt khám tự đi theo lượt khám, nhưng hoá đơn "Gói tiêm" (không lượt khám) và gói tiêm đã bán vẫn nằm ở hồ sơ nguồn sau khi gộp → hồ sơ đích không thấy gói, còn tiền gói vẫn gắn hồ sơ đã gộp. Sửa: `PatientMergeService` chuyển cả hai trong cùng transaction (mọi chi nhánh, mọi trạng thái; chi nhánh của hoá đơn giữ nguyên), nhật ký ghi thêm `movedPackInvoiceCount`, `movedVaccinePackCount`. Test chặn: `patient-merge-http.spec.ts` (gói 2 chi nhánh + gói đã huỷ, gói của bệnh nhân khác và tenant khác không bị đụng).
- **Gộp hồ sơ: ví tạm ứng** (`docs/DECISIONS.md` #342): đích chưa có ví thì chuyển nguyên ví nguồn (số dư + lịch sử); cả hai có ví mà ví nguồn còn tiền thì chặn (`PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE`, 409, kèm số tiền); ví nguồn hết tiền thì ở lại hồ sơ nguồn. Hộp "Gộp hồ sơ" báo trước, khoá nút xác nhận và có nút mở ví hồ sơ trùng (trang hồ sơ nhận `?tab=wallet`). Test: 4 trường hợp ví + ca tenant khác + khoá phiên bản ví.
- Dữ liệu mẫu chụp bài 7 (kê đơn): `scripts/demo-data/seed-demo-prescribing.mjs` — bệnh nhân dị ứng Penicillin, hai thuốc cùng hoạt chất Paracetamol, lượt khám cũ có đơn đã ký, 3 đơn mẫu.
- Dữ liệu mẫu chụp bài 8 (cận lâm sàng): `scripts/demo-data/seed-demo-paraclinical-queue.mjs` — ca chưa chỉ định, hàng đợi xét nghiệm 4 trạng thái có ống mẫu, kết quả nhập dở có chỉ số bất thường, hàng đợi CĐHA và phiếu siêu âm đã đính ảnh.

## 15/12/2026 — N4 lát 3b mục 2b: tiền gói tiêm trong Tổng quan và báo cáo (`docs/DECISIONS.md` #341)

- **Nhóm "Gói tiêm"** ở Tổng quan chủ phòng khám (thực thu theo nhóm, phiếu chưa thu), Doanh thu theo kỳ / theo dịch vụ / phiếu chưa thu, Báo cáo ngày, Toàn hệ thống — màn hình, Excel và in. Gói ghi nhận theo ngày thu; gói đã hoàn không ghi nhận. Nhóm chỉ hiện khi công ty bật gói Tiêm chủng hoặc có tiền gói tiêm.
- **Sổ quỹ** tách dòng "Thu tiền gói tiêm" / "Hoàn tiền gói tiêm"; Báo cáo dòng tiền có nhóm "Thu tiền gói tiêm". Tổng quan thu ngân mở đúng hoá đơn gói chưa thu.
- **Kiểm**: `vaccine-pack-revenue-http.spec.ts` 8 ca (Tổng quan khớp Doanh thu theo kỳ, báo cáo ngày, Toàn hệ thống, sổ quỹ, chi nhánh khác, công ty B ẩn/hiện nhóm); API báo cáo + sổ quỹ + thu ngân 390 đạt; core báo cáo 156 đạt; web 164 đạt; `typecheck` + `lint` sạch.

## 15/12/2026 — N4 lát 3b mục 1 + 2a: gói tiêm đã bán + hoá đơn "Gói tiêm" ở Thu ngân (`docs/DECISIONS.md` #341)

- **Bảng gói đã bán** `vaccine_pack`, `vaccine_pack_item` (ERD v2.16) + logic giá gói và ngày dự kiến từng mũi ở `packages/core` (chưa có màn bán — mục 5).
- **Hoá đơn loại "Gói tiêm"** (ERD v2.17): không có lượt khám, một dòng cho cả gói. Thu ngân hiện hoá đơn gói với nhãn "Gói tiêm" và số phiếu `GT-…`; chưa thu thì hiện ở tab "Chưa thu" mọi ngày kể từ ngày chốt gói; tìm được theo số phiếu gói. Màn chi tiết `/billing/pack/:id`: thu tiền mặt/chuyển khoản/ví, huỷ thu, hoàn tiền cả gói, in phiếu thu (ghi "Gói tiêm: GT-… · tên gói"); không chiết khấu, không huỷ lượt khám / bỏ dịch vụ / in gộp.
- **Thu đủ kích hoạt gói** trong cùng giao dịch: gói "Đã thanh toán", hạn dùng = ngày thu + số tháng, ngày dự kiến tính lại từ ngày thu; huỷ thu đưa gói về "Chờ thanh toán"; hoàn tiền → "Đã hoàn tiền". Nhật ký hoạt động có "Thu tiền / Huỷ thu tiền / Hoàn tiền gói tiêm".
- Phiếu trong ca, ví tạm ứng mở đúng hoá đơn gói. **Chưa tính vào** doanh thu, báo cáo ngày, Tổng quan, sổ quỹ tách nhóm (mục 2b).
- **Kiểm**: `pack-invoice-http.spec.ts` 9 ca (gồm chi nhánh khác + công ty B → 404); spec billing/ca thu ngân/ví/vắc-xin 207 đạt; web 207 đạt; `typecheck` + `lint` + `db:check-schema` sạch.

## 14/12/2026 — N4 lát 3b bước nền: hoá đơn lưu thẳng chi nhánh + bệnh nhân (`docs/DECISIONS.md` #341)

- **Không đổi hành vi người dùng.** Hoá đơn có thêm `branch_id` (chi nhánh thu) và `patient_id`, điền từ lượt khám; CSDL bắt buộc khớp lượt khám (FK 4 cột), không trỏ chéo công ty. Thu ngân, sổ quỹ, chốt ca, ví tạm ứng, Tổng quan và các báo cáo doanh thu/ngày/thuốc/bác sĩ/chất lượng lọc chi nhánh theo cột mới — chuẩn bị cho hoá đơn "Gói tiêm" không có lượt khám.
- **Kiểm**: full API 2800 đạt (gồm 7 ca mới chống lệch chi nhánh/bệnh nhân/công ty ở CSDL, `invoice-branch-integrity.spec.ts`); `typecheck` + `lint` + `db:check-schema` sạch.

## 14/12/2026 — N4 lát 3a: Gói tiêm mẫu theo độ tuổi (`docs/DECISIONS.md` #341)

- **Màn "Gói tiêm"** (Danh mục Chuyên môn, chỉ khi bật gói Tiêm chủng): danh sách gói mẫu theo độ tuổi bên trái, form bên phải — tên, từ/đến tuổi, cách tính giá (tổng các mũi trừ chiết khấu % hoặc giá cố định), mức người bán được hạ thêm, hạn dùng gói, bảng mũi (vắc-xin, sản phẩm mặc định hoặc "Chọn khi bán", mũi, mốc tiêm, đơn giá). Tổng và giá gói tính ngay theo bảng giá hôm nay; dòng "Chọn khi bán" lấy giá thấp nhất, ghi "từ …" và "tạm tính".
- **Bảng mới** `vaccine_pack_template`, `vaccine_pack_template_item` (migration `20261214100000`, chung cả công ty). API `GET/POST /vaccine-pack-templates`, `PUT /vaccine-pack-templates/:id`; tên trùng → 409; mũi không có trong lịch hoặc sản phẩm không thuộc vắc-xin → 400. Dùng quyền Danh mục vắc-xin.
- Hàm `percentOff` (giá sau chiết khấu %, làm tròn nửa lên) chuyển về `shared/format/currency.ts`, dùng chung với form Gói dịch vụ.

## 14/12/2026 — N4 lát 2d: Nạp sẵn lịch tiêm chủng mở rộng của Bộ Y tế (`docs/DECISIONS.md` #341)

- **Công ty bật gói Tiêm chủng được nạp sẵn 16 vắc-xin trẻ em (11 bệnh)** theo Điều 1 Thông tư 10/2024/TT-BYT: nguồn `BYT`, mỗi mục ghi rõ mục của thông tư ở `source_ref`; bác sĩ đối chiếu rồi sửa/tạm tắt tuỳ phòng khám.
- Nạp khi: tạo công ty ở Khu quản trị SaaS, bật gói qua `PUT /platform/tenants/:id/modules`, hoặc chạy `db:seed:pilot-tenant` / `db:set-tenant-modules`. Tạo nếu thiếu, không ghi đè mục đã sửa, chạy lại an toàn.
- **Không nạp**: lịch uốn ván cho phụ nữ có thai (4 trường hợp theo tiền sử) và vắc-xin dịch vụ ngoài chương trình — nhập tay.

## 12/12/2026 — N4 lát 2c: Giao diện danh mục vắc-xin + lịch tiêm + loại mặt hàng "Vắc-xin" (`docs/DECISIONS.md` #341)

- **Màn "Vắc-xin & lịch tiêm"** (Danh mục Chuyên môn, chỉ khi công ty bật gói Tiêm chủng): thêm/sửa vắc-xin, bảng sản phẩm (gắn/gỡ mặt hàng kho loại Vắc-xin), bảng lịch mũi (mũi, nhắc lại, từ tuổi, tuổi khuyến nghị, cách mũi trước, ghi chú). Lỗi lưu giữ nguyên dữ liệu đang nhập; lỗi tải có Thử lại.
- **Form "Thêm mặt hàng"** có loại Vắc-xin (bắt buộc số đăng ký + nước SX, luôn theo lô). **Tồn kho** có ô lọc "Loại" khi gói bật; API `GET /inventory/balances` + Excel + bản in nhận `itemType`. Nhãn "Vắc-xin" không còn ngắt hai dòng ở cột Loại.
- **Kiểm**: web 1089 ca, shared 173, core 1055; API vaccine + inventory + drug đạt; `typecheck` + `lint` + `db:check-schema` toàn cục sạch; Chrome LAN thật bằng `scripts/ui-audit/vaccine-catalog-check.cjs` và `vaccine-product-check.cjs` (công ty thử riêng, gói bật + tắt). Chưa chạy full API; chưa nạp lịch BYT (danh mục vắc-xin đang trống).

## 12/12/2026 — N4 lát 2b: Loại mặt hàng "Vắc-xin" + sản phẩm vắc-xin (API, chưa có giao diện) (`docs/DECISIONS.md` #341)

- **Loại mặt hàng kho thứ 3 "Vắc-xin"** (`drug_item_type` thêm `VACCINE`): bắt buộc quản lý theo lô + số đăng ký lưu hành, không đổi loại sau khi tạo. **Không xuất hiện ở kê đơn, bán lẻ, phát thuốc** (hàng "bán được" loại hẳn vắc-xin). Bảng giá xếp chung nhóm Thuốc; báo cáo kho/tiêu hao/Thuốc & Vật tư ghi nhãn "Vắc-xin" riêng (trước đây nhãn chỉ có Thuốc/Vật tư).
- **Bảng nối mới** `vaccine_product` (migration `20261212151000`): `POST /vaccines/:id/products` nối, `DELETE /vaccines/:id/products/:drugId` gỡ; mỗi mặt hàng chỉ thuộc một vắc-xin (409 `VACCINE_PRODUCT_ALREADY_LINKED`); `GET /vaccines` trả kèm danh sách sản phẩm.
- **Kiểm**: `vaccine-product-http` 13 ca; drug/pricing/báo cáo thuốc/tiêu hao/tồn kho (222 ca API) + web report/drug/service-consumption (212 ca) đạt; `typecheck` + `lint` + `db:check-schema` sạch. Chưa chạy full API, chưa có UI nên chưa kiểm Chrome.

## 12/12/2026 — N4 lát 2a: Danh mục vắc-xin + lịch mũi (API, chưa có giao diện) (`docs/DECISIONS.md` #341)

- **Hai bảng mới** `vaccine`, `vaccine_dose` (migration `20261212140000`, dữ liệu chung cả công ty); API `GET/POST/PATCH /vaccines`, `PUT /vaccines/:id/doses` — chỉ dùng được khi công ty bật gói "Tiêm chủng" (tắt → 409). Quyền mới `vaccine_catalog.read` (điều dưỡng, bác sĩ, quản trị) / `manage` (quản trị).
- **Lịch mũi kiểm chặt**: số mũi liên tục từ 1, mũi nhắc lại sau mũi cơ bản, tuổi khuyến nghị ≥ tối thiểu; tên vắc-xin không trùng (409 `VACCINE_DUPLICATE_NAME`).
- **Chốt lại tiền mũi tiêm** (chủ dự án 12/12/2026): thu tiền theo chỉ định, trừ kho + chọn lô lúc tiêm; không còn "dịch vụ tính tiền" gắn vắc-xin.
- **Kiểm**: shared 11, API `vaccine-http` 13 ca, ma trận quyền + nhãn nhật ký, core 1055; `typecheck` + `lint` + `db:check-schema` sạch. Chưa chạy full API, chưa có UI nên chưa kiểm Chrome.

## 12/12/2026 — N4 lát 1: "Gói chức năng bổ sung" theo công ty (`docs/DECISIONS.md` #341)

- **Lớp công tắc gói theo công ty**: bảng mới `tenant_module` (migration `20261212130000`); gói tắt thì ẩn menu/tab trên web và API trả 409 `MODULE_NOT_ENABLED` (`@RequireModulePack`). Hiện có gói `vaccination` (Tiêm chủng & vắc-xin); chưa có màn N4 nào dùng. Tắt gói chỉ ẩn, dữ liệu đã ghi vẫn giữ.
- **Bật/tắt ở bốn nơi** (cùng một hàm ghi, có nhật ký): bước "Gói chức năng bổ sung" của trình cài đặt (LAN/VPS) và khối "Gói chức năng bổ sung" ở bước "Bản đang chạy" của hệ thống đã cài; panel ở trang chi tiết công ty (khu quản trị SaaS, `PUT /platform/tenants/:id/modules`); script `db:seed:pilot-tenant` (`TENANT_MODULES`) và `db:set-tenant-modules` (`TENANT_ID` + `TENANT_MODULES`).
- **Kiểm**: API `tenant-module-http` 5 ca, `tenant-module.helper.spec` 3 ca, ma trận quyền, nhãn nhật ký; setup 152; web 1082; `typecheck` + `lint` + `db:check-schema` sạch. Chrome LAN: `setup-modules-check.cjs` 37/37, `platform-modules-check.cjs` 25/25 (máy chủ giả bằng route, DB không đổi).

## 12/12/2026 — Gói Nhi N-HT: tuổi tham chiếu theo ngày/tháng, gợi ý ưu tiên trẻ sơ sinh, Loại lịch hẹn (`docs/DECISIONS.md` #339)

- **Khoảng tham chiếu xét nghiệm**: mỗi đầu tuổi chọn Ngày/Tháng/Năm (ví dụ 0–28 ngày, 1–11 tháng); khoảng cũ giữ nguyên nghĩa (năm). Kết quả tự chọn khoảng đúng theo ngày sinh, khoảng hẹp hơn thắng. Migration `20261212110000`.
- **Gợi ý ưu tiên trẻ dưới 2 tháng tuổi**: công tắc ở Cấu hình chung (mặc định TẮT); bật thì Tiếp nhận hiện dải nhắc + nút "Đặt ưu tiên"/"Bỏ qua", không tự gán.
- **Loại lịch hẹn**: danh mục mới (Khám bệnh, Tái khám, Dinh dưỡng, Tiêm chủng, Khác — thêm/sửa/ẩn được ở Danh mục dùng chung); chọn khi Đặt lịch nhanh (không bắt buộc), cột "Loại" + bộ lọc ở chế độ Danh sách, hiện ở chi tiết lịch; dời lịch giữ loại. Migration `20261212120000`.
- **Kiểm**: core lab 21 test, API thêm `reception-infant-priority-http` (3), `appointment-type-http` (6) và ca đơn vị tuổi; Chrome LAN `nhi-ht-check.cjs` đạt (ghi giả bị chặn, DB không đổi).

## 12/12/2026 — Thuốc bệnh nhân đang dùng + giải thích cảnh báo dị nguyên (`docs/DECISIONS.md` #338)

- **Thuốc đang dùng**: nút viên thuốc kèm số thuốc ở tab Kê đơn mở hộp "Thuốc đang dùng · {tên BN}": thuốc trong đơn đã ký còn ngày dùng (tự động) + thuốc ngoài phòng khám nhập tay (Thêm / Ngừng dùng). Bảng mới `patient_external_medication` (migration `20261212100000`), API `GET /patients/:id/current-medications`, `GET …/external-medications/options`, `POST …/external-medications`, `POST …/external-medications/:id/stop`; quyền mới `patient_external_medication.read`/`manage`; gộp hồ sơ chuyển dòng sang hồ sơ đích.
- **Kiểm tương tác gộp thuốc đang dùng** (công tắc thứ ba "Kiểm cả thuốc bệnh nhân đang dùng", mặc định bật): chỉ báo cặp có ít nhất một thuốc của đơn đang kê; mỗi cảnh báo ghi nguồn từng thuốc. Cảnh báo dị nguyên có dòng giải thích (hoạt chất / tên khác / nhóm dị ứng chéo); chú thích cạnh nút Ký đơn.
- **Kiểm**: API `current-medication-http.spec` 10 ca (thêm → cảnh báo, công tắc tắt, Ngừng dùng + 409, hết hạn, đơn đã ký lượt trước, cặp cũ không báo, gợi ý không dấu, dữ liệu sai, phân quyền + công ty khác, gộp hồ sơ); 422 ca API liên quan, core/shared xanh; Chrome LAN `scripts/ui-audit/current-medication-check.cjs` đạt hết (dữ liệu giả chặn trong trình duyệt, CSDL không ghi). Việc cần làm sau `db:seed` ở máy dev để có quyền mới.

## 11/12/2026 — Excel nhập/xuất Tương tác thuốc và nhập Hoạt chất (`docs/DECISIONS.md` #338)

- **Tương tác thuốc**: nút "Xuất Excel" (cần `drug_interaction.read`, ghi nhật ký `drug_interaction.exported`; xuất MỌI cặp kèm cột Nguồn/Trạng thái) và "Nhập Excel" (cần `drug_interaction.manage`) ở màn danh mục. Chỉ tạo cặp tầng "Phòng khám"; cặp đã có (cả Bộ Y tế, cả đã tắt) vào "Đã có sẵn" kèm nguồn; hoạt chất/nhóm tra theo TÊN (hoặc tên khác), nhóm viết kèm "(nhóm)", nhiều mục ngăn bằng ";"; không tự tạo danh mục. Ghi trong MỘT transaction qua `DrugInteractionService.createInTx`.
- **Hoạt chất**: nút "Nhập Excel" ở màn Hoạt chất (cần `reference_catalog.manage`, không có nút Xuất): cột Tên*, Mã ATC, Nhóm dị ứng chéo, Tên khác, Mã BYT, Tên đầy đủ chuẩn; trùng tên hoặc tên khác (kể cả đã ẩn) → "Đã có sẵn" kèm tên mục đang có; mã HC tự cấp qua `ReferenceCatalogService.createInTx`.
- Bảng xem trước hiện TÊN CHÍNH đã khớp danh mục (kèm "Trong file: …" khi chữ gõ khác); tên lạ báo lỗi kèm "Gần giống: …" (hàm thuần `suggestClosestNames` ở `packages/core`, tối đa 3 gợi ý, 150 lần/file) — chỉ gợi ý, không tự thay.
- **Kiểm Chrome LAN (11/12/2026)**: `scripts/ui-audit/drug-interaction-import-check.cjs` đạt hết cho cả hai hộp (file mẫu, xem trước, tab Đã có sẵn, "Trong file: …", "Gần giống", CSV dòng lỗi, file rỗng, 500, mất mạng, độ đậm, 5 cỡ màn hình); không ghi CSDL, đếm lại bảng đúng như trước.
- **Lỗi đã sửa khi chạy thử**: xuất rồi nhập lại file xuất báo 31 dòng lỗi vì cặp Bộ Y tế có tên chưa nằm trong danh mục hoạt chất (Tamoxifen, Sumatriptan…) hoặc danh sách tên đồng nghĩa ("Ciclosporin; Cyclosporin; Ciclosporin A"), và hai cặp khác nhau cùng khoá chuẩn hoá bị báo "lặp trong file". Nay chữ gõ trùng một cặp ĐÃ CÓ thì là "Đã có sẵn", và kiểm "đã có" đi trước kiểm "lặp trong file". Test chặn tái phạm: `drug-interaction-import-http.spec.ts` ca "nhập lại FILE XUẤT nguyên vẹn".
- Kiểm: API `drug-interaction-import-http.spec` 18 ca, `active-ingredient-import-http.spec` 15 ca, core `suggest-names.spec` 4 ca; `tsc` + ESLint web/API/core/shared. **Chưa kiểm Chrome LAN cho hai hộp nhập.** Không migration; thêm nhãn nhật ký `drug_interaction.imported/exported`, `active_ingredient.imported`.

## 11/12/2026 — Màn danh mục "Tương tác thuốc" (`docs/DECISIONS.md` #338)

- Pill "Tương tác thuốc" ở Danh mục Chuyên môn (`features/drug-interaction/`, quyền xem `drug_interaction.read`, thêm vào `CLINICAL_CATALOG_PILL_PERMISSIONS`): khung "Cấu hình kiểm tra tương tác" (2 công tắc, người có `clinic_config.update`), tìm không dấu + lọc nguồn, bảng 5 cột (cặp BYT mờ + "Đã tắt" khi tạm tắt), hộp Thêm/Sửa cặp (mỗi bên MỘT hoạt chất hoặc MỘT nhóm dị ứng chéo, Mức, Khuyến cáo, "Lưu và nhập tiếp"), hộp "Tạm tắt cặp" (lý do bắt buộc), Bật lại, Xoá cặp phòng khám. Thêm `shared/ui/ToggleSwitch.tsx`.
- Chưa làm trong mockup: công tắc "Kiểm cả thuốc bệnh nhân đang dùng" (cùng đợt "Thuốc đang dùng") — đang ẩn. Nút Nhập/Xuất Excel đã làm ở mục "Excel nhập/xuất Tương tác thuốc và nhập Hoạt chất" ngay trên.
- Kiểm: `pnpm exec tsc` web + ESLint sạch; Chrome LAN `scripts/ui-audit/drug-interaction-check.cjs` đạt hết (chặn mọi yêu cầu ghi nên không ghi vào công ty). **Bẫy đã gặp**: mẫu glob `'**/api/v1/drug-interactions**'` của Playwright KHÔNG khớp `/drug-interactions/<id>/disable` nên bản đầu của script đã Tạm tắt THẬT 3 cặp BYT ở công ty mẫu (đã Bật lại qua API, version các cặp đó = 3 và có nhật ký tạm tắt/bật lại); script nay dùng regex + dừng ngay nếu thấy yêu cầu ghi lọt qua.

## 11/12/2026 — Cảnh báo dị nguyên (PRE-03) so thêm hoạt chất CÓ CẤU TRÚC

- `packages/core/src/prescription/warnings.ts` `findAllergyMatches`: ngoài tên thuốc và ô chữ `activeIngredient`, so thêm `ingredientNames` (hoạt chất có cấu trúc `drug_ingredient`) — như PRE-02. **Nguyên nhân**: bệnh nhân dị ứng Amoxicillin, kê thuốc có hoạt chất cấu trúc Amoxicillin nhưng tên thương mại và ô chữ hoạt chất khác ("Augmentin"/"Amox/Clav") thì KHÔNG báo. **Chặn tái phạm**: core `warnings.spec.ts` +2 ca; API `prescription-http.spec.ts` +1 ca (thuốc cấu trúc, tên + ô chữ không chứa tên dị nguyên). Không đổi schema/giao diện.
- Còn giới hạn đã biết (chưa làm, cần bảng ánh xạ hoạt chất ↔ nhóm thuốc): dị ứng theo NHÓM (Penicillin ↔ Amoxicillin), tên gọi khác (Aspirin ↔ Acid acetylsalicylic), gõ sai chính tả, hoạt chất khác cách viết hàm lượng ("Paracetamol" ↔ "Paracetamol 500mg").

## 11/12/2026 — Chấm số sidebar, cột STT kết quả cận lâm sàng, seed ca chụp bài 5 + bài 6, nhãn "Đính chính hồ sơ khám" (`docs/DECISIONS.md` #337)

- Sidebar (`shared/layout/Sidebar.tsx`): chấm số cạnh mục menu (vd "Hàng đợi khám") cao cố định 20px, chữ 12px, số căn giữa — bản cũ chữ 10px, không có chiều cao nên số nhỏ và lệch.
- Bảng "Kết quả cận lâm sàng của lượt khám" (`ClinicalOrderResultsBlock.tsx`): thêm cột STT, nới cột Mã 104 → 128px (mã `XN…` 12 ký tự bị tràn và cắt ở mép khung). Kiểm Chrome thật.
- Dữ liệu mẫu: `scripts/demo-data/seed-demo-photoshoot.mjs` (README mục "Ca chụp màn khám bệnh") — hàng đợi bs.quocviet + hàng chờ chung, ca đang khám có kết quả đã duyệt, ca có nhãn "Có kết quả mới" (`--rearm` bật lại sau khi đã mở tab kết quả). Chạy lại không tạo trùng. Bẫy: `PUT clinical-orders` phải gửi kèm `id` của dòng đã lưu, nếu không dòng đã thu tiền bị coi là bị gỡ (409).
- Nhật ký (`infrastructure/persistence/audit-log.helper.ts`): `writeAuditLog` truyền `occurredAt: new Date()` — giờ dòng nhật ký theo giờ ứng dụng (Prisma `@default(now())` do engine đặt nên đồng hồ giả của seed không lùi được). Chạy thật: trùng giờ máy chủ, lệch vài ms.
- Nhật ký: nhãn `clinical_note.amended` "Đính chính ghi chú khám" → "Đính chính hồ sơ khám" (`packages/shared/src/audit/action-labels.ts`); ô "Trước/Sau khi sửa" dịch khoá mã mục (`REGIONAL_EXAM`, `CONCLUSION`, `PLAN`... , `treatmentPlan`) sang tiếng Việt (`features/audit/field-labels.ts`, thêm ca spec); `PLAN` = "Nội dung điều trị" cho khớp màn khám. Tài liệu `data-model.md` sửa "Chuẩn đoán" → "Chẩn đoán".
- Dữ liệu mẫu: `scripts/demo-data/seed-demo-signed-record.mjs` (bài 6) — lượt khám đã ký lùi 6 ngày, đính chính có lý do, nhật ký nhiều ngày/nhiều tài khoản có dòng XEM và dòng "Sửa hồ sơ bệnh nhân"; cần API phụ cổng 3002 có `fake-clock.cjs`; trạng thái đọc từ nhật ký nên chạy lại không ghi thêm dòng XEM. Bẫy: `PUT clinical-orders` phải gửi `id` dòng đã lưu.

## 11/12/2026 — Excel nhập/xuất quy tắc liều (`docs/DECISIONS.md` #336)

- Excel Thuốc & Vật tư: sheet mới "Quy tắc liều" + 3 cột cuối sheet "Thuốc & Vật tư" (Hàm lượng tính liều mg · Hàm lượng trong mỗi · Bước liều); file mẫu 7 sheet, xuất đủ và nhập lại được. Thuốc ĐÃ CÓ: ô trống giữ nguyên, có dòng quy tắc thì thay cả bộ, không có thì giữ quy tắc cũ; ghi nhật ký `drug.dose_control_imported`. Kiểm lại cùng luật form thuốc (chồng khoảng tuổi, thiếu hàm lượng); lỗi báo đúng sheet/dòng/cột. Liều mẫu kiểm theo Bước liều của thuốc (lưới ¼ luôn hợp lệ). Không đổi DB.
- shared/core: `parseImportDoseStep`, `parseImportDoseRuleKind`, `parseImportDoseAgeUnit` + bảng nhãn; phản hồi xem trước thêm `doseRuleCount` (dòng hợp lệ), `doseUpdateRows`; phản hồi commit thêm `doseUpdatedCount`.
- Web (`features/drug/`): hộp nhập thêm cột "Quy tắc liều", cột "Cập nhật" ở tab "Đã có sẵn", chân hộp và bước Kết quả nhắc số thuốc được cập nhật; file chỉ cập nhật vẫn bấm Nhập được; ô số "Đã có sẵn, bỏ qua" đổi thành "Đã có sẵn". Phần thuần ở `drug-import-model.ts`.
- Quyền + giao diện (chủ dự án giao quyết 11/12/2026): cập nhật thuốc CÓ SẴN qua Excel cần thêm `drug.update` (thiếu → dòng lỗi "cần quyền sửa thuốc", thuốc mới vẫn nhập với `drug.create`); nhãn "Đã có sẵn" + cột "Cập nhật" chỉ hiện khi file có thuốc được cập nhật (`ExcelImportDialog` nhận `tileLabels`/`existingColumns` dạng hàm). Test: API `drug-import-http.spec` 42/42, web 1074 ca, `drug-dose-import-check.cjs` đạt hết (thêm ca "thuốc có sẵn không kèm dữ liệu liều → hộp y như trước").
- Sửa lỗi khi kiểm Chrome: tiêu đề cột "Cập nhật" bị căn giữa, chữ "Thay bằng N quy tắc" xuống dòng (cột có `className` thì mất `text-left` mặc định của `RowTable`). Test chặn tái phạm: `drug-dose-import-check.cjs` (đo bảng ở tab Đã có sẵn).
- Sửa lỗi: full API đỏ 1 ca `audit-labels-coverage.spec` vì action mới `drug.dose_control_imported` chưa có nhãn tiếng Việt ở nhật ký — nguyên nhân: thêm action ghi nhật ký mà quên `packages/shared/src/audit/action-labels.ts`; nay có nhãn "Cập nhật quy tắc liều của thuốc từ Excel". Test chặn tái phạm: chính `audit-labels-coverage.spec.ts`. Không thêm quyền mới nào (đã đối chiếu: 157 quyền/60 nhóm đều có nhãn tiếng Việt).
- Kiểm: API `drug-import-http.spec` 41/41 (thêm 6 ca), web 1073 ca (thêm `drug-import-model.spec` 6 ca), `scripts/ui-audit/drug-dose-import-check.cjs` đạt hết qua Chrome thật (IP LAN HTTP). Full API một lượt: 2670 đạt, 1 bỏ qua, 1 đỏ (ca nhãn nhật ký ở trên — đã sửa và chạy lại riêng đạt; không chạy lại toàn bộ), `pnpm typecheck` + `lint` + `db:check-schema` toàn cục sạch.

## 10/12/2026 (phần 3) — N3 UX kê đơn: dải "Nhập nhanh" + bước liều 0,1 mL (`docs/DECISIONS.md` #335)

- DB: migration `20261210110000_dose_grid_twentieth` — lưới liều 1/20 (CHECK `prescription_item_dose_grid_check`, `prescription_template_item_dose_grid_check`, `*_dose_mode_check`, `drug_dose_preset_dose_check`); `ERD-3.md`, `ERD.md` v2.07.
- shared/core: đổi tên theo lưới mới (`doseToUnits`, `doseAmountSchema`, `unitsPerBaseUnit`…); mới `isDoseOnDrugGrid`, `areItemDosesOnDrugGrid` (¼ luôn hợp lệ, thuốc bước 0,1 nhận thêm bội của 0,1).
- API: kiểm bước liều khi lưu đơn nháp/đính chính, đơn thuốc mẫu và liều mẫu của thuốc (400 tiếng Việt); form thuốc mở bước `0,1 (thuốc nước mL)`.
- Web: dải "Nhập nhanh" (`DoseQuickBand`, `dose-quick-fill.ts`): Mỗi lần × Số lần hoặc Cách nhau N tiếng × Số ngày tự rải vào bốn buổi; khung vàng "quá dày/không chia đều" + "Chuyển sang Khi cần"; Enter đi Mỗi lần → Số lần → Số ngày → Hướng dẫn dùng; con trỏ nhảy vào "Mỗi lần" sau khi thêm thuốc; bỏ hàng dãy liều gợi ý cũ.
- Sửa lỗi: (1) thuốc ĐẦU TIÊN của đơn mất con trỏ — nguyên nhân: đơn đổi id từ `new` nên các dòng nạp lại từ máy chủ với khoá mới, ô vừa focus bị dựng lại; nay giữ khoá dòng theo `drugId` khi nạp lại. (2) `timesFromGapHours(5)` trả "không chia đều" thay vì "quá dày" (so số lần đã làm tròn xuống); nay so `24 / gap > 4`. Test chặn tái phạm: `dose-quick-fill.spec.ts`, `quick-band-check.cjs`. (3) Excel nhập liều mẫu: lưới schema nới sang 1/20 nên liều 0,3 lọt qua bước xem trước (full API đỏ 1 ca `drug-import-http` "Liều mẫu"); nay `drug-import.service.ts` kiểm thêm `isDoseOnDrugGrid` bước ¼ (Excel chưa có cột bước liều). Test: ca đó trong `drug-import-http.spec.ts`.
- Kiểm: shared 159 ca, web encounter + drug 160 ca, API `prescription-dose-control-http.spec` 19 ca (có cô lập công ty), `scripts/ui-audit/quick-band-check.cjs` đạt toàn bộ qua Chrome thật (IP LAN HTTP, 1280/1920/2560). `pnpm typecheck` + `pnpm lint` sạch.

## 10/12/2026 (phần 2) — N3 "Kiểm soát liều khi kê đơn" cho mọi thuốc (`docs/DECISIONS.md` #334)

- DB: bảng `drug_dose_rule` (quy tắc liều theo khoảng tuổi/cân nặng, chung cả công ty), `drug.dose_strength_mg/per` (hàm lượng), `drug.dose_step_milli` (bước liều); `ERD-3.md`, `ERD.md` v2.06.
- Lõi `packages/core`: `evaluateDoseCheck` (cảnh báo vượt liều/trần ngày, chống chỉ định theo tuổi, cộng dồn mg/ngày giữa các dòng cùng thuốc, gợi ý liều làm tròn theo bước, nhắc cân nặng thiếu/cũ) + `findOverlappingDoseRules`; port `DOSE_RULES_READER_PORT` (module đơn thuốc đọc module thuốc qua port, gọi TRƯỚC khi mở transaction).
- API: form thuốc nhận hàm lượng, bước liều, quy tắc (thay cả bộ; chồng khoảng/thiếu hàm lượng → 422); `prescription.doseCheck` ở chi tiết lượt khám; "Bỏ qua cảnh báo này" dùng cơ chế #228 (khoá `dose:<mã>:<thuốc>:<quy tắc>`, ghi nhật ký); ký/đính chính bị chặn khi phòng khám bật chặn (422 `PRESCRIPTION_DOSE_VIOLATION`); hai công tắc cấu hình `prescriptionDoseControlEnabled` (mặc định bật) và `prescriptionDoseBlockEnabled` (mặc định tắt). Lỗi đọc quy tắc không chặn ký (`unavailable`).
- Web: khối "Kiểm soát liều" ở form Thuốc (hàm lượng, bước liều, bảng quy tắc, hộp "Thêm quy tắc liều" có "Xem thử" và báo chồng khoảng), khối chỉ đọc ở chi tiết thuốc, hai công tắc ở Cấu hình thanh toán (lưu lỗi giữ vị trí cũ + Thử lại), cảnh báo/gợi ý/"Áp dụng"/khung đỏ/dòng xanh ngay dưới dòng thuốc ở màn kê đơn, nhắc cân nặng kèm nút mở Sinh hiệu, Ký đơn khoá kèm tên thuốc bị chặn.
- Kiểm: web 1052 ca, core `dose-check.spec` 25 ca, API `prescription-dose-control-http.spec` 12 ca (có cô lập 2 công ty), `scripts/ui-audit/dose-control-check.cjs` (Chrome thật qua IP LAN HTTP; form, hộp quy tắc, công tắc, kê đơn, chế độ chặn, thiếu cân nặng, độ đậm chữ ≤ 600, 1280/1920/2560) đạt toàn bộ; quét quyền theo vai trò: chỉ quản trị phòng khám ghi được quy tắc/công tắc, các vai trò khác 403.
- Chưa làm (đã báo chủ dự án): bước liều 0,1 chưa mở ở giao diện (cần lưới liều dòng đơn mịn hơn ¼); Excel nhập/xuất quy tắc (đợt riêng); cách nhập liều liền mạch hơn ở màn kê đơn (cần mockup riêng).

## 10/12/2026 — Gói Nhi khoa N2: giao diện biểu đồ tăng trưởng WHO (`docs/DECISIONS.md` #333)

- Web: tab "Tăng trưởng" ở hồ sơ bệnh nhân (thẻ Z, biểu đồ WHO tự vẽ SVG `GrowthChart`, bảng các lần đo, dải 0–5/5–19 tuổi, tuổi hiệu chỉnh cho bé sinh non, đủ trạng thái trống/thiếu giới tính/lỗi); khung "Tăng trưởng" + hộp biểu đồ ở màn khám; các khung cột trái màn khám thu gọn được và nhớ theo từng người; hộp sinh hiệu hiện Z-score khi gõ + cảnh báo số đo bất thường; in A4 "Biểu đồ tăng trưởng".
- API/shared: điểm ghi nhật ký in "Diễn biến" nhận thêm `kind = 'GROWTH'` (chỉ đếm số biểu đồ); OpenAPI + kiểu web sinh lại.
- Kiểm: web 1021 ca, shared 156, core 982, `growth-check.cjs` (Chrome thật qua IP LAN) đạt toàn bộ.
- Sửa lỗi: nút "In biểu đồ" bấm không mở hộp in (từ lần bấm thứ hai trở đi, và ở màn khám). Nguyên nhân: `GrowthPrintView` đặt cờ `fired` trước khi hẹn giờ 150 ms; đường chuẩn đã có trong bộ nhớ đệm nên effect chạy ngay lúc mount, StrictMode (dev) huỷ hẹn giờ rồi effect chạy lại thấy cờ đã đặt nên không hẹn lại. Cách xử lý: đặt cờ TRONG hàm hẹn giờ, effect chỉ phụ thuộc `settled`, `onReady` đọc qua ref. Kiểm Chrome thật: bấm 3 lần liên tiếp ở tab hồ sơ và ở hộp biểu đồ màn khám đều gọi `print()` (mã cũ chỉ lần đầu).

## 09/12/2026 — Gói Nhi khoa N1: vòng đầu, tiền sử sinh, tuổi theo tháng/ngày (`docs/DECISIONS.md` #331)

- Migration `20261209090000_pediatric_birth_history`: `vital_sign.head_circumference_mm` + bảng 1–1 `patient_birth_history` (FORCE RLS, theo bệnh nhân). Quyền mới `patient_birth_history.read/update` (lễ tân, bác sĩ, quản trị) — cần `db:seed` rồi khởi động lại API để đồng bộ vào vai trò.
- API `GET/PUT /patients/:patientId/birth-history`; vòng đầu trong sinh hiệu lúc Tiếp nhận và ở `POST /reception/encounters/:id/vital-signs`; ghi chỉ ở loại Nhi (409 `SPECIALTY_NOT_ENABLED`); gộp hồ sơ chuyển tiền sử sinh; OpenAPI + kiểu web sinh lại.
- Web: thẻ/khung/hộp Tiền sử sinh, khối ở Tiếp nhận, ô Vòng đầu, chip màn khám, cân nặng 2 số lẻ ở Nhi; tuổi mới (dưới 1 tháng "N ngày", 1–12 tháng "X tháng Y ngày", 12–36 tháng "N tháng") ở hồ sơ/hàng đợi/màn khám/cận lâm sàng/sổ khám bệnh/phiếu in; `ageLabel` thêm vào DTO không có ngày sinh. Làm mới phiên sau khi đổi loại chi nhánh.
- "Cách sinh" là danh mục quản lý được (`BIRTH_DELIVERY_METHOD`, migration `20261209100000_birth_delivery_method_catalog`): 3 mục có sẵn, thêm/sửa/ẩn ở Danh mục dùng chung (mục này chỉ hiện khi công ty có chi nhánh Nhi); sau khi kéo về cần `db:deploy` + `db:seed`.
- Kiểm: API `patient-birth-history-http.spec.ts` 12/12 (cô lập công ty khác + chi nhánh khác loại, khoá lạc quan, gộp hồ sơ, vòng đầu), spec chống lệch web↔shared; nhóm API report/clinical-order/paraclinical/encounter/patient/reception 865/865; web 1001/1001; shared + core xanh. Chrome thật qua IP LAN `scripts/ui-audit/birth-history-check.cjs` (thêm/sửa bằng Enter, kiểm khoảng, mất mạng + 409 + xung đột giữ dữ liệu, Tiếp nhận ghi thật, màn khám) tất cả đạt; `birth-history-font-check.cjs`: mọi phần tử ở 5 vùng vẽ bằng Be Vietnam Pro; quét quyền 7 vai trò (patients/encounters/reception) đạt.

## 08/12/2026 (phần 2) — Gói Nhi khoa N0b: chọn loại phòng khám lúc cài đặt và lúc tạo công ty SaaS (`docs/DECISIONS.md` #330)

- Mockup `N0b` (https://claude.ai/artifact/2SudMymCSuhV8YjCfESbk9) chủ dự án duyệt 08/12/2026 sau 4 câu chốt: nhãn "Loại phòng khám", chọn sẵn Đa khoa, chỉ áp cho chi nhánh ĐẦU TIÊN, kiểu SaaS của trình cài đặt không có ô này.
- Backend: `createPlatformTenantRequestSchema` thêm `specialty` (mặc định `general`); `seedDefaultRolesForTenant`/`ensureDefaultBranch` nhận loại và ghi `branch.enabled_specialties` của chi nhánh mặc định lúc TẠO tenant; `db:seed:pilot-tenant` đọc biến `TENANT_SPECIALTY` (`general`|`pediatric`, lạ thì dừng trước khi tạo gì).
- Trình cài đặt (`apps/setup`): ô "Loại phòng khám" ở bước Thông tin (kiểu Tại phòng khám và VPS), dòng "Loại phòng khám" ở bước Xem lại, truyền `TENANT_SPECIALTY` cho lệnh tạo phòng khám; `validateSpecialty` (bỏ trống = Đa khoa, giá trị lạ = lỗi ô `specialty`).
- Web: tách `SpecialtyPicker` (dùng chung form Sửa chi nhánh và trang Thêm công ty của khu quản trị nền tảng).
- Lỗi tìm ra khi kiểm Chrome thật: (1) trang Thêm công ty trắng vì web import GIÁ TRỊ `DEFAULT_SPECIALTY_ID` từ `@nexamed/shared` (web chỉ được `import type` — typecheck/lint không bắt), sửa dùng literal `'general'`; (2) `platform.api.ts` hiện thẳng thông điệp thô của máy chủ ở lỗi 5xx (vd. `ECONNREFUSED ...`), nay đi qua `friendlyApiMessage` (#255).
- Kiểm: API `platform-saas-http.spec.ts` 18/18 (thêm ca Nhi khoa + loại lạ + công ty khác không đổi), setup 140/140, web nhóm `branch`+`platform` 26/26; Chrome thật qua IP LAN `scripts/ui-audit/setup-specialty-check.cjs` 16/16 (máy chủ cài đặt thật + dịch vụ giả) và `scripts/ui-audit/platform-specialty-check.cjs` 15/15 (route giả, không ghi dữ liệu; lỗi 503 giữ dữ liệu, 4 cỡ màn hình, phông).

## 08/12/2026 — Gói Nhi khoa N0: chọn loại phòng khám theo chi nhánh (`docs/DECISIONS.md` #329, #330)

- Backend: cột `branch.enabled_specialties` (mặc định `{general}`), `PATCH /branches/:id` nhận `enabledSpecialties`, đóng dấu `encounter.specialty` lúc Tiếp nhận, nhật ký `branch.specialty_changed`, phiên `auth/me` trả loại của từng chi nhánh. Spec `branch-specialty-http.spec.ts` 11/11 (cô lập công ty B + chi nhánh khác).
- Web (Khu quản trị → Cấu hình hệ thống → Chi nhánh): cột "Loại" ở bảng (cột Thao tác cố định bên phải để không bị đẩy ra ngoài ở màn 1280), khối 2 thẻ chọn Đa khoa / Nhi khoa ở form Sửa, hộp xác nhận "Đổi loại" (chỉ áp cho lượt khám mới). Form Thêm chưa có khối này vì API tạo chi nhánh chưa nhận trường. Nhãn chốt là "Loại" (chủ dự án bỏ chữ "phòng khám").
- Kiểm: typecheck + lint sạch, API đầy đủ 2620 đạt, web nhóm `branch` 22/22, shared 5/5; Chrome thật qua IP LAN `scripts/ui-audit/branch-specialty-check.cjs` 25/25 (đổi loại thật, lỗi 503/409 giữ dữ liệu không lộ mã thô, khổ 1280–2560 không cuộn ngang); đo font `branch-specialty-font-check.cjs` 19/19 (Be Vietnam Pro, độ đậm ≤ 500); quét quyền 7 vai trò trang Cấu hình hệ thống đạt.
- Sửa script `role-access-sweep.cjs`: `UI_AUDIT_TENANT` thắng `/config.json` của máy chủ dev (trình duyệt từng đăng nhập nhầm công ty) và KHÔNG báo ĐẠT khi có vai trò không đăng nhập được (trước đây báo "ĐẠT" suông khi cả 7 vai trò đều lỗi đăng nhập).
- Tài liệu: `docs/ERD-3.md` mục 3.28, `docs/ERD.md` v2.04.

## 04/12/2026 (phần 3) — Phát hành `0.9.9`

- Bản beta `0.9.9-beta.1` dựng trước (ghi chú beta chỉ ở máy dev), cài mới vào sandbox Docker qua `nexamed-setup` và kiểm Chrome thật: đặt mật khẩu lần đầu xong 0 yêu cầu API lỗi (trước sửa: 22 lỗi 403), Loại thu chi 11 dòng, 0 lỗi JS. Sau đó viết `apps/api/release-notes/0.9.9.json`, `node scripts/release.mjs 0.9.9` (commit `29fa6fe3`, tag `v0.9.9`), push; gói giao khách dựng từ tag (bản dựng 479), ZIP + SHA-256 + hướng dẫn ở `giao-khach-0.9.9`.
- Bài học đóng gói: `ZipFile.CreateFromDirectory` của PowerShell 5.1 ghi đường dẫn bằng `\` trong ZIP (Linux/NAS giải nén ra tên tệp sai); ZIP giao khách tạo bằng `tar.exe -a -c -f` (dấu `/`, như bản `0.9.8`). Lần push đầu `master` + tag cùng lúc bị GitHub từ chối tạm thời (`commit_refs_rules`), push riêng từng phần thì qua.
- Dọn dung lượng: gỡ sandbox/ảnh/gói beta, container và volume Docker cũ, 3,3 GB build cache. Nén file ổ ảo Docker (`docker_data.vhdx`) cần quyền Administrator + `diskpart` (phiên làm việc không có quyền), chủ dự án tự nén: 29,2 → 27,9 GB (ít vì sau lần dọn trước đã dựng lại ảnh `0.9.8`/`0.9.9` và build cache; muốn thu nhỏ nhiều hơn thì xoá ảnh `nexamed-*:0.9.8` rồi nén lại).

## 04/12/2026 (phần 2) — Sửa: đổi mật khẩu lần đầu xong, Tổng quan báo "Bạn cần đổi mật khẩu" (`docs/DECISIONS.md` #328)

- Nguyên nhân: `changePassword()` ở `apps/web/src/features/auth/auth.api.ts` không đặt token mới vào client (khác `login`/`refresh`/`switchBranch`) nên các yêu cầu kế tiếp còn gửi token cũ và bị 403 `PASSWORD_CHANGE_REQUIRED` tới khi tải lại trang. Có từ #305 (cả bản `0.9.8`). Sửa một dòng + spec `auth.api.spec.ts` (đỏ trước, xanh sau). Chỉ web, không migration.
- Kiểm cài mới thật qua `nexamed-setup` (gói `0.9.9-beta.1` dựng từ mã hiện tại, sandbox Docker riêng, HTTP qua IP LAN): công ty mới có đủ dữ liệu mẫu #326 (12/12 danh mục đúng số dòng, 3 dòng hệ thống của Loại thu chi), không lỗi JS/5xx. Sandbox, ảnh `0.9.9-beta.1` và gói đã gỡ.

## 04/12/2026 — Máy chủ chặn ẩn/đổi chiều/đổi mã 3 loại thu chi hệ thống (`docs/DECISIONS.md` #327)

- `PATIENT_ADVANCE`, `SUPPLIER_DEBT_PAYMENT`, `SUPPLIER_REFUND`: `DELETE`/`PATCH isActive=false`, `PATCH direction`, `PATCH code` khác mã cũ → 422 `REFERENCE_CATALOG_SYSTEM_ITEM`; vẫn đổi được tên + thứ tự, vẫn khôi phục được dòng đã lỡ ẩn. Web ẩn nút "Xoá" ở các dòng này. Hằng số + hàm `isSystemReferenceCatalogItem` ở `packages/core/src/reference-catalog/system-codes.ts`. Không migration, không `db:seed`.
- Test: core +2, API 7 ca mới (cô lập công ty B, đối chiếu seed ↔ hằng số, đột biến 4/4 bị bắt), 103 test liên quan xanh, typecheck + lint toàn cục sạch, Chrome IP LAN 37/37.

## 03/12/2026 (phần 5) — Kiểm Chrome dữ liệu mẫu danh mục (#326) + sửa hiển thị dòng hệ thống của "Loại thu chi"

- Kiểm Chrome thật qua IP LAN HTTP trên 2 công ty mới (CSDL tạm, đã xoá): `scripts/ui-audit/starter-catalog-check.cjs` **36/36** — đủ số dòng/tên của 11 danh mục ở đúng màn hình, Hình thức điều trị 0 dòng, thêm/ẩn một dòng, Học vị/Chức danh trong form tài khoản, công ty B không thấy dòng của A, đăng nhập lần đầu qua bước đặt mật khẩu.
- Phát hiện (có từ trước #326): 3 dòng hệ thống của "Loại thu chi" (`PATIENT_ADVANCE`, `SUPPLIER_DEBT_PAYMENT`, `SUPPLIER_REFUND`, không có chiều thu/chi vì code tự đặt chiều khi lập phiếu ví/công nợ NCC) bị hiện là "Chi tiền", và mở "Sửa" gán sẵn "Chi tiền" → lưu là dòng đó lọt vào form lập phiếu tay. Đã sửa ở `ReferenceCatalogPane.tsx`: dòng hệ thống hiện nhãn "Hệ thống", form Sửa không có ô "Loại" và không gửi `direction`. Kiểm Chrome: 3 dòng nhãn "Hệ thống", lưu giữ nguyên vẫn "Hệ thống", form Phiếu chi/Phiếu thu không liệt kê loại hệ thống, dòng mẫu (TC…) vẫn sửa được chiều.
- Ẩn một dòng hệ thống KHÔNG làm hỏng phiếu tự sinh: thử thật (ẩn `PATIENT_ADVANCE` rồi nạp ví + tất toán ví) vẫn ra phiếu `PTU…`/`PCU…`; báo cáo dòng tiền đọc cả mục đã ẩn nên vẫn có tên loại. Lớp chặn phía máy chủ đã làm hôm sau (mục 04/12/2026 ở trên).

## 03/12/2026 (phần 4) — Dữ liệu mẫu ban đầu cho danh mục nhỏ (`docs/DECISIONS.md` #326)

- Công ty MỚI có sẵn: Nguồn khách hàng (13), Loại tiếp nhận (4), Hình thức khám (15), Lý do ưu tiên (12), Học vị (10), Chức danh (11), Loại thu chi (8), Loại mẫu bệnh phẩm (8, kèm màu nắp), Vị trí lưu kho (4), Nước sản xuất (12), Hãng sản xuất (120). Chỉ công ty tạo mới (trình cài đặt, Khu quản trị SaaS, script dev); công ty đang chạy không đổi. Không có mặt hàng có giá, không nạp Hình thức điều trị. Không migration, không `db:seed`.

## 03/12/2026 (phần 3) — Phát hành `0.9.8` + dữ liệu mẫu tab "Hình ảnh & Tài liệu"

- Phát hành `0.9.8`: tag `v0.9.8` (`331884a2`), gói giao khách dựng từ tag, ZIP 1,05 GB + SHA-256 + hướng dẫn cài ở `giao-khach-0.9.8`. Gồm Lịch hẹn mới (#322, #323), Lịch làm việc mới (#324), Danh mục Thuốc & Vật tư cho kho lớn (#325) và các việc từ `0.9.7`. Cần `db:deploy` (migration `20261202090000_data_scope_created`) + `db:seed` + khởi động lại API.
- Thêm `scripts/demo-data/seed-demo-documents.mjs`: dữ liệu mẫu cho tab "Hình ảnh & Tài liệu" của bệnh nhân Nguyễn Văn Hùng (11 tệp trên 4 ngày, thư mục tự tạo, 3 hợp đồng/giấy tờ, 1 ảnh đính ở lượt khám hôm nay).

## 03/12/2026 (phần 2) — Luyện kiểu SaaS trên máy ảo (`docs/Deploy-SaaS.md`)

- Cài kiểu "Hệ thống SaaS" bằng bộ cài `0.9.7` trên máy ảo Ubuntu Server 26.10 (tên miền giả `nexamed.test`, chứng chỉ wildcard tự ký có cả `nexamed.test` và `*.nexamed.test`), mở bộ cài qua `--tunnel`. Đạt: kích hoạt OTP, đăng nhập `admin.nexamed.test`, tạo công ty `phongkham01`, khách đăng nhập `phongkham01.nexamed.test` và đặt mật khẩu mới, khoá/mở khoá công ty, hai loại tài khoản không dùng chéo được. Chưa kiểm: đặt lại mật khẩu quản trị công ty, thay chứng chỉ wildcard, DNS wildcard + chứng chỉ hợp lệ trên hạ tầng thật.
- Ghi vào tài liệu: lỗi `DNS_PROBE_FINISHED_NXDOMAIN` khi mã công ty trên thanh địa chỉ khác dòng trong file hosts.

## 03/12/2026 — Hướng dẫn triển khai Linux/NAS/VPS từng bước (`docs/Deploy-Linux-VPS.md`)

- Kiểm bộ cài `0.9.7` trên máy ảo VirtualBox (Ubuntu Server 26.10, Docker Engine), cả hai kiểu đều đạt: (1) "Tại phòng khám" (HTTP + IP `192.168.56.101`, không Caddy, cổng 443 đóng, máy chủ khởi động lại tự lên); (2) "VPS" với tên miền giả `nexamed.test` và Caddy `local_certs` (sửa Caddyfile lúc bước xin chứng chỉ, cần `sudo` vì `.env` quyền root), đăng nhập được qua HTTPS. Nâng cấp `0.9.7` → `0.9.8-beta.2` rồi Quay lui về `0.9.7` (kiểu LAN) cũng đạt. "Dọn gói cũ" cũng đạt (dọn 1 bản cũ, xoá 21,2 MB, giữ bản đang chạy + bản mới trong gói). Chưa kiểm: NAS thật, Let's Encrypt thật.
- Chốt hướng triển khai: máy chủ trong LAN (Linux, NAS, VPS đặt trong LAN) dùng kiểu "Tại phòng khám" (HTTP + IP); VPS ngoài Internet dùng kiểu "VPS" (HTTPS, tên miền thật).

## 02/12/2026 (chiều) — Danh mục Thuốc & Vật tư chạy được ở kho hơn 2.000 mặt hàng (`docs/DECISIONS.md` #325)

- Danh mục tải theo lô 100 mặt hàng khi cuộn (tìm/lọc ở máy chủ, thanh "Đang hiển thị X / Y dòng"), thay vì tải cả danh sách 2 MB; trang đầu 112 KB, 30–90 ms. Gõ ô tìm khi đã tải nhiều dòng không còn đứng hình (dòng bảng tách thành thành phần `memo`). Lỗi tải lô kế không còn thay cả bảng bằng khung lỗi.
- Ô chọn thuốc khi kê đơn/đơn mẫu chỉ tìm khi đã gõ, hiện tối đa 50 kết quả kèm "Đang hiện 50 / N"; trước đây chưa gõ gì vẫn tải cả danh sách và gửi mọi id lên hỏi tồn kho (hỏng ở kho đủ lớn).
- `GET /drugs` nhận `limit`/`cursor` (không truyền = như cũ). Test: API +3 ca (đột biến bắt), Chrome thật localhost + IP LAN 26/26 và 9/9.
- Cùng cách sửa cho ô tìm mặt hàng ở Phiếu nhập/xuất, Điều chuyển, Kiểm kê, Yêu cầu cấp hàng, Đơn đặt hàng NCC, Phát thuốc: mở trang không còn tải cả danh sách, gõ mới tìm và hiện tối đa 50 kết quả kèm "Đang hiện 50 / N". Kiểm kê chỉ tải đủ danh mục khi mở "Thêm theo nhóm".

## 02/12/2026 — Lịch làm việc: thiết kế lại lưới của tôi + nhân viên (`docs/DECISIONS.md` #324)

- Lịch của tôi: Tuần là danh sách theo ngày (ca bật/tắt như nút, tổng giờ bên phải), Tháng là lịch + ngăn bên theo ngày; chọn nhiều ngày có thanh áp dụng nền tối; dải chỉ số phẳng. Lịch nhân viên: Theo nhân viên (chip ca nền nhạt cùng màu ca, hàng "Số người làm") và Theo ca (bấm ô sửa người, hàng "Chưa có ca"); điều hướng theo tuần thay vì tháng, Xuất Excel có hộp chọn tháng. Chỉ giao diện, không đổi API/migration/quyền.
- Test: web 975 đạt (+22), typecheck + lint sạch, Chrome thật localhost và IP LAN 37/37, quét quyền 7 vai trò ĐẠT.

## 01/12/2026 (phần 8) — Lịch hẹn: phạm vi "Do tôi tạo" bật/tắt theo phòng khám (`docs/DECISIONS.md` #323)

- Công tắc mới ở Cấu hình hệ thống › Lịch hẹn (mặc định TẮT). Bật: ma trận Vai trò & Phân quyền có thêm mức "Do tôi tạo" cho xem/sửa/huỷ lịch hẹn; vai trò đó vẫn thấy ô bận nhưng họ tên, SĐT, mã, nguồn, lý do lịch người khác tạo bị xoá ngay ở máy chủ; mở/sửa/huỷ lịch người khác bị chặn (403 có thông báo), vẫn Tiếp nhận được (ghi nhật ký). Danh sách có cột "Người tạo".
- Migration `20261202090000_data_scope_created` (thêm giá trị enum). Test: API 13 ca mới + nhóm liên quan 407, web 961, Chrome thật 25/25 (localhost + IP LAN).

## 01/12/2026 (phần 7) — Giao diện Lịch hẹn thiết kế lại (`docs/DECISIONS.md` #322)

- Thanh công cụ có số đếm theo trạng thái thay chú giải màu; tiêu đề cột bác sĩ gạch xanh kèm số lịch và tên ca; thẻ lịch hẹn nền nhạt viền mảnh, trạng thái bằng chữ nhỏ góc phải; danh sách có nhãn "Trễ hẹn"; panel Đặt lịch nhanh chia 3 khối. Chỉ giao diện, không đổi dữ liệu.
- Test: web 6/6, Chrome thật 27/27.

## 01/12/2026 (phần 6) — Dữ liệu mẫu nội khoa người lớn, dựng sạch bằng một lệnh (`docs/DECISIONS.md` #321)

- Cơ sở dữ liệu dev được xoá và dựng lại: phòng khám Hòa Hưng là nội khoa chỉ khám người lớn (5 khoa nội), 174 bệnh nhân 18–82 tuổi, 102 lượt khám hôm nay (70 người đang chờ) đủ trạng thái, kho thuốc/vật tư có tồn, danh mục xét nghiệm/siêu âm/X-quang/điện tim, 4 bệnh nhân có hồ sơ khám cũ và biểu đồ xét nghiệm. Không còn dữ liệu rải kiểu test.
- Lệnh mới `node scripts/demo-data/rebuild-demo.mjs --yes` dựng lại tất cả; thêm `seed-demo-base.mjs` và `seed-demo-paraclinical.mjs`; chỉnh các bộ dựng cũ theo nội khoa người lớn.

## 01/12/2026 (phần 5) — Cảnh báo dị ứng thanh đỏ đặc + pill thông tin bệnh nhân (`docs/DECISIONS.md` #320)

- Banner dị ứng ở hồ sơ bệnh nhân và màn khám đổi sang thanh nền đỏ đặc, chữ trắng, chip trắng (không còn nền hồng nhạt viền hồng nhạt). Dòng Mã BN / giới / tuổi / SĐT dùng pill viền mảnh nền trắng (`InfoPill`) cho cả hai màn.
- Sửa: danh sách "+N" không còn đóng ngay khi vừa rê chuột vừa bấm; pill địa chỉ dài không tràn khung ở màn hẹp.
- Test: web 957 đạt, Chrome thật localhost và IP LAN 33/33.

## 01/12/2026 (phần 4) — Biểu đồ sinh hiệu ở hồ sơ bệnh nhân (`docs/DECISIONS.md` #319)

- Thẻ "Sinh hiệu theo lượt khám" ở hồ sơ có nút chuyển Bảng / Biểu đồ: biểu đồ 6 đại lượng, khoảng 3/12 tháng/Tất cả, nút mắt mở lượt khám, "In biểu đồ" (cả 6 biểu đồ, có nhật ký in). Mặc định vẫn là Bảng; người không có quyền xem lâm sàng chỉ thấy bảng. Dùng lại API và bản in của hộp "Diễn biến", không migration.
- Test: web +2, Chrome thật localhost và IP LAN 26/26. Thêm test đột biến cho truy vấn sinh hiệu (xoá mềm) ở API.

## 01/12/2026 (phần 3) — Hộp "Chọn phòng làm việc hôm nay" làm lại (`docs/DECISIONS.md` #318)

- Hộp chọn phòng của bác sĩ đổi sang lưới thẻ: mỗi phòng một thẻ có tên, tầng và bác sĩ khác đang dùng hôm nay; từ 8 phòng có ô tìm (cả theo tầng); Enter hoặc bấm đúp để xác nhận; lỗi lưu hiện ngay trong hộp và giữ lựa chọn. Máy chủ trả thêm tầng và tên bác sĩ khác đang dùng (không migration).
- Test: API +1 ca (có công ty B + chi nhánh khác + đột biến), web +9, Chrome thật localhost và IP LAN 32/32 (gồm đo font Be Vietnam Pro).
- Font: mũi tên ↑ ↓ ở nhãn Cao/Thấp thành icon (`FlagArrow`, trước đây rơi về Segoe UI) và chữ trong biểu đồ diễn biến theo cùng luật Medium trên màn hình; hộp "Diễn biến" đã kiểm Chrome thật 40/40 (`docs/DECISIONS.md` #317 bổ sung 1).

## 01/12/2026 (phần 2) — Hộp "Diễn biến" ở màn khám: chỉ số xét nghiệm + sinh hiệu + in biểu đồ (`docs/DECISIONS.md` #317, code xong, chưa kiểm Chrome)

- Màn khám có nút "Xem diễn biến" (cạnh dải sinh hiệu và ở khối Kết quả CLS) mở hộp 2 tab: Chỉ số xét nghiệm (danh sách + biểu đồ + bảng, khoảng 3/12 tháng/Tất cả, ô tích chọn chỉ số để in) và Sinh hiệu (mạch, huyết áp 2 đường, nhiệt độ, SpO2, cân nặng, BMI theo các lượt khám); trẻ dưới 13 tuổi không tô dải bình thường. In biểu đồ theo mẫu in báo cáo, không ô chữ ký, có nhật ký in.
- Máy chủ thêm `GET /encounters/by-patient/:id/vital-trend` và `POST .../progress-print` (không migration). Test: API 7 ca (có công ty B + chi nhánh khác), core +3, web +14.

## 01/12/2026 — Nhập chỉ số từ PDF đối tác (`docs/DECISIONS.md` #316)

- Kết quả PDF của đối tác nay nhập được số chỉ số cạnh PDF (tuỳ chọn): người nhận kết quả gõ số, cờ ↑ ↓ tự tính theo khoảng tham chiếu danh mục, bác sĩ đối chiếu/sửa rồi duyệt (ký cả PDF lẫn số). Danh sách có cột "Chỉ số" (Chỉ PDF / Nhập dở / Đã nhập). Kết quả đã duyệt hiện chip bất thường ở hồ sơ bệnh nhân, có điểm trên biểu đồ diễn biến, kèm tên đối tác. Không migration, không quyền mới.
- Test: API 6 ca mới (có công ty B + chi nhánh khác + đột biến), web +8, Chrome thật localhost và IP LAN HTTP.

## 30/11/2026 — Đổi font toàn app sang Be Vietnam Pro; bộ lọc ẩn vào nút "Bộ lọc" (`docs/DECISIONS.md` #314, #315)

- Font đóng gói trong app (chạy LAN không Internet), chữ đưa về tầm font cũ bằng `font-size-adjust`, chữ đậm trên màn hình dùng nét Medium; bệnh án PDF nhúng font. Menu 14px, số lớn giữ nguyên cỡ gốc.
- Sửa lỗi cột bảng bị ép hẹp có từ trước (Tồn kho, Tra cứu kết quả, Phiếu chỉ định, Thuốc & Vật tư, Nhà cung cấp, Sổ kho, Bệnh nhân) bằng hàm dùng chung `grid-columns.ts`.
- Tiếp nhận: khung bác sĩ hẹp lại, nút Đổi bác sĩ/Hủy gộp thành ⋮, ô tìm kiếm thu thành kính lúp. Bỏ hai dòng chú thích mockup thừa.
- Bộ lọc popup (`FilterPopover`, `CollapsibleSearch`) cho 29 tab báo cáo theo kỳ, Tra cứu kết quả, Phiếu chỉ định, Yêu cầu cấp hàng, Đơn đặt hàng NCC; các màn còn lại làm ở phiên sau.
- Bộ kiểm giao diện thêm kiểm font thật, chữ xuống dòng, cột quá hẹp. Test web 925 xanh, typecheck + lint sạch.
- Nút "Bộ lọc" đổi thành icon phễu (chip báo số bộ lọc đang bật); áp thêm cho Ca thu ngân, Nhật ký hoạt động, Sổ kho, Hao hụt điều chuyển, Thanh toán NCC, Bảng kê đối tác, Phiếu nhập/xuất kho, Hàng đợi cận lâm sàng, Sổ khám bệnh và chip cho 8 tab báo cáo còn thiếu. Nút ⋮ ở Tiếp nhận thành icon phẳng. Menu trái: cha 16px, con 14,5px.

## 29/11/2026 (phần 4) — Công tắc "Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi" (`docs/DECISIONS.md` #313)

- Cấu hình chung có khối "Hồ sơ bệnh nhân" với công tắc (mặc định BẬT, giữ luật cũ). TẮT: CCCD luôn tuỳ chọn ở form thêm bệnh nhân, lúc Tiếp nhận và Nhập Excel; hồ sơ đã có không bị ảnh hưởng; CCCD có ghi mà sai vẫn bị chặn. Máy chủ và form theo cùng công tắc. Không migration.
- Test: 3 ca API mới (có công ty B + đột biến), Chrome thật IP LAN 10/10.

## 29/11/2026 (phần 3) — Nhập Excel Thuốc & Vật tư có sheet "Liều mẫu"; cắt lưu trữ DECISIONS (`docs/DECISIONS.md` #312)

- File Thuốc & Vật tư thêm sheet "Liều mẫu" (Mã thuốc, Tên nhóm, Sáng, Trưa, Chiều, Tối): nhập, xuất, file mẫu và hướng dẫn đều có; lỗi nêu đúng sheet/dòng/cột; thuốc đã có không bị ghi đè. Không migration.
- Test: drug-import 4 ca mới (có công ty B + đột biến). `DECISIONS.md` cắt #296–#300 sang `docs/archive/DECISIONS-296-300.md`.

## 29/11/2026 (phần 2) — Nhập Excel Lịch làm việc nhiều bước: nhận cột theo tên, nhân viên theo mã/họ tên, Ghép tên có nhớ, trùng lịch giữ/thay/cộng thêm (`docs/DECISIONS.md` #311, đã push)

- "Nhập Excel" ở Lịch làm việc nhân viên dùng khung 4 bước dùng chung. Chọn sheet (mỗi sheet một tháng), tháng đoán từ tên sheet/dòng ghi chú và đổi được; cột nhận theo tên (Mã nhân viên, Họ tên, ngày 1…31; cột lạ bỏ qua).
- Ký hiệu ca (S, C, OFF…) và tên nhân viên chưa khớp vào bước Ghép tên, được nhớ cho tháng sau; "Bỏ các dòng này" cho ký hiệu như OFF. Nhân viên đã có ca ngày đó: chọn giữ (mặc định) / thay / cộng thêm, không ghi đè ngầm. Ô lỗi nêu địa chỉ ô.
- File mẫu thêm cột Họ tên và sheet "Danh mục ca"; file xuất có cột Họ tên. Không migration. Nhật ký `work_shift_assignment.imported`.
- Test: core +9, API 16 ca (có công ty B + đột biến), Chrome thật IP LAN 27/27.

## 29/11/2026 — Nhập Excel Bảng giá nhiều bước: ghi tên mặt hàng, Ghép tên có nhớ, bỏ dòng, thay dòng đang soạn (`docs/DECISIONS.md` #310, đã push)

- "Nhập từ Excel" ở trang Bảng giá dùng khung 4 bước dùng chung. File ghi Mã **hoặc** Tên mặt hàng; tên đúng tự khớp, tên gần giống vào bước Ghép tên (chọn mặt hàng có sẵn hoặc "Bỏ các dòng này", lựa chọn được nhớ cho lần sau); Loại giá/Đơn vị ghi tên lạ cũng ghép ở đây. Xem trước có tab "Thay dòng đang soạn" (Hiện có so với Trong file) và dòng lỗi có Cột + Giá trị + tải CSV.
- Vẫn chỉ đưa dòng vào danh sách ĐANG SOẠN, chưa lưu bảng giá. Không migration (`import_alias` domain mới `price_item`). Nhật ký `price_list.items_imported`. File mẫu có cột "Tên mặt hàng".
- Test: API nhóm nhập Bảng giá 12 ca (có công ty B + đột biến), web 912, Chrome thật IP LAN 29/29.

## 27/11/2026 (phần 3) — Nhập Excel Bệnh nhân + Mã hồ sơ cũ; danh sách tài khoản tìm ở máy chủ; sửa file mẫu (`docs/DECISIONS.md` #308, #309, đã push)

- **Nhập bệnh nhân từ Excel** (nút ở danh sách bệnh nhân): nhận cột theo tên gọi khác ("Phái", "Mã BN"...), ghép tên Dân tộc/Quốc tịch/Nghề nghiệp có nhớ, tab "Nghi trùng" tự chọn (đã có hồ sơ / trùng trong file; không tự xoá hay gộp), kết quả có khoảng mã mới cấp + bảng đối chiếu mã cũ → mã mới. Cột mới `patient.legacy_code` ("Mã hồ sơ cũ", tìm được, hiện ở đầu hồ sơ); cần `db:deploy`. Câu hỏi mở: người ≥ 18 tuổi vẫn bắt buộc CCCD khi nhập (xem #308).
- Danh sách "Quản lý tài khoản": tìm + tải theo lô 50 ở máy chủ (công ty > 100 tài khoản không còn bị bỏ sót); các màn chọn nhân sự gom đủ mọi trang. Tìm kiếm tài khoản/bệnh nhân thoát `%` và `_`.
- File mẫu: Lịch làm việc dùng mã ca thật + dòng ví dụ tự bỏ qua; hướng dẫn Bảng giá đúng #268; Thuốc & Vật tư thêm 4 cột kê liều/chia nhỏ (sửa lỗi lưu mã tạm cho đơn vị liều mới).
- Kiểm tab "Lịch sử đăng nhập" quản trị trên Docker: 22/22. Test: API/core/shared/web/setup xanh (xem #308).

## 27/11/2026 (phần 2) — Lịch sử đăng nhập theo tài khoản; IP cổng Docker ghi "Không xác định" (`docs/DECISIONS.md` #307, đã push)

- Tab "Lịch sử đăng nhập" ở Sửa tài khoản (thời điểm, kết quả, địa chỉ máy, trình duyệt; Tất cả/Thất bại; 50 dòng + Tải thêm) và khung "Đăng nhập gần đây" (10 lần) trong Thông tin tài khoản của tôi. Quyền xem tài khoản khác: `user_account.manage`. Không migration.
- Nhật ký kiểm toán không còn ghi IP cổng Docker như IP máy (ghi null, hiện "Không xác định"). IP thật ở NAS cần DSM Reverse Proxy — chưa làm.
- Chưa kiểm Chrome tab quản trị (xem #307).

## 27/11/2026 — Nhập Excel: bước "Ghép tên" có nhớ cho Thuốc & Vật tư và Dịch vụ kỹ thuật; sửa lỗi xem trước file lớn trên máy chủ yếu (`docs/DECISIONS.md` #306 bổ sung)

- Tên chưa khớp danh mục không còn tự tạo ngầm: bước 2 "Ghép tên" cho chọn mục có sẵn (được nhớ, lần nhập sau tự ghép) hoặc "Tạo mới". Bảng mới `import_alias` (migration `20261127100000_import_alias`; môi trường khác cần `db:deploy`), chung cả công ty.
- Nhập giá trả đối tác chuyển sang khung 4 bước dùng chung (tab Thay đổi/Không đổi/Lỗi).
- Sửa: xem trước/ghi file nhập 2.000 dòng báo lỗi 500 trên máy chủ chậm (hạn giao dịch 5 giây) — nay 120 giây.
- Kiểm thật bằng Chrome + file Excel thật + đọc DB trên: dev, PC on-prem (nâng cấp từ 0.9.7), SaaS, VPS (Caddy HTTPS), NAS tài nguyên thấp. Chưa kiểm: NAS Synology/ARM64 thật, DSM Reverse Proxy, Let's Encrypt thật.

## 26/11/2026 — Mật khẩu tạm do hệ thống sinh, chặn ở máy chủ khi chưa đổi mật khẩu; ô "Ngày tiếp nhận" hết bị cắt chữ (`docs/DECISIONS.md` #305)

- Tạo tài khoản và cấp lại mật khẩu: hệ thống tự sinh mật khẩu tạm, hiện một lần trong hộp có nút Sao chép (đóng khi chưa sao chép thì hỏi lại), luôn buộc đổi ở lần đăng nhập đầu. Bỏ ô gõ mật khẩu và ô tích "Thay đổi mật khẩu lần đầu" ở form Thêm tài khoản.
- Máy chủ chặn mọi API (403 `PASSWORD_CHANGE_REQUIRED`) cho tới khi tài khoản đổi xong mật khẩu, trừ xem thông tin phiên và đổi mật khẩu. Trước đây chỉ giao diện chuyển hướng.
- Tự đổi mật khẩu: chính sách mới (≥ 8 ký tự, có chữ và số, không chứa tên đăng nhập, không phổ biến, khác mật khẩu cũ) kèm danh sách điều kiện lúc gõ; đổi xong thiết bị hiện tại nhận phiên mới, không bị đăng xuất.
- API cũ vẫn nhận `password`/`newPassword` tường minh (script, tích hợp). Test cô lập tenant bổ sung; Chrome thật qua IP LAN HTTP 33/33.
- Đăng nhập bằng mật khẩu tạm: thẻ đăng nhập chuyển luôn sang bước "Đặt mật khẩu mới" (không hỏi lại mật khẩu hiện tại, có ô nhập lại); trang `/change-password` còn cho phiên khôi phục sau F5.
- Nhập Excel (giai đoạn 1 của `docs/product/excel-import-plan.md`): bộ đọc chung dò dòng tiêu đề trong 10 dòng đầu và nhận cột theo TÊN (bỏ dấu, không cần đúng thứ tự, có dòng ghi chú phía trên vẫn nhận); thiếu cột bắt buộc thì báo rõ tên cột; file không phải .xlsx báo câu tiếng Việt; Bảng giá dùng bộ đọc chung; Lịch làm việc báo 400 (thay vì 500) khi file hỏng. Giao diện chưa đổi.
- Nhập Excel Thuốc & Vật tư và Dịch vụ kỹ thuật (giai đoạn 2, mockup đã duyệt): hộp thoại 4 bước (File và cột → Ghép tên → Xem trước → Kết quả) — chọn file, chọn sheet (Dịch vụ kỹ thuật), bảng nhận diện cột, ba ô số, tab Đã có sẵn/Lỗi/Hợp lệ/Danh mục mới, bảng lỗi có Cột + Giá trị, nút Tải danh sách dòng lỗi (CSV), bước Kết quả có bảng tóm tắt. Bước Ghép tên làm ở giai đoạn 3 nên hiện chưa có. Máy chủ thêm `import/inspect`.
- Nhập giá trả đối tác (mockup B1/B2 đã duyệt): `POST /lab-partners/price-import/inspect`; tiêu đề tự dò và cột đối tác nhận theo mã hoặc tên (kể cả tên gần giống); xem trước liệt kê thay đổi của các dòng đúng kể cả khi dòng khác lỗi (ghi vẫn chặn khi còn lỗi); dòng lỗi có cột + giá trị. Giao diện đã sang khung 4 bước dùng chung (tab Thay đổi/Không đổi/Lỗi, chip Mới/Tăng/Giảm kèm số tiền, tải dòng lỗi CSV, kết quả có bảng tóm tắt); Chrome IP LAN 33/33 + 7 cỡ màn hình.
- Form Tiếp nhận: ô "Ngày tiếp nhận" rộng 112px → 144px, chữ "dd/mm/yyyy" không còn bị cắt ở 1280–1920px.

## 23/11/2026 — Script dựng dữ liệu mẫu để chụp ảnh giới thiệu (`scripts/demo-data/`)

- `seed-demo-clinic.mjs`: dựng công ty "Phòng khám Đa khoa Hòa Hưng" bằng API (170 bệnh nhân, 5 bác sĩ, ca làm việc, hơn 100 lịch hẹn mỗi ngày với đủ trạng thái, danh sách tiếp nhận và hàng chờ khám của hôm nay theo giờ chạy). `seed-demo-pharmacy.mjs`: thêm ~60 thuốc, 12 vật tư, 4 nhà cung cấp và nhập kho nhiều lô (có lô sắp hết hạn, mặt hàng tồn thấp). Chạy lại được, chỉ gọi API; hướng dẫn ở `scripts/demo-data/README.md`. Tài khoản toàn quyền `giamdoc` (vai trò "Quản trị toàn quyền" + `clinic_admin`: "Hàng đợi khám" khoá theo TÊN vai trò, không theo quyền).

## 18/11/2026 (phần 4) — Phát hành `0.9.7`

- Tag `v0.9.7` (`f2d42cf8`), ghi chú `apps/api/release-notes/0.9.7.json`; gói giao khách dựng từ tag (bản dựng 425). Gồm các thay đổi hiệu năng #303/#304 (gzip, `staleTime`, cuộn ảo, tải trước chunk, ép kế hoạch truy vấn theo giá trị thật), khung nhật ký trình cài đặt giãn sát chân trang và logo dự phòng ở đầu menu cao 32px.

## 18/11/2026 (phần 3) — Tải trước chunk JS của trang khi rảnh/rê chuột menu (`docs/DECISIONS.md` #304, mục D)

- Sidebar tải trước mã của từng trang: ngay khi rê chuột/focus/chạm vào mục menu, và dần từng trang lúc trình duyệt rảnh (mỗi lúc một trang, bỏ qua mạng 2G/tiết kiệm dữ liệu/tab ẩn). Lần đầu vào trang sau đó không còn phải tải thêm tệp JS: Chrome thật, CPU ×4, 167 tệp JS rải 43/45 trang → 0.
- Đo thật: lợi ích về thời gian nhỏ (mạng trễ 60 ms: trung vị nhanh hơn 43 ms; localhost không khác biệt), đổi lại tải nền khoảng 1,1 MB gzip trong phiên đầu. Không tệp nào bị tải hai lần; không thêm lỗi Console.
- Bộ đo `scripts/ui-audit/nav-perf-audit.cjs` thêm `WARMUP_MS`, `NET_LATENCY_MS`, `NET_KBPS`. Không migration, không `db:seed`.
- Logo NEXAMed dự phòng ở đầu menu (phòng khám chưa tải logo) cao 32px thay vì 24px, bằng cỡ logo phòng khám (`SidebarBrand.tsx`).

## 18/11/2026 (phần 2) — Sửa gốc API chậm: Postgres "kế hoạch chung" (`docs/DECISIONS.md` #304)

- Báo cáo doanh thu theo kỳ/theo dịch vụ và tổng quan toàn hệ thống chậm 1–1,7 giây vì Postgres chuyển sang "kế hoạch chung" sau 5 lần chạy cùng một câu lệnh có tham số và quét lại cả bảng hoá đơn cho từng lượt khám (tăng theo bình phương dữ liệu). Migration mới ép role ứng dụng luôn lập kế hoạch theo giá trị thật: 1.069 → 61 ms, 1.015 → 58 ms, 1.702 → 132 ms. Áp cho mọi truy vấn có tham số của API.
- **Cần khởi động lại API sau `db:deploy`** (kết nối đang mở chưa nhận cấu hình mới); bản cài tự áp migration khi nâng cấp.

## 18/11/2026 — Chuyển trang nhanh hơn: nén gzip, staleTime an toàn, cuộn ảo bảng nặng (`docs/DECISIONS.md` #303)

- Đo thật bằng Chrome (45 trang, CPU chậm ×4): máy chủ không chậm; phần chậm là dựng giao diện ở máy khách với danh sách lớn và gọi lại dữ liệu mỗi lần vào trang.
- Nginx bản cài bật gzip (JS 620 KB → ~146 KB, JSON API nén). Công tắc, cấu hình, bộ đếm Sidebar và danh mục ít đổi không còn bị gọi lại thừa mỗi lần vào trang (`staleTime` theo quy ước cũ, chỉ áp chỗ chắc chắn có làm mới cache).
- Phát thuốc, Tồn kho, Sổ kho Nhập-Xuất-Tồn và mọi báo cáo dùng `ReportGridTable` chỉ dựng các dòng đang nhìn thấy: Phát thuốc từ 1.773 ms còn 101 ms trên máy chậm, DOM 8.821 → 400. Giao diện giữ nguyên.
- Bộ đo mới `scripts/ui-audit/nav-perf-audit.cjs`, `windowed-tables-check.cjs`.

## 17/11/2026 (phần 5) — Trình cài đặt: "Dọn gói cũ", so sánh phiên bản theo SemVer (`docs/DECISIONS.md` #301)

- Bước "Bản đang chạy" của trình cài đặt có mục **Dọn gói cũ**: xoá tệp nạp ảnh `.tar.gz` và gỡ ảnh Docker của các bản cũ để lấy lại ổ đĩa. Luôn giữ bản đang chạy, bản trước theo lần nâng cấp gần nhất (đúng với nút Quay lui) và bản mới trong gói; hộp xác nhận có ô tích "không quay lui được nữa"; bản sao lưu nâng cấp chỉ hiện dung lượng, không có nút xoá. Dọn một phần (ảnh đang dùng, Docker không trả lời) báo rõ và có "Dọn lại".
- Bản chỉ còn bị container cũ (kể cả đã dừng) giữ ảnh hiện "Giữ · có container cũ đang dùng ảnh" kèm tên container và cách gỡ, không còn nút "Dọn lại" vô ích; khung kết quả vàng thay vì đỏ khi chỉ vì lý do này.
- `compareVersions` theo SemVer: `0.9.6-beta.1` nhỏ hơn `0.9.6`, nên bản dev đồng hành nâng lên bản chính thức hiện đúng ghi chú cập nhật. Có ghi chú phát hành `0.9.6` (`apps/api/release-notes/0.9.6.json`).
- Khung nhật ký ở bước "Đang cài/Đang nâng cấp" giãn xuống sát chân trang (tự cuộn khi dài) thay vì cao cố định 160px.
- Quyết định giữ nguyên màu chữ xám toàn app sau khi xem mockup so sánh (#302), không đổi mã.
- Kiểm: setup 132 test, Chrome thật 32/32, Docker thật 6/6. Lưu trữ `DECISIONS` #291–#295 sang `docs/archive/DECISIONS-291-295.md` (file gốc vượt 150 KB).

## 17/11/2026 (phần 4) — Chế độ DICOM tuỳ chọn (`docs/DECISIONS.md` #299 bổ sung 6, đợt 3)

- Hộp "Xem" kết quả ở màn khám có thêm dải "Tệp DICOM gốc" dưới tờ phiếu (Xem + Tải về) khi công tắc bật; Esc trong trình xem chỉ đóng lớp trên cùng.
- Công tắc "Dùng tệp DICOM" ở Cấu hình chung (mặc định TẮT = như cũ). Bật: kết quả chẩn đoán hình ảnh đính được tệp DICOM gốc (khối "Tệp DICOM gốc", ≤ 4 tệp, 50 MB) và có trình xem DICOM trong trình duyệt (kéo, phóng, sáng/tương phản, đảo màu, xoay, lật, nhiều khung, tên khác hồ sơ thì cảnh báo, kiểu nén chưa đọc được thì Tải về). Không có migration; nginx on-prem thêm khối 52m cho đường dẫn đính DICOM (bản cài cần dựng lại ảnh web).

## 17/11/2026 (phần 3) — Đính ảnh ở màn khám (`docs/DECISIONS.md` #299 bổ sung 6)

- Màn khám có tab "Hình ảnh" (ảnh của đúng lượt khám, lọc theo loại, số trên tab, xem lớn) và hộp "Đính ảnh" (gắn sẵn lượt khám, ô Loại chung, dán Ctrl+V, nút Chụp ảnh trên điện thoại/máy tính bảng). Ảnh nằm luôn ở tab Hình ảnh & Tài liệu của hồ sơ; lượt khám đã hoàn tất vẫn đính thêm được, ảnh mới có thẻ "Bổ sung". API danh sách nhận `encounterId`.

## 17/11/2026 (phần 2) — Thanh tab màn khám không cuộn ngang (`docs/DECISIONS.md` #300)

- Thanh tab màn khám đổi sang `OverflowTabs` (Cách 2 đã chốt): nhãn rút ngắn, hết chỗ thì tab ưu tiên thấp vào nút "Thêm ▾", tab đang chọn luôn hiện, hết thanh cuộn. Quyết định chốt mockup "Đính ảnh ở màn khám" và "Chế độ DICOM tuỳ chọn" ghi ở #299 bổ sung 6.

## 17/11/2026 — Tab "Hình ảnh & Tài liệu": hoàn thiện (`docs/DECISIONS.md` #299 bổ sung 5)

- **Ảnh thu nhỏ bù**: tệp tải trước GĐ3 và dòng tự gộp (ảnh cận lâm sàng, thẻ BHYT, ảnh đại diện) được trình duyệt tự tạo ảnh nhỏ từ ảnh vừa tải rồi gửi lên một lần (`POST …/documents/:documentId/thumbnail`, người có quyền tải lên đúng loại tệp, người gửi trước thắng, không đổi version tệp); các lần xem sau và người khác tải nhẹ. Không thêm thư viện ảnh vào máy chủ.
- **Thanh dung lượng** ở Cấu hình chung theo phương án B: phần trăm ổ chứa kho đã đầy; dòng chữ vẫn là dung lượng tệp.
- **Khung PDF** ở hộp xem lớn: tên tệp nằm trên vùng xem (không đè thanh công cụ), khung PDF rộng hết chiều ngang, ẩn cột hình xem trước, vừa chiều ngang trang; đường dẫn ký nhận thêm đoạn tên tệp để thanh công cụ hiện đúng tên; màn hẹp vẫn thấy nút đóng.
- Quét quyền theo vai trò đạt (7 vai trò mặc định + 4 vai trò tuỳ biến, route bệnh nhân); đã kiểm PDF bằng Chrome có giao diện ở 1440/768/390 px; `CLAUDE.md` ghi phạm vi tab, quy tắc "mọi hình ảnh/tài liệu gắn bệnh nhân về tab" và quy tắc kiểm tệp lớn qua nginx.

## 16/11/2026 — Tab "Hình ảnh & Tài liệu", giai đoạn 3: công tắc, dung lượng đã dùng, ảnh thu nhỏ; sửa lỗi nginx chặn tải tệp lớn (`docs/DECISIONS.md` #299 bổ sung 4)

- **Công tắc "Dùng Hình ảnh & Tài liệu"** ở Cấu hình chung (mặc định bật): tắt thì ẩn tab ở hồ sơ bệnh nhân và máy chủ từ chối mọi API của tab (409); tệp đã tải giữ nguyên, bật lại là thấy đủ.
- **Dung lượng đã dùng** ở Cấu hình chung: tổng dung lượng và số tệp gắn bệnh nhân của cả công ty (tệp tải tay, kết quả cận lâm sàng, thẻ BHYT, ảnh đại diện; mỗi tệp gốc một lần, tệp xoá mềm vẫn tính) kèm thanh phần trăm so với ổ chứa kho. `StoragePort` thêm `sizeOf` và `volumeUsage`.
- **Ảnh thu nhỏ**: trình duyệt tạo ảnh JPEG ≤ 320 px lúc tải lên và gửi kèm; lưới và bảng dùng ảnh thu nhỏ (đo thật: 23,6 KB so với 1,89 MB), xem lớn dùng ảnh gốc. Máy chủ chỉ nhận JPEG ≤ 200 KB cho tệp ảnh, không đạt thì bỏ qua.
- **Sửa lỗi**: `nginx.conf` của bản cài on-prem chặn mọi thân yêu cầu > 8 MB nên tải tệp 9–15 MB lên tab tài liệu bị 413 ở khách (kiểm qua Vite proxy không thấy). Thêm khối riêng 17 MB cho đường dẫn tải lên, kiểm bằng nginx thật, có test chặn tái phạm. Cần dựng lại ảnh web để nhận. Sửa cả script kiểm khoá tài khoản thử sai đường dẫn.
- Cần `db:deploy` (migration `20261114150000_patient_document_thumbnail`) rồi khởi động lại API.

## 14/11/2026 (phần 3) — Dọn nguồn, giảm khối lượng thư mục làm việc

- Rà soát toàn bộ tệp được git theo dõi (46 MB): không có tệp trùng nội dung, không có phụ thuộc npm thừa. Gỡ **95 tệp bàn giao cũ** ở `docs/handoffs/` (chỉ giữ bản GĐ2 mới nhất; tra lịch sử bằng git) và 2 component không ai dùng (`PatientPicker.tsx`, `ComingSoonPage.tsx`); sửa các tham chiếu tới chúng ở `CURRENT.md`, `TASK.md`, `DECISIONS.md`, `ERD-2.md`, `coding-standards.md`, `router.tsx`.
- Ngoài git: xoá `deploy/on-prem/package/` (4,4 GB ảnh Docker các bản cũ, dựng lại bằng `build-and-export.ps1`) và log ở gốc dự án.
- Giữ nguyên có chủ đích: `docs/data/` (bản gốc dữ liệu y tế), `docs/archive/`, hai tệp OpenAPI sinh tự động (CI typecheck cần), `scripts/ui-audit/`.

## 14/11/2026 (phần 2) — Tab "Hình ảnh & Tài liệu", giai đoạn 2: tự gộp kết quả cận lâm sàng, thẻ BHYT, ảnh đại diện (`docs/DECISIONS.md` #299 bổ sung 3)

- **Máy chủ**: ảnh/PDF của kết quả cận lâm sàng ĐÃ DUYỆT (kể cả PDF của đối tác), ảnh thẻ BHYT (khi bật "Áp dụng BHYT") và ảnh đại diện tự hiện ở tab dạng dòng THAM CHIẾU chỉ đọc, dùng đúng khoá lưu của tệp gốc (không nhân đôi tệp). Tab tự đối chiếu với nguồn mỗi lần mở trang đầu (thêm dòng thiếu, cập nhật dòng đổi, gỡ mềm dòng mất nguồn) nên dữ liệu cũ tự xuất hiện, không cần nạp bù. Một PDF gắn nhiều dịch vụ của cùng bệnh nhân chỉ một dòng. Gộp hồ sơ không chuyển dòng tham chiếu (hồ sơ đích tự dựng lại). Dòng trả thêm `sourceLabel` (tên dịch vụ) và `sourceRef` (để mở đúng phiếu kết quả).
- **Web**: cột Nguồn "Kết quả CLS · tên dịch vụ" / "Từ thẻ BHYT" / "Từ hồ sơ", nút "Mở kết quả" ở bảng và hộp xem lớn (mở phiếu kết quả của tab "Kết quả cận lâm sàng", chỉ người xem được kết quả cận lâm sàng mới có nút), dòng chỉ đọc không có Sửa/Xoá; ảnh thẻ/ảnh đại diện không hiện chi nhánh.
- **Kiểm**: core +7, API 14 ca mới (kèm cô lập công ty khác/chi nhánh khác, lễ tân, đồng thời) + đột biến 9/9 bị bắt, web +2, Chrome thật qua IP LAN `scripts/ui-audit/patient-document-reference-check.cjs` 31/31. Cần `db:deploy` (migration `20261114120000_patient_document_reference_unique`) rồi khởi động lại API.
- **Chưa làm** (giai đoạn 3): ảnh thu nhỏ riêng, lọc/tìm nâng cao, công tắc + dung lượng đã dùng ở Cấu hình chung.

## 14/11/2026 — Tab "Hình ảnh & Tài liệu" ở hồ sơ bệnh nhân, giai đoạn 1 (`docs/DECISIONS.md` #299, mockup đã chốt)

- **Máy chủ**: module `patient-document` — tải lên MỘT tệp mỗi lần (JPG, PNG, PDF, DICOM; kiểm magic byte, tối đa 15 MB), danh sách mới nhất trước phân trang bằng con trỏ kèm tổng quan/thư mục/quyền của người xem, sửa tên/loại/thư mục/lượt khám/ghi chú (khoá lạc quan), xoá mềm bắt buộc lý do, thư mục tự tạo (tên không trùng, chỉ xoá được thư mục trống). Tệp lưu ở `patient/<id>/documents/`, thư mục "ngày" tính theo giờ Việt Nam. Hai nhóm quyền độc lập: `patient_document.*` (tệp lâm sàng) và `patient_contract.*` (hợp đồng và giấy tờ — lễ tân tải/xem được, không thấy ảnh lâm sàng). Gộp hồ sơ bệnh nhân chuyển cả tệp và thư mục. Nhật ký có nhãn tiếng Việt, không ghi tên tệp.
- **Web**: tab "Hình ảnh & Tài liệu" ở hồ sơ bệnh nhân — hai kiểu xem Theo ngày/Theo loại, thư mục tự tạo, bảng tệp (cột Chi nhánh khi công ty nhiều chi nhánh), hộp tải lên (nhiều tệp, kéo thả, Chụp ảnh, tiến độ và lỗi riêng từng tệp), xem lớn + chi tiết tệp, sửa, xoá có lý do, đổi tên/xoá thư mục, trạng thái rỗng/đang tải/lỗi.
- **Kiểm**: API 19 ca (cô lập công ty khác và chi nhánh khác, hai nhóm quyền, magic byte, phân trang, khoá lạc quan, gộp hồ sơ), core +5, shared +3, web +8; Chrome thật qua IP LAN `scripts/ui-audit/patient-document-check.cjs` 28/28. Cần `db:deploy` (migration `20261113120000_patient_document`) + `db:seed` rồi khởi động lại API.
- **Bổ sung cùng ngày**: ảnh JPG/PNG quá 15 MB tự thu nhỏ ở trình duyệt; tải tệp có khoá chống ghi trùng (gửi lại sau mất mạng không tạo tệp thứ hai); không cho trùng tên tệp trong cùng bệnh nhân (migration `20261114100000_patient_document_name_unique`, gộp hồ sơ tự thêm hậu tố "(từ hồ sơ gộp)"). Chrome IP LAN 32/32. Cần `db:deploy`.
- **Chưa làm** (giai đoạn sau): tự gộp ảnh/PDF cận lâm sàng + thẻ BHYT + ảnh đại diện, ảnh thu nhỏ, công tắc + dung lượng đã dùng ở Cấu hình chung.

## 13/11/2026 (phần 3) — Rà soát và làm cho đúng 16 màn mockup Yêu cầu cấp hàng / Đơn đặt hàng NCC (`docs/DECISIONS.md` #298 bổ sung 4)

- **Danh sách Yêu cầu cấp hàng**: cột "Tiến độ cấp", cột "Người xin" và "Việc cần làm" (Tiếp nhận/Cấp tiếp/Xử lý ngay ở hàng), dải đếm kiểu mockup, dải vàng nói rõ việc cần làm, tìm theo mặt hàng, lọc theo kho xin, màu trạng thái theo mockup.
- **Kho cấp xử lý**: hộp "Chờ hàng về" liên kết được cả phiếu xin phần thiếu lên chi nhánh chính; xác nhận "Chuyển thành phiếu điều chuyển" nói rõ phiếu sẽ tạo; sau khi tạo hiện hộp kết quả với lô gợi ý để Sửa lô/Duyệt xuất; "Thông tin phiếu" ở cột phải; dải "Bên xin vừa cập nhật" nói rõ thêm/rút gì.
- **"Hàng đã về" giữ chỗ tồn theo thứ tự phiếu**: tồn chỉ đủ cho phiếu cũ thì chỉ phiếu cũ nổi nhãn. Chấm số menu đếm phiếu khác nhau cần làm.
- **Đơn đặt hàng NCC**: dải đếm, cột "Nhận đợt này" đúng chỗ, dải lưu ý nhận vượt ở phiếu nhập theo đơn; bản in thêm chữ ký "Trưởng phòng", đổi nhãn cột; khung có nhãn ở form lập phiếu/đơn.
- Còn một số chỗ khác mockup chờ chủ dự án quyết (ghi ở `docs/TASK.md`). Không migration; khởi động lại API.

## 13/11/2026 (phần 2) — Thêm nhanh mặt hàng + làm bù mockup Đơn đặt hàng NCC (`docs/DECISIONS.md` #298 bổ sung 2)

- **Thêm nhanh mặt hàng**: ở ô tìm hàng của Đơn đặt hàng NCC và Phiếu nhập kho, gõ tên chưa có thì hiện dòng "Thêm mặt hàng mới" (bấm hoặc Enter) mở hộp điền các mục bắt buộc của Thuốc hoặc Vật tư y tế; lưu xong dòng mới tự vào đơn/phiếu. Mã mặt hàng tự sinh (`MH…`). Cần quyền thêm thuốc/vật tư sẵn có; người không có quyền thấy gợi ý nhờ quản lý. Phiếu nhận theo đơn không mở hộp.
- **Làm bù mockup Đơn đặt hàng**: tab "Hàng cần bổ sung", chip "Chờ chi nhánh chính duyệt", dải 5 ô + ô lọc Trạng thái, cột "Nhận đợt này", cột "Còn thiếu theo đơn" + "(đợt nhận N)", diễn giải đơn/đợt ở sổ công nợ NCC; dòng quy đổi "= N viên" dưới ô số lượng.
- **Sổ công nợ NCC**: thêm cột "Diễn giải" (đúng mockup màn 12) có chữ cho mọi dòng, thay dòng phụ "Nhập từ đơn…" dưới mã chứng từ (#298 bổ sung 3).
- **Sửa lỗi**: hộp báo lỗi hệ thống (lỗi máy chủ/mất mạng) bị hộp thêm nhanh đè nên không đóng được — nay luôn nằm trên cùng.
- **Kiểm**: Chrome thật qua IP LAN 25/25; typecheck + lint toàn workspace sạch. Không migration, không `db:seed`; khởi động lại API.

## 13/11/2026 — Đơn đặt hàng NCC, giai đoạn 2 (`docs/DECISIONS.md` #298 bổ sung 1, chủ dự án duyệt mockup)

- **Máy chủ**: bảng `purchase_order`/`purchase_order_line`; luồng Nháp → Chờ duyệt → Đã duyệt → Đã đặt NCC → Nhận một phần → Đã nhận đủ (và Từ chối/Đã đóng/Đã huỷ); duyệt theo chi nhánh (chi nhánh chính duyệt đơn chi nhánh phụ khi bật công tắc); nhận hàng nhiều đợt bằng Phiếu nhập kho liên kết (kiểm khớp NCC/kho/mặt hàng/đơn vị, chặn nhận vượt, trạng thái đơn tự tính lại khi phiếu nhập được Duyệt/Huỷ); chặn Phiếu nhập mua hàng ở chi nhánh phụ khi tắt "đặt hàng NCC riêng"; dòng yêu cầu cấp hàng chờ hàng gắn được với đơn; "Yêu cầu rút" cho dòng chờ đơn đã đặt; Excel danh sách.
- **Dùng chung**: hàm trạng thái thuần ở `packages/core` (`purchase-order-state`, 13 test), schema `packages/shared/src/purchase-order.ts`, mã DDH, mẫu in `PURCHASE_ORDER`, quyền `purchase_order.*`, 3 công tắc ở Cấu hình chung (chi nhánh đặt riêng bật, cần chi nhánh chính duyệt tắt, nhận vượt tắt).
- **Web**: danh sách (tab Đơn của chi nhánh / Cần tôi duyệt, dải đếm, lọc, Xuất Excel, In danh sách, Nhận hàng/Xem/In/Sửa/Huỷ), lập/sửa đơn, chi tiết (dải bước, bảng đã đặt/đã nhận/còn thiếu, phiếu nhập liên kết, Duyệt/Từ chối/Đã gửi NCC/Đóng/Huỷ), bản in, Phiếu nhập kho điền sẵn từ đơn (`?fromOrder=`) + cột/bộ lọc "Từ đơn", hộp "Chờ hàng về" chọn đơn, nút "Đặt NCC cho phần thiếu", khối "Yêu cầu rút" cho kho cấp, menu + chấm số.
- **Kiểm**: API `purchase-order-http.spec` 18 ca (cô lập tenant B + chi nhánh C, đột biến 2/2); typecheck + lint sạch. Cần `db:deploy` (migration `20261113090000_purchase_order`) + `db:seed` rồi khởi động lại API.

## 12/11/2026 (phần 3) — Yêu cầu cấp hàng theo cấp, GĐ1 (`docs/DECISIONS.md` #298, chủ dự án duyệt mockup)

- **Máy chủ**: module trong `inventory` — phiếu yêu cầu cấp hàng (Nháp → Đã gửi → Đã tiếp nhận → Đang xử lý → Hoàn thành; Từ chối/Huỷ/Đã rút), kho cấp suy ra theo cấp (kho phụ → kho chính chi nhánh → kho chính chi nhánh chính), "Chuyển thành phiếu điều chuyển" cấp từng phần (phần thiếu: Chờ hàng về hoặc Từ chối, lý do bắt buộc), "Cấp tiếp", "Xin phần thiếu" lên cấp trên, bên xin nhắn/đổi khẩn/thêm/rút dòng theo ma trận trạng thái, nhãn "Có cập nhật mới", gợi ý hàng dưới mức tồn tối thiểu, Excel danh sách. Phiếu điều chuyển liên kết báo ngược trạng thái trong cùng transaction (nhận thiếu giữ phiếu "Đang xử lý" tới khi kho cấp xử lý chênh lệch).
- **Dùng chung**: hàm trạng thái thuần ở `packages/core` (`stock-request-state`, 28 test), schema `packages/shared/src/stock-request.ts`, mã phiếu YCCH, mẫu in `STOCK_REQUEST`, quyền `stock_request.*` (bác sĩ/điều dưỡng: lập + xem; clinic_admin đủ), công tắc "Dùng yêu cầu cấp hàng" (mặc định bật).
- **Web**: danh sách (tab Của tôi/Cần duyệt, dải đếm, lọc, Xuất Excel, In danh sách, In từng phiếu), lập/sửa phiếu, chi tiết theo mockup (dải bước, bảng dòng, Diễn biến, Phiếu điều chuyển liên kết, thanh nút cố định ở đáy), menu + công tắc ở Cấu hình chung.
- **Kiểm**: API `stock-request-http.spec` 24 ca (kể cả cô lập công ty khác và chi nhánh khác, ca nhận thiếu, từ chối phiếu điều chuyển nháp); Chrome thật qua IP LAN `scripts/ui-audit/stock-request-check.cjs` 26/26 (kể cả lỗi mạng, lỗi 500, công tắc tắt). Cần chạy `pnpm db:seed` rồi khởi động lại API để quyền mới vào vai trò.
- **Chưa làm**: GĐ2 (Đơn đặt hàng NCC, Phiếu nhập liên kết, "Yêu cầu rút" khi đã đặt NCC, cột chi nhánh ở công nợ NCC).

## Các phần cũ (lưu trữ)

File này chỉ giữ thay đổi MỚI NHẤT (từ 03/11/2026). Phần cũ ở `docs/archive/` — **chỉ mở khi cần tra một mục cụ thể**:

- `docs/archive/CHANGELOG-2026-10-28-den-10-31.md` — 28/10 → 31/10/2026
- `docs/archive/CHANGELOG-2026-10-13-den-10-27.md` — 13/10 → 27/10/2026
- `docs/archive/CHANGELOG-2026-10-01-den-10-09.md` — 01/10 → 09/10/2026
- `docs/archive/CHANGELOG-2026-09.md` — tháng 09/2026
- `docs/archive/CHANGELOG-2026-08.md` — tháng 08/2026 (từ 07/08)

**Quy ước**: ghi thay đổi mới vào ĐẦU file này (mới nhất ở trên). Khi file này vượt ~120 KB thì chuyển các ngày cũ nhất sang `docs/archive/CHANGELOG-<kỳ>.md` mới và thêm liên kết ở đây (xem `CLAUDE.md`, mục "Quy ước tài liệu dài").

## 2026-11-12

### Nhập Excel vật tư: để trống "Tính chất sử dụng" giữ "chưa phân loại" + kiểm thử cuối vật tư (`docs/DECISIONS.md` #297 bổ sung 5)

Sửa lỗi lệch quyết định: file Excel nhập vật tư để trống cột "Tính chất sử dụng" trước đây bị tự điền "Dùng 1 lần"; nay giữ "chưa phân loại" như chủ dự án đã chốt (form Thêm vật tư vẫn mặc định "Dùng 1 lần"). Câu hướng dẫn trong file mẫu đổi theo. Kèm kiểm thử cuối toàn bộ #297: typecheck, lint và full test xanh. Không migration, không `db:seed`; khởi động lại API.

### Doanh thu và lãi gộp dịch vụ trong báo cáo Chi phí vật tư + "Lãi gộp tổng" ở So sánh chi nhánh (`docs/DECISIONS.md` #297 bổ sung 4)

Báo cáo Chi phí vật tư theo dịch vụ có thêm doanh thu ghi nhận, lãi gộp dịch vụ (doanh thu trừ chi phí tiêu hao) và biên lãi gộp ở dải số, bảng Theo dịch vụ và bảng Theo khách (lượt khách đã hoàn tiền hiện số âm màu đỏ kèm nhãn "Đã hoàn tiền"); thêm tab "Theo vật tư" (số lượng, giá vốn trung bình, tỷ trọng, dịch vụ dùng) và tab "Theo chi nhánh" (chỉ khi công ty từ 2 chi nhánh và có quyền xem báo cáo toàn công ty); mọi tab xuất Excel và in. Toàn hệ thống › So sánh chi nhánh và Tổng hợp tháng thêm cột (và ô tổng) "Lãi gộp dịch vụ", "Lãi gộp tổng" (thuốc cộng dịch vụ); Xếp hạng thêm danh sách "Lãi gộp dịch vụ". Chỉ tính trên các lượt đã ghi tiêu hao. Không migration, không `db:seed`; khởi động lại API.

### Tài liệu: hướng dẫn vật tư tiêu hao + dọn tài liệu vượt ngưỡng

Thêm mục 3.10 "Vật tư y tế và vật tư tiêu hao theo dịch vụ" vào `docs/pilot-onboarding.md` (thêm vật tư, Excel, Ngày SX, định mức, ghi tiêu hao, Kho trừ, đảo phiếu, Khách không làm dịch vụ, báo cáo chi phí). Cắt `docs/DECISIONS.md` #269–#290 nguyên văn sang `docs/archive/DECISIONS-269-290.md` (file gốc từ ~229 KB còn ~89 KB, nay bắt đầu từ #291); chuyển 18 dòng lịch sử phiên bản cũ của `docs/ERD.md` (v1.75–v1.92) sang `docs/archive/ERD-lich-su-phien-ban-v1.75-v1.92.md` (còn ~77 KB) và sửa dòng Version đầu file thành v1.96. Không đổi mã.

### Chi phí vật tư theo dịch vụ — giai đoạn 4 (`docs/DECISIONS.md` #297 bổ sung 2)

Khai **định mức** vật tư/thuốc tiêu hao ngay trong form Dịch vụ kỹ thuật và Dịch vụ khám; người thực hiện **ghi vật tư đã dùng** ở màn nhập kết quả cận lâm sàng và ở tab mới "Vật tư đã dùng" của màn khám (điền sẵn theo định mức, tự chọn lô theo hạn dùng, không thu thêm tiền khách); quản lý đảo phiếu có lý do để hoàn kho. Hộp "Khách không làm dịch vụ" hiện vật tư đã ghi và bắt chọn giữ nguyên hoặc đảo phiếu hoàn kho. Báo cáo mới "Chi phí vật tư theo dịch vụ" (Theo dịch vụ, Theo khách; có Excel và In; chỉ quản lý xem vì có giá vốn; phạm vi chi nhánh như các báo cáo khác). Chi phí này không trừ vào lãi gộp. Phiếu tiêu hao không huỷ được ở danh sách phiếu xuất (phải đảo ở dịch vụ, có quyền và lý do). Cần `db:deploy` (1 migration) + `db:seed` (5 quyền mới `service_consumption.*`) + khởi động lại API.

### "Kho trừ" khi ghi vật tư tiêu hao (`docs/DECISIONS.md` #297 bổ sung 3)

Người ghi chọn kho trừ: mặc định kho chính của chi nhánh, có thể chọn kho phụ của chi nhánh (trong phạm vi quyền Khoa/Phòng); chi nhánh một kho thì không hiện ô. Thiếu tồn ở kho đã chọn thì báo lỗi nêu tên kho, không lấy bù kho khác; đảo phiếu hoàn đúng kho cũ. Không migration, không `db:seed`; cần khởi động lại API.

Sửa kèm: bước tách quyền nhà cung cấp một lần (#291) chỉ áp cho vai trò tuỳ biến, để kỹ thuật viên có `drug.read` không bị cấp thêm quyền nhà cung cấp.

## 2026-11-11

### Ngày sản xuất của lô (`docs/DECISIONS.md` #297 bổ sung 1, giai đoạn 2) + chỉnh form Vật tư

Dòng phiếu nhập, lô tồn và dòng đếm lô mới có thêm Ngày sản xuất (tuỳ chọn, cả Thuốc lẫn Vật tư): hiện ngay trước Hạn dùng ở phiếu nhập, Tồn theo lô, Cảnh báo hạn dùng (kể cả bản in và Excel) và bản in phiếu. Không được sau hôm nay, phải trước hạn dùng; nhập lại cùng số lô mà khác Ngày SX thì chặn lúc Duyệt, lô chưa có ngày thì được điền. Điều chuyển kho, trả hàng từ phiếu xuất và kiểm kê kế thừa/nhận Ngày SX. Form Vật tư: "Tính chất sử dụng" mặc định "Dùng 1 lần", bỏ các dòng chú thích chép từ mockup (giữ một câu cho công tắc "Chỉ dùng nội bộ"). Cần `db:deploy` (1 migration mới).

### Hoàn thiện Vật tư y tế + cờ "Chỉ dùng nội bộ" — giai đoạn 1 (`docs/DECISIONS.md` #297)

Vật tư y tế có thêm Phân nhóm VTYT (danh mục mở, thêm nhanh), Tính chất sử dụng (Dùng 1 lần / Tái sử dụng), Số đăng ký / GPNK (bắt buộc khi thêm mới), Mã vạch, Nước sản xuất và bảo quản. Công tắc "Chỉ dùng nội bộ, không bán" dùng chung cho Thuốc và Vật tư: không cần giá bán, ẩn khỏi bán/phát/kê đơn, máy chủ từ chối kê (409). Nhập/Xuất Excel Thuốc & Vật tư thêm 3 cột mới — **file mẫu cũ phải tải lại**. Bảng giá nhóm vật tư theo Phân nhóm VTYT. Cần `db:deploy` (2 migration) + `db:seed`.

### Sửa 10 điểm giữ hai kết nối cơ sở dữ liệu cùng lúc + ba lớp chặn tái phạm (`docs/DECISIONS.md` #296)

Nạp ví tạm ứng, tất toán ví, trả bằng ví, tổng kết/chốt ca thu ngân, duyệt phiếu nhập có "Trả ngay", xoá ca và Nhập Excel lịch làm việc từng mở thêm một giao dịch trong lúc đang giữ giao dịch khác; khi nhiều người thao tác đồng thời trên máy chủ nhỏ có thể báo lỗi hệ thống. Đã sửa; thêm bộ phát hiện lúc chạy, phân tích tĩnh theo đồ thị lời gọi và job CI căng bể kết nối. Không migration, không cần `db:seed`.

## 2026-11-10

### Vá cảnh báo bảo mật công cụ dev; đồng bộ số phiên bản `apps/setup` (`docs/DECISIONS.md` #293)

Nâng `undici`, `glob`, `minimatch` (công cụ dev) bằng override; `pnpm audit` chỉ còn 1 cảnh báo mức thấp chưa có bản vá. Gói `apps/setup` đã vào danh sách mà script phát hành nâng số (trước đó kẹt ở `0.9.0`). Không đổi mã chạy thật.

### Sửa lỗi CI đỏ ở bước Test: Chromium khởi động và giao dịch chờ kết nối (`docs/DECISIONS.md` #294)

Xuất PDF: hạn khởi động trình duyệt nâng từ 30 lên 120 giây, và một lần khởi động lỗi không còn làm hỏng mọi lần xuất PDF sau đó cho tới khi khởi động lại. Giao dịch cơ sở dữ liệu chờ lấy kết nối tối đa 10 giây thay vì 2 giây, để lúc máy bận xếp hàng chứ không báo lỗi hệ thống. Không migration, không cần `db:seed`.

### Nâng zod 3 → 4, zod-to-openapi 9, puppeteer-core 25.16 (`docs/DECISIONS.md` #293)

Hết cảnh báo bảo mật `zod <4.6.6` (`pnpm audit --prod` không còn lỗ hổng). Cấu hình lưu thưa đọc bằng `z.partialRecord` (zod 4 bắt `z.record(enum)` đủ khoá), có luật ESLint chặn tái phạm; UUID kiểm nghiêm hơn; sinh lại OpenAPI và kiểu web. Bundle web tăng khoảng 12 kB gzip. Không migration, không cần `db:seed`; cần `pnpm install`.

### Bộ hồ sơ bệnh án một lượt khám ghép nguyên PDF kết quả của đối tác (`docs/DECISIONS.md` #291 bổ sung 10)

File PDF "In bộ hồ sơ" nay nối nguyên các trang PDF của đối tác (kết quả đã duyệt) vào cuối bộ hồ sơ; tệp hỏng được bỏ qua và bản in ghi "xem trong hệ thống". Số ảnh đính kèm không còn đếm lẫn PDF. Thêm thư viện `pdf-lib`. Không migration, không cần `db:seed`; cần `pnpm install`.

### Nhập/Xuất Excel giá trả đối tác (`docs/DECISIONS.md` #291 bổ sung 9)

Menu "Giá trả (Excel)" ở Danh mục Cận lâm sàng › Đối tác xét nghiệm: tải file mẫu, xuất giá hiện có, nhập từ Excel (xem trước, báo lỗi từng dòng, ghi trong một lần). Mỗi dòng một dịch vụ gửi đối tác, mỗi đối tác đang dùng một cột giá, có cột "Đối tác mặc định"; ô trống giữ nguyên giá. Cần quyền sửa dịch vụ kỹ thuật. Không migration, không cần `db:seed`.

### Bảng kê mẫu gửi đối tác + phụ lục đối chiếu (`docs/DECISIONS.md` #291 bổ sung 8)

Trang chi tiết đối tác xét nghiệm có tab **Mẫu đã gửi**: mỗi dòng một dịch vụ, kỳ theo ngày nhận kết quả hoặc ngày gửi, lọc trạng thái, Xuất Excel, In bảng kê (số dư đầu/cuối kỳ, hai ô ký). Dải số thêm "Tổng tiền dịch vụ đã ghi nợ" và "Đang chờ kết quả". Hộp "Lập biên bản đối chiếu" có phụ lục bảng kê. Thẻ số (`StatCardRow`) dùng chung đổi sang nhãn 15px đậm, chữ tối. Không migration, không cần `db:seed`.

### Kết quả PDF của đối tác hiện đúng ở màn kết quả và bản in (`docs/DECISIONS.md` #291 bổ sung 7)

Tệp PDF nhận từ đối tác không còn bị vẽ thành ảnh hỏng: màn kết quả có khối "Tệp PDF kết quả" với liên kết xem tệp, bản in ghi một dòng "Kèm tệp PDF kết quả của đối tác xét nghiệm". Phiếu kết quả của API trả thêm `contentType` cho tệp đính kèm. Không migration, không cần `db:seed`.

## 2026-11-09

### Kết quả đối tác chờ duyệt hiện trong màn khám và Tổng quan bác sĩ (`docs/DECISIONS.md` #291 bổ sung 6)

Màn khám có khối "Đã có kết quả đối tác, chờ duyệt" kèm nút **Xem và duyệt** (tab Chỉ định và tab Kết quả cận lâm sàng); Tổng quan bác sĩ có khối "Kết quả đối tác chờ duyệt" (chỉ lượt khám của chính bác sĩ). Duyệt tại chỗ, không phải mở "Gửi mẫu đối tác". Không migration, không cần `db:seed`.

## 2026-11-07

### Gửi mẫu đối tác — giai đoạn 3, giao diện "Gửi mẫu đi" (`docs/DECISIONS.md` #291 bổ sung 4)

Menu mới **Gửi mẫu đối tác** (Cận lâm sàng; chỉ hiện khi bật "Dùng đối tác xét nghiệm" và có quyền `lab_partner.read`): hàng đợi 3 tab Chờ gửi / Đã gửi chờ kết quả / Đã có kết quả. Tick các mẫu rồi "Gửi mẫu đi": chọn một đối tác, mỗi mẫu hiện đúng giá trả của đối tác đó (đổi đối tác thì giá đổi, mẫu chưa có giá bị khoá), ngày giờ gửi mặc định là bây giờ. Cột giá trả chỉ hiện cho người thấy giá vốn. Không migration, không cần `db:seed`.

### Gửi mẫu đối tác — nhận kết quả PDF, duyệt, trả lại, ghi nợ, phiếu giao mẫu (`docs/DECISIONS.md` #291 bổ sung 5)

Tab "Đã gửi chờ kết quả" có nút **Nhận kết quả**: một tệp PDF gắn cho nhiều dịch vụ của cùng đối tác, ghi nợ đối tác ngay lúc nhận (đúng giá đã chụp lúc gửi). **Đối tác không nhận mẫu** đưa mẫu về "Chờ gửi". Tab "Đã có kết quả" lọc mặc định "Chờ duyệt"; bác sĩ xem PDF (phóng to được), duyệt và sang ca kế tiếp, hoặc trả lại kỹ thuật viên (đảo nợ). Menu "Gửi mẫu đối tác" có chấm số kết quả chờ duyệt cho người có quyền duyệt. Hộp "Gửi mẫu đi" có ô Người gửi và nút In phiếu giao mẫu. Môi trường khác cần `db:deploy` (migration `20261107100000_lab_partner_result`).

## 2026-11-06

### Sổ công nợ nhà cung cấp: lọc khoảng ngày, tổng hợp kỳ, Xuất Excel, In (`docs/DECISIONS.md` #292)

Tab "Sổ công nợ" ở trang nhà cung cấp/đối tác có "Từ ngày/Đến ngày", dải tổng hợp (số dư đầu kỳ, tăng nợ, giảm nợ, số dư cuối kỳ), Xuất Excel và In theo kỳ đang xem. Không cần `db:seed`/`db:deploy`.

### Gửi mẫu đối tác — giai đoạn 2, máy chủ phần "Gửi mẫu đi" (`docs/DECISIONS.md` #291 bổ sung 3)

Máy chủ: hàng đợi "Chờ gửi"/"Đã gửi", gửi một đợt cho một đối tác với giá đúng của cặp dịch vụ × đối tác được chụp lại, hạn trả tính từ giờ gửi; quyền mới `lab_partner.read/send/receive`. Chưa có giao diện (giai đoạn kế tiếp). Môi trường khác cần `db:deploy` (migration `20261106150000_lab_partner_dispatch`) + `db:seed` (3 quyền mới).

### Quyền nhà cung cấp riêng, che giá trả đối tác, thời gian trả theo giờ, quyền đi kèm mới (`docs/DECISIONS.md` #291 bổ sung 2)

Xem nhà cung cấp không còn gắn với kho thuốc: quyền mới **Nhà cung cấp & Đối tác xét nghiệm** (xem/thêm/sửa), vai trò đang có quyền kho thuốc được cấp tương ứng một lần khi nâng cấp. Giá trả đối tác không hiện cho bác sĩ/lễ tân/khách, chỉ người cấu hình dịch vụ hoặc xem công nợ thấy; cột giá ở form dịch vụ đổi tên "Giá niêm yết". "Thời gian trả kết quả" nhập được theo **phút hoặc giờ** (ô chọn đơn vị cạnh ô nhập). Bảng gợi ý quyền đi kèm ở Vai trò & Phân quyền bổ sung cho báo cáo Bác sĩ, báo cáo Khám bệnh và vận hành, Tổng quan thu ngân, "Hẹn tái khám" ghi nhắc, "Khách không làm dịch vụ" và nhà cung cấp. Môi trường khác cần `db:seed`.

### Gửi mẫu xét nghiệm cho đối tác — giai đoạn 1 "nền" (`docs/DECISIONS.md` #291)

Công tắc **"Dùng đối tác xét nghiệm"** ở Cấu hình chung (mặc định tắt). Bật: Danh mục Cận lâm sàng có mục **"Đối tác xét nghiệm"** (đối tác là nhà cung cấp có chip "Đối tác XN", mã `DT…`, cột "Dịch vụ" và "Còn nợ"), form dịch vụ kỹ thuật có **"Nơi thực hiện"** (Tại phòng khám / Gửi đối tác) và bảng **giá trả bên thứ ba theo từng đối tác** (một giá hiện hành mỗi cặp, đối tác mặc định, hiện lãi gộp mỗi mẫu). Chỉ xét nghiệm tự làm mới gửi đối tác được. Chưa có hàng đợi gửi mẫu, công nợ đối tác và bảng kê (các giai đoạn sau). Môi trường khác cần `db:deploy` (migration `20261106130000_lab_partner_foundation`); không quyền mới.

### Báo cáo: trang "Chất lượng và tuân thủ" (3 tab) (`docs/DECISIONS.md` #290)

Menu mới **Chất lượng và tuân thủ** (nhóm Báo cáo, quyền mới `quality_report.read`, mặc định chỉ quản lý phòng khám): **Lượt khám chưa hoàn tất** (ảnh chụp đến hôm nay, không theo kỳ: lượt chờ khám/đang khám từ ngày trước, ca thu ngân chưa đóng, số phiếu chưa thu kèm liên kết sang Doanh thu → Phiếu chưa thu), **Liên thông đơn thuốc** (đơn đã ký trong kỳ: đã gửi / chờ gửi / cổng từ chối, theo bác sĩ, danh sách đơn tồn cũ nhất trước kèm lỗi của cổng) và **Nhật ký kiểm toán** (bấm tab mở trang nhật ký hoạt động đã có). Hai tab đầu có Xuất Excel và In, chọn Phạm vi nhiều chi nhánh như các báo cáo khác. Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Trang "Cập nhật phần mềm" thiết kế lại (`docs/DECISIONS.md` #288, mockup chủ dự án chốt 06/11/2026)

Thẻ thương hiệu bên trái (logo NEXA Med canh giữa, dòng "Phần Mềm Quản Lý Phòng Khám Chuyên Nghiệp", phiên bản, ngày phát hành, chế độ triển khai, số bản dựng, khối "Bản quyền" và nút "Sao chép thông tin gửi hỗ trợ"); bên phải là khung kiểm tra cập nhật, "Có gì mới" với ba nhóm Tính năng mới / Cải tiến / Sửa lỗi **mặc định thu gọn** (bấm "Xem chi tiết" mới xổ ra) và lịch sử kiểm tra. Thông tin bản quyền/hỗ trợ khai báo ở một nơi (`shared/version/copyright-info.ts`), dòng chưa có thông tin tự ẩn. Khung có đầu khung dùng chung mới `shared/ui/SectionCard.tsx`. Không migration, không quyền mới.

### Báo cáo: trang "Bệnh nhân" (3 tab) và "Chuyên môn" (3 tab) (`docs/DECISIONS.md` #289)

**Bệnh nhân** (`/reports/patients`, quyền mới `patient_report.read`): Bệnh nhân mới và cũ (mới = lượt khám đầu tiên ở bất kỳ chi nhánh nào của công ty), Tuổi giới và địa bàn, Bệnh nhân không quay lại (hẹn tái khám đã ký, quá hạn, chưa có lượt khám sau). **Chuyên môn** (`/reports/clinical`, quyền mới `clinical_report.read`): Cơ cấu chẩn đoán ICD-10 (mã chính hiện hành + theo chương), Dịch vụ đã dùng (dẫn sang Doanh thu → Theo nhóm và dịch vụ), Cận lâm sàng (thời gian trả kết quả đến lần duyệt đầu tiên, quá hạn theo "Thời gian trả kết quả" của dịch vụ). Mỗi tab có Xuất Excel và In. Môi trường khác cần `db:seed`.

### Giao diện

Menu: chữ sáng hơn (`slate-100`), giữ cỡ 14px. Hộp xác nhận đổi chi nhánh và hộp "Ngừng bảng giá" chuyển sang `ConfirmDialog` chuẩn.

Sửa lỗi: trang "Trung tâm báo cáo" không cuộn được, dòng cuối bị cắt (khung bảng có `overflow-hidden` bị cột flex bóp lại; thêm `flex-shrink-0`). Quét toàn bộ 61 trang không tham số ở hai cỡ màn hình (`scripts/ui-audit/clipped-content-audit.cjs`) chỉ thấy thêm một chỗ cùng kiểu: trạng thái trống "Chưa có dòng hàng nào" ở phiếu Điều chuyển kho/Xuất kho bị cắt 16px ở màn 1280×720 (đã cho cuộn). Trang có tham số (chi tiết lượt khám, bảng giá...) chưa quét.

## 2026-11-05

### Trang báo cáo "Toàn hệ thống" — 4 tab (`docs/DECISIONS.md` #287)

Menu mới **Toàn hệ thống** (nhóm Báo cáo, dành cho người có quyền "Xem báo cáo toàn công ty") gồm 4 tab: **So sánh chi nhánh** (lượt khám, bệnh nhân mới, ghi nhận, thực thu, chờ thu, thời gian chờ, tái khám đã đến, lãi gộp thuốc của từng chi nhánh cạnh nhau, so với kỳ trước; biểu đồ đường thực thu theo ngày từng chi nhánh; cơ cấu thực thu theo nhóm; khối "Cần chú ý" gồm ca thu ngân chưa chốt, phiếu chưa thu quá 3 ngày, lô thuốc sắp hết hạn, chi nhánh chờ lâu nhất; bấm tên chi nhánh để xem riêng), **Xếp hạng** (dịch vụ, bác sĩ, thuốc và vật tư dẫn đầu kèm giá trị từng chi nhánh), **Tổng hợp tháng** (chọn tháng, so với tháng trước, theo chi nhánh, cơ cấu theo nhóm, xu hướng 6 tháng; bản in có ô ký "Chủ phòng khám" để gửi chủ đầu tư) và **Khám chéo chi nhánh** (bệnh nhân khám ở từ hai chi nhánh, theo cặp chi nhánh, không hiện tiền theo bệnh nhân). Phạm vi mặc định là tất cả chi nhánh. Mỗi tab có Xuất Excel và In. Không quyền mới (dùng "Xem báo cáo toàn công ty"), không migration.

### Trang báo cáo "Thuốc và vật tư" — 3 tab mới + 4 tab dẫn sang báo cáo kho (`docs/DECISIONS.md` #287)

Menu mới **Thuốc và vật tư** (nhóm Báo cáo) gồm 7 tab: **Đã phát** (số lượng và giá trị đã xuất theo phiếu xuất kho bán theo đơn, trừ phần khách trả lại), **Lãi gộp** (tiền bán sau chiết khấu trừ giá vốn thẻ kho theo mặt hàng, biên lãi gộp; chỉ tính thuốc và vật tư, chưa trừ nhân sự, mặt bằng, khấu hao), **Kiểm soát đặc biệt** (tồn đầu kỳ, nhập, phát, xuất khác, tồn cuối kỳ của thuốc gây nghiện, hướng thần, tiền chất, thuốc độc và từng lượt phát cho người bệnh — bảng theo dõi nội bộ, chưa phải mẫu báo cáo gửi cơ quan quản lý) và bốn báo cáo kho đã có (Nhập-Xuất-Tồn, Tồn kho và hạn dùng, Hao hụt điều chuyển, Công nợ nhà cung cấp) — bấm tab là mở đúng trang cũ. Có bộ lọc Loại (Tất cả / Thuốc / Vật tư y tế) và Phân loại; mỗi tab mới có Xuất Excel và In; chọn Phạm vi nhiều chi nhánh như các báo cáo khác. Quyền mới **`pharmacy_report.read`** ("Báo cáo Thuốc và vật tư"), mặc định chỉ quản lý phòng khám (có giá vốn). Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Trang báo cáo "Bác sĩ" — 3 tab (`docs/DECISIONS.md` #287)

Menu mới **Bác sĩ** (nhóm Báo cáo) gồm 3 tab: **Hiệu suất theo bác sĩ** (lượt khám, phút khám mỗi lượt, doanh thu sinh ra, doanh thu một lượt, tỉ lệ có cận lâm sàng / thuốc / hẹn tái khám, xếp theo doanh thu, nút "Xem" mở Sổ khám bệnh của bác sĩ đó), **Cơ cấu kê đơn và chỉ định** (lượt có thuốc, dòng thuốc mỗi đơn, chỉ định cận lâm sàng tại phòng khám và ra ngoài, 10 thuốc và 10 chỉ định nhiều nhất), **Giờ làm việc và lượt khám** (ca đã xếp theo Lịch làm việc, nghỉ phép đã duyệt, giờ khám thực tế, tỉ lệ sử dụng giờ ca). Có bộ lọc Khoa; mỗi tab có Xuất Excel và In; chọn Phạm vi nhiều chi nhánh như các báo cáo khác. Quyền mới **`doctor_report.read`** ("Báo cáo Bác sĩ"), mặc định chỉ quản lý phòng khám (bác sĩ không xem trang này). Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Trang báo cáo "Doanh thu" — 5 tab (`docs/DECISIONS.md` #287)

Menu mới **Doanh thu** (nhóm Báo cáo) gồm 5 tab: **Theo kỳ** (hai cột Ghi nhận theo ngày khám và Thực thu theo ngày thu, chia Khám bệnh / Cận lâm sàng / Thuốc và vật tư / Gói dịch vụ, gom theo ngày, tuần, tháng, quý, biểu đồ cột đôi, so với kỳ trước), **Theo nhóm và dịch vụ** (số lượng và doanh thu từng dịch vụ), **Theo phương thức** (thu, hoàn, thực thu theo hình thức thanh toán), **Phiếu chưa thu** (theo tuổi phiếu, cũ nhất trước), **Theo thu ngân và chốt ca** (thu/hoàn theo thu ngân, chênh lệch kiểm đếm các ca). Mỗi tab có Xuất Excel và In; chọn Phạm vi nhiều chi nhánh như các báo cáo khác. Quyền mới **`revenue_report.read`** ("Báo cáo Doanh thu"), mặc định chỉ quản lý phòng khám. Tiêu đề trên mọi trang báo cáo điều hành to và đậm hơn (nhãn số liệu, tiêu đề khung, đầu cột). Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Nhóm báo cáo "Khám bệnh và vận hành" — 6 tab (`docs/DECISIONS.md` #287)

Menu mới **Khám bệnh và vận hành** (nhóm Báo cáo) gồm 6 tab: **Sổ khám bệnh** (lượt khám đã hoàn tất theo khoảng ngày, lọc bác sĩ / mã ICD-10 / tên-mã BN-SĐT, thay sổ giấy), **Giờ cao điểm** (bản đồ nhiệt thứ × giờ, chờ theo khung giờ, phân bố thời gian chờ), **Thời gian chờ**, **Huỷ và không đến**, **Tái khám**, **Nguồn đặt lịch**. Mỗi tab có Xuất Excel và In; chọn Phạm vi nhiều chi nhánh như các báo cáo khác. Quyền mới **`operations_report.read`** ("Báo cáo Khám bệnh và vận hành"), mặc định chỉ quản lý phòng khám. Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Tổng quan bác sĩ: "N chỉ số ngoài khoảng" ở kết quả cận lâm sàng mới (`docs/DECISIONS.md` #286 bổ sung)

Dòng kết quả cận lâm sàng mới chưa xem ở Tổng quan bác sĩ nay ghi thêm chữ đỏ "N chỉ số ngoài khoảng" khi kết quả đã ký có chỉ số cao/thấp/bất thường so với khoảng tham chiếu; kết quả không có chỉ số ngoài khoảng thì không hiện thêm gì. Không migration, không quyền mới.

### Báo cáo ngày, Trung tâm báo cáo và nhóm menu "Báo cáo" (`docs/DECISIONS.md` #287)

Nhóm menu mới **"Báo cáo"** gồm **Trung tâm báo cáo** (liệt kê báo cáo đã có, có ô tìm, mỗi dòng ghi xem theo chi nhánh/toàn công ty, xuất Excel/In, nút "Mở"; chỉ hiện báo cáo người xem có quyền) và **Báo cáo ngày**: tờ chốt ngày một hoặc nhiều chi nhánh, chọn Hôm nay/Hôm qua, bộ chọn Phạm vi dùng chung (Chi nhánh đang làm / Tất cả / Chọn chi nhánh; gộp cần quyền "Xem báo cáo toàn công ty"). Có lượt khám (mới/tái khám/hoàn tất/huỷ/không đến), tiền thu theo phương thức và thực thu, ghi nhận theo nhóm, phiếu chưa thu, các ca thu ngân kèm chênh lệch kiểm đếm, thu chi tại quầy. **In trực tiếp** từ trình duyệt (từ hai chi nhánh: trang tổng rồi mỗi chi nhánh một trang) và **Xuất Excel** (sheet Tổng hợp + mỗi chi nhánh một sheet, ghi nhật ký kiểm toán). Quyền mới `daily_report.read` (mặc định quản trị phòng khám). Quản lý mẫu in có thêm chứng từ **"Báo cáo"** (A4, dùng chung cho mọi báo cáo in). Quy tắc mới: **mọi báo cáo phải có Excel và In** — đã bổ sung cho cả 8 báo cáo cũ: nút **In** (bản in A4 theo mẫu "Báo cáo", đầu bảng lặp lại mỗi trang) ở Báo cáo dòng tiền, Sổ quỹ, Nhập-Xuất-Tồn, Hao hụt điều chuyển, Tồn kho và hạn dùng, Công nợ nhà cung cấp, Ví tạm ứng, Nhật ký kiểm toán; nút **Xuất Excel** mới ở Ví tạm ứng, Công nợ nhà cung cấp, Tồn kho và hạn dùng (hai sheet) và Nhật ký kiểm toán (tối đa 5.000 dòng, đúng bộ lọc đang xem, ghi nhật ký xuất). Môi trường khác cần `db:deploy` (migration `20261105100000_print_report_document`) + `db:seed`.
### Trang Tổng quan của bác sĩ + công tắc "Hiện doanh thu sinh ra trên Tổng quan bác sĩ" (`docs/DECISIONS.md` #286)

Quyền mới **`dashboard.doctor`** (mặc định bác sĩ): trang chủ của bác sĩ hiện lượt khám CỦA CHÍNH MÌNH hôm nay — Tổng lượt (kèm trung bình lượt/ngày), Đang chờ tôi (người chờ lâu nhất), Đang khám, Đã xong (thời gian khám trung bình), danh sách bệnh nhân đang chờ với nút "Bắt đầu khám", hàng chờ chung của Khoa (+ "Nhận ca"), kết quả cận lâm sàng mới chưa xem, lượt khám theo giờ, hẹn tái khám của tôi, dải nhắc "ca chưa đóng" (có nút đóng ca) và khối "Báo cáo của tôi" mờ "Sắp có". Công tắc mới ở Cấu hình phòng khám → Cấu hình chung: **"Hiện doanh thu sinh ra trên Tổng quan bác sĩ"** (mặc định TẮT) — bật thì bác sĩ thấy thêm ô doanh thu của các lượt khám mình khám hôm nay (tiền sau chiết khấu, gồm phiếu chưa thu); tắt thì máy chủ không gửi số tiền. Các nút của Tổng quan mở Hàng đợi khám (bắt đầu khám/nhận ca vẫn làm ở đó). Môi trường khác cần `db:seed` (quyền mới). Không migration.

## 2026-11-04

### Trang "Hẹn tái khám" của lễ tân + công tắc "Dùng danh sách Hẹn tái khám" (`docs/DECISIONS.md` #285)

Menu con mới **"Hẹn tái khám"** (nhóm "Tiếp nhận và Đặt lịch"): danh sách hẹn tái khám đã ký của chi nhánh đang làm việc, 4 tab Hôm nay / Quá hạn / Sắp tới 7 ngày / Tất cả kèm số, tìm tên-mã BN-SĐT, lọc bác sĩ, xuất Excel; mỗi dòng có Xem hồ sơ, Sao chép SĐT, Đặt lịch hẹn (mở Lịch hẹn điền sẵn) và Ghi lần nhắc (kết quả liên lạc + ghi chú, xem các lần nhắc trước; "Bệnh nhân không tái khám" đưa hẹn khỏi danh sách). Quyền mới `follow_up.read` (lễ tân, quản trị; bác sĩ chỉ hẹn của mình) và `follow_up.remind` (lễ tân, quản trị). Tổng quan lễ tân có liên kết "Xem tất cả" và ô "Quá hạn chưa đến" mở thẳng trang này. Lễ tân không thấy chẩn đoán (chỉ số lượt khám). **Phòng khám không dùng** tắt công tắc "Dùng danh sách Hẹn tái khám" ở Cấu hình phòng khám → Cấu hình chung (mặc định BẬT): ẩn menu, trang và khối ở Tổng quan; bác sĩ vẫn chọn hướng "Hẹn tái khám" ở tab Điều trị. Migration `20261104120000_follow_up_reminder` (môi trường khác cần `db:deploy` + `db:seed`).

### Trang Tổng quan của lễ tân (`docs/DECISIONS.md` #284)

Quyền mới **`dashboard.reception`** (mặc định lễ tân): lịch hẹn hôm nay (đã đến / chưa đến), đang chờ khám, khám mới / tái khám, lịch hẹn sắp tới (nút "Tiếp nhận" và "Đổi bác sĩ" mở thẳng chi tiết lịch), hàng đợi theo bác sĩ, lịch hẹn theo giờ, hẹn tái khám (đến hạn, đã đến, quá hạn chưa đến) và cảnh báo bác sĩ nghỉ phép còn lịch cần đổi. Lễ tân có thanh chuyển giữa bản Lễ tân và Thu ngân. Trang Lịch hẹn nhận liên kết `?date=&appointmentId=&mode=`. Môi trường khác cần `db:seed`. Không migration.

### Trang Tổng quan của thu ngân (`docs/DECISIONS.md` #283)

Tài khoản có quyền mới **`dashboard.cashier`** (mặc định lễ tân) thấy trang chủ thu ngân: chờ thu / đã thu / đã hoàn / thực thu hôm nay, danh sách phiếu chờ thu (bấm để mở phiếu, "Thu tiền" ở phiếu đầu), ca đang mở với nút Chốt ca và tiền mặt dự kiến trong két, tiền thu theo giờ và theo phương thức. Tài khoản có nhiều quyền tổng quan có thanh chuyển giữa các bản. Môi trường khác cần `db:seed`. Không migration.

### Trang Tổng quan của chủ phòng khám (`docs/DECISIONS.md` #282)

Trang chủ của tài khoản có quyền mới **`dashboard.owner`** (mặc định clinic_admin) nay hiện số liệu thật thay cho khung trống: lượt khám, thực thu (thu trừ hoàn, theo ngày thu), chờ thu, bệnh nhân khám lần đầu — mỗi ô có so sánh với kỳ trước và đường 7 ngày; lượt khám theo giờ; thực thu theo nhóm (Khám bệnh / Cận lâm sàng / Thuốc và vật tư / Gói dịch vụ); thực thu 7 ngày; "Cần xử lý" (phiếu chưa thu, ca chưa chốt, lô sắp hết hạn, mặt hàng dưới ngưỡng); dịch vụ dùng nhiều; hàng đợi hiện tại theo bác sĩ. Chọn kỳ Hôm nay / 7 ngày / Tháng này; số chỉ tải khi vào trang, đổi kỳ hoặc bấm "Làm mới" (ghi "Số lúc HH:MM"). Chỉ chi nhánh đang làm việc. Vai trò khác vẫn thấy khung trống cho tới khi có bản riêng. Môi trường khác cần `db:seed` (quyền mới). Không migration.

### Hệ thống báo cáo — Đợt 0: hàm ngày giờ Việt Nam dùng chung + đầu báo cáo Excel (`docs/DECISIONS.md` #279, `docs/product/reporting-plan.md`)

Ghi phạm vi báo cáo vào `CLAUDE.md`, `docs/product/prd.md`, `docs/product/plan.md` (đảo ngược việc xếp "báo cáo doanh thu theo kỳ" vào v2). Thêm `packages/core/src/date/vietnam-period.ts`: mốc đầu/cuối ngày giờ VN, khoảng ngày, kỳ ngày/tuần/tháng/quý/năm, kỳ trước, cùng kỳ tháng trước, liệt kê ngày (dùng lại `addDaysToDateString`/`diffDateStrings` sẵn có, không nhân bản). Thay 7 chỗ viết cứng `+07:00` ở cash-book-report, stock-issue/receipt/transfer/ledger-report, supplier-debt, prescription-submission bằng hàm này (hành vi giữ nguyên, 354 test các module đó vẫn xanh). Thêm `addReportExcelHeader` (`apps/api/src/common/report-excel-header.ts`): đầu chuẩn cho mọi bản Excel báo cáo mới (phòng khám/chi nhánh, tên báo cáo, kỳ, phạm vi, người xuất, giờ xuất). Chưa có thay đổi nhìn thấy trên giao diện.

## 2026-11-03

### Logo và favicon thương hiệu mới; logo chính hiện ở đầu menu; logo trong PDF bệnh án (`docs/DECISIONS.md` #281)

Favicon NEXAMed mới (SVG + ICO + PNG + biểu tượng iOS). Đầu thanh menu hiện **logo chính** của phòng khám trên nền tối (chưa tải thì hiện logo NEXAMed bản nền tối; menu thu gọn hiện biểu tượng N+); màn đăng nhập dùng logo NEXAMed cố định (không đổi theo phòng khám). Logo mẫu in giờ có thể là logo ngang dài (trước bị ép khung vuông 64px). PDF bệnh án và "In bộ hồ sơ" nay in logo mẫu in ở đầu trang, bật/tắt bằng công tắc "Hiện logo" của mẫu in Bệnh án. Sửa lỗi: tải logo xong đầu menu không tự cập nhật; địa chỉ ảnh logo đổi mỗi lần đọc. Trang Thông tin phòng khám xếp lại cột cho màn hẹp (dưới 1280px xếp dọc). `GET /clinic-profile/print-header` có thêm `logoUrl` (mọi vai trò đọc được). Không migration.

### "Khách không làm dịch vụ" ở quầy thu ngân (`docs/DECISIONS.md` #280)

Trên phiếu thu có nút **Khách không làm dịch vụ** (lễ tân + quản trị, quyền hẹp `invoice.cancel_service`): chọn dịch vụ kỹ thuật bác sĩ đã chỉ định mà khách bỏ, chọn lý do (danh mục mới "Lý do không làm dịch vụ", có ô ghi thêm). **Phiếu chưa thu** → gỡ dòng và trừ tiền; **phiếu đã thu** → hoàn đúng phần tiền của dịch vụ đó theo phương thức đã thu (ví trước, phần dư tiền mặt/CK), phiếu vẫn "Đã thu". Dịch vụ đã lấy mẫu/thực hiện thì không bỏ được. Dòng chỉ định không bị xoá mà chuyển "Đã huỷ" kèm lý do + người xác nhận + thời điểm: bác sĩ thấy dòng nhắc ở tab Chỉ định cận lâm sàng và khối "Đã huỷ — khách không làm"; bệnh án in có khối "Đã chỉ định nhưng không thực hiện" (bật/tắt ở Quản lý mẫu in). Dịch vụ nằm trong gói: mặc định không cho bỏ lẻ, có công tắc 3 chế độ ở Cấu hình thanh toán (không cho bỏ lẻ / bỏ lẻ tính lại theo giá lẻ / bỏ lẻ giữ nguyên giá gói). Bác sĩ lưu lại chỉ định không làm dịch vụ đã bỏ sống lại. Có migration `20261103090000_service_decline` + `db:seed` (quyền và 5 lý do mặc định); áp migration bằng `pnpm run db:deploy`.

### Kế hoạch hệ thống báo cáo + mở rộng v1 gồm báo cáo doanh thu (`docs/DECISIONS.md` #279)

Chốt khung báo cáo theo quy mô phòng khám (`docs/product/reporting-plan.md`); mockup Tổng quan (4 vai trò) đã duyệt, chưa code. Chưa có thay đổi hành vi.
