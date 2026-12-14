# Bàn giao 14/12/2026 — N4 lát 3a (gói tiêm mẫu) + bước nền hoá đơn XONG, đã push; kế tiếp: bán gói tiêm (lát 3b)

## Trạng thái

- **Đã push 2 commit**: `d9d3f5af` lát 3a (CI xanh) và `4083460a` bước nền hoá đơn (CI **ĐANG CHẠY** lúc chuyển phiên — đầu phiên sau kiểm trước: `python <scratchpad>/ci_check.py <sha đủ 40 ký tự>` hoặc theo memory `reference_open_pr_via_git_credential`; đỏ thì sửa trước).
- Trước push `4083460a`: full API **2800 đạt** (gồm `invoice-branch-integrity.spec.ts` 7 ca chống lệch chi nhánh/bệnh nhân/công ty ở CSDL), lint + `db:check-schema` sạch. Lát 3a: web 1095, core 1058, shared 173, Chrome LAN `vaccine-pack-template-check.cjs` 23/23. Working tree sạch (trừ bản bàn giao này). Dev server đã tắt.
- **Bước nền (ERD v2.15)**: `invoice.branch_id` + `invoice.patient_id` NOT NULL, FK 4 cột `(tenant_id, encounter_id, branch_id, patient_id)` → `encounter` (ON UPDATE CASCADE). Mọi truy vấn chi nhánh của hoá đơn/thanh toán đọc `i.branch_id`; truy vấn thanh toán không còn nối `encounter`. `InvoiceRepository.ownerOfEncounter()` tự điền khi tạo hoá đơn từ lượt khám; spec tạo hoá đơn bằng Prisma dùng `invoiceOwnerOf()` (`apps/api/src/testing/e2e-helpers.ts`).

## CHỈ ĐẠO CHỦ DỰ ÁN (14/12/2026, đã ghi #341 — dễ làm sai)

- **Thanh toán gói + hoá đơn PHẢI kiểm bằng CA THẬT trọn luồng** (bán → Thu ngân → in → hoàn/huỷ/tự huỷ) trên Chrome LAN + API + DB, đối chiếu số tiền ở hoá đơn, sổ quỹ, chốt ca, doanh thu, Tổng quan (memory `feedback_vaccine_pack_payment_real_cases`).
- **Không rò rỉ công ty/chi nhánh**: mỗi bảng/endpoint mới có ca công ty B + chi nhánh khác; tiền của chi nhánh khác bị che.
- Sổ quỹ/Sổ thu chi tách dòng **"Thu tiền gói tiêm" / "Hoàn tiền gói tiêm"** (Excel + in); báo cáo doanh thu nhóm riêng **"Gói tiêm"**, ghi nhận LÚC THU.
- Giữ thứ tự: gói tiêm (H, L, I) TRƯỚC chỉ định tiêm (A) — chủ dự án xác nhận lại 14/12.

## Việc kế tiếp — lát 3b (theo thứ tự)

