# CLAUDE.md — NEXAMed

## Project Overview

NEXAMed là hệ thống quản lý phòng khám, kiến trúc multi-tenant (nhiều phòng khám dùng chung một instance, cách ly dữ liệu theo `tenant_id`). Nhận yêu cầu đặt lịch qua REST API, đẩy bệnh nhân qua chuỗi đặt lịch → tiếp nhận → khám bệnh → kê đơn, ghi mọi thay đổi dữ liệu lâm sàng vào bảng audit append-only, xuất bệnh án điện tử và đơn thuốc in.

Monorepo: `apps/web` (SPA React), `apps/api` (NestJS), `apps/setup` (trình cài đặt `nexamed-setup`), `packages/shared` (type + Zod dùng chung), `packages/core` (logic nghiệp vụ thuần, không phụ thuộc framework).

**Phạm vi v1** (bản đầy đủ từng mảng, lý do, mốc chốt: `docs/product/scope-v1.md` — ĐỌC khi làm đúng mảng đó hoặc khi phân vân một thứ có thuộc v1 không): Đặt lịch → Tiếp nhận → Khám bệnh (kê đơn ghi nhận + in) + Thu ngân; Đơn giá dịch vụ khám theo Loại giá · Sổ quỹ & Thu chi · Ví tạm ứng · Kho Thuốc & Vật tư (thẻ kho append-only; "đơn thuốc là y lệnh — chỉ Phiếu xuất kho mới sinh tiền/trừ kho") · Công nợ nhà cung cấp · Cận lâm sàng (không LIS/PACS) + gửi mẫu đối tác · Điều trị & Hẹn tái khám · Lịch làm việc · Bảng giá có thời hạn · **Tầng chi nhánh** (`tenant` = công ty, `branch` bên trong; KHÔNG thêm `data_scope='branch'`; công ty 1 chi nhánh thì ẩn mọi thứ chi nhánh) · SaaS + `nexamed-setup` · Thẻ BHYT (chỉ lưu/hiển thị, không tính chi trả) · Báo cáo + Tổng quan theo vai trò (doanh thu tính từ `dueAmount`, KHÔNG dùng `invoice.total_amount`; **mọi báo cáo phải xuất Excel VÀ in**) · Hình ảnh & Tài liệu bệnh nhân + DICOM tuỳ chọn (không PACS) · Gói chuyên khoa Nhi (loại phòng khám theo chi nhánh, #329–#331; N0/N1 xong; N2 tăng trưởng WHO, N3 liều theo cân nặng, N-HT hoàn thiện nhỏ, N4 sổ tiêm chủng + kho vắc-xin, N5 mẫu bệnh án nhi, N6 hồ sơ quản lý dài hạn, N7 báo cáo mùa bệnh, N8 phiếu hướng dẫn dùng thuốc, N9 liên thông tiêm chủng quốc gia đã vào kế hoạch, chờ mockup — `docs/product/pediatric-pack-plan.md` mục 3b, #332, #347).

**Vẫn KHÔNG thuộc v1**: viện phí đầy đủ (bảng giá đa đối tượng), BHYT chi trả, lãi lỗ toàn diện, công nợ/trả góp nhiều đợt của BỆNH NHÂN (khác "Công nợ nhà cung cấp" đã vào v1). Không viết code cho module ngoài phạm vi.

**Triển khai**: on-premise tại từng phòng khám; code viết sẵn cho triển khai tập trung/cloud — mọi phụ thuộc hạ tầng đi qua port/adapter (`.claude/docs/project-structure.md`).

## Tech Stack

React 18.3 + Vite 6 + TypeScript 5 (strict) · Tailwind CSS (styling duy nhất của `apps/web`, không CSS-in-JS, không class tự do ngoài token — `.claude/docs/ui-guidelines.md`) · NestJS 11 trên **Node 26** (REST + OpenAPI) · PostgreSQL 18 + Prisma 5 · Zod, TanStack Query 5, Zustand · pnpm 9 workspaces (bắt buộc, không npm/yarn) · Vitest, Playwright, ESLint + Prettier · Docker Compose cho PostgreSQL local.

**Node 26 — viết mã mới theo Node 26** (chủ dự án chốt 23/10/2026, `docs/DECISIONS.md` #253; chi tiết `.claude/docs/coding-standards.md` mục "Node 26"): Dockerfile cài pnpm bằng `npm install -g pnpm@9.15.9` (không `corepack`); mã server dùng API Node 26 ổn định, KHÔNG dùng API đã gỡ/deprecated; `packages/shared` và `apps/web` chạy trong trình duyệt nên không giả định API riêng của Node; KHÔNG dùng Temporal/`Map.getOrInsert`/`Iterator.concat` (TypeScript 5.9 không có kiểu; `target`/`lib` giữ `ES2022`); ngày giờ giữ quy ước `timestamptz` UTC, quy đổi `Asia/Ho_Chi_Minh` ở tầng hiển thị; `@types/node` cùng bậc với Node.

## Dev Commands

```bash
pnpm install          # cài dependency toàn workspace
docker compose up -d  # PostgreSQL 18 tại localhost:5432
pnpm db:migrate       # prisma migrate dev + seed ICD-10
pnpm dev              # web (5173) + api (3000)
pnpm build            # build production
pnpm test             # Vitest toàn workspace
```

Trước khi chạy lần đầu: copy `.env.example` → `.env`. API không khởi động nếu thiếu `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`.

## Core Logic

1. **Vòng đời lượt khám (encounter)** — state machine một chiều `SCHEDULED → CHECKED_IN → IN_CONSULTATION → COMPLETED`, nhánh phụ `CANCELLED` / `NO_SHOW`. Không nhảy cóc, không đường lùi.
2. **Bút toán hồ sơ bệnh án** — dữ liệu lâm sàng đã ký là bất biến; sửa = bản amendment mới trỏ về bản gốc, bản gốc soft-delete. Không ghi đè, không xoá cứng.

Chi tiết và edge case: `.claude/docs/clinical-workflow.md`.

## Key Constraints

### Quy trình làm việc

- **Đầu phiên chỉ đọc**: file bàn giao MỚI NHẤT ở `docs/handoffs/` (nếu có) và `docs/CURRENT.md`. Mọi file khác (`docs/TASK.md`, `DECISIONS.md`, `CHANGELOG.md`, `docs/product/*`, `docs/ERD*.md`, `.claude/docs/*`) **chỉ tra ĐÚNG MỤC cần** (Grep theo tiêu đề/số quyết định/tên bảng rồi đọc đoạn đó); đọc đầy đủ khi việc được giao cần (sửa schema → ERD + `data-model.md`; làm UI → `ui-guidelines.md`; mảng nghiệp vụ → `scope-v1.md`). Không đọc `docs/archive/` trừ khi tra một mục cụ thể.
- **Không tự ý thay đổi hay suy diễn cấu trúc đã chốt** (schema, tên bảng/cột, state machine, ranh giới module, contract API trong `.claude/docs/`). Cần đổi thì dừng, nêu vấn đề và hỏi trước.
- Trước khi thêm hàm/component mới, tìm trong `packages/core`, `packages/shared`, `apps/web/src/shared` xem đã có chưa; trùng lặp lần thứ hai là dấu hiệu phải trích xuất. Logic nghiệp vụ thuần đặt ở `packages/core`, không nhét vào component React hay controller NestJS. Thành phần ĐÃ BIẾT sẽ dùng chung (UI primitive, hook tiện ích, adapter) viết ngay ở nơi dùng chung, nhận dữ liệu qua props/tham số, không hardcode chi tiết của một màn hình; còn logic nghiệp vụ đặc thù thì chờ trùng lần hai mới trích. Không dựng abstraction cho tình huống chưa xảy ra.
- **Mọi lỗi UI dẫn về màn thông báo tiếng Việt cụ thể kèm đường tới trang có thật, KHÔNG lộ mã/thông điệp thô/stack trace/trang trắng** (`docs/DECISIONS.md` #255, #257; checklist `.claude/docs/ui-guidelines.md` mục 17/17b). Mọi chức năng/màn hình mới TỰ làm, không đợi nhắc: (1) tải dữ liệu lỗi → `ErrorBanner`/`RecordLoadError` (404/403 theo bản ghi → `AccessDeniedState`); (2) thao tác ghi lỗi → thông báo cụ thể, GIỮ NGUYÊN dữ liệu đang nhập, thông điệp qua `friendlyApiMessage`; (3) route mới ngoài nhóm `AppShell` tự gắn `errorElement: <RouteErrorScreen />`; (4) không `catch {}` rỗng; (5) kiểm Chrome thật các trạng thái lỗi. Mọi POST từ giao diện đã tự mang `Idempotency-Key` — endpoint mới không cần làm gì thêm.
- **Thêm, bỏ hoặc đổi chức năng thì cập nhật `docs/SO-DO-CHUC-NANG.md` trong cùng commit** (thống kê phần mềm làm được gì; cách ghi ở mục 7 của file đó). Chỉ sửa lỗi hoặc giao diện thì không cần.
- **Trước khi thiết kế/viết UI/UX**: đọc mục liên quan của `.claude/docs/ui-guidelines.md` (Grep `^## `/`^### `; LUÔN đọc mục 2 token màu, 4 form/nút, 16 độ đậm chữ, 17b lỗi) và `docs/design/*.md`. Hai tài liệu mâu thuẫn thì `ui-guidelines.md` thắng. Cần đổi quy tắc thì dừng hỏi; có quyết định thiết kế mới thì cập nhật đúng file liên quan cùng lúc.

### Quy ước tài liệu dài (chốt 20/10/2026)

Áp dụng cho `docs/DECISIONS.md`, `CHANGELOG.md`, `CURRENT.md`, `TASK.md`, `ERD*.md`:

- **File gốc LUÔN là bản mới nhất**; phần cũ cắt NGUYÊN VĂN sang `docs/archive/<TÊN>-<từ>-<đến>.md` và file gốc có mục "Các phần cũ (lưu trữ)" liệt kê link. `docs/ERD.md` tách theo chủ đề: nhóm bảng mở rộng ở `ERD-2.md`, `ERD-3.md`.
- **Đọc**: chỉ file gốc; tham chiếu `docs/DECISIONS.md #114` không thấy trong file gốc thì grep `docs/archive/DECISIONS-*.md`. **Ghi**: chỉ file gốc (DECISIONS thêm cuối; CHANGELOG thêm ngày mới ở đầu; TASK/CURRENT cập nhật tại chỗ; ERD nhóm bảng mới vào `ERD-3.md` + dòng phiên bản ở mục 9 của `ERD.md`).
- **Ngưỡng cắt** (đo `wc -c`, cắt phần cũ nhất sang file archive MỚI): DECISIONS ~150 KB, CHANGELOG ~120 KB, TASK ~100 KB (việc `[ ]`/`[~]` chưa xong PHẢI ở lại), CURRENT ~15 KB, bàn giao ~6 KB, ERD ~80 KB mỗi file.
- **`CURRENT.md` là bức tranh hiện tại** (đang làm gì, đang chờ gì), không phải nhật ký. **Bàn giao** chỉ giữ cái CURRENT không có (bẫy máy dev, việc kế tiếp, chỉ đạo chủ dự án); khi có bản mới thì chuyển bản cũ sang `docs/archive/`.

### Cơ sở dữ liệu

- Mọi bảng nghiệp vụ **có đủ**: `id`, `tenant_id`, `created_at`, `updated_at`, `deleted_at`, `version`, `created_by`, `updated_by` (`pnpm db:check-schema` kiểm). Thiếu một cột là migration không hợp lệ.
- Cột tiền dùng `bigint`, đơn vị đồng; **cấm** `numeric`/`decimal`/`money`/`real`/`double precision`. Làm tròn round-half-up về 1 đồng, chỉ ở bước cuối.
- Cột thời gian dùng `timestamptz` UTC; **cấm** `timestamp` không timezone. Không dùng `new Date()` phía server để cắt mốc ngày.
- **Không xoá cứng dữ liệu nghiệp vụ**: cấm `DELETE FROM` trong repository nghiệp vụ; dùng `deleted_at` + `deleted_reason`.
- **Bản ghi đã ký là bất biến** (`signed_at != null` thì không `UPDATE`); sửa = bản mới với `supersedes_id` + `amendment_reason` bắt buộc (căn cứ: Thông tư 13/2025/TT-BYT và Chương X TT 32/2023/TT-BYT, `docs/DECISIONS.md` #270).
- `version` cho optimistic locking: mọi `UPDATE` kèm `version = ?` và tăng 1. Migration forward-only: không sửa file migration đã merge vào `main`.

### Kiến trúc

- **Module không import trực tiếp module khác** — giao tiếp qua interface trong `packages/core` hoặc event bus. **Không viết SQL ngoài tầng Repository.** Controller chỉ validate input, gọi service, map response.
- **Một request = MỘT transaction. KHÔNG gọi port (adapter tự mở transaction) từ bên trong `runInTenantScope()`**, kể cả gián tiếp qua hàm phụ nhận `tx` (`docs/DECISIONS.md` #264, #296 — đã gây bể kết nối, HTTP 500, 3 lần). Gọi port TRƯỚC khi mở hoặc SAU khi đóng transaction rồi truyền kết quả vào; việc nặng không phải SQL (băm mật khẩu, HTTP ngoài, render PDF) cũng để ngoài. Có chốt chặn tự động (`pnpm test`, job CI `pool-stress`); mẫu sửa ở `.claude/docs/coding-standards.md` mục "Một request = MỘT transaction".
- Mọi truy vấn lọc `tenant_id` của phiên ở tầng repository, không tin giá trị client gửi.
- **MỌI chức năng mới phải trả lời đủ 4 câu hỏi chi nhánh** (`docs/DECISIONS.md` #231): (1) dữ liệu theo CHI NHÁNH hay CHUNG cả công ty (chung: bệnh nhân, Khoa, danh mục, giá, thuốc, NCC, ví, mẫu in, tiền sử sinh; theo chi nhánh: mọi thứ diễn ra/đặt tại một địa điểm — kho, quỹ, hoá đơn, hàng đợi, phòng...); (2) theo chi nhánh thì có `branch_id NOT NULL` (composite FK `(tenant_id, branch_id)`) hoặc kế thừa qua bảng cha, repository lọc qua `requireBranchId(req.user!)` (id chi nhánh khác → 404); (3) ngoại lệ xem liên chi nhánh chỉ cho dữ liệu đi theo người bệnh khi mở đúng hồ sơ (tiền của chi nhánh không được gán bị che); (4) công ty 1 chi nhánh thì giao diện không đổi, và có test cô lập 2 chi nhánh cùng tenant. Mockup/PRD tính năng mới ghi rõ câu (1).
- **MỌI mã mới chạy được ở on-prem LAN** (`docs/DECISIONS.md` #257): máy trạm mở `http://<IP máy chủ>` — HTTP thường, KHÔNG HTTPS, có thể không Internet (`localhost` không đại diện). Cấm API chỉ có ở ngữ cảnh bảo mật mà không có đường dự phòng: `crypto.randomUUID` (dùng `generateUuid()`/`makeDraftId()`), `navigator.clipboard` (dùng `copyText`), `crypto.subtle`, `getUserMedia`, service worker, `Notification`, `navigator.locks`. Không CDN/font/script ngoài (CSP `default-src 'self'`); thứ cần Internet đi qua port và suy giảm êm. `apiBaseUrl` cùng nguồn gốc (nginx proxy `/api`). **Chức năng có UI mới: kiểm Chrome thật qua ĐỊA CHỈ IP LAN** (`scripts/ui-audit/lan-http-check.cjs`, cách dựng ở `coding-standards.md` mục "Triển khai on-prem LAN").
- **Mọi hình ảnh/tài liệu gắn bệnh nhân phải hiện ở tab "Hình ảnh & Tài liệu"** (`docs/DECISIONS.md` #299): lưu qua `PatientDocumentService` hoặc thêm nguồn vào `PatientDocumentReferenceSync` (dòng tham chiếu chỉ đọc). Chức năng nhận tệp > 8 MB cần khối riêng ở `deploy/on-prem/nginx.conf` và kiểm bằng nginx thật.
- Hạ tầng (lưu file, gửi tin, ký số, cổng BHYT) đi qua port ở `packages/core/ports`, adapter ở `apps/api/src/infrastructure`; không gọi SDK bên thứ ba từ service. `packages/shared` và `packages/core` không import từ `apps/*`.

### Dữ liệu và bảo mật

- Mã bệnh dùng **ICD-10** (danh mục BYT, seed sẵn, read-only runtime); không tự sinh/map/đoán, không nhập mã tự do. Gợi ý được, tự gán không (`docs/DECISIONS.md` #200): chỉ hiện mã CÓ trong danh mục, bác sĩ bấm chọn từng mã.
- **Không log PII/PHI** (họ tên, CCCD, số thẻ BHYT, chẩn đoán) ra console/file log/giám sát; chỉ log UUID.
- Mã hiển thị (`patient_code`, `encounter_no`) sinh từ sequence DB theo tenant; không sinh phía client, không `Math.random()`/timestamp.
- **Chữ ký số chưa triển khai ở v1**: dùng chữ ký logic (`signed_at`, `signed_by`); cột và port đã để sẵn, không tự cài tích hợp CA.

## Additional Documentation

Tra đúng mục, không đọc cả file:

- `.claude/docs/`: `project-structure.md` (đặt file ở đâu) · `architecture.md` (luồng giữa các tầng) · `coding-standards.md` (đặt tên, tái sử dụng, lỗi, test, Node 26, transaction, LAN) · `multi-tenancy.md` (query/guard theo tenant) · `data-model.md` (migration, schema, bảng mới) · `clinical-workflow.md` (đặt lịch → kê đơn) · `security-audit.md` (phân quyền, audit, mã hoá) · `ui-guidelines.md` (token, trạng thái, component, a11y — thắng `docs/design/*.md` khi mâu thuẫn).
- `docs/design/UI_GUIDELINE.md`, `AI_AVOID_RULES.md` — phong cách chung (tránh phong cách nào), đọc cùng `ui-guidelines.md`.
- `docs/product/`: `prd.md` (yêu cầu), `plan.md` (kế hoạch), `scope-v1.md` (phạm vi từng mảng), `pediatric-pack-plan.md` (gói Nhi).
- `docs/SO-DO-CHUC-NANG.md` — chức năng hiện có theo nhóm, công tắc, giới hạn (bắt buộc cập nhật khi có chức năng mới).
- `docs/ERD.md` (sơ đồ, ràng buộc, index) + `ERD-2.md` (Thu ngân/Kho/Công nợ NCC) + `ERD-3.md` (Hình ảnh & Tài liệu, Nhi và nhóm bảng mới sau đó).
- `docs/CURRENT.md` (trạng thái HIỆN TẠI) · `docs/TASK.md` (việc đang làm/chưa xong) · `docs/CHANGELOG.md` (thay đổi mới nhất) · `docs/DECISIONS.md` (quyết định mới nhất, từ #313; cũ ở `docs/archive/`) · `docs/Deploy.md` (cài đặt, nâng cấp, vận hành).
- `docs/Hybrid Authorization.md` — định hướng phân quyền v3+ (SSO + phân quyền theo mô-đun). **Chưa triển khai ở v1** — chỉ tham khảo, chủ động gợi ý khi bàn mở rộng đa module/tenant, không tự ý code.
