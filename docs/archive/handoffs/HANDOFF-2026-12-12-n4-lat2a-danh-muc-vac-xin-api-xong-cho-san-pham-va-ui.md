# Bàn giao 12/12/2026 — N4 lát 2a (danh mục vắc-xin + lịch mũi): DB/API xong, CHƯA commit

## Trạng thái

- Lát 1 (lớp gói chức năng) đã commit + push (`07568518`, `7185260e`). Bản bàn giao lát 1 đã chuyển sang `docs/archive/handoffs/`.
- **Lát 2a + 2b nằm ở working tree, CHƯA commit** (2b: xem mục "Việc kế tiếp" 1). (chủ dự án chưa bảo commit). Gồm: migration `20261212140000_vaccine_catalog` (đã áp vào DB dev), model Prisma `Vaccine`/`VaccineDose`, `packages/shared/src/vaccine.ts` (+spec), lỗi `VACCINE_DUPLICATE_NAME`, quyền `vaccine_catalog.read/manage`, module `apps/api/src/modules/vaccine/`, OpenAPI + `openapi-schema.d.ts` sinh lại, nhãn audit/quyền, dọn fixture tenant.
- Đã chạy: shared vaccine 11/11, `vaccine-http.spec` 13/13, ma trận quyền + nhãn audit 10/10, core 1055/1055, web `features/role` 10/10, `db:check-schema` sạch, **`pnpm typecheck` + `pnpm lint` toàn cục sạch** (sau cả bước sinh OpenAPI).
- **CHƯA chạy**: full test API (~20 phút, tắt dev server trước) — chỉ chạy một lượt ngay trước push. Chưa có UI nào cho vắc-xin.

## CHỈ ĐẠO CHỦ DỰ ÁN 12/12/2026 (đã ghi #341, nhắc lại vì dễ làm sai)

**Tiền mũi tiêm KHÔNG đi qua "dịch vụ tính tiền"** (phương án "Dịch vụ khám + cờ tiêm chủng" đã bị BỎ):
- Thu tiền **theo chỉ định tiêm** (bác ký chỉ định → khách ra Thu ngân đóng) → **tiêm xong mới trừ kho + chọn lô**. Ngược thứ tự thuốc (thuốc: bấm "Phát thuốc" trừ kho ngay + đẩy dòng `UNPAID` vào hoá đơn, thu tiền sau).
- Thêm **nguồn dòng hoá đơn thứ 5 "dòng chỉ định tiêm"** (CHECK `invoice_line` hiện "đúng 1 trong 4 nguồn") — làm CÙNG lát chỉ định tiêm, KHÔNG làm ở lát danh mục.
- Phiếu xuất kho lúc tiêm là loại mới **"Xuất tiêm chủng"** (không thu tiền; khuôn `SERVICE_CONSUMPTION`/`INTERNAL_ALLOCATION`).
- "Khám sàng lọc trước tiêm" là Dịch vụ khám bình thường ở Tiếp nhận (được để giá 0 đồng). Gói tiêm trả trước đi cùng mô hình.
- Cột "Dịch vụ tính tiền" ở màn Danh mục vắc-xin của mockup (artifact `cdea24c2-1b70-4c42-af14-af5c9a5bb879`, `Catalog.dc.html`) **BỎ khi code**; mockup từng vẽ phiếu xuất kho "chỉ trừ kho" + bù tiền bằng một dịch vụ — hướng đó đã bỏ. Báo chủ dự án là chỗ lệch mockup khi báo xong.
- Doanh thu tính từ `dueAmount`, không `invoice.total_amount`; mọi báo cáo xuất Excel VÀ in.

## Việc kế tiếp (theo thứ tự)