1. **Bảng gói đã bán** (theo chi nhánh bán, gắn bệnh nhân): gói riêng + mũi trong gói (vắc-xin, mũi, sản phẩm đã chọn, đơn giá chụp lại, ngày dự kiến); trạng thái nháp / chờ thanh toán / đã thanh toán / đã huỷ / hết hạn; số phiếu kiểu `GT-000042` từ sequence; snapshot chiết khấu mẫu + hạ thêm (≤ mức tối đa, ghi nhật ký). Ngày dự kiến: ngày sinh + `minAge`, từ mũi 2 không sớm hơn mũi trước + `minInterval`; người bán chỉnh "từ mũi" (chưa có sổ mũi tiêm).
2. **Hoá đơn loại `VACCINE_PACK`** (`invoice_type` thêm giá trị — migration riêng vì Postgres không dùng giá trị enum mới trong cùng transaction), `encounter_id` NULL CHỈ cho loại này (CHECK), nguồn dòng hoá đơn mới cho gói (sửa `invoice_line_source_exactly_one_check`). **Các truy vấn theo NGÀY** đang lấy `encounter.checked_in_at` (`InvoiceRepository.listForDay`, doanh thu ghi nhận/chưa thu, daily, dashboard, quality, pharmacy) → `LEFT JOIN encounter` + mốc ngày riêng cho hoá đơn gói. `InvoiceService` đang đọc `invoice.encounter.patient.id` (refund, revert, cancel) → đổi sang `invoice.patientId`; `cashier-shift.service.ts` hiển thị `p.invoice.encounter.*` → xử lý NULL.
3. **Gộp hồ sơ** (`patient-merge.service.ts`): chuyển cả hoá đơn không lượt khám + gói đã mua (hiện chỉ chuyển `encounter`, CASCADE kéo hoá đơn có lượt khám).
4. Quyền mới **"Bán gói tiêm"** (nhãn + ma trận + seed + sweep vai trò). Menu nhóm "Tiêm chủng" › "Bán gói tiêm" (chỉ khi bật gói `vaccination`).
5. Màn H (3 tab: Tư vấn gói mới / Gói chờ thanh toán / Gói đã bán hôm nay; người mua đã có hồ sơ hoặc khách mới tạo hồ sơ lúc chốt; chọn gói mẫu → bỏ/thêm mũi, đổi sản phẩm, dòng khác mẫu tô vàng; cảnh báo trùng vắc-xin với gói còn mũi; Huỷ phiên / Lưu nháp / In danh sách đã chốt / Chốt gói & chuyển Thu ngân). In L. Tab hồ sơ bệnh nhân "Tiêm chủng › Gói tiêm đã mua" (I: tiến độ, hạn dùng, Đổi ngày/Đổi sản phẩm có lý do — đổi sản phẩm chênh lên thu thêm, chênh xuống giữ giá).
6. Khối "Tiêm chủng" ở Cấu hình phòng khám (số ngày tự huỷ gói chờ thanh toán, mặc định 7; công tắc "Tự đặt lịch hẹn thật", mặc định TẮT) + job tự huỷ (khuôn `appointment/no-show.job.ts`).

Mockup: canvas `cdea24c2-1b70-4c42-af14-af5c9a5bb879` — đọc bằng `list_files` + `read_file` (`project/PackSell.dc.html` = H, `Quote.dc.html` = L, `Mine.dc.html` = I). Ghi chú "Ghi chú mockup" trong artboard KHÔNG chép vào sản phẩm.

## Bẫy máy dev

- `pnpm --filter @nexamed/api run db:deploy` (root không có). Sau khi sửa `schema.prisma`: `cd apps/api && pnpm exec prisma generate`.
- Commit message có dấu `"`: PowerShell 5.1 làm hỏng `git commit -m` → ghi file rồi `git commit -F <file>`.
- Sửa hàng loạt bằng `[IO.File]::ReadAllText/WriteAllText` + UTF8 không BOM; `Add-Content` ghi LF lẫn CRLF — chuẩn hoá lại.
- Chrome LAN: API `pnpm run dev` (3001) + `VITE_DEV_API_PROXY=http://localhost:3001 pnpm exec vite --host 0.0.0.0 --port 5174`, mở bằng `http://192.168.3.19:5174` (IP `192.168.56.1` là card ảo). Tắt cả hai trước full test API (~20 phút; vitest chỉ in tổng kết lúc xong).
- Spec HTTP mới cần `seedPermissionCatalog` + `seedDefaultRolesForTenant` trước `getDefaultBranchId` (chi nhánh/khoa mặc định dựng ở đó).
- Công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`/`Dev@12345`): vắc-xin CHƯA có giá bán — muốn kiểm nhánh có giá trên Chrome thì đặt giá cho mặt hàng vắc-xin ở công ty thử trước.

## Treo cũ

Xác minh giấy phép mã ATC (WHO); dược sĩ duyệt 701 cặp tương tác BYT; đổi cả app sang `DataTable` (#340); lọc "Vắc-xin" ở Kiểm kê; lịch BYT VNNB mũi 2/3 còn ghi ở ô ghi chú.
