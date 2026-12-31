# ERD — phần 3 (nhóm bảng mới từ 14/11/2026)

Phần tiếp của `docs/ERD-2.md` (file đó đã quá ngưỡng ~80 KB nên nhóm bảng mới ghi ở đây). Quy ước chung, 8 cột bắt buộc và nhóm bảng nền: xem `docs/ERD.md`.

### 3.26 Hình ảnh & Tài liệu của bệnh nhân (v1.99, `docs/DECISIONS.md` #299, giai đoạn 1)

Migration `20261113120000_patient_document` (FORCE RLS ngay trong migration). Tệp nằm NGOÀI DB (`StoragePort`, khoá `patient/<patientId>/documents/<uuid>.<ext>`); bảng chỉ giữ khoá lưu và thông tin hiển thị. Dữ liệu đi theo BỆNH NHÂN nên CHUNG cả công ty (xem được ở mọi chi nhánh); `branch_id` chỉ ghi chi nhánh nơi tải lên. Thư mục "ngày" KHÔNG có bản ghi: nhóm lúc đọc theo `upload_date` (ngày Việt Nam do server tính một lần). Chỉ thư mục tự tạo có bảng riêng.

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `patient_document` | Một tệp của bệnh nhân | `patient_id`, `branch_id` NOT NULL (FK ghép), `folder_id` NULL (thư mục tự tạo), `encounter_id` NULL, `category` (enum), `source_type` + `source_id` (UPLOAD = tải tay, không có nguồn; loại khác = dòng THAM CHIẾU chỉ đọc, giai đoạn 2), `storage_key`, `file_name` (tên gốc), `display_name` (sửa được, 1–200 ký tự), `content_type`, `size_bytes`, `sha256` NULL (64 ký tự hex), `note`, `uploaded_at`, `upload_date` DATE |
| `patient_document_folder` | Thư mục tự tạo của MỘT bệnh nhân (không lồng nhau) | `name` 1–60 ký tự; chỉ mục duy nhất `(tenant_id, patient_id, lower(btrim(name)))` khi chưa xoá mềm |

Enum DB mới: `patient_document_category` (PARACLINICAL, CLINICAL_PHOTO, CONTRACT, OTHER), `patient_document_source` (UPLOAD, PARACLINICAL_IMAGE, LAB_PARTNER_RESULT, INSURANCE_CARD, PATIENT_PHOTO). CHECK `(source_type = 'UPLOAD') = (source_id IS NULL)`. Xoá MỀM kèm `deleted_reason`, tệp trên đĩa giữ nguyên. Chỉ mục danh sách `(tenant_id, patient_id, upload_date DESC, id DESC)` khi chưa xoá.

Chỉ mục duy nhất một phần `patient_document_upload_name_key` `(tenant_id, patient_id, lower(btrim(display_name)))` khi `deleted_at IS NULL AND source_type = 'UPLOAD'` (migration `20261114100000_patient_document_name_unique`): không trùng tên tệp tải tay trong cùng bệnh nhân.

Quyền mới ở catalog quyền (không ở bảng nghiệp vụ), hai nhóm độc lập: `patient_document.read/upload/delete` (tệp lâm sàng: Kết quả cận lâm sàng, Ảnh lâm sàng, Khác) và `patient_contract.read/upload/delete` (Hợp đồng và giấy tờ). Sửa thông tin/xếp thư mục dùng quyền `upload` của nhóm. Gộp hồ sơ bệnh nhân chuyển mọi tệp và thư mục sang hồ sơ đích (thư mục trùng tên được nhập vào thư mục đích).

