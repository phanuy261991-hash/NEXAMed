# Bàn giao 14/12/2026 — N4 lát 2 (danh mục vắc-xin) XONG, đã push; kế tiếp: gói tiêm / chỉ định tiêm

## Trạng thái

- **Commit `d67ecd09` (đã push 14/12/2026). CI (`build`, `pool-stress`) ĐANG CHẠY lúc chuyển phiên — đầu phiên sau kiểm CI trước (đọc bằng token Git Credential Manager, xem memory `reference_open_pr_via_git_credential`); đỏ thì sửa trước khi làm việc mới.** Trước push đã chạy: full API 2784 đạt, chạy lại platform/tenant-module/vaccine 50 đạt sau khi sửa seeder, web 1089, shared 173, core 1058, `typecheck` + `lint` + `db:check-schema` sạch. Working tree sạch (chỉ có bản bàn giao này nếu chưa commit). Dev server đã tắt; công ty thử dev đã bật gói và đã nạp 16 vắc-xin BYT.
- Gồm: lát 2a (danh mục `vaccine` + lịch mũi `vaccine_dose`), 2b (loại mặt hàng `VACCINE` + `vaccine_product`), 2c (giao diện "Vắc-xin & lịch tiêm", form mặt hàng loại Vắc-xin, lọc "Loại" ở Tồn kho), 2d (nạp sẵn 16 vắc-xin trẻ em theo Thông tư 10/2024/TT-BYT khi bật gói). Chi tiết: #341, CHANGELOG 12–14/12/2026.
- Kiểm Chrome LAN: `scripts/ui-audit/vaccine-catalog-check.cjs`, `vaccine-product-check.cjs` (chạy ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813`, `dev.admin`/`Dev@12345`, gói đã bật; KHÔNG chạy ở công ty mẫu Hòa Hưng).
- Lô / hạn dùng / FEFO của vắc-xin DÙNG LẠI màn kho sẵn có (view "Cảnh báo hạn dùng", tab "Tồn kho theo lô" ở Danh mục thuốc, FEFO khi xuất) — cột FEFO + panel lô của mockup Tồn kho đã BỎ (chủ dự án chốt 14/12/2026).

## CHỈ ĐẠO CHỦ DỰ ÁN (đã ghi #341, nhắc lại vì dễ làm sai)

- **Tiền mũi tiêm KHÔNG đi qua "dịch vụ tính tiền"**: thu tiền theo CHỈ ĐỊNH TIÊM (bác sĩ ký → Thu ngân) → tiêm xong mới trừ kho + chọn lô. Ngược thứ tự thuốc (thuốc: "Phát thuốc" trừ kho ngay + dòng `UNPAID` vào hoá đơn). Đổi thuốc sang kiểu vắc-xin chưa chốt — không đụng.
- Nguồn dòng hoá đơn thứ 5 "dòng chỉ định tiêm" (CHECK `invoice_line` hiện "đúng 1 trong 4 nguồn") + loại phiếu xuất kho "Xuất tiêm chủng" (không thu tiền) — làm CÙNG lát chỉ định tiêm.
- "Khám sàng lọc trước tiêm" = Dịch vụ khám thường ở Tiếp nhận (giá 0 được). Lịch mũi trong gói mặc định CHỈ NGÀY DỰ KIẾN; công tắc "Tự đặt lịch hẹn thật" (loại "Tiêm chủng", mặc định TẮT).
- **Từ 14/12/2026: trước khi code/hỏi, tra code chức năng liên quan để tái dùng**, không viết mới lặp lại, không báo "thiếu" thứ đã có.

## Việc kế tiếp (theo thứ tự)

1. Lát gói tiêm (mẫu theo tuổi → gói riêng → bán; ngày dự kiến tính từ ngày sinh + `minAge`, từ mũi 2 không sớm hơn ngày tiêm thực tế mũi trước + `minInterval`). Đối chiếu mockup artifact `cdea24c2-1b70-4c42-af14-af5c9a5bb879` từng phần tử; trả lời 4 câu chi nhánh (danh mục vắc-xin = CHUNG công ty; gói bán/hoá đơn/kho = theo chi nhánh).
2. Chỉ định tiêm + nguồn dòng hoá đơn thứ 5 + phiếu "Xuất tiêm chủng"; hàng đợi phòng tiêm (menu riêng) → tiêm → theo dõi 30 phút → phiếu xác nhận; hoàn tiền gói.
3. Còn nhỏ: lọc loại "Vắc-xin" ở Kiểm kê (`StockCountFormPage`) chưa có; `QuickAddItemDialog` chủ ý không có Vắc-xin; mẫu Excel nhập thuốc/vật tư không có vắc-xin.
4. Lịch BYT có 2 chỗ mô hình mũi chưa diễn đạt hết (ghi ở ô ghi chú): VNNB mũi 3 "1 năm sau LẦN 1"; mũi 2 VNNB "1 – 2 tuần". Lát gói tiêm cần đọc ô ghi chú hoặc bổ sung mốc "tính từ mũi N".

## Bẫy máy dev

- `pnpm --filter @nexamed/api run db:deploy` (root không có `db:deploy`). Sửa nhiều dòng: `node scripts/patch-file.mjs <edits.json>` (JSON ghi bằng Write); tránh here-doc/sed có `\`, và KHÔNG gõ `cat >` không có đầu vào (treo shell).
- Sau khi sửa `packages/shared`/`core`: build lại (`pnpm --filter @nexamed/shared run build`) để api/web thấy. Sinh OpenAPI: `cd apps/api && pnpm run openapi:generate`, rồi `cd apps/web && pnpm run api:codegen`.
- Chrome LAN: API `pnpm run dev` (cổng 3001) + `VITE_DEV_API_PROXY=http://localhost:3001 pnpm exec vite --host 0.0.0.0 --port 5174 --strictPort`; `PLAYWRIGHT_CORE=C:/Users/Administrator/AppData/Local/Temp/pw-ui/node_modules/playwright-core`. Tắt cả hai trước full test API.
- Lỗi 503 khi lưu bật hộp "Hệ thống gặp sự cố" toàn app — script phải bấm "Đóng" trước thao tác tiếp. React Query tự thử lại: giả lỗi tải phải lặp nhiều lần, không `times: 1`.
- PDF quét (văn bản BYT): máy không có `pdftoppm`; dựng ảnh trang bằng PyMuPDF (`python`, không `-I`) vào scratchpad rồi đọc ảnh.
- Công ty thử cũ `01a0cc3c-…` KHÔNG còn trong DB dev. Không lưu ảnh chụp vào repo.

## Treo cũ

Xác minh giấy phép mã ATC (WHO); dược sĩ duyệt 701 cặp tương tác BYT; đổi cả app sang `DataTable` (#340, chưa chuyển bảng nào).
