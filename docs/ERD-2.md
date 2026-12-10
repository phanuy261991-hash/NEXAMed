# ERD: NEXAMed v1 — phần 2 (nhóm bảng nghiệp vụ mở rộng)

> Phần TIẾP của `docs/ERD.md` (cùng một ERD, tách để mỗi file đủ nhỏ). Chứa các nhóm bảng 3.6 → 3.10 (Thu ngân, Kho Thuốc & Vật tư GĐ1/2/4, Công nợ nhà cung cấp) và là nơi GHI các nhóm bảng MỚI từ nay (mục 3.11 trở đi). Sơ đồ tổng thể, nhóm bảng nền (3.1–3.5), ràng buộc DB, index, thứ tự tạo bảng nằm ở `docs/ERD.md`. **Chỉ mở file này khi làm việc với các nhóm bảng ở đây.**

---

### 3.6 Thu ngân (Sprint 5/6, BIL-01→04)

**Đã hiện thực (v1.31, `docs/DECISIONS.md` #084)** — module `billing`, phạm vi "mức 1" đã chốt ở #072: 1 phiếu thu/lượt khám, in phiếu, đánh dấu đã thu/chưa thu + phương thức, tổng kết cuối ngày. KHÔNG có bảng giá đa đối tượng/công nợ/trả góp/BHYT/báo cáo doanh thu.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `invoice` | Phiếu thu | Đúng 1/lượt khám (C21). Tự động tạo trong CÙNG transaction check-in/tiếp nhận trực tiếp, ngay sau khi có `encounter_service_item` — chỉ tạo nếu tổng (dòng có giá) `> 0` (không có gì để thu thì không tạo). `status` (4 giá trị từ v1.33, xem dưới), `total_amount` snapshot lúc tạo (GROSS, trước chiết khấu — xem `discount_type`/`discount_value`/`discount_reason`, v1.46). `pending_payment_method`/`pending_cash_received_amount` — "Lưu tạm" (F8), KHÔNG phải trạng thái nghiệp vụ, xoá sạch khi đánh dấu Đã thu. KHÔNG dùng `SignableEntity`/trigger C8 — khoá sửa chỉ ở tầng service |
| `invoice_line` | Dòng dịch vụ đã tính tiền | Snapshot 1-1 từ `encounter_service_item` có giá (`docs/DECISIONS.md` #080 — SUM nhiều dòng, bỏ qua dòng chưa cấu hình giá). `source_service_item_id` biết nguồn gốc dòng. `discount_type`/`discount_value` (v1.46) — chiết khấu "Từng dịch vụ", xem dưới |
| `payment` | Lịch sử thu/hoàn tiền | v1 tối đa 1 dòng HIỆU LỰC mỗi CHIỀU (`type`)/invoice — tách bảng riêng để không đổi schema nếu v2 cần nhiều đợt thanh toán. "Đánh dấu chưa thu" (bấm nhầm) = soft-delete dòng `PAYMENT` (`deleted_reason` bắt buộc) + `invoice.status` quay lại `UNPAID`. **"Hoàn tiền" (v1.33, #085) là dòng MỚI, SỐNG, `type='REFUND'`** — đối ứng dòng `PAYMENT` gốc (KHÔNG soft-delete gì), giữ đủ vết 2 chiều | — **v1.61 (#203)**: `refund_id` (nullable, composite FK → `invoice_refund`) gom các dòng `REFUND` của cùng 1 lần hoàn MỘT PHẦN; hoá đơn có thể có NHIỀU dòng `REFUND` (mỗi lần hoàn × mỗi phương thức). "Đã hoàn" của hoá đơn LUÔN = SUM dòng `REFUND` còn hiệu lực, KHÔNG có cột dẫn xuất trên `invoice`
| `invoice_refund` | Một LẦN hoàn tiền MỘT PHẦN theo dòng thuốc (v1.61, #203) | `refund_no` (mã `PHT…` qua `BusinessCodeService`, loại mã mới `INVOICE_REFUND`), `reason` bắt buộc, `refunded_at`, `total_amount` CHECK `>0`. Hoá đơn còn `PAID` sau mỗi lần hoàn một phần; đủ toàn bộ → `REFUNDED`. Chốt chặn chống 2 người hoàn cùng lúc là `invoice.version` (không có CHECK ở DB cho "tổng hoàn ≤ tổng thu") |
| `invoice_refund_line` | Dòng thuốc của một lần hoàn (v1.61, #203) | `invoice_line_id`, `quantity` CHECK `>0`, `amount` (bigint đồng, tính theo số lượng CỘNG DỒN nên hoàn hết đúng bằng phần tiền thật của dòng), `restocked` + `stock_receipt_id` (CHECK `restocked ⇔ có phiếu`) — phiếu nhập `RETURN_FROM_USE` POSTED tự sinh, đúng lô/giá vốn cũ, gắn `source_issue_id` |

**`payment.method`/`invoice.pending_payment_method` (v1.32, `docs/DECISIONS.md` #084)** — TEXT, mã tham chiếu `reference_catalog` category `PAYMENT_METHOD` mới (KHÔNG FK cứng, đúng khuôn `exam_type_code`/`price_type_code`/`unit_code`), không còn Postgres enum `payment_method` cố định như thiết kế ban đầu — `clinic_admin` quản lý (thêm/sửa/ẩn) hình thức thanh toán qua "Danh mục dùng chung". Seed sẵn 2 mã mặc định `CASH`/`BANK_TRANSFER` (migration `20260827121000_seed_payment_method_catalog`).

`encounter` thêm `allows_deferred_payment` (boolean, mặc định `false`) — ý nghĩa thật checkbox "Thanh toán sau" đã ghi nhận ở #080: gate "Bắt đầu khám"/"Nhận ca" khi còn phiếu thu `UNPAID` (chỉ có hiệu lực khi `tenant_setting.deferred_payment_enabled=true`, cấu hình cấp phòng khám tại `/admin/system-config` → pill "Cấu hình thanh toán").

**Huỷ lượt khám + hoàn tiền (v1.33, `docs/DECISIONS.md` #085)** — 3 tình huống vận hành thật: khách bỏ về chưa đóng tiền, khách đã đóng tiền rồi huỷ (cần hoàn), khách rút khỏi hàng đợi khi bác sĩ đã nhận ca.

- `invoice_status` (enum) mở 2 → 4 giá trị: `UNPAID ──thu tiền──> PAID ──hoàn tiền──> REFUNDED`, và `UNPAID ──huỷ lượt khám──> CANCELLED`. Huỷ lượt khám khi phiếu đã `PAID` **GIỮ NGUYÊN `PAID`** (không tự nhảy `REFUNDED`) — hoàn tiền là thao tác riêng, quyền riêng, để lễ tân (không có quyền hoàn tiền) vẫn huỷ được ca ngay khi admin vắng mặt. Cặp (`PAID`, lượt khám đã huỷ) là nguồn suy ra cảnh báo "Cần hoàn tiền" (`needsRefund`, không lưu cột riêng).
- `payment` thêm `type` (enum `payment_type`: `PAYMENT`/`REFUND`, mặc định `PAYMENT`) và `reason` (text, bắt buộc ở tầng service khi `type=REFUND`, dùng in phiếu chi).
- Ba khái niệm dễ nhầm, tách bạch: "Đánh dấu chưa thu" (sửa thao tác BẤM NHẦM, xoá vết đã thu) ≠ "Huỷ lượt khám" (khách bỏ về, đóng `invoice` nếu chưa thu) ≠ "Hoàn tiền" (tiền đã vào két, nay trả ra thật, ghi thêm chứ không xoá).
- "Hoàn tiền" (#085) chỉ hoàn **TOÀN PHẦN** (không nhận số tiền từ client, luôn đúng bằng số đã thu). **Hoàn MỘT PHẦN theo dòng thuốc (v1.61, #203)** là đường riêng — xem `invoice_refund`/`invoice_refund_line` bên dưới; hoàn toàn phần sau khi đã hoàn một phần chỉ hoàn PHẦN CÒN LẠI theo từng phương thức.

**Chiết khấu (v1.46, `docs/DECISIONS.md` #137)** — thu ngân áp chiết khấu %/tiền ngay ở "Chi tiết thanh toán", 2 cách LOẠI TRỪ LẪN NHAU (1 phiếu chỉ dùng một cách):
- "Toàn hoá đơn": `invoice.discount_type`/`discount_value` (nullable, enum `invoice_discount_type` — `PERCENT`/`AMOUNT`).
- "Từng dịch vụ": `invoice_line.discount_type`/`discount_value` (cùng enum) — cho phép chiết khấu một phần dịch vụ trong đơn, dòng không muốn chiết khấu để `NULL`.
- `invoice.discount_reason` (text, nullable) — lý do BẮT BUỘC ở tầng service mỗi lần áp/sửa/xoá, dùng CHUNG cho cả 2 cách (không tách theo dòng).
- **KHÔNG lưu số tiền chiết khấu đã tính** (`discount_amount`/`due_amount`) — tính bằng hàm thuần `computeInvoiceDiscount()` (`@nexamed/core`) mỗi lần đọc từ `total_amount`/`line_total` + 2 cột trên, đúng tinh thần "không lưu derived field" (như `needsRefund`). `dueAmount = totalAmount - discountAmount` là số tiền THẬT phải thu/đã thu/đã hoàn — dùng ở MỌI nơi tính tiền thật (`markPaid`, trừ ví, tổng kết cuối ngày, danh sách Thu ngân), `total_amount` giữ nguyên nghĩa gross cũ.
- Chỉ sửa được khi `invoice.status='UNPAID'` — đã "Thu tiền" phải "Đánh dấu chưa thu" trước, không hỗ trợ tính lại chênh lệch trên phiếu đã `PAID` (ngoài phạm vi "Thu ngân cơ bản" v1). Migration `20260909110000_invoice_discount` — chỉ 5 cột nullable, không backfill, không đổi hành vi phiếu cũ.
- Quyền mới `invoice.refund` — TÁCH khỏi `invoice.update`, mặc định **CHỈ `clinic_admin`** (lễ tân không có).

**"Chốt ca" (đối soát tiền mặt/két, ngoài kế hoạch BIL-05, `docs/DECISIONS.md` #112, 03/09/2026)** — v1 chỉ **1 két dùng chung toàn tenant**, chỉ 1 ca `OPEN` tại một thời điểm.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `cashier_shift` | 1 phiên làm việc của két tiền mặt (mở/đóng/đối soát) | **v1.74**: `branch_id` NOT NULL (composite FK); "ca mở" tính theo (thu ngân, chi nhánh) — mỗi thu ngân tối đa 1 ca mở ở mỗi chi nhánh (Q6); vốn ca trước lấy từ ca đã chốt gần nhất CỦA CHI NHÁNH. Mô tả cũ: partial unique `(tenant_id) WHERE status='OPEN'` (C2-style, chặn quá 1 ca mở cùng lúc — đường mở rộng nhiều két/chi nhánh sau này chỉ cần đổi thành `UNIQUE(tenant_id, branch_id) WHERE status='OPEN'`). `shift_label` ("Ca sáng"/"Ca chiều"/"Ca tối") là SNAPSHOT tính lúc mở ca (`deriveShiftLabel`), KHÔNG phải FK tới `work_shift` (danh mục ca làm việc nhân viên #101 — khác bản chất hoàn toàn dù tên gần giống). `opening_float_expected` kế thừa từ `keep_for_next_amount` của ca `CLOSED`/`APPROVED` gần nhất (bất kỳ ai, toàn tenant). `status`: `OPEN → CLOSED → APPROVED`. `cash_in_amount`/`cash_out_amount`/`non_cash_breakdown_json`/`expected_cash_amount` snapshot lúc chốt (tính từ `payment` trong khoảng `[opened_at, closed_at)`, lọc theo THỜI GIAN không theo `created_by`). `edited_by`/`edited_at` có giá trị ⇒ badge "Đã chỉnh sửa" |

`reference_catalog` thêm cột `counts_as_cash` (boolean, mặc định `false`) — CHỈ có ý nghĩa với category `PAYMENT_METHOD`, tách khỏi so khớp cứng `code='CASH'` (cùng lý do `deactivates_account`/#063). Backfill `true` cho dòng `CASH` có sẵn.

`tenant_setting` thêm `cashier_shift_blind_close_enabled` (boolean, mặc định `true`) — "Chế độ Mù" ẩn số tiền mặt dự kiến ở bước 1 wizard Chốt ca tới khi đã đếm xong, đọc/ghi qua `GET/PATCH /clinic-settings` có sẵn.

`tenant_setting` thêm `cashier_shift_required_enabled` (boolean, mặc định `true`, `docs/DECISIONS.md` #116, 04/09/2026) — tắt thì bỏ hẳn gate "Thu tiền đòi ca đang mở" (`InvoiceDetailPage.handlePay()`). **Không còn quyết định banner/nút "Mở ca"/"Chốt ca" ở `/billing` có hiện hay không** — đảo hướng ở #117 (04/09/2026), tách khỏi mối quan tâm hiện/ẩn UI vì gây xung đột với "Đa thu ngân" (bật đa thu ngân + tắt công tắc này thì trước đó không ai bấm được nút mở ca nào cả). Chiếu tối thiểu `GET /clinic-settings/cashier-shift-required-enabled`.

`tenant_setting` thêm `cashier_shift_multi_cashier_enabled` (boolean, mặc định `false`, `docs/DECISIONS.md` #117, 04/09/2026) — "Đa thu ngân": mỗi thu ngân mở ca RIÊNG, chạy song song. TẮT (mặc định): hành vi y hệt trước #117 — 1 két dùng chung toàn tenant, tổng kết ca tính theo khoảng thời gian. BẬT: partial unique index ở bảng `cashier_shift` áp dụng THEO TỪNG `cashier_id` thay vì toàn `tenant_id` (an toàn đua tranh khi mở ca chuyển sang khoá tay `pg_advisory_xact_lock` ở tầng ứng dụng, lần đầu dùng kỹ thuật này trong dự án); `payment` thêm cột `cashier_shift_id` (nullable, gắn lúc thu/hoàn tiền qua port `CASHIER_SHIFT_READER_PORT`, `billing` ⇄ `cashier-shift` phụ thuộc 2 chiều thật, dùng `forwardRef()` ở cả 2 `@Module()`); tổng kết ca đổi sang lọc theo `cashier_shift_id` (FK) thay vì khoảng thời gian, "vốn đầu ca" kế thừa từ ca CLOSED gần nhất CỦA CHÍNH người mở ca (không phải toàn tenant nữa).

3 permission mới `cashier_shift.create/read/manage` — `create`/`read` (`personal`, receptionist + clinic_admin tự thao tác két của ca mình), `read=global`/`manage=global` (chỉ `clinic_admin`, màn "Danh sách phiếu chốt ca" + duyệt/xử lý chênh lệch/mở khoá sửa).

**"Thu chi tại quầy" — Sổ quỹ & Thu chi Giai đoạn 1 (v1.44, `docs/DECISIONS.md` #121/#122, 05/09/2026)** — mở rộng phạm vi v1 tiếp theo (xem `CLAUDE.md`), giải quyết lỗ hổng: chỉ ghi nhận được tiền đi qua lượt khám (`invoice`), không có chỗ ghi thu/chi khác (tiền điện, tiền nước...).

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `cash_account` | Quỹ (tiền mặt/ngân hàng) theo tenant | `type` enum `cash_account_type` khai sẵn 3 giá trị `CASH`/`BANK`/`DRAWER` ngay từ GĐ1 (`DRAWER` — két riêng thu ngân — chưa dùng, chỉ để GĐ2 bật "Thủ quỹ riêng" không phải `ALTER TYPE`). `opening_balance`/`opening_balance_at` (số dư đầu kỳ), `branch_id` (NOT NULL từ v1.74, composite FK — MỌI quỹ kể cả ngân hàng thuộc đúng một chi nhánh, Q1 #233), `is_default` (đúng 1 quỹ mặc định mỗi `type` **mỗi chi nhánh**, partial unique). Mã tự sinh ngắn tuần tự tiền tố `QU` (`code_sequence`, tenant-scoped, đúng khuôn `work_shift` prefix `CA`). Seed 1 quỹ `CASH` "Quỹ tiền mặt" `is_default=true` lúc tạo tenant |
| `cash_voucher` | Phiếu thu/Phiếu chi ngoài dịch vụ khám | MỘT bảng cho cả 2 chiều, phân biệt bằng `direction` (dùng lại enum `reference_catalog_direction` đã có từ danh mục "Loại thu chi" — cùng khái niệm Thu/Chi, một nguồn sự thật). `income_expense_type_code` (mã `INCOME_EXPENSE_TYPE`, không FK cứng — đúng khuôn `payment.method`), `cash_account_id` (composite FK), `payment_method_code` (mã `PAYMENT_METHOD` — `counts_as_cash` của nó quyết định phiếu có vào tiền mặt của ca hay không, giống hệt `payment`). `amount` CHECK `>0`, chiều tiền nằm ở `direction` (không dùng số âm). `status` enum `cash_voucher_status` (`POSTED`/`PENDING_APPROVAL`/`REJECTED`) — huỷ phiếu = soft-delete, KHÔNG thêm giá trị `VOIDED`. `cashier_shift_id` (composite FK, nullable, gắn ca lúc lập phiếu). `voucher_no` qua `BusinessCodeService`, 2 loại mã mới `CASH_RECEIPT` (`PTQ`)/`CASH_PAYMENT` (`PCQ`) |

`payment` thêm cột `cash_account_id` (nullable, composite FK) — `InvoiceService` set khi thu/hoàn tiền (tra quỹ `is_default` theo `counts_as_cash` của method; `null` cho method không phải tiền mặt). Đây là điểm mấu chốt để GĐ2 không phải backfill: mọi dòng tiền từ GĐ1 trở đi đều biết mình nằm ở quỹ nào.

`cashier_shift` thêm 2 cột `other_cash_in_amount`/`other_cash_out_amount` (nullable, snapshot lúc chốt ca — tách bạch "thu khám" với "thu/chi khác" lúc in phiếu). `computeCashierShiftTotals()` (`packages/core`) gộp thêm nguồn `cash_voucher` (field `source` mới, thuần additive — không đổi công thức `expectedCashAmount` cũ). Chỉ phiếu `status='POSTED'` được tính vào tổng kết ca.

`tenant_setting` thêm `cash_voucher_approval_enabled` (boolean, mặc định `false`) — bật thì phiếu CHI mới tạo ở `PENDING_APPROVAL` (phiếu THU luôn `POSTED` ngay).

6 permission mới: `cash_account.read`/`.manage`, `cash_voucher.create`/`.read`/`.update` (`personal` cho receptionist — chỉ phiếu tự lập, ca chưa chốt)/`.approve` (chỉ `clinic_admin`).

Xem mục 3.5 — danh mục "Loại thu chi" (`INCOME_EXPENSE_TYPE`) đã tạo sẵn từ #121 đúng cho mục đích này.

**"Sổ quỹ & Thu chi" Giai đoạn 2 — Sổ quỹ + Báo cáo dòng tiền + Chuyển quỹ + Thủ quỹ riêng (v1.45, `docs/DECISIONS.md` #124, 07/09/2026)** — chốt qua `EnterPlanMode` (`jiggly-meandering-leaf.md`).

`cash_voucher` thêm 3 cột: `counter_account_id` (UUID, nullable, composite FK → `cash_account`) — có giá trị = phiếu **Chuyển quỹ** (di chuyển tiền giữa 2 quỹ NỘI BỘ, không phải Thu/Chi thật; `cash_account_id` là quỹ NGUỒN bị trừ, `counter_account_id` là quỹ ĐÍCH được cộng, server luôn ép `direction='EXPENSE'`, KHÔNG qua duyệt dù bật `cashVoucherApprovalEnabled`). `income_expense_type_code` đổi NOT NULL → NULLABLE (chỉ bắt buộc cho phiếu Thu/Chi thường) — C25 (mục 4) ép đúng 1 trong 2 hình dạng. `is_auto_generated` (boolean, mặc định `false`) — phiếu Chuyển quỹ tự sinh lúc Chốt ca (Thủ quỹ riêng) khác phiếu lập tay.

`cash_account` thêm `owner_user_id` (UUID, nullable, composite FK → `user_account`) — CHỈ có ý nghĩa với `type='DRAWER'`: chủ sở hữu két riêng, tự cấp (find-or-create) lúc mở ca khi bật "Thủ quỹ riêng".

`cashier_shift` thêm `drawer_account_id` (UUID, nullable, composite FK → `cash_account`) — SNAPSHOT quỹ `DRAWER` gắn với CHÍNH ca này lúc mở (chỉ có giá trị khi Thủ quỹ riêng đang bật). Lúc Chốt ca, nếu ca có két riêng: tự sinh 1 `cash_voucher` Chuyển quỹ (`isAutoGenerated=true`, `cashAccountId=két riêng`, `counterAccountId=quỹ CASH mặc định`, `amount=submittedAmount`) — CỐ Ý gắn `cashier_shift_id=NULL` (không gắn vào chính ca đang chốt), tránh "Tính toán lại" tự nạp lại phiếu này và cộng dồn `cashOutAmount` mỗi lần tính lại (tự tham chiếu — bug thật phát hiện + sửa lúc viết test, xem `docs/DECISIONS.md` #124).

`tenant_setting` thêm `cashier_drawer_separate_enabled` (boolean, mặc định `false`) — BẮT BUỘC bật cùng `cashier_shift_multi_cashier_enabled` (validate ở Service, lỗi `CASHIER_DRAWER_SEPARATE_REQUIRES_MULTI_CASHIER` nếu bật sai thứ tự — mô hình 1 két dùng chung/1 ca duy nhất không có khái niệm "két CỦA TỪNG người" để tách).

Permission mới `cash_voucher.report` (Sổ quỹ tổng hợp + Báo cáo dòng tiền) — CHỈ `clinic_admin=global`, tách khỏi `cash_voucher.read` (receptionist cũng có — dùng cho "Phiếu thu/chi" + "Sổ quỹ" tra cứu vận hành hằng ngày).

"Chuyển quỹ" LẬP TAY chỉ cho ai có `cash_account.manage` (KHÔNG phải `cash_voucher.create` — chặn cứng ở Service, tránh mở lỗ hổng để lễ tân tự ý điều chuyển tiền giữa 2 quỹ bất kỳ kể cả rút khỏi két riêng của người khác). Phiếu tự sinh lúc Chốt ca KHÔNG qua kiểm tra quyền này (gọi thẳng repository, không qua Service).

**Báo cáo dòng tiền** — `totalIncome`/`totalExpense` TOÀN PHÒNG KHÁM loại trừ mọi phiếu Chuyển quỹ (không phải doanh thu/chi phí thật — **KHÔNG** phải "báo cáo doanh thu theo kỳ" bị loại khỏi phạm vi v1, xem `CLAUDE.md`); nhóm theo quỹ (`byAccount`) thì CÓ tính cả 2 chiều Chuyển quỹ (đứng từ góc 1 quỹ, tiền thật sự ra/vào). Xuất Excel qua `exceljs` (backend-only, đúng nguyên tắc hiệu năng #073).

### 3.7 Kho Thuốc & Vật tư y tế — Giai đoạn 1 (`docs/DECISIONS.md` #146/#148)

**Đã hiện thực (v1.48, 15/09/2026)** — đảo ngược quyết định "dược/kho ngoài v1" của Sprint 4 (2026-08-25). Lộ trình 5 giai đoạn đã chốt qua `EnterPlanMode`: **GĐ1 Danh mục nền (xong)** → **GĐ2 Nhập kho & tồn theo lô (`inventory_batch`/`stock_balance`/`stock_ledger`/`stock_receipt` — xong, v1.52, xem mục 3.8)** → **GĐ3 Xuất kho theo đơn + FEFO + tiền thuốc (xong, duy nhất chạm bảng `invoice` đang chạy thật, đã verify tại pilot)** → **GĐ4 Kiểm kê/Điều chuyển kho/Mở rộng Nhập-Xuất kho/Báo cáo Nhập-Xuất-Tồn (xong hoàn toàn 23/09/2026, `docs/DECISIONS.md` #170...#179, xem mục 3.9/3.10)** → GĐ5 Trải nghiệm kê đơn (tìm không dấu, macro, điều hướng bàn phím) — **chưa bắt đầu**. Nguyên tắc xuyên suốt: mở rộng `drug` sẵn có (không tạo bảng `items` mới); chuỗi quy đổi đơn vị N bậc; thẻ kho append-only (`stock_ledger`, GĐ2) là nguồn sự thật; "đơn thuốc là y lệnh — chỉ Phiếu xuất kho mới sinh tiền/trừ kho" (1 đơn ↔ N phiếu xuất, GĐ3).

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `drug_unit` | Chuỗi quy đổi đơn vị N bậc | `unit_code` (tham chiếu category `UNIT`), `sort_order`, `factor_to_unit_below` (int — hệ số quy đổi sang đơn vị liền kề bậc dưới, vd Hộp→Vỉ→Viên). Partial unique `(tenant_id, drug_id, sort_order) WHERE deleted_at IS NULL` |
| `drug_ingredient` | Hoạt chất & hàm lượng | Sửa lỗ hổng "thuốc phối hợp nhiều hoạt chất bị bỏ sót cảnh báo trùng" ở tầng DỮ LIỆU (PRE-02 CHƯA rewire thuật toán sang bảng này — cố ý hoãn, đụng luồng kê đơn đang chạy thật tại pilot, xem #148). `active_ingredient_code` (tham chiếu category `ACTIVE_INGREDIENT` mới), `strength_value` (int, hàm lượng ×1000 — cấm decimal cho số liệu y tế, đúng tiền lệ `vital_sign`), `strength_unit_code`. Partial unique `(tenant_id, drug_id, active_ingredient_code) WHERE deleted_at IS NULL` |
| `supplier` | Nhà cung cấp | `code` (tự sinh ngắn tuần tự, tiền tố `NCC` — KHÔNG qua `BusinessCodeService`/khuôn tháng-năm, đây là danh mục tĩnh), `name`, `tax_code`/`phone`/`address`/`contact_name`, `is_active`. Unique `(tenant_id, code)` |
| `warehouse` | Kho | `code` (tự sinh, tiền tố `KH`), `name`, `department_id` (composite FK, nullable — Khoa/Phòng quản lý, thuần mô tả), `branch_id` (NOT NULL từ v1.74, composite FK `(tenant_id, branch_id)`; chỉ đổi chi nhánh khi kho chưa có phiếu/tồn), `is_default` (đúng 1 kho mặc định/**chi nhánh** từ v1.74 — C26 là partial unique `(tenant_id, branch_id)`). Tự seed "Kho chính" lúc tạo tenant mới, backfill cho tenant cũ lúc API khởi động (`ensureDefaultWarehouse()`, đúng khuôn `ensureDefaultCashAccount`) |

3 category `reference_catalog` mới: `ACTIVE_INGREDIENT` (Hoạt chất), `DRUG_GROUP` (Nhóm thuốc), `DRUG_ROUTE` (Đường dùng) — không seed cứng, `clinic_admin` tự thêm qua UI. Đơn vị (`drug.base_unit_code`/`drug_unit.unit_code`/`drug_ingredient.strength_unit_code`) TÁI DÙNG category `UNIT` có sẵn, không tạo category đơn vị riêng.

Quyền: `supplier`/`warehouse` dùng lại `drug.read`/`drug.manage` (không permission mới) — trang "Danh mục Thuốc & Vật tư" (`/admin/catalog-pharmacy`, đổi tên từ "Danh mục thuốc" S4-03) gom cả 3 (Thuốc & Vật tư/Nhà cung cấp/Kho) cùng 1 trang, cùng gate `drug.manage`. 3 pill danh mục (Hoạt chất/Nhóm thuốc/Đường dùng) cũng đặt ở đúng trang này (tái dùng `ReferenceCatalogPane.tsx`, dời từ "Danh mục dùng chung" sang theo yêu cầu chủ dự án — cùng nhóm nội dung Kho Thuốc).

`apps/web` KHÔNG mở phụ thuộc `packages/core` cho riêng chỗ hiển thị chuỗi quy đổi đơn vị (`DrugCatalogPane.tsx` viết lại 1 bản nhỏ cục bộ thay vì import `computeUnitConversion()` có sẵn ở `packages/core/src/inventory/compute-unit-conversion.ts`) — cân nhắc rủi ro/lợi ích cho 1 chỗ dùng duy nhất, tránh mở tiền lệ `apps/web → packages/core` lần đầu tiên trong dự án.

Chunk khởi động web đo được **500.01 kB — vượt trần 500 kB đúng 10 byte** sau thay đổi này (nguyên nhân chỉ từ đổi nhãn text ở `Sidebar.tsx`, không phải code GĐ1 thật — 4 trang mới đều nằm gọn trong chunk lazy riêng). Chưa tách chunk xử lý, ghi vào `docs/CURRENT.md` mục "Đang chờ".

**Giá bán theo từng đơn vị cụ thể (v1.49, chủ dự án yêu cầu trực tiếp, `docs/DECISIONS.md` #150)** — mở rộng tiếp GĐ1. Trước đây giá mỗi bậc quy đổi LUÔN suy ra từ `drug.default_sell_price` (đơn vị nhỏ nhất) theo tỷ lệ `factor_to_unit_below`. Nay thêm công tắc THEO TỪNG MẶT HÀNG: `drug.unit_pricing_enabled` (boolean, mặc định `false` — giữ nguyên hành vi cũ). Bật thì `drug_unit.sell_price` (bigint, nullable — chỉ có ý nghĩa khi công tắc bật) lưu giá RIÊNG của đúng bậc đó, KHÔNG suy ra theo tỷ lệ nữa (vd 1 Viên lẻ có thể đắt hơn/rẻ hơn tỷ lệ quy đổi từ 1 Vỉ). Bắt buộc nhập đủ giá MỌI bậc (kể cả `default_sell_price` của đơn vị nhỏ nhất) khi bật — validate ở `packages/shared/src/drug.ts` (`checkUnitPricingRequired`, `superRefine` dùng chung create/update), không phải CHECK constraint DB. Không bảng mới, không permission mới.

**Rà soát theo tài liệu quy chuẩn kho thuốc/VTYT (v1.50, `docs/DECISIONS.md` #151)** — chủ dự án gửi tài liệu tham khảo, đối chiếu field-by-field trước khi code. VTYT giữ nguyên hoãn; Thuốc bổ sung đầy đủ.

Enum mới `drug_control_type` (`NORMAL`/`TOXIC`/`NARCOTIC`/`PSYCHOTROPIC`/`PRECURSOR`, theo Thông tư 20/2017/TT-BYT) — CỐ ĐỊNH theo pháp luật, KHÔNG dùng `reference_catalog` (khác hồ sơ `DRUG_GROUP`/`DRUG_ROUTE` là danh mục mở). `drug` thêm 10 cột (tất cả CHỈ có ý nghĩa với `item_type='MEDICINE'`, ẩn hoàn toàn cho SUPPLY ở UI, TRỪ `manufacturer_code` áp dụng cả 2 loại):

| Cột | Kiểu | Bắt buộc? | Ghi chú |
|---|---|---|---|
| `control_type` | `drug_control_type` | Có default `NORMAL` | Phân loại kiểm soát đặc biệt |
| `is_prescription_only` | `boolean` | Có default `true` | Rx/OTC |
| `manufacturer_code` | `text` | **Bắt buộc (cả 2 loại)** | Mã tham chiếu category `MANUFACTURER` mới — thay `manufacturer` (text, S4-03, giữ nguyên làm legacy, backfill 1 lần qua migration) |
| `registration_number` | `text` | **Bắt buộc (MEDICINE)** | Số đăng ký lưu hành / GPNK |
| `dosage_form` | `text` | **Bắt buộc (MEDICINE)** | Mã tham chiếu category `DOSAGE_FORM` mới |
| `country_of_origin` | `text` | **Bắt buộc (MEDICINE)** | Mã tham chiếu category `COUNTRY_OF_ORIGIN` mới |
| `default_dosage` | `text` | Tùy chọn | Liều dùng mặc định (text tự do) |
| `usage_instruction` | `text` | Tùy chọn | Cách dùng (text tự do) |
| `contraindications` | `text` | Tùy chọn | Chống chỉ định/Cảnh báo (text tự do) |
| `storage_conditions` | `text` | Tùy chọn | Mã tham chiếu category `STORAGE_CONDITION` mới |
| `storage_location` | `text` | Tùy chọn | Mã tham chiếu category `STORAGE_LOCATION` mới |
| `barcode` | `text` | Tùy chọn | Text tự do |

5 category `reference_catalog` mới: `DOSAGE_FORM`, `STORAGE_CONDITION`, `MANUFACTURER`, `COUNTRY_OF_ORIGIN`, `STORAGE_LOCATION` — không seed cứng, mã tự sinh, có pill quản lý riêng trong "Danh mục Thuốc và Vật Tư". **"Thêm nhanh" ngay tại ô chọn** (chủ dự án yêu cầu trực tiếp): `Combobox` dùng chung (`apps/web/src/shared/ui/Combobox.tsx`) mở rộng 2 prop tùy chọn `allowCreate`/`onCreateOption` (mặc định tắt, không đổi hành vi ~25+ nơi dùng cũ) — gõ không khớp hiện dòng "+ Thêm mới", chọn tạo ngay + tự chọn.

**Backfill `manufacturer`** (migration riêng khỏi migration thêm enum — Postgres không cho dùng giá trị enum mới trong cùng transaction): với mỗi giá trị `trim(manufacturer)` PHÂN BIỆT của TOÀN HỆ THỐNG (`reference_catalog` không có `tenant_id`, phát hiện lại khi tra model — là bảng chia sẻ toàn hệ thống, không theo tenant), tạo 1 dòng danh mục `MANUFACTURER` rồi trỏ `manufacturer_code`. Khác hoa/thường sinh 2 dòng riêng (chấp nhận, `clinic_admin` tự gộp qua UI).

Rà soát lại "trường nào bắt buộc" theo yêu cầu trực tiếp: `defaultSellPrice`/`manufacturerCode` bắt buộc cho CẢ 2 loại (trước đó `manufacturer`/`defaultSellPrice` cũng đã bắt buộc từ #151 đợt 1); `drugGroupCode`/`routeCode`/`ingredients[]`/`registrationNumber`/`dosageForm`/`countryOfOrigin` bắt buộc CHỈ khi MEDICINE (`checkMedicineRequiredFields`, `superRefine` mở rộng) — CHỈ bắt buộc ở `createDrugRequestSchema`, `updateDrugRequestSchema` giữ `nullable().optional()`.

Migration: `20260916100000_drug_control_type` (enum + 2 cột) → `20260916120000_drug_extra_fields` (8 cột text) → `20260916130000_drug_catalog_categories_enum` (5 giá trị enum `reference_catalog_category` + 2 cột `manufacturer_code`/`storage_location`) → `20260916140000_drug_manufacturer_catalog_backfill` (INSERT+UPDATE dữ liệu).

**Seed master data `DRUG_GROUP`/`DRUG_ROUTE`/`DOSAGE_FORM` (v1.51, `docs/DECISIONS.md` #152)** — chủ dự án cung cấp 3 file chuẩn hoá theo Bộ Y tế/BHYT, yêu cầu nạp ĐẦY ĐỦ mọi cột thay vì chỉ `code`/`name`. `reference_catalog` thêm 2 cột `byt_code` (mã liên thông BHYT, Quyết định 130/QĐ-BYT — chuẩn bị tích hợp sau này, chưa dùng ở đâu) và `full_name` (tên đầy đủ chuẩn ngành) — CHỈ có ý nghĩa với 3 category này, `name` vẫn giữ "tên ngắn UI" gọn cho Combobox. Cột `description` có sẵn (trước chỉ UNIT/ACADEMIC_TITLE/STAFF_POSITION/PAYMENT_METHOD/INCOME_EXPENSE_TYPE dùng) mở rộng ý nghĩa sang DRUG_ROUTE/DOSAGE_FORM (cột "Mô tả/Ví dụ" của file gốc — riêng DRUG_GROUP không có cột này trong nguồn, để `null`). Migration `20260916150000_reference_catalog_byt_code` → `20260916160000_reference_catalog_full_name`. Seed idempotent theo `(category, code)` — 28 Nhóm tác dụng dược lý (N01-N27, N99) + 18 Đường dùng (U01-U17, U99) + 16 Dạng bào chế (F01-F15, F99), nguồn `docs/data/nhom-tac-dung-duoc-ly.md`/`duong-dung-thuoc.md`/`dang-bao-che.md`. Không permission mới, không đổi UI quản lý (chưa có ô hiển thị riêng cho `bytCode`/`fullName`).

### 3.8 Kho Thuốc & Vật tư y tế — Giai đoạn 2 (Nhập kho & tồn theo lô, `docs/DECISIONS.md` #159)

**Đã hiện thực (v1.52, 17/09/2026)** — mockup Artifact + kế hoạch kỹ thuật (`EnterPlanMode`, `precious-humming-goblet.md`) duyệt ở phiên trước, code + test ngay đầu phiên này sau khi chủ dự án xác nhận "Duyệt, làm đi". Tiếp nối GĐ1 (mục 3.7) — GĐ2 CHỈ xây chức năng thật cho `receiptType` PURCHASE/OPENING_BALANCE, 3 giá trị còn lại (TRANSFER_IN/RETURN_FROM_USE/COUNT_SURPLUS) khai sẵn cho GĐ3/4.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `stock_receipt` | Header "Phiếu nhập kho" | `receipt_no` (tự sinh qua `BusinessCodeService`, `codeType='STOCK_RECEIPT'`, prefix `PNK`). `status` (`DRAFT` → `POSTED`/`REJECTED`, huỷ = soft-delete từ `POSTED`). `supplier_id` nullable — CHECK bắt buộc có khi `receiptType='PURCHASE'`, bắt buộc NULL các loại khác. `rejection_reason` CHECK khớp `status='REJECTED'`. Sửa được khi còn `DRAFT` (bulk-replace dòng hàng); huỷ phiếu `POSTED` không xoá/sửa `stock_ledger` gốc, chỉ ghi dòng đảo chiều mới |
| `stock_receipt_line` | Dòng hàng trong phiếu | Lưu ĐÚNG đơn vị/giá trên hoá đơn NCC (không ép quy đổi tay) — chỉ có ý nghĩa lúc `DRAFT`/vừa `POSTED`, KHÔNG phải nguồn sự thật tồn kho. Bắt buộc `batch_no` nếu `drug.isBatchManaged` (kiểm ở Service, không CHECK DB vì cần tra `drug`) |
| `inventory_batch` | Định danh lô | Chỉ tạo dòng cho `drug.isBatchManaged=true`. Nhập lại đúng `batch_no`+`drug_id`+`warehouse_id` → reuse (partial unique). `unit_cost` = giá vốn ĐÍCH DANH của lô, tự cập nhật bình quân gia quyền NẾU nhập bổ sung cùng lô (KHÔNG trộn với lô khác) |
| `stock_ledger` | Thẻ kho, append-only — NGUỒN SỰ THẬT | Đủ 8 cột bắt buộc (cùng khuôn `payment`, khác khuôn tối giản `audit_log`). `quantity_change` có dấu, đơn vị CƠ SỞ — GĐ2 luôn dương (chỉ nhập), để sẵn ghi âm cho GĐ3 (xuất). `batch_id` nullable (NULL khi hàng không quản lý theo lô). `source_receipt_id` trỏ `stock_receipt` sinh ra dòng này |
| `stock_balance` | Cache số dư luỹ kế, cập nhật ĐỒNG BỘ | UPSERT trong CÙNG transaction ghi `stock_ledger` (không tính lại mỗi lần đọc như Sổ quỹ — tồn kho cần đọc liên tục cho FEFO/cảnh báo GĐ3/4). `average_unit_cost` CHỈ có ý nghĩa khi `batch_id IS NULL` (bình quân gia quyền toàn kho); có `batch_id` thì giá vốn lấy từ `inventory_batch.unit_cost` |

`drug` thêm 2 cột: `last_purchase_unit_cost`/`last_purchase_at` (cache giá nhập gần nhất theo đơn vị CƠ SỞ, chỉ cập nhật khi Duyệt phiếu `PURCHASE` — không tính `OPENING_BALANCE`).

**Phương pháp giá vốn** (đúng chuẩn VAS 02): `isBatchManaged=true` → giá đích danh theo lô (`inventory_batch.unit_cost`, khớp FEFO khi GĐ3 xây); `isBatchManaged=false` → bình quân gia quyền liên hoàn (`stock_balance.average_unit_cost`, tính lại ngay sau mỗi lần Duyệt, round-half-up). Cả hai hàm thuần đặt ở `packages/core/src/inventory/` (`computeUnitConversion()` có sẵn từ GĐ1, `computeWeightedAverageCost()` mới).

**Huỷ phiếu đã Duyệt** đảo NGƯỢC đúng các dòng `stock_ledger` mà chính phiếu đó sinh ra (`sourceReceiptId=id`), KHÔNG tính lại từ `stock_receipt_line`/chuỗi quy đổi hiện tại (tránh lệch nếu đơn vị quy đổi của thuốc đã đổi sau khi phiếu được duyệt) — chặn nếu tồn hiện có không đủ trừ ngược (đã bị dùng bớt, chỉ xảy ra thật từ GĐ3 trở đi).

Permission mới `stock_receipt.create/read/approve` — `clinic_admin` đủ cả 3 (phòng khám nhỏ tự vừa lập vừa duyệt); `doctor`/`nurse` chỉ `read` (chuẩn bị GĐ5 kê đơn thấy tồn); `receptionist` không có. Không đổi permission `drug.*` (vận hành kho khác sửa danh mục thuốc).

**Lưu ý đồng bộ tài liệu (nợ tài liệu từ trước, chưa dọn hết)**: GĐ3 (Xuất kho theo đơn + FEFO + tiền thuốc, `stock_issue`/`stock_issue_line`, docs/DECISIONS.md #163/#164) và GĐ4 phần "Kiểm kê" (`stock_count`/`stock_count_line`, #170) đã hiện thực THẬT (đang chạy tại pilot) nhưng chưa từng được ghi đầy đủ vào mục 3 này. Cũng thiếu tương tự: GĐ4 "Phiếu xuất kho mở rộng" (`stock_issue` thêm cột `approved_by`/`approved_at`/`rejection_reason`/`department_id`, enum `stock_issue_status` thêm `DRAFT`/`REJECTED`, migration `20260923100000_stock_issue_status_draft_rejected`/`20260923110000_stock_issue_receipt_gd4_extend`) và "Phiếu nhập kho mở rộng" (`stock_receipt` thêm `discount_type`/`discount_value`/`discount_reason`, `stock_receipt_line` thêm `discount_type`/`discount_value`, dùng lại enum `invoice_discount_type` có sẵn — không tạo enum mới, docs/DECISIONS.md #179). Xem `docs/DECISIONS.md` #163/#164/#170/#179 để nắm đúng schema các phần này trong lúc chờ bổ sung đầy đủ vào mục 3.

### 3.9 Kho Thuốc & Vật tư y tế — Giai đoạn 4, phần "Điều chuyển kho" (`docs/DECISIONS.md` #170)

**Đã hiện thực (v1.53, 22/09/2026)** — mockup Artifact duyệt trong phiên (câu hỏi treo duy nhất "khi kho nhận bấm nhận hàng thì có tạo phiếu nhập cho kho đó không" đã trả lời trước khi code: CÓ, tự sinh `stock_receipt` `TRANSFER_IN` — xem bảng dưới). 1 LUỒNG DUY NHẤT tự sinh CẶP chứng từ liên kết, tách 2 bước: **Duyệt** (`DRAFT→IN_TRANSIT`, xuất kho NGUỒN NGAY, tự sinh `stock_issue` `TRANSFER_OUT`) → **Xác nhận nhận hàng** (`IN_TRANSIT→COMPLETED`, nhập kho ĐÍCH đúng SL THỰC NHẬN — có thể thấp hơn số đã xuất, KHÔNG được cao hơn — tự sinh `stock_receipt` `TRANSFER_IN`). KHÔNG hỗ trợ Huỷ sau khi đã `IN_TRANSIT`. Xác nhận nhận hàng là MỘT LẦN DUY NHẤT.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `stock_transfer` | Header "Phiếu điều chuyển kho" | `transfer_no` (tự sinh qua `BusinessCodeService`, `codeType='STOCK_TRANSFER'`, prefix `PDC`). `status` (`DRAFT`→`IN_TRANSIT`→`COMPLETED`, nhánh phụ `DRAFT`→`REJECTED`). `from_warehouse_id`/`to_warehouse_id` — CHECK khác nhau (C32). `shipped_by`/`shipped_at`/`received_by`/`received_at` ghi lúc Duyệt/Xác nhận. `rejection_reason` CHECK khớp `status='REJECTED'` |
| `stock_transfer_line` | Dòng hàng điều chuyển | `batch_id` = lô ĐÃ tồn tại TẠI KHO NGUỒN (không có khái niệm "lô mới" như Kiểm kê). `unit_cost` SNAPSHOT tại thời điểm Duyệt xuất (đơn vị CƠ SỞ) — dùng lại đúng số này khi tạo `stock_receipt` `TRANSFER_IN` tại kho đích, không đọc lại giá vốn kho nguồn (có thể đã đổi giữa lúc xuất và lúc nhận). `quantity_received`/`variance_note` NULL tới khi Xác nhận nhận hàng — CHECK chặn cứng `quantity_received <= quantity_shipped` (C33) và bắt buộc `variance_note` khi thiếu (C34) |

`stock_receipt`/`stock_issue` thêm cột `transfer_id` (nullable, trỏ ngược về `stock_transfer` khi phiếu ĐƯỢC TỰ SINH từ bước Duyệt xuất/Xác nhận nhận hàng — cùng bản chất `count_id` đã có từ Kiểm kê, chỉ để "xem chứng từ gốc" sau này, KHÔNG dùng để tính lại gì).

**Tại kho đích lần đầu nhận hàng, lô/tồn chưa từng tồn tại là bình thường** — find-or-create đúng cơ chế `StockReceiptService.approve()` đã dùng cho phiếu nhập mua thông thường (kế thừa `batchNo`/`expiryDate`/`unitCost` từ lô gốc bên kho nguồn, không tính lại bình quân gia quyền).

**Phân quyền theo Khoa/Phòng** (kiến trúc mục 0 kế hoạch kỹ thuật #170, dùng CHUNG 1 quyền `stock_transfer.approve` cho cả 2 bước — kiểm ĐÚNG kho của bước đó): Tạo/Sửa/Từ chối/Duyệt xuất kiểm theo Khoa quản lý kho NGUỒN; Xác nhận nhận hàng kiểm theo Khoa quản lý kho ĐÍCH; XEM (GET) nới hơn — actor thuộc Khoa quản lý kho NGUỒN **hoặc** kho ĐÍCH đều xem được.

Permission mới `stock_transfer.create/read/approve` — `clinic_admin` đủ cả 3; `doctor`/`nurse` chỉ `read`; `receptionist` không có (cùng mẫu `stock_receipt`/`stock_count`).

### 3.10 Công nợ nhà cung cấp — Phần A "Nền sổ công nợ" + Phần B "Thanh toán" + Phần C "Trả hàng NCC" + Phần D "Luồng xử lý sai sót" (`docs/DECISIONS.md` #180/#182/#183/#184/#185/#186/#187)

**Đã hiện thực (v1.58, 25/09/2026)** — mở rộng tiếp của Kho Thuốc GĐ2/GĐ3 (mục 3.8), theo dõi công nợ phòng khám ↔ NCC phát sinh từ Phiếu nhập kho `receiptType='PURCHASE'` đã Duyệt. Migration `20260924100000_supplier_debt_phase_a` + `20260924110000_supplier_debt_phase_c` + `20260925100000_supplier_debt_phase_d` (viết tay, đã áp thật lên Postgres dev). Lộ trình 5 phần đã chốt: **Phần A — Nền sổ công nợ (xong)** → **Phần B — Thanh toán trên TỔNG nợ (xong)** → **Phần C — Trả hàng NCC (xong, kể cả verify Playwright)** → **Phần D — Luồng xử lý sai sót (BACKEND xong, CHƯA làm frontend/Playwright — bảng `supplier_debt_adjustment` đã tạo)** → Phần E — Đối chiếu & chốt công nợ theo kỳ (chưa có mockup).

| Bảng | Vai trò | Cột đáng chú ý |
|---|---|---|
| `supplier_debt_account` | 1 dòng/NCC, số dư SNAPSHOT | `supplier_id` (composite FK → `supplier`, `@@unique([tenantId, supplierId])` — đúng 1 tài khoản/NCC). `balance` (`bigint`, dương = phòng khám còn nợ NCC, âm = NCC đang nợ lại — cho phép âm, Q8 kế hoạch kỹ thuật) |
| `supplier_debt_entry` | Sổ công nợ, append-only — NGUỒN SỰ THẬT | Đủ 8 cột bắt buộc (cùng khuôn `stock_ledger`/`wallet_transaction`). `entry_type` enum `SupplierDebtEntryType` (8 giá trị: `OPENING_BALANCE`/`PURCHASE`/`PAYMENT`/`RETURN`/`REFUND_RECEIVED`/`ADJUSTMENT_INCREASE`/`ADJUSTMENT_DECREASE`/`REVERSAL` — Phần A→D đều có đường ghi thật). `amount_change` có dấu (`bigint`), `balance_after` snapshot SAU dòng này (tính theo thứ tự GHI SỔ, không theo `occurred_at` — đúng nguyên tắc Sổ quỹ #125). `stock_receipt_id`/`stock_issue_id`/`cash_voucher_id` (composite FK, nullable — trỏ đúng 1 nguồn phát sinh; `RETURN` bắt buộc `stock_issue_id`, `stock_receipt_id` chỉ có khi chọn "Phiếu nhập gốc"). `reversal_of_id` (tự tham chiếu, nullable, UNIQUE partial — 1 bút toán chỉ đảo được 1 lần). `adjustment_id` (Phần D, composite FK → `supplier_debt_adjustment`, NULLABLE — bắt buộc cho `ADJUSTMENT_INCREASE`/`ADJUSTMENT_DECREASE`, `REVERSAL` không dùng cột này) |
| `supplier_debt_adjustment` (Phần D, MỚI) | "Phiếu điều chỉnh công nợ" (Tăng/Giảm) + "Đề nghị huỷ" | Đủ 8 cột bắt buộc. `kind` enum `INCREASE`/`DECREASE`/`VOID_REQUEST`. `amount` (`bigint` nullable — bắt buộc >0 cho INCREASE/DECREASE, CẤM cho VOID_REQUEST). `target_receipt_id`/`target_issue_id`/`target_voucher_id` (composite FK nullable — VOID_REQUEST bắt buộc đúng 1 trong 2 cột đầu, không có `target_voucher_id`; INCREASE/DECREASE mọi target đều tuỳ chọn, chỉ tham khảo). `reason` (bắt buộc), `evidence_ref` (tuỳ chọn), `status` enum `PENDING_APPROVAL`/`APPROVED`/`REJECTED`, `approved_by`/`approved_at`/`rejection_reason` |

**Phần C (v1.57)** — gắn NCC + tiền vào `stock_issue.issueType='RETURN_TO_SUPPLIER'` (GĐ4 #170 chỉ khai enum, chưa gắn gì): `stock_issue` thêm `supplier_id`/`source_receipt_id` (nullable, CHỈ ý nghĩa với loại phiếu này — C35/C36); `stock_issue_line` thêm `return_unit_price` (nullable `bigint`, ĐƠN VỊ CƠ SỞ — cột riêng, không tái dùng `sell_price`). Giá mặc định khi bỏ trống ở form: có "Phiếu nhập gốc" → giá SAU chiết khấu dòng của đúng dòng khớp (`drugId`+`batchNo`) trong phiếu đó, quy đổi ra đơn vị cơ sở qua `computeUnitConversion()`; không có → giá vốn lô/bình quân gia quyền (LƯU Ý: giá vốn lô là giá TRƯỚC chiết khấu phiếu nhập, #179). Duyệt ghi `RETURN` (−giá trị trả, trừ đúng "Phiếu nhập gốc" trước nếu có chọn — target FIFO của `allocateSupplierDebt()`). "Thu tiền NCC hoàn lại" (`POST /supplier-debt/:supplierId/refund`, CHỈ khi `balance<0`) tạo `cash_voucher` INCOME (`SUPPLIER_REFUND`, LUÔN `POSTED` ngay — chỉ EXPENSE mới xét `cashVoucherApprovalEnabled`) → `applyVoucherEntry()` (đã tổng quát PAYMENT/REFUND_RECEIVED từ Phần A, không sửa gì thêm) ghi `REFUND_RECEIVED`.

**Phân bổ FIFO tính LÚC ĐỌC** bằng hàm thuần `allocateSupplierDebt()` (`packages/core/src/supplier-debt/`) — KHÔNG lưu bảng phân bổ riêng, đúng khuôn "tính lại từ sổ append-only" thay vì lưu kết quả trung gian.

`stock_receipt` thêm 4 cột "Trả ngay" (chỉ có ý nghĩa với `receiptType='PURCHASE'`): `prepaid_amount` (bigint, mặc định 0), `prepaid_payment_method_code` (text, nullable — mã `PAYMENT_METHOD`), `prepaid_cash_account_id` (UUID, nullable, composite FK → `cash_account`), `prepaid_voucher_id` (UUID, nullable, composite FK → `cash_voucher` — CHỈ có giá trị SAU khi phiếu đã Duyệt kèm `prepaidAmount > 0`, phiếu chi sinh LÚC DUYỆT, không phải lúc khai Nháp). `cash_voucher` thêm 1 cột `supplier_id` (UUID, nullable, composite FK → `supplier`) — lọc "Phiếu thanh toán NCC" khỏi phiếu thu/chi thường, dùng chung cho cả "Trả ngay" (Phần A) lẫn "Thanh toán công nợ" đứng riêng (Phần B, `SupplierDebtService.recordPayment()` — cùng khuôn tạo voucher như `recordPurchaseApproval()`, khác ở chỗ tự mở transaction riêng, không tham gia transaction Duyệt phiếu nhập).

**Hook xuyên module trong CÙNG transaction** (không qua port, đúng tiền lệ `reception`/`encounter`/`appointment` #042): `StockReceiptService.approve()` → `SupplierDebtService.recordPurchaseApproval()` (ghi `PURCHASE` đúng `netAmount` sau chiết khấu + tạo `cash_voucher` "Trả ngay" nếu có); `CashVoucherService.create()`/`approve()`/`voidVoucher()` → `recordVoucherPosted()`/`reverseVoucherPayment()` khi voucher có `supplierId` (Phần B thêm hook ở `create()` — trước chỉ có ở `approve()`/`voidVoucher()`, thiếu đường ghi cho voucher `POSTED` NGAY không cần duyệt). `SupplierDebtModule` phụ thuộc `DrugModule`/`CashierShiftModule`/`CashBookModule` qua `forwardRef()` (chuỗi require dài `Encounter→Billing→CashierShift→CashBook→SupplierDebt→Drug→Inventory` — bắt buộc bọc `forwardRef()` ở cả `inventory.module.ts` lẫn `supplier-debt.module.ts`, không được gỡ).

**Hook Phần C**: `StockIssueService.approveManual()` (issueType='RETURN_TO_SUPPLIER') → `SupplierDebtService.recordReturnApproval()` TRONG CÙNG transaction, cùng khuôn `recordPurchaseApproval()`. `StockIssueModule` (module `inventory`) đã sẵn `imports: [forwardRef(() => SupplierDebtModule)]` từ Phần A (dùng chung cho `StockReceiptService`) — **không cần wiring DI mới**, `StockIssueService` chỉ thêm constructor injection `SupplierDebtService`/`SupplierRepository`/`StockReceiptRepository` (cùng module, không `forwardRef`).

**Phần D (v1.58, BACKEND)** — lấp 2 lỗ hổng có chủ đích để lại từ Phần A/C ("Huỷ phiếu nhập/phiếu xuất trả ĐÃ Duyệt không tự đảo công nợ"): tách lõi `voidReceipt()`/`voidIssue()` thành `private voidPostedCore(tx, ...)` nhận `tx` trực tiếp (không tự mở transaction) — dùng chung cho Huỷ trực tiếp (đã qua kiểm `dataScope`) VÀ `voidPostedForAdjustment(tx, ...)` MỚI (method nội bộ không kiểm scope, đúng khuôn `createCountSurplusReceipt()`) gọi từ `SupplierDebtService.approveAdjustment()` khi duyệt `VOID_REQUEST`. Cả 2 đường đều gọi `SupplierDebtService.reverseStockEntry()` (mới, mirror `reverseVoucherPayment()`) NGAY TRONG CÙNG transaction nếu phiếu gắn NCC — toàn bộ chuỗi "huỷ chứng từ + đảo công nợ + chuyển trạng thái Đã duyệt" atomic tuyệt đối, không cần 2 pha. **Vòng phụ thuộc THẬT 2 chiều mới ở mức Service**: `SupplierDebtModule` thêm `forwardRef(() => InventoryModule)` (đảo ngược "cố ý không import" của Phần A), `InventoryModule` export thêm `StockReceiptService`/`StockIssueService`, cả 2 đầu injection bọc `@Inject(forwardRef(() => X))` tường minh (khác forwardRef Ở MODULE chỉ giải quyết thứ tự `require()`).

5 permission mới `supplier_debt.read/pay/adjust/approve/unlock` — CHỈ `clinic_admin=global` lúc ra mắt (Q4 #182), vai trò khác chưa được cấp gì. Phần B tái dùng nguyên `supplier_debt.pay` (lập Thanh toán công nợ)/`.read` (2 endpoint mới `POST :supplierId/payment`/`GET payments`), không permission mới. **Phần C cũng không permission mới** — dùng lại `stock_issue.create`/`.approve` (đã có từ GĐ4) cho phiếu xuất trả, `supplier_debt.pay` cho "Thu tiền NCC hoàn lại". **Phần D cũng không permission mới** — dùng lại `supplier_debt.adjust`/`.approve` đã seed từ #182 (chốt: duyệt "Đề nghị huỷ" CHỈ cần `supplier_debt.approve`, KHÔNG cần thêm quyền duyệt phiếu gốc của người duyệt — đã xác nhận qua test HTTP với vai trò tuỳ biến tách quyền).

Trang web `/suppliers/:id` (chi tiết NCC — header + `StatCardRow` 3 số liệu + banner "chờ duyệt" + **4 tab** "Phiếu nhập"/**"Phiếu trả hàng" (Phần C)**/"Sổ công nợ"/"Thanh toán" + dialog "Khai nợ đầu kỳ" + nút/dialog "Thanh toán công nợ" + **nút/dialog "Thu tiền NCC hoàn lại" (Phần C, chỉ hiện khi `balance<0`)**), `StockReceiptFormPage.tsx` thêm khối "Thanh toán" (`BoxedSection`, đúng mockup màn 5 `https://claude.ai/artifact/WvZtCgwbdEKAb9LcCzyCfh`) cạnh khối "Chiết khấu" có sẵn. `StockIssueFormPage.tsx` (Phần C) thêm field "Nhà cung cấp"/"Phiếu nhập gốc" (chỉ hiện khi `issueType='RETURN_TO_SUPPLIER'`) + cột "Đơn giá trả"/"Thành tiền" + dòng tổng "Giá trị trừ công nợ" trong bảng dòng hàng — để trống "Đơn giá trả" thì backend tự tính (xem mục giá mặc định ở trên). `SupplierPane.tsx` thêm cột "Tổng mua"/"Còn nợ" + nút "Xem". **Phần B thêm 2 trang mới**: `/suppliers/debts` ("Công nợ nhà cung cấp" — bảng tổng hợp mọi NCC) và `/suppliers/payments` ("Phiếu thanh toán NCC" — lịch sử, lọc NCC/ngày/trạng thái) + badge số NCC chờ duyệt trên mục sidebar tương ứng (`shared/layout/Sidebar.tsx#NavItem` thêm prop `badge?: number` dùng chung). **Phần D — CHƯA có frontend nào** (tab "Nhật ký điều chỉnh", dialog Phiếu điều chỉnh/Đề nghị huỷ, badge "Có điều chỉnh" trên phiếu nhập/xuất, banner lệch số dư, "Sao chép thành phiếu mới" — xem `HANDOFF-CongNoNhaCungCap-PhanD-2026-09-25.md`).

---

### 3.11 Mã đơn thuốc chuẩn Bộ Y tế — đơn thuốc pháp lý (v1.79, `docs/DECISIONS.md` #242, giai đoạn 2)

| Bảng/cột | Vai trò | Ghi chú |
|---|---|---|
| `prescription_document` | Một đơn thuốc PHÁP LÝ của một lần ký ở chế độ "Chuẩn Bộ Y tế" (mỗi loại C/N/H/Y một dòng, mỗi dòng một mã chuẩn) | Đủ 8 cột bắt buộc; `prescription_id` composite FK `(tenant_id, prescription_id)`; `kind` CHECK C/N/H/Y; `national_code` CHECK `^[0-9]{12}-[CNHY]$` và ký tự cuối = `kind`; UNIQUE `(tenant_id, id)`; partial UNIQUE `(tenant_id, national_code) WHERE deleted_at IS NULL` (đính chính soft-delete bản cũ TRƯỚC khi tạo bản mới giữ mã); RLS + FORCE. Chỉ ghi lúc ký/đính chính, không sửa nội dung. Chi nhánh kế thừa qua prescription → encounter. |
| `prescription_item.document_id` | Dòng thuốc thuộc đơn pháp lý nào | NULL = còn nháp hoặc đơn ký trước ngày bật chế độ chuẩn. Composite FK `(tenant_id, document_id)`; không có trigger bất biến ở bảng dòng thuốc (chỉ `prescription` có). |
| `drug.is_traditional` | Cờ "Thuốc y học cổ truyền (Đông y)" | BOOLEAN NOT NULL DEFAULT false; chỉ có ý nghĩa với thuốc. |
| `tenant_setting` key `prescription_kind_mapping` | Bảng ánh xạ loại thuốc → loại đơn (cả công ty) | JSON `{NARCOTIC, PSYCHOTROPIC, PRECURSOR, TOXIC, NORMAL, TRADITIONAL}`; vắng = mặc định (N, H, H, C, C, Y). |

---

### 3.12 Liên thông đơn thuốc quốc gia — mã/mật khẩu, token, quan hệ bác sĩ–cơ sở (v1.80, `docs/DECISIONS.md` #242, giai đoạn 3)

| Bảng/cột | Vai trò | Ghi chú |
|---|---|---|
| `interop_facility_credential` | Mã liên thông + mật khẩu đăng nhập cổng của CƠ SỞ, mỗi chi nhánh một dòng | Đủ 8 cột bắt buộc; `branch_id NOT NULL` composite FK `(tenant_id, branch_id)`; `code` (mã liên thông cơ sở, KHÁC mã cơ sở KCB 5 chữ số); `password_enc` BYTEA (AES-256-GCM như CCCD); `token_enc`/`token_issued_at` = token cơ sở (7 ngày, cổng không trả hạn nên lưu giờ nhận; CHECK cả hai cùng null hoặc cùng có); partial UNIQUE `(tenant_id, branch_id) WHERE deleted_at IS NULL`; RLS + FORCE. Mật khẩu/token KHÔNG bao giờ trả về qua API. |
| `interop_doctor_credential` | Mã liên thông + mật khẩu tài khoản cổng của BÁC SĨ — CHUNG cả công ty | Đủ 8 cột; `user_id` composite FK `(tenant_id, user_id)`; không có `branch_id` (một tài khoản cổng/bác sĩ dù làm nhiều chi nhánh); partial UNIQUE `(tenant_id, user_id) WHERE deleted_at IS NULL`; RLS + FORCE. |
| `interop_doctor_facility` | Quan hệ (bác sĩ, chi nhánh): đã thêm bác sĩ vào cơ sở trên cổng chưa + token BÁC SĨ của cặp | Đủ 8 cột; `user_id` và `branch_id` đều composite FK; `added_at` (null = chưa thêm); `token_enc`/`token_issued_at` (CHECK cùng null/cùng có); partial UNIQUE `(tenant_id, user_id, branch_id) WHERE deleted_at IS NULL`; RLS + FORCE. Theo chi nhánh (bác sĩ làm hai chi nhánh có hai dòng/hai token). |
| `tenant_setting` key `prescription_interop` | Cấu hình liên thông (cả công ty) | JSON `{enabled, sendEnabled, gatewayUrl, timeoutSeconds, maxRetries}`; vắng = mặc định (tắt, https://api.donthuocquocgia.vn, 30 giây, 5 lần). Khoá nhà cung cấp (app-name/app-key) KHÔNG lưu DB: biến môi trường `INTEROP_APP_NAME`/`INTEROP_APP_KEY`, giao diện chỉ hiện đã/chưa cài. |

Đổi mã/mật khẩu làm mất hiệu lực: đổi mã hoặc mật khẩu CƠ SỞ → xoá token cơ sở; đổi MÃ cơ sở → đặt mọi bác sĩ của chi nhánh về "chưa thêm" + xoá token bác sĩ. Đổi MÃ bác sĩ → bỏ "đã thêm" + token ở mọi chi nhánh; chỉ đổi mật khẩu bác sĩ → chỉ xoá token.

---

### 3.13 Liên thông đơn thuốc quốc gia — ô bổ sung 8b + hàng chờ gửi (v1.81, `docs/DECISIONS.md` #242 bổ sung 17)

| Bảng/cột | Vai trò | Ghi chú |
|---|---|---|
| `reference_catalog_category` giá trị `TREATMENT_FORM` | "Hình thức điều trị" (đơn loại C) | `code` = mã SỐ của Bộ Y tế, nhập tay (máy chủ + web kiểm `^[0-9]{1,9}$`); không seed. Danh mục riêng theo công ty như mọi `reference_catalog`. |
| `encounter_interop_kind_info` | Ô bổ sung bắt buộc khi gửi đơn, theo (lượt khám, loại đơn C/N/H/Y) | Đủ 8 cột; `encounter_id` composite FK; `kind` CHECK; `treatment_form_code` (CHECK số), `dose_period_number`, `dose_from`/`dose_to` (DATE, CHECK đến ≥ từ), `herbal_doses`, `herbal_instruction` (≤ 1000); partial UNIQUE `(tenant_id, encounter_id, kind) WHERE deleted_at IS NULL`; RLS + FORCE. Khoá theo lượt khám (không theo `prescription_document`) để còn nguyên qua đính chính. Chi nhánh kế thừa qua lượt khám. |
| `prescription_submission` | Hàng chờ gửi đơn pháp lý lên cổng | Đủ 8 cột; **`branch_id NOT NULL`** composite FK; `encounter_id`, `prescription_document_id`, `doctor_user_id` đều composite FK; `national_code` + `kind`; `signed_at`; `status` CHECK `PENDING/SENT/FAILED/AMENDED`; `attempts`, `last_attempt_at`, `next_attempt_at`, `locked_until` (thuê 5 phút chống gửi trùng), `last_http_status`, `errors` JSONB (nguyên văn `danh_sach_cac_loi`), `sent_at` (CHECK: có ⇔ `SENT`/`AMENDED`); partial UNIQUE `(tenant_id, national_code) WHERE deleted_at IS NULL`; index đến hạn `(tenant_id, status, next_attempt_at)`; RLS + FORCE. KHÔNG lưu gói dữ liệu bệnh nhân (dựng lại lúc gửi). |

### 3.14 Thẻ bảo hiểm y tế (v1.82, `docs/DECISIONS.md` #243, S2-04)

v1 CHỈ lưu và hiển thị thẻ BHYT, không tính chi trả, không nối cổng giám định. Toàn bộ nằm sau công tắc "Áp dụng BHYT" (`tenant_setting` key `insurance_enabled`, mặc định TẮT, chung cả công ty). Thẻ theo BỆNH NHÂN nên **chung cả công ty (KHÔNG `branch_id`)**; thông tin thẻ của từng lượt khám là bản chụp trên `encounter.insurance_snapshot` nên theo chi nhánh của lượt khám.

| Bảng/cột | Vai trò | Ghi chú |
|---|---|---|
| `insurance_card` | Thẻ BHYT của bệnh nhân (nhiều thẻ/bệnh nhân) | Đủ 8 cột; `patient_id` composite FK `(tenant_id, patient_id)`; `card_no_enc` BYTEA (AES-256-GCM, `pii-encryption.ts`) + `card_no_hash` TEXT (HMAC, tiền tố `insurance-card:`) để tra trùng/tìm theo số thẻ; `valid_from`/`valid_to` DATE nullable (hạn trống = "chưa rõ hạn", không coi là hết hạn; CHECK đến ≥ từ); `facility_code` (CHECK 5 chữ số) + `facility_name`; `benefit_rate` SMALLINT CHECK 0–100 (chỉ hiển thị/in); `photo_front_key`/`photo_back_key` (khoá `StoragePort`). Kiểu thẻ KHÔNG lưu cột riêng (tính ra từ số thẻ: 12 chữ số = mới, 15 ký tự chữ+số = cũ, khác = không rõ — cảnh báo mềm, vẫn lưu); KHÔNG CHECK độ dài. Index `(tenant_id, patient_id)` và `(tenant_id, card_no_hash)` đều `WHERE deleted_at IS NULL`; RLS + FORCE. Xoá = xoá mềm. |
| `encounter.insurance_snapshot` (JSONB, có sẵn) | Bản chụp thẻ lúc Tiếp nhận | Nay là `{ selfPay, reason?, cardId?, cardNoEnc?, validFrom?, validTo?, facilityCode?, facilityName?, benefitRate? }` (`storedInsuranceSnapshotSchema`): số thẻ lưu **base64 của bản mã hoá**, không bao giờ plaintext. Công tắc tắt hoặc không dùng thẻ → `{ selfPay: true[, reason] }`. Bản ghi cũ `{ selfPay: true }` vẫn hợp lệ. Không join động về `insurance_card` khi in/tra cứu. |
| `patient.insurance_number` (có sẵn) | Chuỗi tự do cũ | NGỪNG đọc/ghi từ UI và liên thông (khuôn `family_history`); không chuyển dữ liệu; cột giữ trong DB. |
| Cấu hình bản mẫu in `insurance` | Ô tích "Số thẻ BHYT" | `{ show, whenSelfPay: hide\|selfPay }` trong `print_template.config_json`, chỉ chứng từ `PRESCRIPTION`/`INVOICE`/`MEDICAL_RECORD`, mặc định tắt, kế thừa khổ giấy. |

### 3.15 Khoá chống ghi trùng (v1.83, `docs/DECISIONS.md` #257)

Giao diện gửi header `Idempotency-Key` (UUID) cho mọi POST JSON và giữ nguyên khoá khi người dùng bấm lại sau lúc mạng đứt; `IdempotencyInterceptor` (toàn cục) giữ chỗ khoá trước khi chạy nghiệp vụ rồi lưu phản hồi để trả lại đúng kết quả cũ cho lần gửi lại. **Câu hỏi chi nhánh (CLAUDE.md): CHUNG theo công ty + người gửi, KHÔNG `branch_id`** — dữ liệu kỹ thuật không phải hồ sơ nghiệp vụ; chi nhánh của phiên nằm trong vân tay yêu cầu nên khoá không replay được sang chi nhánh khác.

| Bảng/cột | Vai trò | Ghi chú |
|---|---|---|
| `idempotency_key` | Một dòng cho mỗi (công ty, người gửi, khoá) | Đủ 8 cột; `user_id` composite FK `(tenant_id, user_id)`; `request_key` TEXT (CHECK dạng UUID, lưu chữ thường) + `request_hash` TEXT (SHA-256 của phương thức + URL + người gửi + chi nhánh + thân JSON đã sắp khoá) để phân biệt "bấm lại" với "dùng lại khoá cho thao tác khác"; `method`/`path` chỉ để truy vết; `status` TEXT CHECK `IN_PROGRESS`/`COMPLETED`/`FAILED`; `locked_at` (mốc giữ chỗ; quá 2 phút chưa xong = treo, cho tiếp quản), `completed_at`, `expires_at` (24 giờ); `response_body_enc` BYTEA = phản hồi thành công ĐÃ MÃ HOÁ (AES-GCM, khoá PII; có thể chứa dữ liệu bệnh nhân), NULL khi chưa xong hoặc quá 512 KB (khi đó lần gửi lại trả 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE`, KHÔNG ghi lại). UNIQUE `(tenant_id, user_id, request_key)` — nền của `INSERT ... ON CONFLICT DO NOTHING` giữ chỗ khoá; index `(tenant_id, expires_at)` cho job dọn. RLS + FORCE. |

**Vòng đời**: giữ chỗ (IN_PROGRESS) → nghiệp vụ thành công → COMPLETED (lưu phản hồi) | nghiệp vụ lỗi → FAILED (nhả khoá, lần gửi lại cùng khoá chạy bình thường, kể cả khi nội dung đã sửa) | máy chủ sập giữa chừng → IN_PROGRESS quá 2 phút bị tiếp quản bằng khoá lạc quan theo `version`. Lần gửi thứ hai trong lúc lần đầu còn chạy CHỜ (tối đa 20 giây) rồi nhận đúng kết quả lần đầu. Xoá: **xoá cứng** dòng quá `expires_at` bởi job nền (`IdempotencyPurgeJob`, khởi động + mỗi 6 giờ) — NGOẠI LỆ thứ ba với "cấm DELETE" (sau `audit_log`, `user_session`): `GRANT DELETE ON idempotency_key TO nexamed_app`, chỉ `IdempotencyKeyRepository.purgeExpired()` dùng, luôn ép `tenant_id` + `expires_at`. Lỗi hạ tầng của chính cơ chế thì thao tác chạy như khi chưa có khoá (không làm kẹt người dùng).

### 3.16 Khoá đăng nhập thông minh theo máy quen (v1.84, `docs/DECISIONS.md` #259)

`user_account` thêm 3 cột (không bảng mới; **tài khoản thuộc công ty, không `branch_id`** — như mọi cột khoá khác): `familiar_failed_login_count` INT NOT NULL DEFAULT 0 (CHECK ≥ 0), `familiar_last_failed_login_at` TIMESTAMPTZ NULL, `familiar_locked_until` TIMESTAMPTZ NULL. Chúng đếm đăng nhập SAI từ **máy quen** (trình duyệt giữ cookie ký `nx_dev_<userId>` — KHÔNG lưu cơ sở dữ liệu): 10 lần sai trong 15 phút → `familiar_locked_until` = +15 phút, bộ đếm về 0, **không bao giờ vĩnh viễn**; khoá này chặn cả máy quen lẫn máy lạ. Bốn cột cũ (`failed_login_count`, `locked_until`, `lockout_level`, `locked_permanently_at`, #239) chỉ đếm và chỉ CHẶN máy lạ. Đăng nhập đúng, quản trị "Mở khoá", đặt lại mật khẩu xoá cả hai bộ. Cookie gắn với mật khẩu hiện tại nên đổi mật khẩu vô hiệu mọi máy quen cũ.

### 3.16 Mã kiểm khoá mã hoá (v1.85, `docs/DECISIONS.md` #262) — KHÔNG đổi schema

Không bảng/cột mới: một khoá mới trong `tenant_setting` — `encryption_key_fingerprint` (`value_json` = `{ "fingerprint": "7F3A-91C2" }`, 8 hex đầu SHA-256 của khoá mã hoá, theo công ty), ghi LẦN ĐẦU khi máy chủ kiểm khoá (`EncryptionKeyService`) và đổi khi chạy `db:rotate-encryption-key`. Dùng để phát hiện khoá `ENCRYPTION_KEY` đang chạy không khớp dữ liệu đã mã hoá (`patient.national_id_enc`, `insurance_card.card_no_enc`, bản chụp thẻ trong `encounter.insurance_snapshot`, 3 bảng liên thông). `idempotency_key` bị xoá khi xoay khoá (phản hồi tạm mã hoá bằng khoá cũ).

### 3.17 Cách kê liều của thuốc + kiểu kê của dòng đơn (v1.86–v1.87, `docs/DECISIONS.md` #267)

Enum `drug_dose_mode` = `SCHEDULED` (theo buổi Sáng/Trưa/Chiều/Tối × số ngày) | `AS_NEEDED` ("Khi cần": liều mỗi lần + số lượng bác sĩ nhập thẳng, không số ngày).

| Bảng / cột | Ý nghĩa | Ghi chú |
|---|---|---|
| `drug.dose_mode` | Kiểu kê mặc định của thuốc | NOT NULL DEFAULT `SCHEDULED`. Thuốc hạ sốt đặt `AS_NEEDED`. Vật tư luôn mặc định. |
| `drug.dose_unit_code` + `drug.dose_per_base_unit` | Đơn vị liều khác đơn vị kho ("ml") + dung tích mỗi đơn vị nhỏ nhất (60 = mỗi Hộp 60 ml) | Cùng có hoặc cùng không (CHECK `drug_dose_unit_pair_check`); dung tích > 0 và bội của 0,25. NUMERIC(8,2) là ngoại lệ có chủ đích của quy tắc "cấm numeric" (không phải tiền). |
| `drug_dose_preset` | "Liều mẫu" bấm chọn ở màn kê đơn (Người lớn, Trẻ 2–6 tuổi...) | Tối đa 8 dòng/thuốc, bulk-replace như `drug_unit`; tên không trùng; liều bội 1/20 (¼ và 0,1, #335), ít nhất một buổi > 0. RLS theo tenant. Không tự gợi ý theo tuổi/cân nặng (ranh giới với gói Nhi khoa). |
| `prescription_item.dose_mode` | Kiểu kê CỦA DÒNG | NOT NULL DEFAULT `SCHEDULED` (dòng cũ không đổi). Thuốc có đơn vị liều: kiểu cố định theo thuốc; thuốc viên/gói đổi được trên dòng. |
| `prescription_item.single_dose` | Liều mỗi lần của `AS_NEEDED` | NUMERIC(5,2), bội 1/20 (¼ và 0,1, #335); NULL khi `SCHEDULED`. |
| `prescription_item.dose_unit_name` + `dose_per_base_unit` | TÊN đơn vị liều + dung tích, CHỤP từ thuốc lúc lưu | Đơn đã ký không đổi khi thuốc đổi cấu hình hay đổi tên đơn vị. Lưu TÊN ("ml") chứ không lưu mã danh mục để mọi nơi in ra đọc được. |
| `prescription_item.duration_days` | Số ngày | Cho phép NULL. CHECK `prescription_item_dose_mode_check`: `SCHEDULED` bắt buộc có số ngày và không có `single_dose`; `AS_NEEDED` không số ngày, bốn liều theo buổi đều 0. |
| `prescription_item.quantity` | Số lượng kê = số xuất kho | `SCHEDULED`: máy chủ tính = LÀM TRÒN LÊN(tổng liều × số ngày ÷ dung tích). `AS_NEEDED`: bác sĩ nhập (0–9999), KHÔNG tính từ liều mỗi lần. |
| `prescription_template_item.dose_mode`, `single_dose`, `duration_days` | Đơn mẫu mang theo kiểu kê | Cùng khuôn `prescription_item`; không chụp đơn vị liều (luôn đọc từ thuốc khi áp mẫu). CHECK `prescription_template_item_dose_mode_check` thay CHECK `duration_days > 0` cũ. |

### 3.18 Loại giá dịch vụ mặc định (v1.88, `docs/DECISIONS.md` #268)

| Bảng / cột | Ý nghĩa | Ghi chú |
|---|---|---|
| `reference_catalog.is_default` | Loại giá dịch vụ MẶC ĐỊNH của phòng khám — Tiếp nhận tự chọn sẵn mức này | BOOLEAN NOT NULL DEFAULT false. CHỈ category `PRICE_TYPE`. Cột theo category, cùng khuôn `deactivates_account`/`counts_as_cash`. Không hồi tố: công ty đang có Loại giá không bị tự đánh dấu; công ty chưa có Loại giá nào được nạp sẵn "Thường" (`THUONG`) làm mặc định. |
| CHECK `reference_catalog_default_price_type_chk` | Chặn dữ liệu sai dù đi đường nào | `NOT is_default OR (category = 'PRICE_TYPE' AND is_active)` — mặc định chỉ có ở Loại giá và phải đang dùng (Tiếp nhận chỉ liệt kê mục đang dùng). Ẩn mục đang mặc định thì cờ mất theo (service/repository xử lý). |
| Partial unique `reference_catalog_one_default_per_category_uq` | Tối đa MỘT mặc định/công ty | `(tenant_id, category) WHERE is_default AND deleted_at IS NULL`. Đặt mục mới làm mặc định: bỏ cờ mục cũ TRƯỚC trong cùng giao dịch (mỗi dòng đổi vẫn tăng `version`). Hai người đặt đồng thời → người sau 409 `CONCURRENT_MODIFICATION`. |
| `technical_service_price` | KHÔNG đổi | Dịch vụ kỹ thuật chỉ còn MỘT giá gốc ở giao diện (+ "Hẹn đổi giá"), nhưng cột `price_type_code` và khoảng ngày giữ nguyên để không mất dữ liệu cũ và mở lại được. Mức hiển thị/tính tiền = Loại giá mặc định (nếu có dòng hiệu lực) rồi theo thứ tự danh mục (`PriceableCatalogService.priceTypeOrder`). Lưu giá là "thay sạch" nên giao diện gửi kèm MỌI dòng ẩn nguyên vẹn. |

### 3.19 Hẹn tái khám — nhật ký nhắc (v1.91, `docs/DECISIONS.md` #285)

| Bảng / cột | Ý nghĩa | Ghi chú |
|---|---|---|
| `follow_up_reminder` | Nhật ký các lần NHẮC hẹn tái khám — chỉ thêm, không sửa | Đủ cột chuẩn (`id` UUIDv7, `tenant_id`, `created_at/updated_at/deleted_at/deleted_reason`, `version`, `created_by/updated_by`). RLS `tenant_isolation` + FORCE. Composite FK `(tenant_id, encounter_id)` → `encounter`. |
| `follow_up_reminder.encounter_id` | LƯỢT KHÁM GỐC (nơi bác sĩ ký hướng "Hẹn tái khám") | Không gắn `encounter_treatment_plan` vì đính chính kế hoạch tạo bản mới còn nhật ký nhắc phải sống qua đính chính. CHI NHÁNH kế thừa qua `encounter.branch_id` (#231 câu 2), repository lọc theo chi nhánh đang làm việc. |
| `follow_up_reminder.result` | enum `follow_up_reminder_result`: `REACHED`, `NO_ANSWER`, `CALL_BACK_LATER`, `NOT_RETURNING` | `NOT_RETURNING` làm hẹn biến khỏi mọi tab và khỏi số "quá hạn chưa đến" của Tổng quan lễ tân. |
| `follow_up_reminder.note` | Ghi chú tuỳ chọn | CHECK độ dài ≤ 1000. Audit KHÔNG chứa ghi chú (có thể có thông tin cá nhân). |
| `follow_up_reminder.reminded_at` | Thời điểm liên lạc | Máy chủ đặt (`now()`), không nhập tay. |
| Index `follow_up_reminder_encounter_idx` | `(tenant_id, encounter_id, reminded_at DESC) WHERE deleted_at IS NULL` | Lịch sử nhắc của một lượt khám + "lần nhắc gần nhất" của danh sách. |
| `tenant_setting` khoá `follow_up_enabled` | Công tắc "Dùng danh sách Hẹn tái khám" | Boolean, mặc định BẬT khi chưa có dòng; chung cả công ty; không migration. |
| `tenant_setting` khoá `doctor_dashboard_money_enabled` | Công tắc "Hiện doanh thu sinh ra trên Tổng quan bác sĩ" (#286) | Boolean, mặc định TẮT khi chưa có dòng; chung cả công ty; không migration. |

### 3.20 Gửi mẫu đối tác — nền (v1.92, `docs/DECISIONS.md` #291, giai đoạn 1)

Migration `20261106130000_lab_partner_foundation`. **Dữ liệu CHUNG cả công ty** (đối tác, giá trả — như nhà cung cấp, #231); đợt gửi/hàng đợi (giai đoạn sau) theo chi nhánh.

| Bảng / cột | Vai trò | Chi tiết |
|---|---|---|
| `supplier.is_lab_partner` | Cờ "Đối tác XN" | `BOOLEAN NOT NULL DEFAULT false`. Đối tác là MỘT nhà cung cấp (dùng chung sổ công nợ `supplier_debt_*`, Phiếu thanh toán, Đối chiếu). Mã tiền tố `DT` (khuôn `<2 ký tự><seq5>`). Không bỏ cờ được khi còn giá trả (API trả 409 `LAB_PARTNER_IN_USE`) |
| `technical_service.sent_to_partner` | "Gửi đối tác" | `BOOLEAN NOT NULL DEFAULT false`. CHECK `technical_service_sent_to_partner_check`: `NOT sent_to_partner OR is_performed_in_house` (phòng khám LẤY MẪU rồi gửi; khác "chỉ định ra ngoài" = `is_performed_in_house=false`). API chỉ cho bật với xét nghiệm (`service_kind=LAB`) |
| `lab_partner_service_price` | Giá trả đối tác theo cặp | Đủ 8 cột bắt buộc + RLS (`FORCE`). `technical_service_id`, `supplier_id` (composite FK cùng tenant), `amount BIGINT CHECK (>= 0)`, `is_default`. Partial unique `(tenant_id, technical_service_id, supplier_id) WHERE deleted_at IS NULL` (MỘT giá hiện hành mỗi cặp, không ngày hiệu lực) và `(tenant_id, technical_service_id) WHERE is_default AND deleted_at IS NULL` (tối đa một đối tác mặc định). Quản lý bằng bulk-replace theo dịch vụ (xoá mềm rồi tạo lại). Giá được CHỤP LẠI vào dòng gửi lúc gửi mẫu (giai đoạn 2) |

Công tắc "Dùng đối tác xét nghiệm": `tenant_setting` key `lab_partner_enabled` (mặc định tắt), chung cả công ty.

### 3.21 Gửi mẫu đối tác — đợt gửi và dòng gửi (v1.93, `docs/DECISIONS.md` #291 bổ sung 3, giai đoạn 2)

Migration `20261106150000_lab_partner_dispatch`. Cả hai bảng đủ 8 cột bắt buộc + RLS (`FORCE`). Chưa có bảng file PDF kết quả và chưa có cột nguồn ở `supplier_debt_entry` (giai đoạn sau).

| Bảng | Vai trò | Chi tiết |
|---|---|---|
| `lab_partner_dispatch` | MỘT đợt gửi mẫu cho MỘT đối tác, THEO CHI NHÁNH | `branch_id` (composite FK `(tenant_id, branch_id)`), `dispatch_no` (mã `GM…` qua `BusinessCodeService` loại `LAB_PARTNER_DISPATCH`, `UNIQUE (tenant_id, dispatch_no)`), `supplier_id` (composite FK → `supplier`, nhà cung cấp có cờ `is_lab_partner`), `sent_at`, `sent_by`, `note` (≤ 1000 ký tự). Index theo chi nhánh/đối tác + `sent_at DESC` |
| `lab_partner_dispatch_item` | Một dịch vụ trong đợt gửi | `dispatch_id`, `clinical_order_item_id`, `specimen_tube_id` (composite FK, ống mẫu nullable), `unit_cost BIGINT CHECK (>= 0)` = giá trả CHỤP LẠI lúc gửi, `due_at` = `sent_at` + `turnaround_minutes` của dịch vụ (null nếu chưa đặt), `status` enum `SENT`/`RECEIVED`/`REJECTED` (mặc định `SENT`), `received_at/by` (CHECK: RECEIVED phải đủ), `rejected_at/by/reject_reason` (CHECK: REJECTED phải đủ, lý do 1–500 ký tự). **Partial unique `(tenant_id, clinical_order_item_id) WHERE status IN ('SENT','RECEIVED') AND deleted_at IS NULL`**: mỗi dòng chỉ định tối đa MỘT lần gửi hiệu lực; lần `REJECTED` là lịch sử, mẫu quay về "Chờ gửi" để chọn đối tác khác |

"Chờ gửi" không lưu trạng thái: dẫn xuất từ dòng chỉ định xét nghiệm `IN_PROGRESS` + ống `COLLECTED` + dịch vụ `sent_to_partner` + chưa có dòng gửi SENT/RECEIVED. Thêm quyền `lab_partner.read/send/receive` và loại mã `LAB_PARTNER_DISPATCH`.

**Bổ sung #291 (07/11/2026) — nhận kết quả đối tác**: bảng `lab_partner_result_file` (THEO CHI NHÁNH: `branch_id` NOT NULL composite FK; `supplier_id`, `storage_key`, `file_name`, `content_type`, `size_bytes`, `received_at/by`, `note`; RLS; 8 cột bắt buộc). `lab_partner_dispatch_item.result_file_id` (FK composite NULL, CHECK `status<>'RECEIVED' OR result_file_id IS NOT NULL`). `supplier_debt_entry.lab_partner_dispatch_item_id` (FK composite NULL) + enum `supplier_debt_entry_type` thêm `LAB_PARTNER`; CHECK nguồn thêm nhánh `entry_type::text='LAB_PARTNER' AND lab_partner_dispatch_item_id IS NOT NULL`. Kết quả nhận về dùng lại `paraclinical_result` + `paraclinical_result_image` (`content_type='application/pdf'`, cùng `storage_key` với tệp).

### 3.22 Vật tư y tế — Phân nhóm, Tính chất, cờ "Chỉ dùng nội bộ" (v1.94, `docs/DECISIONS.md` #297, giai đoạn 1)

Migration `20261111100000_reference_catalog_supply_group` + `20261111100100_drug_supply_fields`. **Dữ liệu CHUNG cả công ty** như thuốc (mặt hàng, danh mục); lô/tồn/phiếu vẫn theo chi nhánh. Không bảng mới.

| Bảng / cột | Vai trò | Chi tiết |
|---|---|---|
| `reference_catalog_category` = `SUPPLY_GROUP` | Danh mục "Phân nhóm VTYT" | Danh mục MỞ (thêm nhanh ở ô chọn), mã tự sinh dài (không có tiền tố ngắn). Nạp sẵn 3 mục qua `db:seed`: `CONSUMABLE` Vật tư tiêu hao, `REPLACEMENT` Vật tư thay thế, `SURGICAL_INSTRUMENT` Dụng cụ phẫu thuật (bản nạp đầy đủ, không nằm ở bản "hệ thống nhẹ") |
| `drug.drug_group_code` | Nhóm thuốc HOẶC Phân nhóm VTYT | Cùng một cột, danh mục khác nhau theo `item_type` (`DRUG_GROUP` cho thuốc, `SUPPLY_GROUP` cho vật tư). Không FK cứng (như trước). Bắt buộc khi TẠO MỚI vật tư (kiểm ở Zod, không ở DB) |
| `drug.supply_usage_nature` | "Tính chất sử dụng" | Enum `drug_supply_usage_nature` (`SINGLE_USE` Dùng 1 lần / `REUSABLE` Tái sử dụng), NULL = chưa phân loại. CHỈ là nhãn, không đổi cách tính giá |
| `drug.internal_use_only` | "Chỉ dùng nội bộ, không bán" | `BOOLEAN NOT NULL DEFAULT false`, dùng chung Thuốc và Vật tư. Bật: không bắt `default_sell_price`, `unit_pricing_enabled` bị tắt, ẩn khỏi danh sách bán/phát/kê đơn (`sellableOnly`), máy chủ từ chối kê (409 `DRUG_INTERNAL_USE_ONLY`). Mặt hàng cũ mặc định false nên không đổi hành vi |

`drug.registration_number`, `country_of_origin`, `storage_conditions`, `storage_location`, `barcode`, `national_code` đã có từ trước — nay dùng được cho cả vật tư (Số đăng ký bắt buộc khi tạo mới vật tư).

**GĐ2 — Ngày sản xuất của lô (v1.95, `docs/DECISIONS.md` #297 bổ sung 1)**: migration `20261111120000_batch_manufacture_date`. Lô/dòng phiếu vẫn theo chi nhánh qua kho; Ngày SX là cột của lô nên không thêm `branch_id`.

| Cột | Vai trò | Chi tiết |
|---|---|---|
| `stock_receipt_line.manufacture_date` | Ngày SX trên dòng phiếu nhập | DATE NULL, cả Thuốc lẫn Vật tư. CHECK `stock_receipt_line_manufacture_before_expiry_chk`: `manufacture_date IS NULL OR expiry_date IS NULL OR manufacture_date < expiry_date` |
| `inventory_batch.manufacture_date` | Ngày SX của lô | DATE NULL. CHECK `inventory_batch_manufacture_before_expiry_chk` như trên. Lô tạo từ dòng phiếu đầu tiên; nhập lại cùng `batch_no` mà khác ngày → máy chủ chặn lúc Duyệt; lô chưa có ngày mà dòng nhập có → điền (chỉ khi đang trống) |
| `stock_count_line.new_batch_manufacture_date` | Ngày SX của lô MỚI phát hiện lúc kiểm kê | DATE NULL, chỉ có ý nghĩa cùng `new_batch_no`. CHECK `stock_count_line_new_batch_manufacture_before_expiry_chk` |

"Không sau hôm nay (giờ Việt Nam)" kiểm ở máy chủ (`checkManufactureDate`), không ở CSDL vì phụ thuộc ngày hiện tại. Điều chuyển kho/trả hàng từ phiếu xuất kế thừa Ngày SX từ lô gốc khi tạo phiếu nhập tự sinh.
### 3.23 Chi phí vật tư theo dịch vụ — định mức + phiếu tiêu hao (v1.96, `docs/DECISIONS.md` #297 bổ sung 2, giai đoạn 4)

Migration `20261112090000_service_consumption`. **Định mức CHUNG cả công ty** (không `branch_id`); **phiếu tiêu hao theo chi nhánh** qua kho (`warehouse.branch_id`) và lượt khám, như mọi phiếu xuất.

| Bảng / cột | Vai trò | Chi tiết |
|---|---|---|
| `service_consumption_norm` (bảng mới) | Định mức vật tư/thuốc tiêu hao của một dịch vụ | `service_kind` `EXAM_TYPE` (mã dịch vụ khám, `exam_type_code`) hoặc `TECHNICAL_SERVICE` (`technical_service_id`), CHECK đúng một trong hai; `drug_id`; `quantity` > 0 theo đơn vị CƠ SỞ. Duy nhất một dòng cho mỗi (dịch vụ, mặt hàng) khi chưa xoá (2 chỉ mục một phần). Có `tenant_id` + RLS + đủ cột chuẩn. Chỉ để điền sẵn khi ghi tiêu hao |
| `stock_issue.encounter_id`, `clinical_order_item_id`, `encounter_service_item_id`, `performed_by` | Phiếu xuất loại `SERVICE_CONSUMPTION` gắn lượt khám, dòng dịch vụ và người thực hiện | FK ghép `(tenant_id, …)`. CHECK `stock_issue_service_consumption_chk`: phiếu `SERVICE_CONSUMPTION` bắt buộc có lượt khám + người thực hiện + đúng MỘT dòng dịch vụ; loại khác để trống cả bốn cột |
| Chỉ mục duy nhất `stock_issue_consumption_order_item_uq` / `…_service_item_uq` | Mỗi dòng dịch vụ chỉ một phiếu tiêu hao hiệu lực | Một phần: `status = 'POSTED'` và chưa xoá. Đảo phiếu (`VOIDED`) thì ghi lại được; hai người ghi cùng lúc → một người bị 409 |

Quyền mới `service_consumption.read/record/reverse/norm/report` ở catalog quyền (không ở bảng nghiệp vụ). Phiếu tiêu hao KHÔNG sinh hoá đơn, `sell_price` = 0, chỉ ghi giá vốn lô; không đụng lãi gộp.

### 3.24 Yêu cầu cấp hàng theo cấp (v1.97, `docs/DECISIONS.md` #298, giai đoạn 1)

Migration `20261112150000_stock_request`. Chi nhánh KẾ THỪA qua kho xin/kho cấp (không có cột `branch_id`, đúng khuôn `stock_transfer` #233). Số đã cấp/đã nhận của dòng SUY RA từ `stock_transfer_line.request_line_id`, không lưu trùng.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `stock_request` | Phiếu yêu cầu cấp hàng | `request_no` (YCCH), `requesting_warehouse_id` (kho xin), `supplying_warehouse_id` (kho cấp, suy ra theo cấp), `status` (DRAFT/SUBMITTED/ACCEPTED/IN_PROGRESS/COMPLETED/REJECTED/CANCELLED/WITHDRAWN), `priority`, `needed_by` DATE, `parent_request_id` (chuỗi xin lên), `supplier_update_pending`; CHECK 2 kho khác nhau, lý do bắt buộc khi từ chối/huỷ; RLS. |
| `stock_request_line` | Dòng yêu cầu | `requested_qty` (đơn vị cơ sở), `requester_stock_snapshot`, `fulfil_status` (PENDING/WAITING_STOCK/ALLOCATED/REJECTED/WITHDRAWN), `decision_reason`, `wait_expected_date`, `wait_child_request_id`, `added_after_accept`, `withdraw_*`; chỉ mục duy nhất một phần (request, drug) khi chưa xoá; CHECK lý do bắt buộc. |
| `stock_request_event` | Diễn biến hiển thị (chỉ thêm) | `event_type`, `actor_id`, `message` (tiêu đề), `meta` JSONB (`detail`). |
| `stock_transfer.request_id`, `stock_transfer_line.request_line_id` | Nối phiếu điều chuyển sinh ra từ yêu cầu | NULL với phiếu lập tay; FK ghép `(tenant_id, …)`. |

Enum DB mới: `stock_request_status`, `stock_request_priority`, `stock_request_line_status`; `PrintDocumentType` thêm `STOCK_REQUEST`. Quyền mới `stock_request.create/read/approve`; công tắc `tenant_setting` `stock_request_enabled` (mặc định bật).

### 3.25 Đơn đặt hàng NCC (v1.98, `docs/DECISIONS.md` #298 bổ sung, giai đoạn 2)

Migration `20261113090000_purchase_order` (FORCE RLS ngay trong migration). Chi nhánh KẾ THỪA qua kho nhận (không có cột `branch_id`, đúng khuôn `stock_request`/`stock_transfer`). Số đã nhận của dòng đơn SUY RA từ các dòng phiếu nhập ĐÃ DUYỆT (`stock_receipt_line.purchase_order_line_id`, phiếu `POSTED` chưa bị huỷ), không lưu trùng.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `purchase_order` | Đơn đặt hàng NCC | `order_no` (DDH), `supplier_id`, `warehouse_id` (kho nhận), `status` (DRAFT/PENDING_APPROVAL/REJECTED/APPROVED/ORDERED/PARTIALLY_RECEIVED/RECEIVED/CLOSED/CANCELLED), `expected_date` DATE, `note`, `total_amount` BIGINT (snapshot tổng dự kiến), các cặp `*_at`/`*_by` (gửi duyệt, duyệt, đặt NCC, từ chối, huỷ, đóng); CHECK lý do bắt buộc khi Từ chối/Huỷ/Đóng và rỗng ở trạng thái khác. |
| `purchase_order_line` | Dòng đơn | `drug_id`, `unit_code` (đúng đơn vị đã chọn, Phiếu nhập liên kết dùng lại), `quantity` > 0, `expected_unit_cost` BIGINT tuỳ chọn, `line_note`; chỉ mục duy nhất một phần (order, drug) khi chưa xoá. |
| `stock_receipt.purchase_order_id`, `stock_receipt_line.purchase_order_line_id` | Nối Phiếu nhập kho với đơn | NULL với phiếu lập tay; FK ghép `(tenant_id, …)`. |
| `stock_request_line.wait_purchase_order_id` + `withdraw_requested_at/by/reason` | Dòng yêu cầu cấp hàng chờ hàng của đơn + "Yêu cầu rút" | CHECK có lý do khi có thời điểm yêu cầu rút. |

Enum DB mới: `purchase_order_status`; `PrintDocumentType` thêm `PURCHASE_ORDER`. Quyền mới `purchase_order.create/read/approve` (mặc định chỉ clinic_admin); 3 khoá `tenant_setting`: `branch_purchasing_enabled` (mặc định bật), `branch_purchase_needs_main_approval` (tắt), `allow_over_receipt` (tắt).