1. **Lát 2a + 2b: máy chủ XONG, tài liệu XONG** (ERD-3 v2.12/v2.13, data-model, CHANGELOG, DECISIONS #341, CURRENT). Lát 2b làm 12/12/2026 (chủ dự án chốt: loại "Vắc-xin" là loại thứ 3 của `drug`, bảng giá xếp chung nhóm Thuốc): `drug_item_type` + `VACCINE` (migration `20261212150000`), bảng `vaccine_product` (`20261212151000`), `POST/DELETE /vaccines/:id/products`, `GET /vaccines` kèm `products`; vắc-xin bị loại khỏi `sellableOnly` (kê đơn/bán/phát), tạo mới bắt buộc theo lô + số đăng ký, không đổi loại; mã mặt hàng dùng dãy `DRUG` (KHÔNG làm tiền tố VX). Test `vaccine-product-http` 13 ca, drug/pricing/báo cáo 222 ca + web 212 ca đạt, typecheck + lint + db:check-schema sạch. Nhãn "Thuốc/Vật tư" nhị phân ở báo cáo/xuất Excel đã đổi sang bảng nhãn có "Vắc-xin" (web: `ITEM_TYPE_SHORT_LABEL` ở `features/drug/drug-item-type.tsx`; web KHÔNG import giá trị từ `@nexamed/shared`).
2. **Lát 2c — ĐÃ LÀM (12/12/2026, chưa commit)**: form mặt hàng loại Vắc-xin, màn "Vắc-xin & lịch tiêm", lọc loại ở Tồn kho; kiểm Chrome LAN đạt (`scripts/ui-audit/vaccine-catalog-check.cjs`, `vaccine-product-check.cjs`; công ty thử `01a269a1-afaa-725a-af13-567938a5b813`, gói đã bật). Còn thiếu: lọc loại ở Kiểm kê (`StockCountFormPage`) và `QuickAddItemDialog` (chủ ý: vắc-xin thêm ở Danh mục Thuốc & Vật tư). Cột FEFO/HSD + panel lô của mockup Tồn kho: BỎ (đã có "Cảnh báo hạn dùng", tab lô ở Danh mục thuốc, FEFO khi xuất — vắc-xin dùng lại). Bảng Excel nhập thuốc/vật tư vẫn chỉ 2 loại (vắc-xin không có trong mẫu nhập, và đã loại khỏi bản xuất).
3. **(ĐÃ XONG ở mục 2; giữ để đối chiếu mockup)** màn "Vắc-xin & lịch tiêm" trong "Danh mục Chuyên môn" (`CatalogClinicalPage.tsx`; quyền `vaccine_catalog.read` ở `admin-permissions.ts`; gate bằng `ModulePackGate` — **kiểm Chrome LAN lần đầu cho `ModulePackGate`**), tab "Vắc-xin" ở Kho. Lỗi → màn thông báo tiếng Việt cụ thể, giữ dữ liệu nhập. Đối chiếu từng phần tử mockup `Catalog.dc.html`/`Stock.dc.html`/`Dialog.dc.html`. Seed/sweep quyền mới (`db:seed`).
4. **Nạp lịch tiêm BYT — ĐÃ LÀM (14/12/2026, lát 2d)**: nguồn Thông tư 10/2024/TT-BYT (bản ký số vanban.chinhphu.vn, PDF quét — đọc bằng PyMuPDF dựng ảnh trang ở scratchpad, máy dev KHÔNG có `pdftoppm`); dữ liệu `packages/core/src/vaccine/byt-schedule.ts`, người nạp `seed-byt-vaccines.ts`. Bác sĩ vẫn cần đối chiếu. Uốn ván phụ nữ có thai và vắc-xin dịch vụ: nhập tay.
5. Các lát sau: gói tiêm, chỉ định tiêm + nguồn dòng hoá đơn thứ 5 + loại phiếu "Xuất tiêm chủng", hàng đợi/phòng+bàn/theo dõi + phiếu xác nhận, hoàn tiền, 4 câu chi nhánh (vắc-xin catalog = dữ liệu CHUNG công ty; kho/lô/phiếu theo chi nhánh).
6. Trước push: `pnpm typecheck` + `pnpm lint` + `pnpm db:check-schema` + MỘT lượt full test API; hỏi chủ dự án có commit không.

## Bẫy máy dev

- `pnpm db:deploy` ở root KHÔNG có → dùng `pnpm --filter @nexamed/api run db:deploy`. Lệnh `pnpm --filter … exec` in "No projects matched" nhưng vẫn chạy đúng.
- Sửa file nhiều dòng: dùng `node scripts/patch-file.mjs <edits.json>` (JSON ghi bằng Write) hoặc Edit/Write, tránh here-doc/sed có `\`.
- Vite do mình bật có thể còn sống sau `TaskStop` — kiểm PID trước khi `Stop-Process`; trước full test API tắt dev server.
- Script Chrome kiểm `role=alert` phải dùng `[role=alert]:not([hidden])` (`index.html` có khối `boot-fallback` ẩn).
- Không thêm `export * from './vaccine'` vào shared `index.ts` trước khi file tồn tại (làm vỡ build).
- Không lưu ảnh chụp kiểm tra vào repo; công ty mẫu Hòa Hưng `01a262f6-34b8-7c05-bf6b-abd42fa13055` (`giamdoc` / `HoaHung@2026`) — không tạo dữ liệu KIEM*.

## Treo cũ

Xác minh giấy phép mã ATC (WHO) trước khi giao khách; dược sĩ duyệt 701 cặp tương tác BYT; đổi cả app sang `DataTable` (#340, chưa chuyển bảng nào); "Cấu hình gói" ở trình cài đặt đã chốt nằm thành khối ở bước "Bản đang chạy".