Giai đoạn 2 (v2.00, `docs/DECISIONS.md` #299 bổ sung 3): dòng THAM CHIẾU chỉ đọc (`source_type` ≠ UPLOAD) do máy chủ tự đối chiếu với nguồn mỗi lần mở trang đầu của tab — `PARACLINICAL_IMAGE` (ảnh/PDF của kết quả đã duyệt, kể cả PDF đối tác vì đã là một ảnh của kết quả; `source_id` = id `paraclinical_result_image`), `INSURANCE_CARD` (`source_id` = id thẻ, mặt trước/sau phân biệt bằng `storage_key`), `PATIENT_PHOTO` (`source_id` = id bệnh nhân). `LAB_PARTNER_RESULT` để sẵn, chưa dùng. Chỉ mục duy nhất một phần `patient_document_reference_key` `(tenant_id, patient_id, storage_key)` khi `deleted_at IS NULL AND source_type <> 'UPLOAD'` (migration `20261114120000_patient_document_reference_unique`): mỗi tệp gốc một dòng tham chiếu trong cùng bệnh nhân. Dòng mất nguồn bị gỡ mềm (`deleted_reason` = `source_removed`; `merged` khi gộp hồ sơ). Thẻ BHYT/ảnh đại diện lưu `branch_id` = chi nhánh mặc định nhưng không hiển thị chi nhánh. Không đổi cột.

Giai đoạn 3 (v2.01, `docs/DECISIONS.md` #299 bổ sung 4): `patient_document` thêm cột `thumbnail_key` TEXT NULL (migration `20261114150000_patient_document_thumbnail`) — khoá lưu ảnh thu nhỏ JPEG do trình duyệt tạo lúc tải lên, lưu cạnh tệp gốc (`…/<uuid>.thumb.jpg`); chỉ có giá trị với tệp tải tay là ảnh, NULL với PDF/DICOM, dòng tham chiếu và tệp tải trước giai đoạn 3. Trường Prisma tên `thumbKey`. Không thêm bảng. Công tắc "Dùng Hình ảnh & Tài liệu" nằm ở `tenant_setting` (key `patient_documents_enabled`), không đổi schema.

### 3.27 Nhập Excel — ghép tên có nhớ (v2.02, `docs/DECISIONS.md` #306, giai đoạn 3)

Migration `20261127100000_import_alias` (FORCE RLS ngay trong migration). Tên trong file Excel chưa khớp danh mục dùng chung thì người nhập chọn một mục có sẵn ở bước "Ghép tên"; lựa chọn được NHỚ để lần nhập sau tự ghép. Danh mục là chung cả công ty nên bảng cũng CHUNG cả công ty (không `branch_id`).

| Bảng | Vai trò | Đặc thù |
|---|---|---|
| `import_alias` | Một tên đã được ghép | `domain` (chỗ nhập, hiện chỉ `catalog`; các chỗ nhập sau — mặt hàng, ca, nhân viên — dùng lại bảng bằng domain riêng), `alias_key` (khoá tên chuẩn hoá, dạng `<danh mục>|<tên bỏ dấu, hạ chữ>`), `alias_label` (tên gốc trong file), `target_ref` (mã mục được ghép; KHÔNG khoá ngoại vì mục có thể bị ẩn sau đó — lúc nhập lại máy chủ bỏ qua lựa chọn đã nhớ nếu mục không còn dùng được) |

Chỉ mục duy nhất một phần `import_alias_key` `(tenant_id, domain, alias_key)` khi `deleted_at IS NULL`: một tên chỉ ghép với MỘT mục; đổi lựa chọn = cập nhật dòng (`version` + 1) bằng một câu lệnh `INSERT ... ON CONFLICT DO UPDATE` nguyên tử. Chỉ lựa chọn "mục có sẵn" được nhớ; "Tạo mới" không tạo dòng nhớ vì lần sau tên đã khớp đúng mục vừa tạo. Không có giao diện sửa/xoá lựa chọn đã nhớ ở giai đoạn này.

### 3.28 Loại phòng khám theo chi nhánh (v2.04, `docs/DECISIONS.md` #329, #330, gói Nhi khoa N0)

Migration `20261208090000_branch_enabled_specialties`: thêm cột vào bảng `branch` (đã có `tenant_id`/RLS, không tạo bảng mới).

| Cột | Kiểu | Đặc thù |
|---|---|---|
| `branch.enabled_specialties` | `TEXT[] NOT NULL DEFAULT '{general}'` | Loại phòng khám của chi nhánh: `general` (Đa khoa) hoặc `pediatric` (Nhi khoa). CHECK không rỗng. Bản đầu chọn MỘT loại; kiểu mảng để sau này một chi nhánh bật nhiều chuyên khoa mà không đổi cột. |

`encounter.specialty` (đã có) được ĐÓNG DẤU theo loại của chi nhánh lúc Tiếp nhận (`resolveEncounterSpecialty` ở `packages/shared/src/specialty.ts`); đổi loại sau chỉ áp cho lượt khám mới, lượt cũ giữ nguyên dấu. Đổi loại ghi nhật ký kiểm toán `branch.specialty_changed` (giá trị cũ/mới). Chi nhánh có sẵn tự nhận `{general}` nên không đổi hành vi công ty hiện hữu.

### 3.29 Tiền sử sinh + vòng đầu (v2.05, `docs/DECISIONS.md` #330, #331, gói Nhi khoa N1)

Migration `20261209090000_pediatric_birth_history`.

- `vital_sign.head_circumference_mm INTEGER NULL` + CHECK 1–800. Theo lượt khám (kế thừa chi nhánh qua `encounter`); máy chủ chỉ nhận khi `encounter.specialty` có khả năng vòng đầu (409 `SPECIALTY_NOT_ENABLED` nếu không).
- Bảng **`patient_birth_history`** — 1–1 với `patient`, theo BỆNH NHÂN nên CHUNG cả công ty (không có `branch_id`), đủ 8 cột bắt buộc + FORCE RLS + composite FK `(tenant_id, patient_id)`. Unique một phần `(tenant_id, patient_id) WHERE deleted_at IS NULL`.

| Cột | Kiểu | Đặc thù |
|---|---|---|
| `gestational_age_weeks` | SMALLINT NULL | CHECK 20–45 |
| `delivery_method` | TEXT NULL | MÃ mục danh mục `BIRTH_DELIVERY_METHOD` (không FK cứng, đúng khuôn `payment.method`); 3 mã seed `NORMAL`/`CESAREAN`/`ASSISTED`, mục thêm mới `CBxxxxx`. CHECK cố định đã bỏ ở migration `20261209100000_birth_delivery_method_catalog` |
| `birth_weight_gram` | INTEGER NULL | CHECK 300–8000 |
| `birth_length_mm` | INTEGER NULL | CHECK 200–700 |
| `birth_head_circumference_mm` | INTEGER NULL | CHECK 150–500 |
| `apgar_1`, `apgar_5` | SMALLINT NULL | CHECK 0–10 |
| `note` | TEXT NULL | CHECK ≤ 500 ký tự |

Mọi trường tuỳ chọn. Quyền riêng `patient_birth_history.read/update` (mặc định lễ tân, bác sĩ, quản trị). Ghi chỉ ở chi nhánh loại Nhi; gộp hồ sơ chuyển dòng sang hồ sơ đích khi đích chưa có.

## Kiểm soát liều khi kê đơn (`docs/DECISIONS.md` #334, 10/12/2026)

Migration `20261210090000_drug_dose_control` + `20261210100000_drug_dose_step`. Dữ liệu CHUNG cả công ty (thuộc danh mục thuốc, không `branch_id`). Hệ thống KHÔNG nạp sẵn quy tắc nào. Số liệu y tế lưu SỐ NGUYÊN: liều/hàm lượng ×1000, cân nặng gram, giờ nguyên.

- Cột mới của **`drug`**: `dose_strength_mg INTEGER NULL`, `dose_strength_per INTEGER NULL` (hàm lượng "mg trong mỗi N đơn vị liều", ×1000; CHECK cùng có hoặc cùng không, đều > 0), `dose_step_milli INTEGER NOT NULL DEFAULT 250` (bước liều ¼/0,5/0,1; CHECK IN (100, 250, 500)).
- Bảng **`drug_dose_rule`** — mỗi thuốc nhiều dòng, đủ 8 cột bắt buộc + FORCE RLS + composite FK `(tenant_id, drug_id)`; unique `(tenant_id, id)`; chỉ mục một phần `(tenant_id, drug_id) WHERE deleted_at IS NULL`. Sửa = thay cả bộ (soft-delete dòng cũ + tạo dòng mới).

| Cột | Kiểu | Đặc thù |
|---|---|---|
| `sort_order`, `label` | INTEGER, TEXT NULL | thứ tự hiển thị, tên nhóm |
| `age_from_value/unit`, `age_to_value/unit` | INTEGER + enum `dose_age_unit` (DAY/MONTH/YEAR) NULL | khoảng tuổi nửa mở [từ, đến); giá trị và đơn vị cùng có hoặc cùng không |
| `weight_from_gram`, `weight_to_gram` | INTEGER NULL | CHECK từ < đến |
| `kind` | enum `drug_dose_rule_kind` | PER_KG_PER_DAY / PER_KG_PER_DOSE / FIXED_PER_DOSE / CONTRAINDICATED |
| `dose_low`, `dose_high` | INTEGER NULL | mg/kg/ngày, mg/kg/lần hoặc mg/lần theo kind (×1000); CHECK thấp ≤ cao |
| `doses_per_day_min/max`, `min_interval_hours` | SMALLINT NULL | 1–24, 1–72 |
| `max_per_dose`, `max_per_day` | INTEGER NULL | trần mỗi lần (mg) và mỗi ngày (mg/kg hoặc mg theo kind), ×1000 |

CHECK `drug_dose_rule_kind_check`: CONTRAINDICATED chỉ có khoảng tuổi, KHÔNG có liều/trần; ba kiểu còn lại bắt buộc có liều thấp + cao. Chồng khoảng tuổi + cân nặng giữa các dòng cùng thuốc bị chặn ở tầng ứng dụng (422 `DRUG_DOSE_RULE_INVALID`).

## Lưới liều 1/20 (`docs/DECISIONS.md` #335, 10/12/2026)

Migration `20261210110000_dose_grid_twentieth`. Không đổi kiểu cột (NUMERIC(5,2) đủ chỗ cho 0,05); chỉ nới CHECK từ bội của ¼ sang bội của 1/20 (bội chung nhỏ nhất của ¼ và 0,1) để thuốc nước bước 0,1 mL lưu được liều như 4,1 hay 4,5. Bước liều thật của từng thuốc (¼/0,5/0,1) do máy chủ kiểm (`isDoseOnDrugGrid`), CHECK chỉ là chốt chặn thô nhất.

| Bảng | CHECK (sau migration) |
|---|---|
| `prescription_item` | `prescription_item_dose_grid_check` (đổi tên từ `prescription_item_dose_quarter_check`; 4 buổi ≥ 0, `* 20` nguyên) + `prescription_item_dose_mode_check` (`single_dose * 20` nguyên) |
| `prescription_template_item` | `prescription_template_item_dose_grid_check` (đổi tên từ `*_dose_quarter_check`) + `prescription_template_item_dose_mode_check` |
| `drug_dose_preset` | `drug_dose_preset_dose_check` (giữ tên, `* 20` thay `* 4`) |

## Kho hoạt chất, nhóm dị ứng chéo và tương tác thuốc (v2.08, `docs/DECISIONS.md` #338, 11/12/2026)

Hai migration viết tay, forward-only: `20261211100000_active_ingredient_atc_groups` và `20261211110000_drug_interaction`. Dữ liệu CHUNG cả công ty (không `branch_id`).

- **`reference_catalog`** thêm category `CROSS_ALLERGY_GROUP` (enum `reference_catalog_category`; 108 nhóm seed mã cố định như `BETA_LACTAM_PENICILLIN`, mục phòng khám thêm mã `NC…`) và 3 cột chỉ có ý nghĩa với `ACTIVE_INGREDIENT`/`CROSS_ALLERGY_GROUP`: `atc_code` TEXT NULL (CHECK `^[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$`, không bắt buộc), `cross_allergy_group_code` TEXT NULL (mã nhóm, không FK), `alt_names` TEXT[] NOT NULL DEFAULT '{}' (tên gọi khác, dùng khớp dị nguyên và nhập Excel). Nhóm mặc định nạp bằng seed ứng dụng vì Postgres không cho dùng giá trị enum mới trong cùng transaction với `ADD VALUE`.
- **`drug_interaction`** — đủ 8 cột bắt buộc, FORCE RLS `tenant_isolation`, unique `(tenant_id, id)`; unique một phần `(tenant_id, source_ref) WHERE source_ref IS NOT NULL`; chỉ mục `(tenant_id, tier) WHERE deleted_at IS NULL`.

| Cột | Kiểu | Đặc thù |
|---|---|---|
| `tier` | TEXT | CHECK `BYT` (nạp từ QĐ 5948/QĐ-BYT, NEXA cập nhật theo bản nâng cấp) hoặc `CLINIC` (phòng khám tự thêm) |
| `source_ref`, `source_version` | TEXT NULL | mã nguồn Bộ Y tế; CHECK tầng BYT luôn có `source_ref` và mức `CONTRAINDICATED`, tầng CLINIC không có |
| `side_a_label`/`side_b_label` | TEXT | nhãn hiển thị mỗi bên |
| `side_a_names`/`side_b_names` | TEXT[] | TÊN hoạt chất (khớp theo tên/tên khác, không FK vì nhiều hoạt chất Bộ Y tế chưa có trong danh mục công ty) |
| `side_a_group_codes`/`side_b_group_codes` | TEXT[] | mã Nhóm dị ứng chéo; CHECK mỗi bên có ít nhất một tên hoặc một nhóm |
| `severity` | TEXT | `CONTRAINDICATED` / `CAUTION` |
| `conditional` | BOOLEAN | cặp Bộ Y tế in đậm: chống chỉ định có điều kiện hoặc nên tránh |
| `mechanism`, `consequence`, `management` | TEXT NULL | nội dung giải thích và khuyến cáo |
| `is_active`, `disabled_reason`, `disabled_at`, `disabled_by` | BOOLEAN, TEXT, TIMESTAMPTZ, UUID | CHECK: đang tắt thì có lý do + thời điểm, đang bật thì không còn dấu vết tắt (tầng BYT chỉ tạm tắt/bật lại, không xoá) |

Quyền `drug_interaction.read`/`manage`. Excel nhập/xuất không có bảng riêng: nhập chỉ tạo cặp tầng CLINIC qua `DrugInteractionService.createInTx`.

## Thuốc bệnh nhân đang dùng ngoài phòng khám (v2.09, `docs/DECISIONS.md` #338, 11/12/2026)

Migration viết tay `20261212100000_patient_external_medication`. Bảng `patient_external_medication` — THEO BỆNH NHÂN, chung cả công ty (không `branch_id`), đủ 8 cột bắt buộc, FORCE RLS `tenant_isolation`, unique `(tenant_id, id)`, FK ghép `(tenant_id, patient_id)` và `(tenant_id, drug_id)`; chỉ mục một phần theo bệnh nhân (`deleted_at IS NULL`).

| Cột | Kiểu | Đặc thù |
|---|---|---|
| `patient_id` | UUID | bệnh nhân (gộp hồ sơ chuyển dòng sang hồ sơ đích) |
| `drug_id` / `active_ingredient_code` | UUID NULL / TEXT NULL | CHECK đúng MỘT trong hai (thuốc trong danh mục HOẶC mã hoạt chất) |
| `display_name` | TEXT | tên hiển thị lúc nhập (1–200 ký tự) |
| `until_date` | DATE NULL | `NULL` = dùng lâu dài; quá ngày này thì không còn được kiểm |
| `note` | TEXT NULL | ≤ 300 ký tự |
| `stopped_at`, `stopped_by` | TIMESTAMPTZ, UUID | CHECK cùng có hoặc cùng không; "Ngừng dùng" giữ dòng làm lịch sử, KHÔNG xoá |

Quyền `patient_external_medication.read`/`manage`. Thuốc trong đơn đã ký còn ngày dùng KHÔNG có bảng riêng: tính từ `prescription`/`prescription_item` đã ký của bệnh nhân (`remainingCourseDays` ở `packages/core`). Công tắc `prescription_interaction_current_meds_enabled` nằm ở `tenant_setting` (không migration).

## Gói Nhi N-HT: đơn vị tuổi tham chiếu + Loại lịch hẹn (v2.10, `docs/DECISIONS.md` #339, 12/12/2026)

Hai migration viết tay, forward-only.

- `20261212110000_lab_reference_age_unit` — `lab_indicator_reference`: thêm `age_from_unit` / `age_to_unit` (TEXT NOT NULL DEFAULT `'YEAR'`, CHECK trong `DAY`/`MONTH`/`YEAR`); `age_from_years`/`age_to_years` đổi sang INTEGER nhưng **giữ tên cột cũ** (nay là số theo đơn vị đi kèm; `age_to_years` NULL = không giới hạn trên). CHECK `age_from_years >= 0 AND (age_to_years IS NULL OR age_to_years >= 0)`; kiểm "đến ≥ từ" (quy ra ngày) và trần 150 năm ở tầng ứng dụng. Đầu "đến" gồm cả đơn vị cuối.
- `20261212120000_appointment_type` — `reference_catalog_category` thêm `APPOINTMENT_TYPE` (5 mã seed KHAM_BENH/TAI_KHAM/DINH_DUONG/TIEM_CHUNG/KHAC nạp bằng seed ứng dụng vì Postgres không dùng giá trị enum mới trong cùng transaction); `appointment.appointment_type_code` TEXT NULL (mã danh mục, không FK cứng; NULL hiển thị như "Khám bệnh"; máy chủ kiểm mã đang hoạt động lúc đặt lịch). Danh mục chung cả công ty; `appointment` vẫn theo chi nhánh.

Công tắc gợi ý ưu tiên trẻ sơ sinh nằm ở `tenant_setting` (`reception_infant_priority_suggestion_enabled`, không migration).

## Gói chức năng bổ sung theo công ty — `tenant_module` (v2.11, `docs/DECISIONS.md` #341, 12/12/2026)

Migration `20261212130000_tenant_module` (viết tay, forward-only). Lớp "gói chức năng bổ sung" cho mọi loại phòng khám (khác "loại phòng khám" ở 3.28: theo CÔNG TY, là thứ tính tiền theo gói). Gói đầu tiên: `vaccination` (N4 Tiêm chủng).

- **`tenant_module`** — một dòng cho mỗi gói của một công ty: `module_code` TEXT (1–40 ký tự, CHECK; mã hợp lệ do máy chủ kiểm bằng Zod ở `packages/shared/src/module-pack.ts` để thêm gói mới KHÔNG phải đổi ràng buộc DB), `is_enabled` BOOLEAN DEFAULT TRUE + đủ 8 cột bắt buộc. Unique `(tenant_id, module_code) WHERE deleted_at IS NULL`; unique `(tenant_id, id)`. RLS bật ngay trong migration (`tenant_isolation`).
- **Không `branch_id`** (câu 1 trong 4 câu chi nhánh: gói theo CÔNG TY, mọi chi nhánh cùng công ty dùng chung trạng thái).
- Công ty chưa có dòng nào = mọi gói bổ sung TẮT (khách đang chạy không đổi gì). Tắt gói = `is_enabled=false` (không xoá dòng, không xoá dữ liệu nghiệp vụ); bật lại dùng LẠI dòng đó (`version` tăng).
- Chỉ ghi qua `infrastructure/persistence/tenant-module.helper.ts` (`setTenantModulePacks`: ghi `audit_log` `tenant_module.updated` kèm trước/sau, chỉ khi có đổi) — gọi từ khu quản trị SaaS (`PUT /platform/tenants/:id/modules`, kèm `platform_audit_log` `platform.tenant_modules_changed`), script `db:seed:pilot-tenant` (`TENANT_MODULES`) và `db:set-tenant-modules` (`TENANT_ID` + `TENANT_MODULES`). Không có đường tự bật trong ứng dụng của phòng khám.
- Đọc: `GET /clinic/modules` (tự-phục vụ) và guard `@RequireModulePack('vaccination')` → 409 `MODULE_NOT_ENABLED` khi gói tắt.

## Danh mục vắc-xin + lịch mũi — `vaccine`, `vaccine_dose` (v2.12, `docs/DECISIONS.md` #341, 12/12/2026)

Migration `20261212140000_vaccine_catalog` (viết tay, forward-only). N4 Tiêm chủng lát 2a. Cả hai bảng là dữ liệu CHUNG cả công ty (câu 1 chi nhánh: danh mục + lịch mũi giống nhau ở mọi chi nhánh → KHÔNG `branch_id`). RLS `tenant_isolation` bật ngay trong migration.

- **`vaccine`** — vắc-xin PHÒNG BỆNH (vd "Viêm gan B"), không phải sản phẩm theo hãng: `name` (1–200, unique không phân biệt hoa/thường trong công ty, chỉ dòng chưa xoá), `disease` (≤300, tuỳ chọn), `source` (`BYT`|`CUSTOM`), `source_ref` (BẮT BUỘC khi `BYT`, phải NULL khi `CUSTOM`; unique theo công ty để nạp lại không nhân đôi), `is_active`. Unique `(tenant_id, id)` làm đích composite FK.
- **`vaccine_dose`** — lịch mũi: `dose_no` 1..20, `is_booster`, `min_age_value/unit` (DAY|MONTH|YEAR), `recommended_age_value/unit` (tuỳ chọn, cùng bộ đơn vị), `min_interval_value/unit` (DAY|WEEK|MONTH, chỉ khi `dose_no > 1`), `note` ≤200. Composite FK `(tenant_id, vaccine_id)` → `vaccine`. Unique `(tenant_id, vaccine_id, dose_no) WHERE deleted_at IS NULL`.
- **Số mũi cơ bản / nhắc lại KHÔNG lưu cột**: suy ra từ lịch (`is_booster`) để không thể lệch.
- **Ghi lịch bằng bulk-replace** (`PUT /vaccines/:id/doses`): xoá mềm cả lịch cũ (`deleted_reason = 'Thay lịch mũi tiêm'`) rồi tạo lại trong MỘT transaction; lịch sai (số mũi không liên tục từ 1, mũi nhắc lại đứng trước mũi cơ bản, khuyến nghị < tối thiểu, tuổi tối thiểu giảm dần) → 400, không đổi gì (`findVaccineScheduleProblem`, `packages/shared/src/vaccine.ts`).
- API `GET/POST/PATCH /vaccines`, `PUT /vaccines/:id/doses` gắn `@RequireModulePack('vaccination')`; quyền `vaccine_catalog.read` (lễ tân KHÔNG có; điều dưỡng, bác sĩ, quản trị) / `vaccine_catalog.manage` (quản trị). Tắt gói rồi bật lại dữ liệu còn nguyên.
- Tiền mũi tiêm KHÔNG đi qua các bảng này (#341: thu theo chỉ định tiêm, trừ kho lúc tiêm).

### Sản phẩm vắc-xin — `vaccine_product` + loại mặt hàng `VACCINE` (v2.13, lát 2b, 12/12/2026)

Migration `20261212150000_drug_item_type_vaccine` (`ALTER TYPE drug_item_type ADD VALUE 'VACCINE'`, riêng vì Postgres không dùng giá trị enum mới trong cùng transaction) và `20261212151000_vaccine_product`.

- **`drug.item_type`** có thêm giá trị `VACCINE` (mặt hàng kho loại Vắc-xin). Quy tắc ở máy chủ/Zod, không ở CSDL: tạo mới bắt buộc `is_batch_managed = true` + số đăng ký lưu hành, không hoạt chất, không đổi sang/khỏi loại này. Bảng giá giữ `itemKind` `DRUG` cho vắc-xin (không đổi ràng buộc bảng giá). `sellableOnly` loại hẳn `VACCINE` khỏi kê đơn/bán/phát.
- **`vaccine_product`** — nối `vaccine` ↔ `drug`: `vaccine_id`, `drug_id` + đủ 8 cột bắt buộc; composite FK `(tenant_id, vaccine_id)` và `(tenant_id, drug_id)`; unique `(tenant_id, drug_id) WHERE deleted_at IS NULL` (mỗi mặt hàng chỉ thuộc MỘT vắc-xin; gỡ = xoá mềm `deleted_reason = 'Gỡ mặt hàng khỏi vắc-xin'` nên nối lại được). Tên thương mại, hãng/nước sản xuất, đơn vị, giá, lô/hạn dùng nằm ở `drug` — không lặp lại. Loại `VACCINE` của mặt hàng do máy chủ kiểm lúc nối. Theo CÔNG TY, không `branch_id`, RLS `tenant_isolation`.

### Gói tiêm mẫu — `vaccine_pack_template`, `vaccine_pack_template_item` (v2.14, lát 3a, 14/12/2026)

Migration `20261214100000_vaccine_pack_template` (viết tay, forward-only). Dữ liệu CHUNG cả công ty (câu 1 chi nhánh: gói mẫu bán ở mọi chi nhánh, tiêm được ở mọi chi nhánh → KHÔNG `branch_id`). RLS `tenant_isolation` bật ngay trong migration.

- **`vaccine_pack_template`** — gói mẫu theo độ tuổi (vd "Gói 0 – 11 tháng"): `name` 1–200 (unique không phân biệt hoa/thường trong công ty, chỉ dòng chưa xoá), `from_age_value/unit` bắt buộc, `to_age_value/unit` tuỳ chọn (đi cặp; DAY|MONTH|YEAR), `pricing_mode` (`SUM_MINUS_DISCOUNT`|`FIXED`), `discount_percent` 0..100, `fixed_price` BIGINT (CHECK: có ⇔ `FIXED`), `max_extra_discount_percent` 0..100 (mức người bán được hạ thêm), `validity_months` 1..120 (mặc định 12), `is_active`. Unique `(tenant_id, id)` làm đích composite FK.
- **`vaccine_pack_template_item`** — mũi trong gói: `template_id`, `vaccine_id`, `dose_no` 1..20, `default_drug_id` (NULL = "Chọn khi bán"), `sort_order` 0..999. Composite FK `(tenant_id, template_id)`, `(tenant_id, vaccine_id)`, `(tenant_id, default_drug_id)`. Unique `(tenant_id, template_id, vaccine_id, dose_no) WHERE deleted_at IS NULL`. Tham chiếu mũi bằng `(vaccine_id, dose_no)` chứ không bằng `vaccine_dose.id` vì lịch mũi ghi kiểu bulk-replace. Máy chủ kiểm mũi có trong lịch và sản phẩm mặc định thuộc đúng vắc-xin (400).
- **Ghi mũi bằng bulk-replace** cùng transaction với gói (xoá mềm `deleted_reason = 'Lưu lại các mũi của gói mẫu'`).
- **Giá KHÔNG lưu**: tổng đơn giá/giá gói tính lúc đọc từ bảng giá hôm nay (`computeServicePackagePrice`); dòng "Chọn khi bán" lấy giá thấp nhất của sản phẩm đang dùng, ghi "từ …" (tạm tính).
- API `GET/POST /vaccine-pack-templates`, `PUT /vaccine-pack-templates/:id` gắn `@RequireModulePack('vaccination')`, dùng chung quyền `vaccine_catalog.read/manage`.

### Hoá đơn lưu thẳng chi nhánh + bệnh nhân — `invoice.branch_id`, `invoice.patient_id` (v2.15, lát 3b bước nền, 14/12/2026)

Migration `20261214110000_invoice_branch_patient`. Trước đây mọi truy vấn lọc chi nhánh/bệnh nhân của hoá đơn, thanh toán, sổ quỹ, chốt ca, ví, báo cáo đều suy qua `encounter` — hoá đơn không có lượt khám (hoá đơn "Gói tiêm") sẽ rơi khỏi sổ sách.

- **`invoice.branch_id`** (chi nhánh THU), **`invoice.patient_id`**: NOT NULL, điền từ lượt khám cho mọi hoá đơn cũ. Composite FK `(tenant_id, branch_id)` → `branch`, `(tenant_id, patient_id)` → `patient`.
- **FK 4 cột** `(tenant_id, encounter_id, branch_id, patient_id)` → `encounter(tenant_id, id, branch_id, patient_id)` (unique index mới trên `encounter`), `ON UPDATE CASCADE`: hoá đơn có lượt khám KHÔNG THỂ mang chi nhánh/bệnh nhân khác lượt khám; gộp hồ sơ đổi bệnh nhân của lượt khám thì hoá đơn đi theo. `encounter_id` NULL thì FK không kiểm (MATCH SIMPLE). Chỉ khai ở SQL, không mô hình trong Prisma.
- Index `(tenant_id, branch_id, created_at)`, `(tenant_id, patient_id)`. Truy vấn thanh toán theo chi nhánh không còn nối sang `encounter`.

### Gói tiêm đã bán — `vaccine_pack`, `vaccine_pack_item` (v2.16, lát 3b, 15/12/2026)

Migration `20261214120000_vaccine_pack` (viết tay, forward-only). Câu 1 chi nhánh: gói bán THEO CHI NHÁNH BÁN (`branch_id`, tiền thuộc chi nhánh đó); mũi tiêm được ở mọi chi nhánh, chi nhánh khác thấy gói nhưng số tiền bị che. RLS `tenant_isolation` bật ngay trong migration. Spec ràng buộc: `vaccine-pack-integrity.spec.ts`.

- **`vaccine_pack`** — một gói của một người mua: `branch_id` NOT NULL, `pack_no` (loại mã `VACCINE_PACK`, khuôn mặc định `GT-[Số đếm]`, cấp lúc lưu nháp/in lần đầu; unique theo công ty), `status` `DRAFT` → `PENDING_PAYMENT` → `PAID`, nhánh phụ `CANCELLED` (tay/tự huỷ) / `REFUNDED`. **"Hết hạn" không lưu**: suy ra từ `expires_on` so với hôm nay.
  - **Người mua**: `patient_id` HOẶC (chỉ khi `DRAFT`/`CANCELLED`) đủ 5 ô tạm của khách mới `buyer_full_name`, `buyer_dob`, `buyer_gender`, `buyer_guardian_name`, `buyer_phone` — hồ sơ bệnh nhân chỉ tạo lúc chốt (CHECK `vaccine_pack_buyer_check`).
  - **Giá chụp lại**: `template_id` + `name` + `is_customized`, `pricing_mode` (gói riêng luôn `SUM_MINUS_DISCOUNT`), `discount_percent`, `max_extra_discount_percent`, `extra_discount_percent` (≤ mức tối đa), `subtotal_amount` (tổng đơn giá), `base_price_amount` (giá trước hạ thêm), `extra_discount_amount`, `total_amount` = base − extra (CHECK). Mọi cột tiền BIGINT đồng.
  - **Mốc**: `confirmed_at/by` (có từ khi chốt; huỷ từ nháp thì không có), `paid_at` + `expires_on` (= ngày thu + `validity_months`, đi cặp), `cancelled_at`, `cancel_source` (`MANUAL` có `cancelled_by` | `AUTO` không), `cancel_reason` bắt buộc khi huỷ.
  - Composite FK `(tenant_id, branch_id)`, `(tenant_id, patient_id)`, `(tenant_id, template_id)`. Index một phần: `(tenant_id, branch_id, status)` chưa xoá, `(tenant_id, branch_id, paid_at)` đã thu, `(tenant_id, patient_id)` có hồ sơ.
- **`vaccine_pack_item`** — một mũi: `vaccine_id` + `dose_no` 1..20, `drug_id` + `unit_price` (nháp được để "Chọn khi bán" — NULL; có giá thì phải có sản phẩm; chốt gói máy chủ bắt buộc đủ), `from_template` + `template_drug_id` (sản phẩm mặc định của mẫu lúc lấy dòng, để tô vàng "đổi từ mẫu"), `planned_date` DATE + `planned_date_is_manual`, `sort_order`. Composite FK tới gói, vắc-xin, drug (2 cột). Unique `(tenant_id, pack_id, vaccine_id, dose_no) WHERE deleted_at IS NULL`; lưu nháp kiểu bulk-replace.
- Chưa có ở bước này (các bước sau của lát 3b): lịch sử đổi ngày/đổi sản phẩm (ghi `audit_log` kèm lý do).

### Hoá đơn "Gói tiêm" — `invoice_type` `VACCINE_PACK`, `invoice_line.source_vaccine_pack_id` (v2.17, lát 3b mục 2a, 15/12/2026)

Migration `20261215090000_invoice_type_vaccine_pack` (thêm giá trị enum, tách riêng vì giá trị enum mới chưa dùng được trong cùng transaction), `20261215091000_invoice_vaccine_pack`, `20261215092000_invoice_vaccine_pack_index`.

- **`invoice.encounter_id` cho NULL CHỈ với loại `VACCINE_PACK`** (CHECK `invoice_encounter_by_type_check`); chi nhánh + bệnh nhân lấy từ `invoice.branch_id`/`patient_id` (v2.15).
- **`invoice_line.source_vaccine_pack_id`** — composite FK `(tenant_id, source_vaccine_pack_id)` → `vaccine_pack`; CHECK `invoice_line_source_exactly_one_check` viết lại cho 5 nguồn (khám, chỉ định, dòng xuất kho, dịch vụ kỹ thuật, gói tiêm). Unique một phần `invoice_line_source_vaccine_pack_key`: mỗi gói một dòng còn hiệu lực (xem lại khi làm "đổi sản phẩm chênh lên thu thêm").
- Index một phần `invoice_vaccine_pack_branch_idx (tenant_id, branch_id, status, created_at) WHERE invoice_type='VACCINE_PACK' AND deleted_at IS NULL` cho danh sách Thu ngân (chưa thu hiện mọi ngày từ ngày tạo; đã thu/hoàn theo ngày thu; đã huỷ theo ngày tạo).

## Ví tạm ứng: chuyển số dư khi gộp hồ sơ — `wallet_transaction.transfer_wallet_id` (v2.18, `docs/DECISIONS.md` #343, 16/12/2026)

Migration `20261216100000_wallet_transfer_type` (enum `wallet_transaction_type` thêm `TRANSFER_IN`/`TRANSFER_OUT`, tách riêng vì giá trị enum mới chưa dùng được trong cùng transaction) và `20261216101000_wallet_transfer_column`.

- Ví vẫn CHUNG cả công ty (theo bệnh nhân, không `branch_id`). Gộp hồ sơ mà cả hai có ví và ví nguồn còn tiền: một cặp dòng `TRANSFER_OUT` (ví nguồn, `balance_after = 0`) và `TRANSFER_IN` (ví đích), không sinh phiếu quỹ, không đụng két.
- **`transfer_wallet_id`** (UUID, NULL) — ví bên kia; composite FK `(tenant_id, transfer_wallet_id)` → `patient_wallet(tenant_id, id)`.
- CHECK `wallet_transaction_transfer_check`: có `transfer_wallet_id` khi và chỉ khi loại là `TRANSFER_IN`/`TRANSFER_OUT`; dòng chuyển không trỏ chính ví mình và không có `invoice_id`/`cash_voucher_id`.
- "Mở lại ví" (nạp vào ví đã tất toán, hoặc ví đích đang khoá khi gộp) không thêm cột: `patient_wallet.status` về `ACTIVE`, `closed_at` về NULL, ghi `audit_log` `patient_wallet.reopened`. "Lịch sử thao tác ví" ở tab Ví đọc `audit_log` của ví (index `(tenant_id, entity_type, entity_id, occurred_at)`).

## Đổi sản phẩm mũi trong gói tiêm — `vaccine_pack_change`, `invoice_line.source_vaccine_pack_change_id` (v2.19, `docs/DECISIONS.md` #341 lát 3b mục 5c, 17/12/2026)

Migration `20261216120000_vaccine_pack_change` (viết tay, forward-only). Câu 1 chi nhánh: kế thừa chi nhánh qua `vaccine_pack` (không `branch_id`); phiếu thu thêm thuộc chi nhánh bán gói. RLS `tenant_isolation` bật ngay trong migration.

- **`vaccine_pack_change`** — một dòng một mũi đổi: `pack_id`, `item_id`, `from_drug_id`, `to_drug_id` (composite FK theo công ty), `from_unit_price`, `to_unit_price`, `diff_amount` (bigint, đồng), `status`, `reason`, `applied_at`, `cancelled_at`, `cancelled_by`, `cancel_source`, `cancel_reason` + 8 cột bắt buộc.
  - `status`: `PENDING_PAYMENT` (chờ thu thêm, mũi giữ sản phẩm cũ) → `APPLIED` (thu xong, hoặc chênh ≤ 0 áp ngay); nhánh `CANCELLED` (huỷ tay `MANUAL` / hoàn cả gói `PACK_REFUND` / tự huỷ `AUTO`) và `REFUNDED` (đã thu thêm rồi hoàn cả gói).
  - CHECK: `from_drug_id <> to_drug_id`; `diff_amount = to_unit_price − from_unit_price`, giá ≥ 0; `PENDING_PAYMENT`/`REFUNDED` cần chênh > 0; lý do 1–500 ký tự; `applied_at` có đúng khi `APPLIED`/`REFUNDED`; `MANUAL`/`PACK_REFUND` cần `cancelled_by`, `AUTO` thì NULL.
  - Unique một phần `vaccine_pack_change_pending_item_key (tenant_id, item_id) WHERE status = 'PENDING_PAYMENT'`: mỗi mũi tối đa một lần đổi chờ thu. Index `(tenant_id, pack_id)`.
- **`invoice_line.source_vaccine_pack_change_id`** — nguồn thứ 6 của dòng hoá đơn (dòng của phiếu "thu thêm", loại hoá đơn vẫn `VACCINE_PACK`); composite FK → `vaccine_pack_change`; CHECK `invoice_line_source_exactly_one_check` viết lại cho 6 nguồn; unique một phần `invoice_line_source_vaccine_pack_change_key` (mỗi lần đổi một dòng còn hiệu lực).
- Mũi (`vaccine_pack_item`) đổi `drug_id` + `unit_price` khi lần đổi áp: đơn giá mới = giá đã trả cho mũi (lớn hơn trong giá cũ / giá mới).

## Lịch hẹn Tiêm chủng cả ngày — `appointment.is_all_day`, `vaccine_pack_item.appointment_id` (v2.20, `docs/DECISIONS.md` #341 lát 3b mục 7, 17/12/2026)

Migration `20261217100000_appointment_source_vaccine_pack` (enum `appointment_source` thêm `vaccine_pack`, tách riêng) và `20261217101000_vaccine_appointment`:

- `appointment.doctor_id` cho NULL; cột `is_all_day boolean NOT NULL DEFAULT false`.
- CHECK `appointment_all_day_check`: (`is_all_day = false` và có `doctor_id`) hoặc (`is_all_day = true`, `doctor_id` NULL, `appointment_type_code = 'TIEM_CHUNG'`). Exclusion chống trùng giờ bác sĩ bỏ qua dòng `doctor_id` NULL.
- CHECK `appointment_vaccine_pack_source_check`: nguồn `vaccine_pack` chỉ cho lịch cả ngày.
- `vaccine_pack_item.appointment_id uuid NULL`, FK `(tenant_id, appointment_id)` → `appointment(tenant_id, id)`, index một phần `WHERE appointment_id IS NOT NULL`. Mỗi bệnh nhân mỗi ngày một lịch, gom mọi mũi có ngày dự kiến hôm đó; chi nhánh kế thừa qua gói.
- Cấu hình `vaccine_auto_appointment` (clinic setting, chung cả công ty, mặc định `false`).

## Chỉ định tiêm ở màn khám — `vaccination_order`, `vaccination_order_item`, `invoice_line.source_vaccination_order_item_id`, `invoice_type` `VACCINATION` (v2.21, `docs/DECISIONS.md` #341 lát 4a, 17/12/2026)

Migration `20261217110000_invoice_type_vaccination` (enum `invoice_type` thêm `VACCINATION`, tách riêng), `20261217111000_vaccination_order` và `20261217112000_vaccination_order_multi`:

- `vaccination_order` — phiếu chỉ định tiêm, THEO CHI NHÁNH của lượt khám: FK 4 cột `(tenant_id, encounter_id, branch_id, patient_id)` → `encounter` (gộp hồ sơ đổi `patient_id` theo ON UPDATE CASCADE). `order_no` sinh từ mã nghiệp vụ `VACCINATION_ORDER` (mặc định `CĐT-[Số đếm]`, unique theo công ty). `status` `DRAFT` → `SIGNED`; CHECK `signed_at`/`signed_by` có khi và chỉ khi `SIGNED`. Một lượt khám nhiều phiếu (phiếu bổ sung), **tối đa một phiếu nháp**: unique một phần `vaccination_order_encounter_draft_key (tenant_id, encounter_id) WHERE status = 'DRAFT' AND deleted_at IS NULL`.
- `vaccination_order_item` — một dòng một mũi: `kind` `PACK` (trỏ `pack_item_id` → `vaccine_pack_item`, không đơn giá, không lý do tiêm lẻ) hoặc `SINGLE` (`unit_price` bigint chốt lúc ký, `single_reason` khi còn mũi cùng vắc-xin trong gói đã thu). `status` `ORDERED` / `CANCELLED` (CHECK `cancelled_at`, `cancelled_by`, `cancel_reason` 1–500 ký tự). Unique một phần `vaccination_order_item_pack_item_key`: một mũi của gói chỉ ở MỘT dòng còn hiệu lực (kể cả nháp).
- `invoice_line.source_vaccination_order_item_id` — nguồn dòng hoá đơn thứ 7 (tiền mũi tiêm lẻ); `invoice_line_source_exactly_one_check` viết lại cho 7 nguồn; unique một phần `invoice_line_source_vaccination_order_item_key`. Dòng vào hoá đơn khám (`SERVICE`) của lượt nếu còn chờ thu, không thì hoá đơn `VACCINATION` đang mở của lượt, không có thì tạo mới.
- RLS `tenant_isolation` cho cả 2 bảng.

## Phòng/bàn tiêm, Hàng đợi tiêm, sổ tiêm — `room.room_kind`, `vaccination_station_session`, `vaccination_record`, cột mới ở `vaccination_order_item`/`stock_issue` (v2.22, `docs/DECISIONS.md` #341 lát 4b, 18/12/2026)

Migration `20261217120000_stock_issue_type_vaccination` (enum `stock_issue_type` thêm `VACCINATION`, `stock_ledger_reason` thêm `ISSUE_VACCINATION`, tách riêng) và `20261217121000_vaccination_administration`:

- `room.room_kind` `EXAM` (mặc định) / `VACCINATION` + CHECK. Phòng tiêm chỉ tạo được khi bật gói Tiêm chủng; không hiện ở chọn phòng khám của bác sĩ. Bàn tiêm = `exam_station` của phòng (thêm unique `(tenant_id, id)` và `(tenant_id, room_id, id)` cho FK).
- `vaccination_station_session` — điều dưỡng trực một bàn tiêm trong NGÀY (`work_date` theo giờ Việt Nam), THEO CHI NHÁNH (`branch_id` FK 2 cột). FK `(tenant_id, room_id, station_id)` bảo đảm bàn thuộc đúng phòng. Unique một phần: một bàn một người/ngày (`station_day_key`), một người một bàn/ngày (`user_day_key`), đều `WHERE deleted_at IS NULL`; đổi bàn = soft-delete phiên cũ ("Đổi phòng/bàn tiêm").
- `vaccination_order_item` thêm: `claimed_session_id` + `claimed_at` (nhận ca về bàn, CHECK đi cặp), `not_given_reason` (`FEVER`/`REFUSED`/`POSTPONED`/`OTHER`), `not_given_note`, `not_given_at`, `not_given_by` (CHECK đủ khi và chỉ khi `NOT_GIVEN`, `OTHER` bắt buộc ghi chú). `status` thêm `ADMINISTERED`, `NOT_GIVEN`. Unique `pack_item_key` đổi thành `WHERE status IN ('ORDERED','ADMINISTERED')`: mũi gói "không tiêm được" trả về gói, chỉ định lại được.
- `vaccination_record` — **sổ tiêm**: mũi đã tiêm theo BỆNH NHÂN, đọc chung cả công ty; `branch_id` là nơi tiêm. `source` `CLINIC` (tiêm tại phòng khám: CHECK `clinic_check` bắt buộc `encounter_id`, `order_item_id`, kho, lô, `stock_issue_id`, `room_id`, `station_id`, `site_code`) / `EXTERNAL` (để sẵn cho 4c). `vaccine_id`, `drug_id`, `dose_no`, `kind`, `administered_at`, `administered_by`, `site_code` (danh sách cố định, `OTHER` cần `site_note`), `lot_change_reason` (khi không dùng lô FEFO gợi ý). Đã ký (`signed_at`/`signed_by`) là bất biến; sửa = bản mới `supersedes_id` + `amendment_reason` (CHECK đi cặp). Unique một phần `order_item_key`: một dòng chỉ định một bản ghi còn hiệu lực. FK encounter 4 cột `(tenant_id, encounter_id, branch_id, patient_id)` (gộp hồ sơ đổi `patient_id` theo ON UPDATE CASCADE).
- `stock_issue.vaccination_order_item_id` — Phiếu xuất kho "Xuất tiêm chủng" (loại `VACCINATION`, lý do thẻ kho `ISSUE_VACCINATION`, không sinh tiền); CHECK `stock_issue_service_consumption_chk` viết lại: cột này có khi và chỉ khi loại `VACCINATION`; unique một phần: một dòng chỉ định một phiếu đã ghi. Không huỷ ở danh sách phiếu xuất (409).
- RLS `tenant_isolation` cho 2 bảng mới.

## Theo dõi sau tiêm, phiếu xác nhận, sổ tiêm ở hồ sơ — `vaccination_observation`, cột mới ở `vaccination_record`/`vaccine` (v2.23, `docs/DECISIONS.md` #341 lát 4c, 18/12/2026)

Migration `20261218100000_vaccination_observation`:

- `vaccine.post_vaccination_advice` — dặn dò riêng của vắc-xin (1–2000 ký tự), in dưới dặn dò chung (`clinic_setting` khoá `vaccine_post_advice`) trên phiếu xác nhận. Số phút theo dõi chung ở `clinic_setting` khoá `vaccine_observation_minutes` (mặc định 30, 15–120).
- `vaccination_record` thêm: `observation_minutes` (CÓ khi và chỉ khi `source = 'CLINIC'`, chụp từ cấu hình lúc tiêm), `external_place` (chỉ mũi `EXTERNAL`, 1–200 ký tự), `note` (≤ 500). CHECK `external_check`: mũi nơi khác không có lượt khám, dòng chỉ định, sản phẩm, lô, phiếu xuất; `branch_id` NULL. CHECK `signed_check` (mọi dòng sổ đã ký), `amendment_reason_check`. Index `(tenant_id, branch_id, source)` cho màn Theo dõi.
- `vaccination_observation` — hoàn thành theo dõi một mũi tại phòng khám, THEO CHI NHÁNH nơi tiêm (FK 2 cột). `confirm_no` (mã nghiệp vụ `VACCINATION_CONFIRM`, `XN-000001`), `observed_at`/`observed_by`, `reaction` `NORMAL`/`MILD`/`SEVERE` (khác `NORMAL` thì bắt buộc `reaction_note`), `early_leave_reason` (bắt buộc khi chưa đủ số phút — kiểm ở service). Đã ký là bất biến; đính chính = bản mới `supersedes_id` + `amendment_reason` (giữ `confirm_no`), bản cũ soft-delete. Unique một phần `(tenant_id, record_id)` và `(tenant_id, confirm_no)` khi `deleted_at IS NULL`. RLS `tenant_isolation`.
- Đính chính sổ: mũi nơi khác sửa mọi ô; mũi tại phòng khám chỉ giờ tiêm (cùng ngày), vị trí, tình trạng sau tiêm và chỉ ở chi nhánh đã tiêm — bản ghi mới trỏ `supersedes_id`, bản theo dõi đi theo. Gộp hồ sơ chuyển cả mũi nơi khác.

## Bảng dự toán vắc-xin — `vaccine_estimate`, `vaccine_estimate_line` (v2.24, `docs/DECISIONS.md` #345, 22/12/2026)

Migration `20261222100000_vaccine_estimate` (viết tay, forward-only). Câu 1 chi nhánh: THEO CHI NHÁNH (`branch_id` NOT NULL, FK 2 cột); dòng kế thừa qua bảng cha.

- **`vaccine_estimate`** — `estimate_no` (loại mã `VACCINE_ESTIMATE`, unique theo công ty), `name` 1–200, `note` ≤ 1000, `status` `DRAFT`/`ORDERED` (`ORDERED` khi và chỉ khi có `ordered_at` + `ordered_by`), `period_from`/`period_to`, `slice_days`, `include_single`, `reserve_percent` 0–100.
- **`vaccine_estimate_line`** — một dòng một sản phẩm (unique một phần theo `drug_id`): chụp lúc lập `slice_needs integer[]`, `reserve_quantity`, `stock_quantity` (tồn dùng kịp trước hạn = tồn − liều sẽ hết hạn trong kỳ), `incoming_quantity`, `unit_cost` (bigint, NULL = chưa có giá nhập); chỉ `order_quantity` sửa được khi còn `DRAFT`. Số lượng là liều.
- Cả hai bảng đủ 8 cột bắt buộc, RLS `tenant_isolation`. Nhu cầu ở tab "Nhu cầu và đặt hàng" tính lúc đọc, không lưu.

## Liên thông tiêm chủng quốc gia — `vaccination_interop_credential`, `patient_immunization_profile`, `vaccination_submission` (v2.26, `docs/DECISIONS.md` #353, 25/12/2026)

Migration `20261225110000_vaccination_interop` (viết tay, forward-only). Cả ba bảng đủ 8 cột bắt buộc, RLS `tenant_isolation`.

- **`vaccine`** thêm `interop_name` (1–150 ký tự), `interop_antigen` (1–255); NULL = chưa nhập, dùng chung công ty.
- **`vaccination_interop_credential`** — tài khoản THEO CHI NHÁNH (FK 2 cột, unique một phần mỗi chi nhánh một dòng): `facility_name`, `username`, `password_enc`, `token_enc` + `token_issued_at` (cùng có hoặc cùng NULL), `verified_at`. Mật khẩu và token mã hoá AES-256-GCM.
- **`patient_immunization_profile`** — thông tin bổ sung CHUNG CÔNG TY (unique một phần mỗi bệnh nhân một dòng): `permanent_address`, `hometown`, `birth_place`, `birth_registration_place` (jsonb); họ tên và năm sinh bố, mẹ; `father_national_id_enc`, `mother_national_id_enc` mã hoá.
- **`vaccination_submission`** — hàng chờ gửi THEO CHI NHÁNH nơi tiêm, mỗi mũi còn hiệu lực một dòng (unique một phần `(tenant_id, record_id)`): `status` `PENDING`/`SENT`/`FAILED`/`AMENDED`, `attempts`, `next_attempt_at`, `locked_until`, `last_http_status`, `errors`, `sent_at` (có khi và chỉ khi `SENT` hoặc `AMENDED`). Trạng thái "Thiếu thông tin" tính lúc đọc, không lưu. Không lưu gói dữ liệu gửi đi.

## Đơn thuốc theo Thông tư 26/2025 (v2.27, #356)

Migration `20261226100000_prescription_tt26_compliance`, chỉ thêm cột và nới ràng buộc:

- **`prescription`** thêm `escort_name`, `escort_relation` (người đưa trẻ dưới 72 tháng), `stable_confirmed` (mặc định `false`), `treatment_term_n`, `treatment_term_h` (`ACUTE` hoặc `LONG_TERM`, có CHECK). Cả năm cột bất biến sau khi ký (trigger).
- **`prescription_item`, `prescription_template_item`**: dòng "Khi cần" được có `duration_days` (số ngày dùng tối đa) hoặc `NULL`.
- Loại nơi cư trú nằm trong `patient.address_json` (`residenceType`: `PERMANENT`, `TEMPORARY`, `CURRENT`), không thêm cột. Danh mục Phụ lục VII là dữ liệu cố định trong `packages/core`, không có bảng.

## Nội dung dòng đơn thuốc (v2.28, #356)

Migration `20261227100000_prescription_tt26_content`, chỉ thêm cột:

- **`prescription_item`** thêm `sort_order` (thứ tự in, mặc định 0), `print_name` (tên trên đơn, chụp lúc ký; `NULL` ở đơn nháp và đơn ký trước đó), `route_code` + `route_name` (đường dùng, chụp tên lúc lưu), `usage_timing` (`BEFORE_MEAL`, `WITH_MEAL`, `AFTER_MEAL`, `BEFORE_SLEEP`, `ANY_TIME`, có CHECK).
- **`prescription_template_item`** thêm `sort_order`, `route_code`, `usage_timing` (cùng CHECK). Không chụp tên vì đơn mẫu luôn đọc danh mục hiện tại.
- Dòng cũ để trống. Thiếu đường dùng hoặc thời điểm dùng bị chặn ở bước ký, không ở CSDL.

## Đơn thuốc “N”, “H” — `narcotic_prescriber`, `narcotic_commitment`, `controlled_drug_return`, `controlled_drug_return_line` (v2.29, #356)

Migration `20261228100000_prescription_tt26_narcotic`, chỉ thêm. Bốn bảng đều có RLS và khoá ngoại ghép `(tenant_id, …)`.

- **`prescription.narcotic_start_date`** (DATE): ngày bắt đầu đơn “N”, bất biến sau khi ký. Không có bảng đợt điều trị: đợt, ngày được lĩnh và số lượng từng đợt luôn tính bằng `planNarcoticCourses` (`packages/core`).
- **`narcotic_prescriber`** (chung cả công ty): `user_id`. Mỗi người một dòng còn hiệu lực.
- **`narcotic_commitment`** (theo đơn): `signer_type` (`PATIENT`, `REPRESENTATIVE`), `signer_name`, `signer_id_no_enc` (mã hoá), `signer_address`, `signer_phone`, `signed_date`, `signed_copy_received`, `patient_document_id`. Mỗi đơn một bản còn hiệu lực. Khi đơn đã ký, trigger chặn sửa và xoá, trừ `signer_id_no_enc` (để xoay khoá) và `patient_document_id` (đính kèm sau).
- **`stock_issue`** thêm `narcotic_course_no` (1 đến 3), `recipient_name`, `recipient_id_no_enc` (mã hoá), `recipient_relation`, `off_schedule_reason`. CHECK: chỉ phiếu bán lẻ mới có; phát theo đợt thì bắt buộc người nhận và số giấy tờ.
- **`controlled_drug_return`** (theo chi nhánh, `branch_id`): biên bản nhận lại thuốc. `return_no` duy nhất theo công ty; `reason` (`UNUSED`, `DECEASED`); người nộp (số giấy tờ mã hoá); giờ, nơi, người nhận; `status` (`PENDING_DESTRUCTION`, `DESTROYED` kèm người và giờ huỷ). Không sinh dòng thẻ kho.
- **`controlled_drug_return_line`**: `stock_issue_line_id` (dòng đã phát, từ đó ra thuốc và lô), `control_type`, `quantity`, `condition_note`.
- **`prescription_document.is_national`** (v2.30, migration `20261229100000_prescription_internal_documents`, mặc định `true`): `false` = phòng khám chưa bật mã đơn chuẩn. Khi đó `national_code` là mã đơn nội bộ, tờ “N”, “H” thêm đuôi `-N`, `-H`; tờ này không vào hàng chờ liên thông.
- **Nâng cấp**: công ty từng ký đơn có thuốc gây nghiện được đặt `tenant_setting.narcotic_prescription_enabled = true` và đưa người đã ký vào `narcotic_prescriber`.

## Hồ sơ dài hạn — `care_episode`, `encounter.care_episode_id`, `encounter.record_form_code` (v2.31, #359)

Migration `20261230100000_care_episode`, chỉ thêm.

- **`care_episode`** (theo người bệnh, chung cả công ty, có RLS): `kind` (CHECK, hiện chỉ `PREGNANCY`), `title`, `opened_on` DATE, `note`, `closed_on` DATE cùng `closed_by` (có cả hai hoặc không có cả hai), `close_note`, `reopen_reason`. Unique một phần: mỗi người bệnh một hồ sơ đang mở cho mỗi loại.
- **`encounter.care_episode_id`**: khoá ngoại ba cột `(tenant_id, patient_id, care_episode_id)`, nên chỉ gắn được vào hồ sơ của chính người bệnh. `ON UPDATE CASCADE` để gộp hồ sơ bệnh nhân kéo theo lượt khám.
- **`encounter.record_form_code`**: mã mẫu bệnh án chốt lúc hoàn tất. NULL = lượt hoàn tất trước khi có cột, in theo 15/BV-01.

## Tiền sử sản phụ khoa và phiếu khám — `patient_obgyn_history`, `patient_pregnancy`, `encounter_gynecological_exam` (v2.32, #360)

Migration `20261231100000_obgyn_history_exam`, chỉ thêm. Cả ba bảng có RLS.

- **`patient_obgyn_history`** (theo người bệnh, chung cả công ty, mỗi người một dòng còn hiệu lực): kinh nguyệt (`menarche_age`, `cycle_min_days`, `cycle_max_days`, `period_days`, `flow`, `dysmenorrhea`, `last_period_on` DATE hoặc `last_period_unknown`, `menopausal`, `menopause_age`), tránh thai (`contraception_current`, `contraception_past`), `surgeries`, `gynecological_diseases`. `para_term`, `para_preterm`, `para_abortion`, `para_living`: PARA gõ tay, có đủ cả bốn hoặc trống cả bốn. `restricted_note`: ghi chú hạn chế, tối đa 2.000 ký tự.
- **`patient_pregnancy`** (theo dòng tiền sử, `history_id`): `year`, `outcome` (`TERM`, `PRETERM`, `MISCARRIAGE`, `ABORTION`, `ECTOPIC`), `gestational_weeks`, `delivery_method`, `abortion_method`, `infant_count`, `infant_weight_gram`, `living_count`, `note`, `restricted`. CHECK: phá thai thì `restricted` luôn đúng; số con và cân nặng chỉ có khi sinh đủ tháng hoặc non tháng.
- **`encounter_gynecological_exam`** (theo lượt khám, chi nhánh lấy qua `encounter`): `content` JSONB, kiểm bằng schema Zod ở `packages/shared/src/gynecological-exam.ts`; `signed_at`, `signed_by`, `supersedes_id`, `amendment_reason`. Mỗi lượt một phiếu còn hiệu lực. Trigger chặn sửa nội dung sau khi ký, chỉ còn xoá mềm khi đính chính.

## Hồ sơ thai kỳ — cột mới của `care_episode`, `care_episode_dating`, `care_episode_infant` (v2.33, #361)

Migration `20270101100000_pregnancy_episode`, chỉ thêm. Hai bảng mới có RLS, theo người bệnh (qua hồ sơ), chung cả công ty.

- **`care_episode`** thêm:
  - Ngày dự sinh đang dùng: `due_date` DATE, `dating_method` (`LMP`, `ULTRASOUND`, `IUI`, `EMBRYO_TRANSFER`, `UNKNOWN`), `dating_reference_on` DATE. CHECK: `UNKNOWN` khi và chỉ khi hai ngày đều trống.
  - Số thai: `fetus_count` (1 đến 5), `fetus_names` (đa thai thì đủ tên từng thai), `chorionicity` (`DCDA`, `MCDA`, `MCMA`, `OTHER`; chỉ khi đa thai).
  - Nguy cơ: `risk_level` (`NORMAL`, `HIGH`, trống là chưa đánh giá), `risk_factors` (danh sách mã cố định), `risk_other`.
  - Kết quả: `outcome` (`TERM`, `PRETERM`, `MISCARRIAGE`, `ABORTION`, `ECTOPIC`, `TRANSFERRED`, `LOST`), `delivery_method`, `birth_place`, `abortion_method`, `transfer_to`. CHECK: có kết quả thì phải có ngày đóng; mỗi cột chi tiết chỉ đi với kết quả tương ứng.
- **`care_episode_dating`**: từng lần chốt ngày dự sinh, chỉ thêm. `method`, `reference_on`, `reference_days` (tuổi thai theo siêu âm, tính bằng ngày), `embryo_day` (3 hoặc 5), `due_date`, `reason`.
- **`care_episode_infant`**: từng bé của lần sinh. `ordinal`, `weight_gram`, `living`, `patient_id` (hồ sơ bệnh nhân của bé, trống khi chưa tạo). Unique một phần theo `(tenant_id, care_episode_id, ordinal)`.
- **`patient_pregnancy.care_episode_id`**: lần mang thai do hồ sơ thai kỳ tự ghi. Mỗi hồ sơ tối đa một dòng còn hiệu lực.

## Khám thai — `encounter_antenatal_exam`, `care_episode_milestone`, `care_episode_contact` (v2.34, #362)

Bốn migration `20270102100000_antenatal_exam`, `20270103100000_antenatal_milestone`, `20270104100000_pregnancy_contact`, `20270105100000_lab_indicator_antenatal_use`, chỉ thêm. Ba bảng mới có RLS.

- **`vital_sign`** thêm `urine_protein` (`NEGATIVE`, `TRACE`, `PLUS_1` đến `PLUS_4`), `fundal_height_mm`, `abdominal_girth_mm`. **`care_episode`** thêm `pre_pregnancy_weight_gram`.
- **`encounter_antenatal_exam`** (theo lượt khám, chi nhánh lấy qua `encounter`): cùng khuôn `encounter_gynecological_exam`. `content` JSONB kiểm bằng `packages/shared/src/antenatal-exam.ts`; mỗi lượt một phiếu còn hiệu lực; trigger chặn sửa sau khi ký.
- **`care_episode_milestone`** (theo hồ sơ thai kỳ): `milestone_key`, `status` (`ELSEWHERE` bắt buộc `done_on`, `DECLINED`), `place`, `note`. Mỗi mốc một dòng còn hiệu lực. Mốc đã có kết quả tại phòng khám không lưu ở đây.
- **`care_episode_contact`** (theo hồ sơ thai kỳ, chỉ thêm): `contacted_at`, `result` (`REACHED`, `NO_ANSWER`, `CALL_BACK`), `call_back_on` (khi và chỉ khi `CALL_BACK`), `note`.
- **`lab_indicator.antenatal_use`**: `HIV`, `SYPHILIS`, `HBSAG`, `GLUCOSE` hoặc trống. `HIV` và `SYPHILIS` làm kết quả thành thông tin hạn chế.
- Danh mục mốc, lịch khám, dấu hiệu nguy hiểm nằm ở `tenant_setting`, khoá `antenatal_schedule`.

## Siêu âm sản phụ khoa — cột mới của `paraclinical_result`, `result_template` (v2.35, #363)

Migration `20270106100000_ultrasound_measurements`, không có bảng mới.

- **`paraclinical_result`** thêm `measurement_kind` (`EARLY_PREGNANCY`, `NUCHAL`, `MORPHOLOGY`, `FETAL_GROWTH`, `GYNECOLOGY`, `FOLLICLE`) và `measurements` JSONB, có cả hai hoặc không có cả hai. Nội dung kiểm bằng `packages/shared/src/ultrasound.ts`: mi-li-mét một số lẻ, cân nặng ước tính bằng gam, kèm tuổi thai và ngày dự sinh lúc duyệt.
- **`paraclinical_result.no_fetal_sex_confirmed_at`, `no_fetal_sex_confirmed_by`**: người duyệt xác nhận ảnh và tệp không ghi giới tính thai. Trigger chặn sửa bản đã ký khoá luôn bốn cột này.
- **`result_template`** thêm `measure_kind` (trống là mẫu chỉ có chữ). `technical_service_id` được trống, chỉ với mẫu có ô số chưa chọn dịch vụ và khi đó không làm mẫu mặc định.

## Thuốc cho thai phụ — `pregnancy_drug_rule`, `encounter_pregnancy_status` (v2.36, #364)

Migration `20270107100000_pregnancy_drug_rule`, chỉ thêm. Hai bảng có RLS.

- **`pregnancy_drug_rule`** (chung cả công ty): `tier` (`DEFAULT` nạp sẵn, `CLINIC` phòng khám thêm), `source_ref` và `source_version` (chỉ tầng mặc định), `label`, `names`, `group_codes`; bốn cột mức `trimester_1` đến `trimester_3`, `breastfeeding` (`CONTRAINDICATED`, `CAUTION` hoặc trống); `reason`, `alternative`, `source` bắt buộc. Duyệt: `approved_at`, `approved_by`, `reviewer_id` có đủ cả ba hoặc trống cả ba, kèm `approval_note`.
- **`encounter_pregnancy_status`** (theo lượt khám, chi nhánh lấy qua `encounter`): `status` (`NONE`, `PREGNANT`, `BREASTFEEDING`), `due_date` chỉ khi `PREGNANT`, `answered_at`, `answered_by`. Mỗi lượt một dòng còn hiệu lực.
- Ba công tắc nằm ở `tenant_setting`.

## Liều trẻ em theo hoạt chất — `ingredient_dose_rule` (v2.37, #366)

Migration `20270108100000_ingredient_dose_rule`, chỉ thêm. Bảng có RLS, chung cả công ty.

- `tier`, `source_ref`, `source_version`, `source` và bốn cột duyệt giống `pregnancy_drug_rule`.
- `names` là đúng bộ hoạt chất của thuốc (1 đến 10), `basis_name` là hoạt chất tính liều, phải nằm trong `names`.
- Khoảng tuổi (`age_to_*` bắt buộc, tối đa 16 tuổi), khoảng cân nặng, `kind` và các cột liều cùng kiểu, cùng đơn vị với `drug_dose_rule`: liều ×1000, cân nặng gram.
- Kiểm chồng khoảng nằm ở tầng ứng dụng, chỉ trong các quy tắc `CLINIC` cùng bộ hoạt chất.

## Phá thai an toàn — `abortion_record`, `abortion_record_contact` (v2.38, #367)

Migration `20270109100000_abortion_record` và `20270109100100_print_abortion_documents` (thêm ba loại mẫu in), chỉ thêm. Hai bảng có RLS.

- **`abortion_record`** (theo chi nhánh): `encounter_id` là lượt mở hồ sơ, `last_encounter_id` là lượt gần nhất, `care_episode_id` tuỳ chọn; `status` (`OPEN`, `COMPLETED`, `TRANSFERRED`, `CANCELLED`), `method` (`MEDICAL`, `VACUUM`, `TRANSFER`), `content` JSONB chứa nội dung năm bước, `performed_on`, `follow_up_on`, `cancel_reason`. Chỉ hồ sơ `OPEN` là chưa ký; trigger chặn sửa nội dung đã ký; đính chính qua `supersedes_id`, `amendment_reason`. Mỗi người bệnh tối đa một hồ sơ `OPEN`, mỗi lượt tối đa một hồ sơ chưa dừng.
- **`abortion_record_contact`**: cuộc gọi nhắc khám lại, cùng dạng `care_episode_contact` nhưng tách riêng vì trang theo dõi thai kỳ cho cả lễ tân xem.
- Cột thêm: `branch.abortion_care_enabled` (mặc định tắt), `reference_catalog.discreet_name` (chỉ `EXAM_TYPE`), `patient_document.restricted`.

## Tầm soát, tránh thai, thủ thuật — `cervical_screening`, `contraceptive_type`, `contraceptive_use`, `procedure_record`, `procedure_observation`, `gynecological_contact` (v2.39, #368)

Migration `20270110100000_procedure_enums` (loại dịch vụ `PROCEDURE`, hai loại mẫu in) và `20270110100100_gyn_care`, chỉ thêm. Sáu bảng có RLS. Trừ `contraceptive_type` (chung công ty) và `procedure_observation` (kế thừa qua dòng chỉ định), các bảng còn lại có `branch_id`.

- **`cervical_screening`**: `source` (`RESULT`, `PROCEDURE`, `EXTERNAL`), `method`, `outcome`, `hpv_types`, `awaiting_histology`, `performed_on`; việc tiếp theo ở `next_action`, `next_due_on`, `next_reason`, chỉ có khi đã xác nhận (`confirmed_at`, `confirmed_by`). Mỗi dòng chỉ định tối đa một dòng; `EXTERNAL` thì không có dòng chỉ định.
- **`contraceptive_type`**: loại phòng khám thêm; loại của Bộ Y tế nằm trong `packages/shared/src/contraception.ts`. `late_days` chỉ có ở thuốc tiêm.
- **`contraceptive_use`**: một biện pháp hoặc một mũi tiêm; chép `type_name`, `drug_name`, `lot_number` lúc ghi; `expires_on`, `review_on`, `ended_on`, `injection` JSONB (cách loại trừ thai khi tiêm trễ). `external` là làm nơi khác.
- **`procedure_record`**: `form` (`IUD`, `IMPLANT`, `COLPOSCOPY`, `CERVICAL_TREATMENT`, `OTHER`), `content` JSONB, `performed_on`; mỗi dòng chỉ định một phiếu còn hiệu lực; trigger chặn sửa phiếu đã ký, đính chính qua `supersedes_id`.
- **`procedure_observation`**: mạch, huyết áp, mức ra máu theo giờ, gắn dòng chỉ định nên không mất khi đính chính phiếu.
- **`gynecological_contact`**: cuộc gọi nhắc, theo người bệnh.
- Cột thêm: `technical_service.procedure_form`, `screening_kind`, `risk_text`, `advice_text`; `paraclinical_result.screening` JSONB, khoá cùng kết quả đã ký.

## Gói thai sản — `maternity_pack_template`, `maternity_pack_template_item`, `maternity_pack`, `maternity_pack_item`, `maternity_pack_usage`, `maternity_pack_change` (v2.40, #369)

Migration `20270112100000_invoice_type_maternity_pack` (giá trị enum) và `20270112100100_maternity_pack`. Sáu bảng có RLS. Gói mẫu chung công ty; `maternity_pack` có `branch_id` (chi nhánh bán), các bảng con kế thừa qua gói.

- **`maternity_pack_template`**, **`_item`**: cách tính giá (`SUM_MINUS_DISCOUNT`, `FIXED`), mức giảm, mức người bán được giảm thêm; dòng là dịch vụ khám hoặc dịch vụ kỹ thuật, khoảng tuần thai, sau sinh, số lượt. `is_preset` là gói kèm sẵn, mỗi công ty một.
- **`maternity_pack`**: `status` (`DRAFT`, `PENDING_PAYMENT`, `PAID`, `CANCELLED`, `REFUNDED`), `care_episode_id`; mỗi hồ sơ thai kỳ tối đa một gói đang chờ thu hoặc đã thu.
- **`maternity_pack_item`**: chép tên, số lượt, giá lẻ và giá trong gói lúc bán.
- **`maternity_pack_usage`**: một lượt đã trừ, trỏ đúng một nguồn (`source_service_item_id` hoặc `source_order_item_id`); trả lượt thì đóng dòng, không xoá.
- **`maternity_pack_change`**: lần đổi gói hoặc đổi lượt, có lý do; mỗi gói tối đa một lần đổi chờ thu.
- `invoice`: loại `MATERNITY_PACK` không gắn lượt khám. `invoice_line` thêm `source_maternity_pack_id`, `source_maternity_pack_change_id`.

## Khám sau sinh — `encounter_postpartum_exam`, `encounter_postpartum_screening` (v2.41, #370)

Migration `20270113100000_postpartum`. Hai bảng có RLS, chi nhánh kế thừa qua lượt khám, mỗi lượt tối đa một dòng còn hiệu lực. Trigger chặn sửa nội dung đã ký.

- **`encounter_postpartum_exam`**: `content` JSONB (tử cung, sản dịch, vết mổ hoặc vết khâu, vú, nuôi con, từng bé, kết luận, hướng xử trí); đính chính qua `supersedes_id`, `amendment_reason`.
- **`encounter_postpartum_screening`**: thông tin hạn chế nên tách riêng. `low_mood`, `low_interest`; `epds_answers` (rỗng khi nhập tổng điểm từ giấy), `epds_total`, `epds_item10`, `epds_document_id`; `epds_watch_from`, `epds_high_from` là mốc lúc ghi; `notified_doctor_id` bắt buộc khi câu 10 có điểm.
- `care_episode.birth_weeks`: hồ sơ sinh nơi khác, chỉ có số tuần thì `due_date` phải trống.
- `care_episode_contact.result` thêm `BOOKED`, `SEEN_ELSEWHERE`, `STOPPED`.
- Mốc sau sinh nằm cùng `antenatal_schedule`; hai mốc điểm EPDS nằm trong cấu hình phòng khám, không có cột mới.

## Mã bệnh hạn chế xem — `restricted_icd10_code` (v2.42, #373)

Migration `20270114100000_restricted_icd10`, chỉ thêm. Có RLS, chung cả công ty (không có `branch_id`).

- Mã phòng khám thêm: `icd10_code` trỏ `icd10_catalog`; mỗi công ty mỗi mã một dòng còn hiệu lực; bỏ mã thì đóng dòng kèm `deleted_reason`.
- Mã mặc định (HIV, bệnh lây qua đường tình dục, phá thai) nằm trong `packages/core/src/icd10/restricted.ts`, không có dòng trong bảng.
- Lượt khám, bệnh nền, tiền sử gia đình không đổi cột nào; che lúc đọc.
