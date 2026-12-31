# Security & Audit — NEXAMed

## Mô hình phân quyền: RBAC + Data Scope (thay thế mô hình vai trò cứng)

**Quyết định 2026-08-08** (xem `docs/DECISIONS.md` #013-#016): thay mô hình "5 vai trò cứng, quyền hardcode trong service" bằng RBAC kết hợp phạm vi dữ liệu (Data Scope) cấu hình qua bảng, cộng cơ chế break-glass. Chi tiết bảng/migration xem `data-model.md`. Phần này mô tả **quy tắc nghiệp vụ**.

### Bảng cốt lõi

- `role` — vai trò, theo tenant (mỗi tenant có bản sao riêng, cho phép `clinic_admin` tạo vai trò tuỳ biến sau này). Seed sẵn 5 vai trò mặc định (`is_system_default = true`) khi tenant được tạo: `receptionist`, `nurse`, `doctor`, `clinic_admin`, `system_admin`. **Từ 07/10/2026 (`docs/DECISIONS.md` #215) thêm 2 vai trò hệ thống `lab_technician` (Kỹ thuật viên xét nghiệm) và `imaging_technician` (Kỹ thuật viên CĐHA & Thăm dò chức năng)** — chỉ `lab_result`/`imaging_result` read+enter (không `approve`); tenant cũ được tạo tự động lúc API khởi động. Quyền `paraclinical_result.*` đã tách thành `lab_result.*` và `imaging_result.*` (xem/nhập/duyệt) để ẩn/hiện menu theo nhóm.
- `permission` — danh mục hành động, **toàn hệ thống** (giống `icd10_catalog`, không có `tenant_id`, seed sẵn, không do phòng khám tự định nghĩa). Định dạng `<module>.<action>`, ví dụ `clinical_note.sign`.
- `role_permission` — ma trận: `(tenant_id, role_id, permission_id) → data_scope`.
- `department` — khoa/phòng trong 1 tenant, phục vụ scope `department`. v1 phần lớn phòng khám không dùng (1-3 bác sĩ, không chia khoa), nhưng bảng luôn tồn tại.

### Data Scope (4 mức — **không có mức `branch`**, xem `docs/DECISIONS.md` #013)

| Scope | Ý nghĩa |
|---|---|
| `none` | Không được phép |
| `created` (#323, chỉ `appointment.read/update/cancel`, cần bật công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo") | Thấy ô bận của mọi lịch nhưng chỉ xem/sửa được chi tiết lịch do chính mình tạo (`created_by`); lịch người khác bị xoá họ tên/SĐT/mã/nguồn/lý do ngay ở máy chủ. Công tắc tắt = coi như `global` |
| `personal` | Chỉ bản ghi do mình tạo hoặc được gán phụ trách (`owner_id`/`assigned_to` — với `encounter` là `doctor_id`, với `vital_sign`/`clinical_note` kế thừa `encounter.doctor_id`) |
| `department` | Toàn bộ bản ghi của khoa/phòng mình trực thuộc (`user_account.department_id`) |
| `global` | Toàn bộ dữ liệu trong tenant |

**Mỗi quyền chỉ nhận những mức có lọc dữ liệu thật** (`docs/DECISIONS.md` #355): khai ở `NARROW_SCOPES_BY_PERMISSION` (`packages/shared/src/data-scope.ts`), quyền không khai thì chỉ `none`/`global`. Thêm mức cho một quyền thì MỌI route của quyền đó phải truyền `req.dataScope` xuống service và có test HTTP bằng tài khoản khác; `data-scope-coverage.spec.ts` bắt route bị quên.

Không có mức `branch` — v1 một phòng khám một địa điểm (`docs/product/prd.md`, PRD Q6 đã hoãn đa chi nhánh). Nếu sau này cần đa chi nhánh, thêm scope `branch` giữa `department` và `global`, không đổi 4 mức hiện có.

> **Cập nhật 2026-08-25 (`docs/DECISIONS.md` #075)**: hướng đa chi nhánh **đã chốt** — `tenant` = công ty, chi nhánh là `branch` bên trong (mô hình B), bệnh nhân + mã dùng chung toàn công ty. Mức `branch` vẫn **chưa hiện thực** (chỉ code khi có khách chuỗi thật), nhưng nay đã biết trước hình dạng: chèn giữa `department` và `global` đúng như dòng trên. Xem ràng buộc thiết kế bắt buộc ở `docs/Deploy.md` Phần 0.1.

> **Cập nhật 13/10/2026 (`docs/DECISIONS.md` #231)**: tầng chi nhánh Đợt 1 đã hiện thực nhưng **KHÔNG thêm mức `data_scope='branch'`** (đảo ý dòng trên, chủ dự án duyệt): phân quyền giữ đúng 4 mức; chi nhánh là chiều lọc riêng — `user_branch` quyết định tài khoản vào được chi nhánh nào, phiên mang `branchId` hiện hành (claim `bid`, đổi bằng `POST /auth/switch-branch`, ghi audit `auth.branch_switched`), repository lọc `branch_id`. Quyền mới `branch.read`/`branch.manage` (mặc định chỉ `clinic_admin`). **Đợt 3 (15/10/2026, #235)**: thêm `company_report.read` ("Xem báo cáo toàn công ty", mặc định chỉ `clinic_admin`) — quyền DUY NHẤT cho phép gộp nhiều chi nhánh ở Báo cáo dòng tiền / Sổ quỹ / Nhập-Xuất-Tồn (chỉ mở rộng phạm vi, vẫn cần quyền xem của chính báo cáo); xuất Excel ghi audit kèm `resolvedBranchIds`. Đổi chi nhánh của tài khoản thu hồi mọi phiên đang mở.

### Ma trận mặc định seed cho 5 vai trò hệ thống

Seed cụ thể nằm trong `apps/api/prisma/seed/permissions.seed.ts` (nguồn sự thật) — bảng dưới đây tóm tắt để đọc nhanh, **không tự suy ra ma trận khác khi seed đã tồn tại**:

| Permission | receptionist | nurse | doctor | clinic_admin | system_admin |
|---|---|---|---|---|---|
| `patient.read` | global | global | global | global | none |
| `patient.create` | global | none | none | global | none |
| `patient.update` | global | none | global | global | none |
| `patient.merge` | none | none | none | global | none |
| `patient.export_medical_record` (S6-06, xuất bệnh án PDF) | none | none | global | global | none |
| `appointment.read` (nurse chỉ có quyền đọc, chốt 01/10/2026 #209) | global | global | personal | global | none |
| `appointment.create/update/cancel` | global | none | personal | global | none |
| `encounter.read` | global | global | global | global | none |
| `encounter.read_clinical` (#223, xem NỘI DUNG lâm sàng: màn khám, chi tiết lượt khám, tab Lịch sử khám) | none | global | global | global | none |
| `leave_request.read` / `.create` (#224, xem + xin nghỉ cho CHÍNH MÌNH, rút đơn) | personal (lễ tân/điều dưỡng/bác sĩ) | personal | personal | global (`read`) / personal (`create`) | none |
| `leave_request.approve` / `.file_on_behalf` (#224, duyệt/từ chối/huỷ đơn đã duyệt, ghi nghỉ hộ) | none | none | none | global | none |
| `work_shift_assignment.approve` (#225, duyệt/trả lại bảng đăng ký ca theo tháng) | none | none | none | global | none |
| `shift_swap.read` / `.create` (#225, xem + gửi/xác nhận/từ chối/huỷ đổi ca) | personal | personal | personal | global (`read`) / personal (`create`) | none |
| `lab_result.enter`/`.approve` và `imaging_result.enter`/`.approve` (#234, thêm vào `.read`: ĐIỀU KIỆN xem NỘI DUNG kết quả theo bệnh nhân ở tab "Kết quả cận lâm sàng" — máy chủ kiểm, lễ tân chỉ có `.read` nên 403) | none | global (`enter`) | global (`enter`, `approve`) | global | none |
| `encounter.create` | global | none | none | global | none |
| `encounter.update` | none | none | personal | none | none |
| `encounter.cancel` | global | none | personal | global | none |
| `vital_sign.create` | none | global | personal | none | none |
| `diagnosis.create/sign` | none | none | personal | none | none |
| `clinical_note.create/update/sign` | none | none | personal | none | none |
| `prescription.create/sign/print` | none | none | personal | none | none |
| `clinic_config.read/update` | none | none | none | global | none |
| `user_account.read/manage` | none | none | none | global | global |
| `role_permission.manage` | none | none | none | global | none |
| `audit_log.read` | none | none | none | global | global |
| `reference_catalog.read` | global | global | global | global | none |
| `reference_catalog.manage` | none | none | none | global | none |

Lý do `doctor.encounter.read = global` (không phải `personal`+break-glass như ví dụ minh hoạ chung của ngành): PRD yêu cầu P0 **ENC-01** — bác sĩ phải xem được toàn bộ tiền sử khám của bệnh nhân ngay khi vào màn hình khám, kể cả lượt khám trước do bác sĩ khác phụ trách (phòng khám 1-3 bác sĩ, thường thay nhau khám cùng bệnh nhân). Bắt break-glass cho thao tác này sẽ phá vỡ chính giá trị cốt lõi sản phẩm. Break-glass dành cho tình huống **thật sự ngoài phạm vi công việc thường ngày** — xem mục dưới.

**Sprint 3 (Tiếp nhận) — vá 2 lỗ hổng ma trận seed từ S1-04b, ghi lại vì đây là thay đổi trên ma trận đã "chốt" trước đó (`docs/DECISIONS.md`)**:
- Thêm 3 permission mới `encounter.create`/`encounter.update`/`encounter.cancel` — ma trận cũ chỉ có `encounter.read`, chưa từng tính actor nào thực sự TẠO hay CHUYỂN TRẠNG THÁI encounter (module này chưa tồn tại lúc S1-04b seed ma trận mặc định). `encounter.create` (check-in, module `reception`) chỉ receptionist/clinic_admin — không phải bác sĩ, khớp PRD REC-01 (lễ tân tiếp nhận). `encounter.update` ("bắt đầu khám") chỉ bác sĩ, `personal` (chỉ lượt khám của chính mình) — mirror `appointment.update`. `encounter.cancel` ("bỏ về") mirror `appointment.cancel`.
- Đổi `encounter.read`/`vital_sign.create` của **nurse** từ `personal`→`global`: theo định nghĩa `personal` ở trên (chủ = `doctor_id`), điều dưỡng không phải bác sĩ nên scope `personal` trên 2 permission này **chưa từng thật sự cho phép truy cập gì** kể từ khi seed lần đầu (luôn tương đương `none` trên thực tế) — không phải một hành vi cố ý đã kiểm chứng. Đổi sang `global` vì phòng khám 1-3 bác sĩ, một điều dưỡng phục vụ mọi bác sĩ trong ca trực — cùng lý do `doctor.encounter.read=global` đã chốt ở trên. Đồng thời thêm `receptionist.encounter.read=global` (trước là `none`) để lễ tân xem được hàng đợi Tiếp nhận (chính là danh sách encounter `CHECKED_IN`/`IN_CONSULTATION`) — không phải dữ liệu lâm sàng nhạy cảm (chẩn đoán/ghi chú SOAP vẫn chưa cấp quyền nào ở đây, thuộc module Khám bệnh chưa xây).
- **Tenant cũ (dev)**: 3 permission mới tự được `syncRolePermissionsForAllTenants()` (chạy mỗi lần API khởi động) thêm vào — không cần vá thủ công. Nhưng scope ĐÃ ĐỔI của nurse (2 dòng đã tồn tại) sẽ KHÔNG được sync tự động sửa (hàm này cố ý chỉ-thêm, không sửa/xoá dòng đã có, để không đè tuỳ biến ADM-07 tương lai) — đã vá thủ công 1 lần cho các tenant dev hiện có bằng `UPDATE role_permission`, ghi lại ở `docs/DECISIONS.md`.

**`doctor.patient.update = global` (2026-08-20, xem `docs/DECISIONS.md`)**: thêm mới — màn hình khám có mục "Tiền sử dị ứng" (nhóm "Tiền sử") đọc/ghi thẳng `patient.allergyNote`, không lưu riêng cho từng lượt khám. `global` (không phải `personal`) vì hệ thống chưa có quyền theo từng trường riêng — bác sĩ có `patient.update` sẽ sửa được TOÀN BỘ hồ sơ hành chính qua `PATCH /patients/:id` hiện có, không chỉ riêng trường dị ứng, cùng mức receptionist/clinic_admin. Tenant cũ tự vá qua `syncRolePermissionsForAllTenants()` (chỉ thêm dòng thiếu, không đổi dòng đã tồn tại — dòng này là MỚI thêm nên tự vá được, khác trường hợp nurse ở trên).

**"Hàng đợi ảo" — "Nhận ca" tái dùng `encounter.update` (`personal`, đã có), KHÔNG thêm permission mới (`docs/DECISIONS.md` #064)**: pull một ticket đang chờ trong hàng chờ chung Khoa (`encounter.doctor_id IS NULL`) coi là một dạng "Bắt đầu khám" khác — cùng permission, cùng scope `personal`. Guard vẫn kiểm bình thường qua `role_permission`; ràng buộc "chỉ bác sĩ CÙNG Khoa với ticket mới claim được" nằm ở tầng service (`EncounterService.startConsultation()`, so `department_id` của actor với của ticket), không phải một scope/permission riêng — cùng tinh thần "không hardcode theo vai trò, luôn tra `role_permission`" nhưng ràng buộc theo-Khoa là quy tắc nghiệp vụ cụ thể của tính năng này, không phải một mức data_scope tổng quát mới. `GET /departments/options` (chiếu tối thiểu `{id,name}` cho khu vực Điều phối lúc Tiếp nhận) dùng lại `reference_catalog.read` thay vì `user_account.read` — đúng lý do đã áp dụng cho `GET /appointments/doctors` (#030): lễ tân/bác sĩ/điều dưỡng có `reference_catalog.read` nhưng không có `user_account.read`.

**`reference_catalog.*` (`docs/DECISIONS.md` #037)**: danh mục dùng chung Dân tộc/Quốc tịch — toàn hệ thống, không `tenant_id`, không cách ly theo tenant (chấp nhận có ý thức ở v1 on-premise một tenant/instance, xem ghi chú trong `data-model.md`). `PermissionGuard` áp dụng bình thường (không lệch pattern) nhưng **không** gắn `entityIdParam` cho `PATCH`/`DELETE` — break-glass không có ý nghĩa với dữ liệu không có chủ sở hữu/không nhạy cảm lâm sàng, `none` bị chặn hẳn.

**Thu ngân cơ bản (Sprint 5/6, BIL-01→04) — 3 permission mới `invoice.read`/`invoice.update`/`invoice.print`, cả 3 chỉ `global` cho `receptionist`/`clinic_admin`** (không có bác sĩ/điều dưỡng — đúng khung PRD mục 4.7 "Là lễ tân..."). **Không có `invoice.create` riêng** — phiếu thu luôn tạo tự động kèm `encounter.create` (check-in/tiếp nhận trực tiếp, cùng transaction), không có endpoint tạo riêng nên không cần permission riêng. Tenant cũ tự vá qua `syncRolePermissionsForAllTenants()` (chỉ thêm dòng thiếu, 3 dòng này đều MỚI nên tự vá được, không rơi vào trường hợp phải vá tay như nurse ở trên).

**Ký hồ sơ khám (Sprint 5, S5-02/03, `docs/DECISIONS.md` #089) — thêm permission mới `diagnosis.sign` (`personal`, chỉ `doctor`)**, đối xứng `clinical_note.sign` đã seed sẵn từ S1-04b nhưng chưa từng dùng tới cho lượt tính năng này. Dùng làm quyền gác cho `POST .../diagnoses/amend` (đính chính) — mirror cách `prescription.sign` tái dùng cho cả hành động ký lẫn đính chính, không tách permission riêng cho "amend". Bản thân việc KÝ (side-effect của "Hoàn tất khám") không kiểm riêng permission này — vẫn gác bởi `encounter.update` sẵn có. Tenant cũ tự vá qua `syncRolePermissionsForAllTenants()` (dòng mới, tự vá được).

### Break-glass (phá kính — vượt quyền tạm thời)

Áp dụng khi một request bị chặn bởi scope `personal`/`department` (ví dụ điều dưỡng cần xem ghi chú của một lượt khám không do mình phụ trách trong ca trực đột xuất).

- Bị chặn → API trả `403` kèm `breakGlassAvailable: true` thay vì `403` thường.
- Client gọi endpoint break-glass riêng: nhập **lại mật khẩu đăng nhập** (Argon2id verify — không thêm PIN riêng, xem `docs/DECISIONS.md` #014) + lý do bắt buộc (free text, tối thiểu ý nghĩa — ví dụ "cấp cứu").
- Tạo bản ghi `break_glass_session` (`actor_id`, `entity_type`, `entity_id`, `reason`, `expires_at` = `occurred_at + 2 giờ`, cấu hình được qua `tenant_setting`).
- Trong thời hạn, request tới đúng `(actor_id, entity_type, entity_id)` được cho qua, ghi thêm dòng `audit_log` action `break_glass.access` mỗi lần dùng phiên.
- Gọi `NotificationPort` báo `clinic_admin`/`system_admin` — **v1 adapter vẫn no-op** (chỉ ghi log), gửi thật (SMS/Zalo) là việc của giai đoạn sau khi `NotificationPort` có adapter thật (xem `docs/DECISIONS.md` #015). Không tự ý cài adapter thật ở v1.
- `break_glass_session` append-only như `audit_log` — không sửa/xoá.

### Mã bệnh hạn chế xem (`docs/DECISIONS.md` #373)

- Mọi nơi trả mã hoặc tên bệnh **kèm danh tính người bệnh** phải đi qua `RestrictedDiagnosisService` (`apps/api/src/modules/restricted-diagnosis/`): che trước khi trả, không để web tự che. Thêm màn hình, báo cáo hoặc tệp Excel mới có chẩn đoán thì thêm ca vào `restricted-diagnosis-http.spec.ts`.
- Lưu danh sách bệnh thì giữ lại mã người gửi không thấy; lọc theo mã thì loại lượt bị che.
- Chỉ trả chẩn đoán đủ để in khi người gọi có quyền in đúng chứng từ đó, kèm dòng nhật ký.
- Không ghi mã bệnh vào nhật ký.

Nguyên tắc chung: quyền kiểm ở tầng service/repository (guard đọc `role_permission` + lọc theo `data_scope`), không chỉ ẩn nút trên UI. `system_admin` **không** có `patient.read`/`encounter.read` nào ở mức nào — không có đường tắt xem dữ liệu lâm sàng thường trực, chỉ qua break-glass như mọi vai trò khác.

**Hiện thực (chốt ở S2-01, `apps/api/src/common/permission.guard.ts`)**: `PermissionGuard` + decorator `@RequirePermission(module, action, { entityIdParam? })`. Guard gộp `data_scope` từ mọi vai trò user đang giữ (`maxDataScope`, lấy scope rộng nhất — `packages/core/src/rbac/data-scope.ts`); `none`/không có dòng `role_permission` nào → nếu route có `entityIdParam` thì thử `BreakGlassService.tryConsume()`, không có phiên hợp lệ thì `403` với `error.details.breakGlassAvailable: true`; route list/create không có `entityIdParam` nên bị chặn `none` là chặn hẳn, không break-glass được (đúng tinh thần "break-glass áp dụng khi bị chặn bởi scope cho một bản ghi cụ thể"). Scope khác `none` (`personal`/`department`/`global`) được gắn vào `req.dataScope` cho service/repository tự quyết định có cần lọc thêm hay không — **giới hạn đã biết**: các bảng chưa có khái niệm "chủ sở hữu" rõ ràng trong tài liệu này (ví dụ `patient`) coi `personal`/`department` tương đương `global` (không lọc), vì ma trận mặc định seed sẵn (`packages/core/src/rbac/permissions.ts`) không dùng hai scope đó cho các permission như vậy — chỉ trở thành vấn đề thật nếu `clinic_admin` tự cấu hình vai trò tuỳ biến qua ADM-07 (P1, chưa hiện thực).

## Xác thực

- JWT access token 15 phút + refresh token httpOnly cookie, xoay vòng mỗi lần refresh. Token vừa xoay gửi lại trong 30 giây nhận đúng token kế nhiệm; quá 30 giây thì coi là lộ và thu hồi mọi phiên; phiên bị thu hồi vì lý do khác chỉ bị từ chối (docs/DECISIONS.md #371).
- Mật khẩu hash Argon2id. Không dùng bcrypt/MD5/SHA cho mật khẩu.
- Khoá tài khoản khi đăng nhập sai (docs/DECISIONS.md #239, sửa #259; nguồn sự thật `packages/core/src/iam/lockout.ts`): **nhân viên** — từ **máy LẠ**: 5 lần sai trong 15 phút → khoá 5 phút, rồi 15, rồi 30 phút (mỗi bậc cần đủ 5 lần sai mới), sau lần khoá 30 phút sai thêm MỘT lần → khoá vĩnh viễn, chỉ người có quyền `user_account.unlock` (cùng chi nhánh) hoặc đặt lại mật khẩu mới gỡ được; bậc khoá KHÔNG tự hạ theo thời gian. **Khoá này CHỈ chặn máy lạ** (chống người khác gõ sai để tê liệt tài khoản): "máy quen" = trình duyệt đã đăng nhập đúng và giữ cookie ký `nx_dev_<userId>` (HMAC từ `JWT_SECRET`, gắn với mật khẩu hiện tại, 180 ngày) vẫn đăng nhập được, và đăng nhập ĐÚNG từ máy quen gỡ mọi khoá (nhật ký `auth.account_unlocked_by_trusted_device`). Máy quen gõ SAI đếm riêng: 10 lần/15 phút → khoá tạm 15 phút (chặn mọi máy), KHÔNG BAO GIỜ vĩnh viễn. **Người vận hành nền tảng** — khoá cố định 60 phút (đã có OTP). Khi bị khoá phải báo cụ thể số phút cho người dùng. **Giới hạn tần suất (#258)**: đăng nhập/break-glass 10 lần/phút theo TÀI KHOẢN + trần theo IP + công ty (SaaS 30, một công ty 60, `LOGIN_IP_LIMIT_PER_MINUTE`); tra cứu bệnh nhân 50/phút theo NGƯỜI DÙNG — không chỉ theo IP vì nhân viên một phòng khám dùng chung IP (router văn phòng; Docker Desktop trên Windows che IP máy trạm).
- Đổi vai trò hoặc chuyển tenant thu hồi toàn bộ phiên đang mở.
- JWT chứa `tenantId`; middleware set `app.current_tenant_id` cho phiên DB từ giá trị này (xem `multi-tenancy.md`).
- **Người vận hành nền tảng SaaS** (docs/DECISIONS.md #237) tách hẳn tài khoản phòng khám: bảng `platform_operator`, đăng nhập mật khẩu Argon2id + OTP TOTP (bí mật mã hoá AES-256-GCM), token riêng `typ: platform_access` 60 phút không refresh, khoá tạm 5 lần sai (cả OTP), chỉ trên tên miền quản trị; không xem dữ liệu bệnh nhân, không đăng nhập thay; mọi thao tác ghi `platform_audit_log` (append-only).

## Dữ liệu định danh

- Mã hoá at-rest AES-256-GCM (khoá từ `ENCRYPTION_KEY`): `patient.national_id`, `insurance_card.card_no`, file đính kèm.
- Tra cứu theo giá trị mã hoá dùng cột hash riêng; không giải mã hàng loạt để so sánh.
- Không đưa PII/PHI vào: log ứng dụng, message lỗi trả client, URL/query string, tên file export, hệ thống giám sát bên thứ ba.
- Export dữ liệu ghi audit kèm phạm vi bản ghi và lý do export.

## Audit log

Ghi bắt buộc cho: đăng nhập/đăng xuất, **xem hồ sơ bệnh nhân**, tạo/sửa/soft-delete dữ liệu lâm sàng, ký ghi chú và đơn thuốc, chuyển trạng thái encounter, in đơn, gộp hồ sơ, đổi vai trò người dùng, sửa `role_permission`, dùng break-glass (`break_glass.request`, `break_glass.access`), export.

Bảng `audit_log` append-only: không endpoint nào sửa/xoá. Quyền DB của app user (`nexamed_app`) là `INSERT`+`SELECT`, cộng **duy nhất 1 ngoại lệ đã chốt** (S5-05, `docs/DECISIONS.md` #091): `GRANT DELETE` phục vụ job nền xoá "System Log" quá hạn (xem mục "Lưu trữ" dưới đây) — quyền này CHỈ được dùng qua đúng 1 chỗ code (`AuditLogRepository.purgeSystemLogsOlderThan()`, `WHERE` ép cứng theo entityType + cutoff), không controller/endpoint nào gọi tới. Ghi audit nằm cùng transaction với thao tác nghiệp vụ — ghi audit lỗi thì rollback thao tác.

**Cách hiện thực (chốt ở S1-05, xem `docs/DECISIONS.md`)** — hai đường tuỳ loại thao tác, vì một interceptor HTTP không thể tham gia vào transaction Prisma mà service tự mở/đóng bên trong chính nó:

- **Thao tác ghi** (login, break-glass, tạo/sửa/soft-delete dữ liệu lâm sàng...): gọi tường minh `writeAuditLog(tx, tenantId, {...})` (`apps/api/src/infrastructure/persistence/audit-log.helper.ts`) ngay bên trong transaction service đang mở qua `UnitOfWorkService` — cùng transaction, đúng yêu cầu "ghi audit lỗi thì rollback thao tác". Ví dụ: `apps/api/src/modules/iam/auth.service.ts`, `break-glass.service.ts`.
- **Thao tác xem** (`GET`, không có transaction nghiệp vụ nào để đồng bộ cùng — bản thân việc xem không ghi gì): áp `@AuditView('entityType')` (`apps/api/src/common/audit-view.decorator.ts`) lên handler + `@UseInterceptors(AuditViewInterceptor)` (`apps/api/src/common/audit-view.interceptor.ts`). Interceptor tự mở transaction riêng của nó sau khi handler trả về thành công, ghi `<entityType>.viewed`; request lỗi thì không ghi; ghi audit tự nó lỗi thì lỗi đó nổi lên thành response lỗi, không nuốt.

**Lưu trữ 2 tầng (chốt S5-05, `docs/DECISIONS.md` #091, `packages/core/src/audit/log-retention.ts`)**: "Log nghiệp vụ" (gắn hồ sơ bệnh án — `entityType` `patient`/`encounter`/`appointment`/`invoice`/`vital_sign`, và mọi `entityType` chưa biết trong tương lai — mặc định AN TOÀN) giữ **VĨNH VIỄN**, thời hạn cụ thể theo quy định bệnh án vẫn CHƯA chốt với pháp lý (PRD Q1) nên chưa có job xoá nào đụng tới nhóm này. "System Log" (`user_account`/`role`/`reference_catalog`/`allergen`/`allergen_group`/`department`/`department_type`/`room`/`floor`/`exam_station`/`drug`/`doctor_room_session`/`tenant`/`technical_service`/`lab_indicator`/`result_template`/`service_package`/`price_list`/`supplier`/`warehouse`/`cash_account`/`prescription_template`/`print_template` (nhóm danh mục thêm 07/10/2026, #213) — thuần vận hành hệ thống, không phải hồ sơ bệnh án) chỉ giữ 90 ngày, xoá qua `SystemLogPurgeJob` (`@Cron`, `apps/api/src/modules/audit/`). Thêm `entityType` mới cho domain business KHÔNG cần sửa gì (mặc định rơi vào nhóm giữ vĩnh viễn); muốn xếp vào "System Log" phải chủ động thêm vào danh sách trong `log-retention.ts`.
`auth.refresh` (làm mới phiên thường) **không ghi audit_log** (quá thường xuyên, không phải một lượt truy cập mới có ý nghĩa) — `auth.refresh_reuse_detected` (sự cố bảo mật) vẫn ghi như cũ.

## Chữ ký số (chưa triển khai ở v1)

v1 dùng chữ ký logic: `signed_at` + `signed_by` + ghi audit. Cột `signature_payload` và `SignaturePort` đã để sẵn, adapter hiện tại là no-op. Không tự ý tích hợp CA, không tự chọn chuẩn ký (PKCS#7, XAdES) — chờ chốt với nghiệp vụ, vì lựa chọn này ảnh hưởng tới định dạng lưu và quy trình xuất bệnh án.

## Ràng buộc khi viết code

- Không thêm endpoint trả danh sách bệnh nhân không phân trang hoặc không lọc `tenant_id`.
- Không `console.log` đối tượng `patient`, `encounter`, `prescription`.
- Không tắt guard ở môi trường dev bằng biến môi trường; dùng tài khoản seed đúng vai trò.
- File upload: chỉ nhận `pdf, jpg, png, dcm`; kiểm magic byte thay vì tin `Content-Type`; lưu ngoài web root; phục vụ qua signed URL có hạn.
- Rate limit riêng cho endpoint tra cứu bệnh nhân — chống dò dữ liệu bằng cách quét mã. Tính theo NGƯỜI DÙNG đã đăng nhập, không theo IP (#258).
- Không hardcode kiểm tra `role.name === 'doctor'` trong service/controller — luôn tra `role_permission` (permission + data_scope) qua guard dùng chung. Hardcode theo tên vai trò làm ma trận cấu hình được ở `role_permission` mất tác dụng.
- **Quy tắc trên áp dụng NGUYÊN VẸN cho `apps/web`, không chỉ backend** (bổ sung 2026-09-04 sau sự cố thật — xem `docs/DECISIONS.md` #119): TUYỆT ĐỐI không dùng `user.roles.includes('clinic_admin')`/`user.roles.some((r) => [...].includes(r))` để ẩn/hiện menu, nút, hay chặn route. Actor có thể giữ nhiều vai trò và quyền được gộp theo `maxDataScope` — kiểm tra PHẢI đi qua quyền thật (`useHasPermission`/`useDataScope`/`useHasAnyPermission`, `apps/web/src/features/auth/usePermission.ts`) đọc từ `currentUserSchema.permissions` (nguồn: `findAllPermissionsForUser()`, tính lúc login/`GET /auth/me`, khớp tuyệt đối logic `PermissionGuard`). Mọi route nghiệp vụ trong `router.tsx` phải bọc `RequirePermissionRoute`/`RequireAnyPermissionRoute` (`apps/web/src/features/auth/RequirePermissionRoute.tsx`) — ẩn menu không đủ, actor gõ thẳng URL vẫn phải bị chặn ở tầng route, không chỉ chờ từng API call trả 403 rải rác.
  - **Ngoại lệ CÓ CHỦ Ý, không phải sót**: gate theo TÊN VAI TRÒ vẫn hợp lệ khi đó là quyết định WORKFLOW đã chốt với chủ dự án (không phải proxy cho một quyền cụ thể) — ví dụ "Hàng đợi khám" chỉ dành cho bác sĩ dù điều dưỡng/lễ tân cũng có `encounter.read`. Các trường hợp này phải khai ở nguồn DUY NHẤT (`apps/web/src/features/auth/workflow-roles.ts`), dùng chung cho cả `Sidebar.tsx` lẫn route guard, kèm comment nêu rõ đây là quyết định nghiệp vụ. Lọc DANH SÁCH TÀI KHOẢN KHÁC theo `roleNames` (ví dụ dropdown chọn thu ngân) không thuộc quy tắc này — đó là lọc dữ liệu hiển thị, không phải chặn quyền của actor hiện tại.
- **Mọi hàm tra `role_permission`/`user_role` để quyết định quyền BẮT BUỘC lọc `deletedAt: null` ở CẢ 3 tầng**: dòng `role_permission`, dòng `user_role` lồng bên trong, và `role` (có thể bị ẩn qua "Vai trò & Phân quyền"). Thiếu 1 trong 3 khiến quyền đã thu hồi/vai trò đã gỡ vẫn còn hiệu lực vĩnh viễn — bug thật phát hiện 2026-09-04 ở `findScopesForUserPermission()` (nguồn tra quyền DUY NHẤT của `PermissionGuard`, ảnh hưởng MỌI endpoint được bảo vệ trong toàn hệ thống), xem test hồi quy `apps/api/src/infrastructure/persistence/permission-lookup.helper.spec.ts` và `docs/DECISIONS.md` #119. Viết hàm tra quyền mới (nếu thật sự cần, ưu tiên tái dùng `findScopesForUserPermission`/`findAllPermissionsForUser` có sẵn) phải có test hồi quy dạng "cấp quyền → xác nhận có; thu hồi qua soft-delete → xác nhận KHÔNG còn" — không chỉ test "cấp quyền thành công".
- **Test quét toàn bộ ma trận phân quyền** (`apps/api/src/common/permission-matrix-enforcement-http.spec.ts`, docs/DECISIONS.md #207) tự đi qua MỌI route: không token → 401; vai trò ma trận toàn "none" → 403 `PERMISSION_DENIED`; cấp đúng 1 quyền → mở đúng route của quyền đó, không cấp lan; thu hồi → chặn lại ngay. **Endpoint mới BẮT BUỘC khai `@RequirePermission`** (và controller phải có `PermissionGuard`) — chỉ route tự-phục vụ đăng-nhập-là-đủ mới được thêm vào `LOGIN_ONLY_ROUTES` trong spec đó, kèm lý do. Route `GET /print-templates/resolved` (#211) cố ý chỉ cần đăng nhập — mọi vai trò phải in được chứng từ; chỉ trả cấu hình in, không có dữ liệu nhạy cảm. Mục menu (`Sidebar.tsx`) phải gate theo ĐÚNG quyền của route guard tương ứng, không mượn quyền của mục cùng nhóm.
- **Quyền đi kèm** (docs/DECISIONS.md #208): trang/endpoint MỚI gọi thêm API đọc của module khác (danh mục, kho, quỹ, tài khoản...) phải thêm quyền đọc đó vào `PERMISSION_COMPANIONS` (`packages/core/src/rbac/permission-companions.ts`) để màn "Vai trò & Phân quyền" gợi ý cho vai trò tuỳ biến. Ưu tiên dùng endpoint tự-phục vụ tối thiểu (không đòi quyền quản trị) cho dữ liệu mọi nhân viên cần — đừng gọi `GET /clinic-settings` (đòi `clinic_config.read`) từ trang của vai trò không phải quản trị.
