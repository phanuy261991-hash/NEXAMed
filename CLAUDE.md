# CLAUDE.md — NEXAMed

## Project Overview

NEXAMed là hệ thống quản lý phòng khám, kiến trúc multi-tenant (nhiều phòng khám dùng chung một instance, cách ly dữ liệu theo `tenant_id`). Hệ thống nhận yêu cầu đặt lịch qua REST API, đẩy bệnh nhân qua chuỗi trạng thái đặt lịch → tiếp nhận → khám bệnh → kê đơn, ghi mọi thay đổi dữ liệu lâm sàng vào bảng audit append-only, và xuất ra bệnh án điện tử cùng đơn thuốc in.

Monorepo: `apps/web` (SPA React), `apps/api` (NestJS), `packages/shared` (type + Zod schema dùng chung), `packages/core` (logic nghiệp vụ thuần, không phụ thuộc framework).

**Phạm vi v1 (tóm tắt — bản đầy đủ từng mảng, lý do, mốc chốt: `docs/product/scope-v1.md`, ĐỌC khi làm đúng mảng đó hoặc khi phân vân một thứ có thuộc v1 không)**: lõi 3 module Đặt lịch → Tiếp nhận → Khám bệnh (kê đơn ghi nhận + in) cùng **Thu ngân** (phiếu thu, hoàn tiền, tổng kết cuối ngày) đã mở rộng thành: Đơn giá dịch vụ khám theo Loại giá (từ 29/10/2026 chỉ Dịch vụ khám có Loại giá, #268) · Sổ quỹ & Thu chi tại quầy · Ví tạm ứng · Kho Thuốc & Vật tư GĐ1–5 (thẻ kho append-only, "đơn thuốc là y lệnh — chỉ Phiếu xuất kho mới sinh tiền/trừ kho") · Công nợ nhà cung cấp A–E · Cận lâm sàng (xét nghiệm/CĐHA/thăm dò, KHÔNG gồm LIS/PACS) + gửi mẫu đối tác · Điều trị & Hẹn tái khám · Lịch làm việc nhân viên · Bảng giá có thời hạn (KHÔNG phải bảng giá đa đối tượng) · **Tầng chi nhánh** (`tenant` = công ty, `branch` bên trong; KHÔNG thêm `data_scope='branch'`; công ty 1 chi nhánh thì ẩn mọi thứ chi nhánh; chưa bật chi nhánh 2 ở khách thật) · SaaS + trình cài đặt `nexamed-setup` · Thẻ BHYT (chỉ LƯU/HIỂN THỊ, KHÔNG tính chi trả, KHÔNG nối cổng giám định) · Hệ thống báo cáo + Tổng quan theo vai trò (doanh thu tính từ `dueAmount`, KHÔNG dùng `invoice.total_amount`; mọi báo cáo phải xuất Excel VÀ in) · Hình ảnh & Tài liệu của bệnh nhân + DICOM tuỳ chọn (KHÔNG PACS) · Gói chuyên khoa Nhi (loại phòng khám theo chi nhánh, #329/#330, đang làm).

**Vẫn KHÔNG thuộc v1**: viện phí đầy đủ (bảng giá đa đối tượng theo nhiều loại khách hàng/bảo hiểm khác nhau cùng lúc), BHYT, lãi lỗ toàn diện (chi phí nhân sự, khấu hao, mặt bằng — chỉ có lãi gộp thuốc/vật tư ở trên). **Công nợ/trả góp nhiều đợt theo lộ trình điều trị VẪN ngoài v1 — chỉ áp dụng cho công nợ BỆNH NHÂN** (khác "Công nợ nhà cung cấp" ở trên, đã vào v1 — hai khái niệm tách biệt, không nhầm lẫn). Không viết code cho các module ngoài phạm vi.

**Triển khai**: on-premise tại từng phòng khám. Code phải viết sẵn sàng cho triển khai tập trung/cloud sau này — mọi phụ thuộc hạ tầng đi qua port/adapter, xem `.claude/docs/project-structure.md`.

## Tech Stack

- React 18.3 + Vite 6.4 + TypeScript 5.6 (strict mode) — Vite 5 → 6 và Vitest 2 → 4 từ 22/10/2026 (`docs/DECISIONS.md` #252)
- Tailwind CSS — styling duy nhất cho `apps/web`. Không dùng CSS-in-JS, không viết class CSS tự do ngoài hệ thống token (xem `.claude/docs/ui-guidelines.md`)
- NestJS 11 trên Node 26 (LTS từ 28/10/2026; nâng từ Node 20 đã hết hỗ trợ bảo mật — `docs/DECISIONS.md` #253), REST + OpenAPI
- **Runtime là Node 26 — viết mã mới theo Node 26** (chủ dự án chốt 23/10/2026): máy dev, CI (`.github/workflows/ci.yml`), mọi Dockerfile và `engines` đều Node 26; máy khách KHÔNG cần cài Node (Node nằm trong ảnh Docker). Quy ước: (1) ảnh Node 25+ không còn `corepack` → Dockerfile cài pnpm bằng `npm install -g pnpm@9.15.9`, đừng dùng `corepack enable`; (2) mã server (`apps/api`, `apps/setup`, `scripts/`) được dùng API Node 26 ổn định (`fetch`/`structuredClone`/`AbortSignal.timeout`…), KHÔNG dùng API đã bị gỡ/deprecated (`http.Server.writeHeader`, `_stream_*`, `module.register`, `url.parse`); (3) `packages/shared` và `apps/web` chạy trong trình duyệt nên KHÔNG được giả định API riêng của Node; (4) Temporal, `Map.getOrInsert`, `Iterator.concat` (V8 14.6) KHÔNG dùng và không có kế hoạch dùng (chủ dự án thấy không cần nâng TypeScript chỉ vì chúng): TypeScript 5.9.3 của dự án không có kiểu cho Temporal; chỉ TypeScript 7.x mới có (đã kiểm 23/10/2026) mà `typescript-eslint` 8.66 chỉ hỗ trợ TypeScript < 6.1 nên nâng TypeScript 7 sẽ làm hỏng lint kiểm kiểu; `target`/`lib` giữ `ES2022`; xử lý ngày giờ giữ quy ước hiện có (`timestamptz` UTC, quy đổi `Asia/Ho_Chi_Minh` ở tầng hiển thị); (5) nâng `@types/node` cùng bậc với Node. Chi tiết: `.claude/docs/coding-standards.md` mục "Node 26".
- PostgreSQL 18, Prisma 5.x làm ORM/migration
- Zod (validation dùng chung web/api), TanStack Query 5 (server state), Zustand (client state)
- pnpm 9 workspaces — bắt buộc, lockfile là `pnpm-lock.yaml`. Không dùng npm/yarn.
- Vitest (unit/integration), Playwright (e2e), ESLint + Prettier
- Docker Compose cho PostgreSQL local

## Dev Commands

```bash
pnpm install                        # cài dependency toàn workspace
docker compose up -d                # PostgreSQL 18 tại localhost:5432
pnpm db:migrate                     # prisma migrate dev + seed danh mục ICD-10
pnpm dev                            # chạy song song web (5173) + api (3000)
pnpm build                          # build production cả hai app
pnpm test                           # Vitest toàn workspace
```

Trước khi chạy lần đầu: copy `.env.example` → `.env`. API không khởi động nếu thiếu `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`.

## Core Logic Summary

Hai khối logic cốt lõi của v1:

1. **Vòng đời lượt khám (encounter)** — state machine một chiều `SCHEDULED → CHECKED_IN → IN_CONSULTATION → COMPLETED`, nhánh phụ `CANCELLED` / `NO_SHOW`. Không nhảy cóc, không có đường lùi.
2. **Bút toán hồ sơ bệnh án** — dữ liệu lâm sàng đã ký là bất biến; mọi sửa đổi tạo bản amendment mới trỏ về bản gốc, bản gốc soft-delete. Không ghi đè, không xoá cứng.

Chi tiết đầy đủ và edge case xem `.claude/docs/clinical-workflow.md`.

## Key Constraints

### Quy trình làm việc

- **Đầu phiên chỉ đọc**: file bàn giao MỚI NHẤT ở `docs/handoffs/` (nếu có) và `docs/CURRENT.md` (bản ngắn ~10 KB). Các file khác — `docs/TASK.md`, `docs/DECISIONS.md`, `docs/CHANGELOG.md`, `docs/product/prd.md`, `docs/product/plan.md`, `docs/ERD*.md`, `.claude/docs/*` — **chỉ tra ĐÚNG MỤC cần** (Grep theo tiêu đề/số quyết định/tên bảng rồi đọc đoạn đó), đọc đầy đủ khi việc được giao cần tới (sửa schema → ERD + `data-model.md`; làm UI → mục liên quan của `ui-guidelines.md`; mảng nghiệp vụ → `docs/product/scope-v1.md`). Không đọc `docs/archive/` trừ khi tra một mục cụ thể — xem mục "Quy ước tài liệu dài" ngay dưới.
- **Không tự ý thay đổi hay suy diễn cấu trúc đã chốt.** Schema, tên bảng/cột, state machine, ranh giới module, contract API trong `.claude/docs/` là đã chốt. Cần đổi thì dừng lại, nêu vấn đề và hỏi trước — không tự sửa rồi báo sau.
- Không viết code cho module ngoài phạm vi v1, kể cả khi schema đã để sẵn chỗ.
- Trước khi thêm hàm/component mới, tìm trong `packages/core` và `packages/shared` xem đã có chưa. Không tạo bản sao logic. Trùng lặp lần thứ hai là dấu hiệu phải trích xuất ra dùng chung.
- Code viết theo hướng tái sử dụng toàn hệ thống: logic nghiệp vụ thuần đặt ở `packages/core`, không nhét vào component React hay controller NestJS.
- **Viết component/hàm tiện ích ở nơi dùng chung (`packages/shared`, `packages/core`, `apps/web/src/shared`) với chủ đích tái dùng ngay từ lần viết đầu tiên**: nhận dữ liệu qua props/tham số thay vì gắn cứng chi tiết của màn hình/nghiệp vụ hiện tại, không hardcode text/logic riêng của một nơi gọi khi rõ ràng sẽ còn nơi khác cần — để tích hợp hệ thống khác sau này tái dùng được thay vì viết lại. Không mâu thuẫn với nguyên tắc "trùng lặp lần hai mới trích xuất" ở trên: quy tắc đó áp dụng cho *logic nghiệp vụ đặc thù* (chưa biết có dùng lại hay không); quy tắc này áp dụng cho *thành phần đã biết trước sẽ dùng chung* (UI primitive, hook tiện ích, adapter tích hợp). Không dựng abstraction cho tình huống hoàn toàn chưa xảy ra.
- **Mọi lỗi trên ứng dụng phải dẫn về một màn thông báo cụ thể, KHÔNG lộ mã hay lỗi thô** (chủ dự án chốt 23/10/2026, `docs/DECISIONS.md` #255, `.claude/docs/ui-guidelines.md` mục 17): không chỉ 404 mà mọi lỗi (404, 403, hết phiên, 5xx, mất mạng, ngoại lệ giao diện, lỗi lưu biểu mẫu) đều phải hiện thông báo tiếng Việt cụ thể kèm đường dẫn tới một trang có thật; cấm hiện mã lỗi, thông điệp thô, stack trace, trang trắng hay màn lỗi mặc định của thư viện; màn hình mới không được thêm trang/khối kiểu 404. ĐÃ CHỐT và ĐÃ LÀM (23/10/2026): lỗi điều hướng → màn toàn trang có nút về trang thật (`AppErrorScreen`/`AppErrorBoundary`/`RouteErrorScreen`, `NotFoundPage` kiểu "không mở được trang"); lỗi hệ thống khi đang thao tác (mất mạng, máy chủ chưa bật, 5xx) → hộp `SystemFailureDialog` giữ dữ liệu (gắn ở `MutationCache`); lỗi nghiệp vụ 4xx hiện tại chỗ; mọi thông điệp lỗi từ máy chủ đi qua `friendlyApiMessage` (không lộ tiếng Anh/kỹ thuật). Chống ghi trùng khi mạng đứt giữa chừng ĐÃ LÀM (23/10/2026, `docs/DECISIONS.md` #257): mọi POST từ giao diện tự mang `Idempotency-Key`, interceptor toàn cục ở API trả lại kết quả cũ cho lần gửi lại — endpoint mới KHÔNG cần làm gì thêm.
- **MỌI chức năng/màn hình mới từ 23/10/2026 phải TỰ xử lý lỗi và gắn màn lỗi tương ứng, KHÔNG đợi chủ dự án nhắc** (chủ dự án chốt, `docs/DECISIONS.md` #255 bổ sung, checklist đầy đủ ở `.claude/docs/ui-guidelines.md` mục 17): trước khi báo xong một chức năng, tự trả lời và làm đủ — (1) tải dữ liệu lỗi → `ErrorBanner`/`RecordLoadError` (404/403 theo bản ghi → `AccessDeniedState`); (2) thao tác ghi lỗi (lưu, duyệt, huỷ, xuất, in…) → thông báo tiếng Việt cụ thể, GIỮ NGUYÊN dữ liệu đang nhập, không hiện `code`/thông điệp thô; (3) route mới nằm TRONG nhóm `AppShell` tự có màn lỗi trong vùng nội dung, route mới nằm NGOÀI nhóm đó phải tự gắn `errorElement: <RouteErrorScreen />`; (4) không `catch {}` rỗng, không để lỗi biến thành trang trắng hay chữ lỗi thô; (5) kiểm bằng Chrome thật các trạng thái lỗi của chức năng đó (chặn/giả lập phản hồi lỗi), không chỉ đường chạy đúng.
- **Trước khi thiết kế hoặc viết bất kỳ giao diện UI/UX nào, phải đọc các mục liên quan của** `.claude/docs/ui-guidelines.md` (file ~110 KB: Grep các tiêu đề `^## `/`^### ` rồi đọc mục cần; LUÔN đọc mục 2 token màu, 4 form/nút, 16 độ đậm chữ, 17b xử lý lỗi) và `docs/design/*.md` để nắm quy tắc thiết kế đã chốt, đảm bảo tính đồng nhất xuyên suốt sản phẩm. Nếu hai tài liệu mâu thuẫn nhau, `.claude/docs/ui-guidelines.md` (chi tiết, có hệ thống token) thắng — `docs/design/*.md` chỉ là nguyên tắc chung, không phải đặc tả. Cần điều chỉnh quy tắc hoặc có ý tưởng tốt hơn thì dừng lại hỏi trước, không tự đổi. Có quyết định thiết kế mới thì cập nhật lại đúng file liên quan trong cùng lúc, không để tài liệu lệch với thực tế.

### Quy ước tài liệu dài (chốt 20/10/2026, chủ dự án yêu cầu: tránh đọc lại quá nhiều, không nhồi một file)

Áp dụng cho `docs/DECISIONS.md`, `docs/CHANGELOG.md`, `docs/CURRENT.md`, `docs/TASK.md`, `docs/ERD.md` (và mọi tài liệu `docs/` khác phình lớn):

- **File gốc LUÔN là phiên bản mới nhất** (`docs/DECISIONS.md`, ...). Phần cũ được cắt NGUYÊN VĂN sang `docs/archive/<TÊN>-<từ>-<đến>.md` (phiên bản cũ), file gốc có mục "Các phần cũ (lưu trữ)" liệt kê link + khoảng nội dung của từng file cũ. Riêng `docs/ERD.md` tách theo chủ đề: nhóm bảng mở rộng (3.6 trở đi) ở `docs/ERD-2.md` (phần tiếp cùng một ERD), lịch sử phiên bản ở archive.
- **Khi ĐỌC**: chỉ đọc file gốc (và `docs/ERD-2.md` khi làm việc với các nhóm bảng ở đó). KHÔNG đọc `docs/archive/` trừ khi cần tra một mục cụ thể — khi đó dùng grep theo số quyết định/ngày/mã rồi đọc đúng đoạn. Tham chiếu kiểu `docs/DECISIONS.md #114` vẫn đúng: không thấy trong file gốc thì grep `docs/archive/DECISIONS-*.md`.
- **Khi GHI**: chỉ ghi vào file gốc (DECISIONS: thêm mục mới ở cuối; CHANGELOG: thêm ngày mới ở đầu; TASK/CURRENT: cập nhật tại chỗ; ERD: nhóm bảng mới ghi vào `docs/ERD-2.md`, thêm dòng phiên bản mới vào bảng ở mục 9 của `docs/ERD.md`). Không sửa nội dung bản ghi cũ khi chuyển sang archive.
- **Ngưỡng cắt** (khi file gốc vượt, cắt phần cũ nhất sang file archive MỚI rồi thêm link ở file gốc, không gộp vào file archive đã có): `DECISIONS` ~150 KB, `CHANGELOG` ~120 KB, `TASK` ~100 KB (mọi việc `[ ]`/`[~]` chưa xong PHẢI ở lại file gốc), `CURRENT` ~40 KB (viết lại bản ngắn phản ánh hiện tại; bản dài cũ lưu archive), `ERD` ~80 KB mỗi file (mở `ERD-3.md` nếu cần). Đo bằng `wc -c`; kiểm lại mỗi khi thêm nội dung lớn.
- File `CURRENT.md` là **bức tranh hiện tại** (đang làm gì, đang chờ gì), không phải nhật ký — nhật ký nằm ở `CHANGELOG.md`.

### Cơ sở dữ liệu

- Mọi bảng nghiệp vụ **phải có đủ**: `id`, `tenant_id`, `created_at`, `updated_at`, `deleted_at`, `version`, `created_by`, `updated_by`. Thiếu một cột là migration không hợp lệ.
- Cột tiền dùng `bigint`, đơn vị đồng. **Cấm** `numeric`, `decimal`, `money`, `real`, `double precision` cho cột tiền. Làm tròn round-half-up về 1 đồng, chỉ làm tròn ở bước cuối, không làm tròn từng dòng trung gian.
- Cột thời gian dùng `timestamptz`, lưu UTC. **Cấm** `timestamp` không timezone. Quy đổi `Asia/Ho_Chi_Minh` chỉ ở tầng hiển thị; không dùng `new Date()` phía server để cắt mốc ngày.
- **Không xoá cứng dữ liệu nghiệp vụ.** Cấm `DELETE FROM` trong repository nghiệp vụ; dùng `deleted_at` + `deleted_reason`.
- **Bản ghi đã ký là bất biến**: `signed_at != null` thì không `UPDATE`. Sửa = bản ghi mới với `supersedes_id` + `amendment_reason` bắt buộc (nguyên tắc lưu vết của dự án; Thông tư 46/2018/TT-BYT đã hết hiệu lực từ 06/06/2025 — căn cứ hiện hành là Thông tư 13/2025/TT-BYT và Chương X Thông tư 32/2023/TT-BYT, xem `docs/DECISIONS.md` #270).
- `version` dùng cho optimistic locking; mọi `UPDATE` phải kèm điều kiện `version = ?` và tăng lên 1.
- Migration forward-only: không sửa file migration đã merge vào `main`.

### Kiến trúc

- **Module không import trực tiếp module khác.** Giao tiếp qua interface khai báo trong `packages/core` hoặc qua event bus.
- **Không viết SQL ngoài tầng Repository.** Controller không chứa logic nghiệp vụ — chỉ validate input, gọi service, map response.
- **Một request = MỘT transaction. KHÔNG gọi port (adapter tự mở transaction) từ bên trong `runInTenantScope()`** — kể cả gián tiếp qua hàm phụ nhận `tx` (chốt 27/10/2026, `docs/DECISIONS.md` #264). Mỗi lời gọi như vậy chiếm thêm một kết nối Postgres trong khi kết nối thứ nhất còn giữ transaction → bể kết nối tự khoá nhau và trả HTTP 500 khi nhiều người thao tác cùng lúc (đã xảy ra thật 3 lần: #242 GĐ1, #244, #264). Gọi port TRƯỚC khi mở transaction hoặc SAU khi transaction đóng rồi truyền kết quả vào; việc nặng không phải SQL (băm mật khẩu, gọi HTTP ngoài, render PDF) cũng để ngoài transaction. Ba lớp tự động chặn tái phạm (11/11/2026, `docs/DECISIONS.md` #296): bộ phát hiện lúc chạy `transaction-scope.ts` (ném `NestedTransactionError` ở test/dev, có sẵn trong `pnpm test`), phân tích đồ thị lời gọi bằng AST `nested-transaction-ast.spec.ts` + `nested-transaction-coverage.spec.ts`, và job CI `pool-stress` (`TEST_DB_CONNECTION_LIMIT=1`); cấm cả truyền port làm đối số vào hàm phụ và dùng client gốc `PrismaService` trong thân transaction — chi tiết và mẫu sửa ở `.claude/docs/coding-standards.md` mục "Một request = MỘT transaction".
- Mọi truy vấn phải lọc `tenant_id` của phiên hiện tại ở tầng repository, không dựa vào giá trị do client gửi.
- **MỌI chức năng mới từ 13/10/2026 phải tuân thủ hướng chi nhánh (chủ dự án chốt, `docs/DECISIONS.md` #231)** — không hoàn thành một chức năng nếu chưa trả lời đủ 4 câu hỏi: (1) dữ liệu này theo CHI NHÁNH hay CHUNG cả công ty (chung: bệnh nhân, Khoa, danh mục, giá, thuốc, NCC, ví, mẫu in; theo chi nhánh: mọi thứ diễn ra/đặt tại một địa điểm — kho, quỹ, hoá đơn, hàng đợi, phòng...); (2) nếu theo chi nhánh: bảng có `branch_id NOT NULL` (composite FK `(tenant_id, branch_id)`) hoặc kế thừa qua bảng cha, repository lọc/gắn qua `requireBranchId(req.user!)` (tra id chi nhánh khác → 404); (3) ngoại lệ xem liên chi nhánh chỉ cho dữ liệu đi theo người bệnh khi mở đúng hồ sơ bệnh nhân (tiền của chi nhánh không được gán bị che); (4) công ty 1 chi nhánh thì giao diện không đổi gì (ẩn cột/ô/bộ chọn chi nhánh), và có test cô lập 2 chi nhánh cùng tenant. Mockup/PRD cho tính năng mới phải ghi rõ câu trả lời (1).
- **MỌI mã/chức năng mới từ 23/10/2026 phải chạy được ở mô hình on-prem LAN (chủ dự án dặn, `docs/DECISIONS.md` #257)**: máy chủ đặt trong mạng nội bộ phòng khám, máy trạm mở `http://<IP máy chủ>` — **HTTP thường, KHÔNG HTTPS, có thể không có Internet** (bản `localhost` KHÔNG đại diện: trình duyệt coi `localhost` là ngữ cảnh bảo mật còn `http://192.168.x.x` thì không). Cấm dùng API chỉ có ở ngữ cảnh bảo mật mà không có đường dự phòng: `crypto.randomUUID` (đã gây hỏng Kê đơn/Đơn thuốc mẫu/Phát thuốc — dùng `generateUuid()` ở `apps/web/src/shared/uuid.ts` hoặc `makeDraftId()`; ESLint chặn gọi thẳng), `navigator.clipboard` (dùng `copyText`), `crypto.subtle`, `getUserMedia`, service worker, `Notification`, `navigator.locks`. Không dựa vào tài nguyên ngoài Internet (CDN, font, bản đồ, script bên thứ ba — CSP là `default-src 'self'`); thứ cần Internet phải đi qua port và suy giảm êm khi mất mạng. `apiBaseUrl` luôn cùng nguồn gốc (nginx proxy `/api`), không cứng `localhost`; cookie `COOKIE_SECURE=false` ở LAN. **Chức năng có giao diện mới: kiểm bằng Chrome thật qua ĐỊA CHỈ IP LAN**, không chỉ `localhost` (`scripts/ui-audit/lan-http-check.cjs`, cách dựng ở `.claude/docs/coding-standards.md` mục "Triển khai on-prem LAN").
- **MỌI hình ảnh/tài liệu gắn bệnh nhân phải hiện ở tab "Hình ảnh & Tài liệu" (chủ dự án chốt 13/11/2026, `docs/DECISIONS.md` #299)**: chức năng mới có lưu file gắn bệnh nhân (nút "Đính ảnh" ở màn khám, Nha khoa/Sản khoa, DICOM/PACS, hợp đồng viện phí, phiếu đồng ý, giấy chuyển tuyến…) tự trả lời "file này về tab chưa, bằng cách nào" — hoặc lưu thẳng qua `PatientDocumentService`, hoặc thêm nguồn mới vào `PatientDocumentReferenceSync` (dòng tham chiếu chỉ đọc, không nhân đôi tệp). Chức năng nhận tệp LỚN (> 8 MB) phải có khối riêng ở `deploy/on-prem/nginx.conf` và được kiểm bằng nginx thật, không chỉ qua Vite dev proxy (bài học #299 bổ sung 4: nginx từng chặn tệp 9–15 MB bằng lỗi 413 mà kiểm dev không thấy).
- Mọi phụ thuộc hạ tầng (lưu file, gửi tin nhắn, ký số, cổng BHYT) đi qua port trong `packages/core/ports`, adapter đặt ở `apps/api/src/infrastructure`. Không gọi thẳng SDK bên thứ ba từ service.
- `packages/shared` và `packages/core` không import từ `apps/*` (phụ thuộc một chiều).

### Dữ liệu và bảo mật

- Mã bệnh dùng chuẩn **ICD-10** (danh mục BYT, seed sẵn, read-only runtime). Không tự sinh, tự map, tự đoán mã; không cho nhập mã tự do. **Gợi ý là được, tự gán là không** (chốt 2026-09-29, `docs/DECISIONS.md` #200): chức năng "Gợi ý mã ICD-10" chỉ hiển thị mã CÓ TRONG danh mục BYT, bác sĩ phải bấm chọn từng mã.
- **Không log PII/PHI** (họ tên, CCCD, số thẻ BHYT, chẩn đoán) ra console, file log hay hệ thống giám sát. Chỉ log ID dạng UUID.
- Mã hiển thị (`patient_code`, `encounter_no`) sinh từ sequence DB theo tenant. Không sinh phía client, không dùng `Math.random()` hay timestamp.
- **Chữ ký số chưa triển khai ở v1**: dùng chữ ký logic (`signed_at`, `signed_by`). Cột và port đã để sẵn — không tự ý cài đặt tích hợp CA.

## Additional Documentation

- `.claude/docs/project-structure.md` — dùng khi tạo file/thư mục mới hoặc khi cần biết code nào đặt ở đâu.
- `.claude/docs/architecture.md` — dùng khi cần biết luồng gọi giữa các tầng và ranh giới module.
- `.claude/docs/coding-standards.md` — dùng khi viết code mới: quy ước đặt tên, tái sử dụng, xử lý lỗi, test.
- `.claude/docs/multi-tenancy.md` — dùng khi viết query, guard, hoặc bất kỳ code nào chạm dữ liệu của một tenant.
- `.claude/docs/data-model.md` — dùng khi viết migration, sửa schema, thiết kế bảng mới.
- `.claude/docs/clinical-workflow.md` — dùng khi làm tính năng đặt lịch, tiếp nhận, khám bệnh, kê đơn.
- `.claude/docs/security-audit.md` — dùng khi làm phân quyền, audit log, mã hoá, xử lý dữ liệu định danh.
- `.claude/docs/ui-guidelines.md` — dùng khi thiết kế hoặc viết bất kỳ UI/UX nào ở `apps/web`: token màu, spacing, trạng thái loading/empty/error, chi tiết component, a11y. Đặc tả chi tiết, thắng nếu mâu thuẫn với `docs/design/*.md`.
- `docs/design/UI_GUIDELINE.md`, `docs/design/AI_AVOID_RULES.md` — nguyên tắc chung về phong cách thiết kế (tránh phong cách nào, cảm giác sản phẩm nên giống gì). Đọc cùng lúc với `ui-guidelines.md`.
- `docs/product/prd.md` — dùng để biết yêu cầu sản phẩm, mục tiêu, tiêu chí chấp nhận.
- `docs/product/plan.md` — dùng để biết kế hoạch theo giai đoạn/sprint, thứ tự ưu tiên.
- `docs/product/scope-v1.md` — lịch sử mở rộng phạm vi v1 và quy tắc riêng từng mảng (thu ngân, kho, công nợ NCC, cận lâm sàng, giá, chi nhánh, BHYT, báo cáo, hình ảnh & tài liệu); dùng khi làm đúng mảng đó hoặc phân vân một thứ có thuộc v1 không.
- `docs/ERD.md` — dùng để biết sơ đồ quan hệ dữ liệu, nhóm bảng nền, ràng buộc DB, index, thứ tự tạo bảng theo sprint. **`docs/ERD-2.md`** (phần tiếp) chứa nhóm bảng Thu ngân/Kho Thuốc/Công nợ NCC; **`docs/ERD-3.md`** (phần tiếp nữa, từ 14/11/2026) chứa nhóm bảng Hình ảnh & Tài liệu và mọi nhóm bảng mới sau đó — mở khi làm việc với các bảng đó. Lịch sử phiên bản cũ: `docs/archive/`.
- `docs/CURRENT.md` — dùng để biết trạng thái HIỆN TẠI của dự án trước khi bắt đầu việc mới (bản ngắn; nhật ký cũ ở `docs/archive/CURRENT-*.md`).
- `docs/TASK.md` — dùng để biết việc nào đang làm, việc nào chưa xong, việc mới nhất (phần đã xong cũ ở `docs/archive/TASK-*.md`).
- `docs/CHANGELOG.md` — dùng để tra thay đổi MỚI NHẤT; cập nhật khi hoàn thành một thay đổi đáng kể (phần cũ ở `docs/archive/CHANGELOG-*.md`).
- `docs/DECISIONS.md` — dùng để tra quyết định MỚI NHẤT (từ #301); cập nhật khi có quyết định mới cần lưu vết (quyết định cũ ở `docs/archive/DECISIONS-*.md`, chỉ grep khi cần tra số cụ thể).
- `docs/archive/` — kho lưu trữ phần cũ của các file trên, KHÔNG đọc mặc định (xem "Quy ước tài liệu dài").
- `docs/Hybrid Authorization.md` — định hướng kiến trúc phân quyền cho giai đoạn platform/đa module (v3+): Centralized Identity (SSO) + Module-Specific Authorization. **Chưa triển khai ở v1** — chỉ tham khảo, chủ động gợi ý khi thấy phù hợp (ví dụ khi bàn về mở rộng đa module/tenant liên hệ thống), không tự ý bắt đầu code theo hướng này.
