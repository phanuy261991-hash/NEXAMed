# HANDOFF — Gói Nhi khoa: N0 + N0b xong (chờ commit/push N0b), kế tiếp N1 — chốt phiên 2026-12-08 (phiên 3)

Hội thoại tiếng Việt; commit + push thẳng `master`, không PR. Bản này thay bản `HANDOFF-GoiNhi-N0-BackendXong-WebConLai-2026-12-08.md` (bản đó đã cũ: N0 web giờ đã xong; chỉ đọc bản MỚI NHẤT).

## 0. Việc đầu tiên khi mở phiên
1. `git status`: còn **N0b CHƯA commit** (mục 2). Lượt chạy full API (`apps/api`, `pnpm exec vitest run`) bắt đầu ~15:57 ở nền nhưng **kết quả chưa biết khi chốt phiên** — nếu phiên mới không thấy báo xanh thì chạy lại ĐÚNG 1 lượt (≈16 phút, đóng dev server + Chrome trước vì RAM), xem `Tests … passed`.
2. Nếu full API xanh: `pnpm typecheck` + `pnpm lint` toàn cục (đã sạch lúc chốt), commit N0b (gợi ý: `feat(nhi): chọn loại phòng khám ở trình cài đặt + tạo công ty SaaS (#330)`), push `master`. Máy khác sau khi kéo về: `pnpm db:deploy` + khởi động lại API.
3. Rồi mới làm N1 (mục 4).

## 1. Chỉ đạo của chủ dự án (BẮT BUỘC theo)
- Mockup N0 + N1 (12 màn) ĐÃ DUYỆT 08/12: https://claude.ai/artifact/NHjDNaFBVQqeatWhcvftDN (nguồn `C:\Projects\NEXAMed-demo-package\mockup-nhi`). Mockup chỉ là bố cục tham chiếu; dùng component thật + Be Vietnam Pro (mockup dùng sai phông). Chữ giao diện ngắn, không viết HOA nhấn mạnh.
- Mockup N0b ĐÃ DUYỆT: https://claude.ai/artifact/2SudMymCSuhV8YjCfESbk9 (nguồn `C:\Projects\NEXAMed-demo-package\mockup-nhi-setup\project`). 4 điều chốt: nhãn "Loại phòng khám" ở trình cài đặt/SaaS (riêng bảng + form Sửa chi nhánh dùng nhãn **"Loại"** — chủ dự án bỏ chữ "phòng khám" ở đó), chọn sẵn Đa khoa, chỉ áp **chi nhánh đầu tiên**, kiểu SaaS của trình cài đặt KHÔNG có ô này.
- **Phân vai gói vs loại (chốt 08/12, DECISIONS #330 cuối)**: GÓI/mô-đun là thứ tính tiền; loại phòng khám chỉ là cấu hình chức năng, KHÔNG tính tiền, KHÔNG quyền dùng riêng cho chuyên khoa. **Phân gói + định nghĩa gói chức năng làm SAU** (chưa dựng lớp quyền dùng mô-đun). Khung tham khảo chủ dự án đưa: `PRICING.md` của trang bán hàng (Core + mô-đun mở rộng + 3 gói Phòng mạch/Phòng khám/Chuỗi; giá chưa chốt). Điều tôi đã nêu cho chủ dự án (chưa quyết): nhóm lớn như Cận lâm sàng, Sổ quỹ/Ví, Công nợ NCC, Lịch làm việc, Báo cáo, Nhiều chi nhánh chưa có công tắc tắt cả nhóm; Kho thuốc nên ở nhóm mở rộng chứ không ở Core (PRICING.md tự mâu thuẫn chỗ này); nếu sau này có chức năng nhi dựa vào mô-đun trả tiền (vd. sổ tiêm chủng cần Kho) thì phải hỏi lại. Đã lưu memory `project_package_vs_clinic_type`.

## 2. ĐÃ LÀM
**Đã commit + push** (đến `5570e90f`): N0 backend + web (cột "Loại" ở bảng chi nhánh, khối 2 thẻ + hộp "Đổi loại" ở form Sửa, `branch.enabled_specialties`, audit `branch.specialty_changed`, đóng dấu `encounter.specialty`), quét quyền 7 vai trò, sửa `role-access-sweep.cjs` (ưu tiên `UI_AUDIT_TENANT`, không báo ĐẠT khi không ai đăng nhập được), tài liệu N0 (ERD-3 3.28, ERD v2.04, data-model, CHANGELOG, DECISIONS #330, CURRENT/TASK).

**N0b — code xong, CHƯA commit** (đã ghi cả CHANGELOG/DECISIONS/CURRENT/TASK/Deploy.md):
- `packages/shared/src/platform.ts`: `createPlatformTenantRequestSchema.specialty` (mặc định `general`). `seed-tenant-roles.ts`: `ensureDefaultBranch`/`seedDefaultRolesForTenant` nhận `specialty`. `platform-tenant.service.ts` truyền `dto.specialty`. `apps/api/scripts/seed-pilot-tenant.ts` đọc `TENANT_SPECIALTY` (lạ → dừng trước khi tạo gì). OpenAPI + `openapi-schema.d.ts` đã sinh lại.
- Trình cài đặt `apps/setup`: `validators.ts` (`validateSpecialty`, `SPECIALTY_LABEL`), `profiles.ts` (trường `specialty`, dòng Xem lại), `install.ts` (truyền `TENANT_SPECIALTY`), `public/app.js` (`specialtyBox`, `data-specialty`).
- Web: `features/branch/SpecialtyPicker.tsx` (MỚI, dùng chung form Sửa chi nhánh + `features/platform/TenantCreatePage.tsx`); `platform.api.ts` cho lỗi đi qua `friendlyApiMessage`.
- Test: `platform-saas-http.spec.ts` 18/18 (thêm ca Nhi khoa, loại lạ, công ty khác không đổi), setup 140/140, web nhóm branch+platform 26/26; Chrome thật qua IP LAN `scripts/ui-audit/setup-specialty-check.cjs` 16/16 (máy chủ cài đặt thật + dịch vụ giả, cần `pnpm --filter @nexamed/setup build` trước) và `scripts/ui-audit/platform-specialty-check.cjs` 15/15 (route giả, không ghi dữ liệu). Hai file script mới + `SpecialtyPicker.tsx` là file **chưa theo dõi** — nhớ `git add`.
- **Chưa kiểm**: đường chạy thật của `TENANT_SPECIALTY` với DB + Docker (chỉ kiểm từ chối giá trị lạ + truyền biến qua test + logic ghi chi nhánh qua test API); chưa cài thử trọn bản qua `nexamed-setup` thật.
- Lỗi tìm ra khi kiểm Chrome (đã ghi CHANGELOG): web import GIÁ TRỊ từ `@nexamed/shared` làm trang trắng (typecheck/lint không bắt — chỉ `import type`); lỗi 5xx ở khu quản trị nền tảng từng lộ thông điệp thô.

## 3. CÒN LÀM nhỏ của N0
- Làm mới phiên (`auth/me`) sau khi đổi loại ở form Sửa chi nhánh — làm cùng N1 khi có chỗ dùng (hook đọc loại chi nhánh đang làm).
- Form **Thêm** chi nhánh (không phải công ty) chưa có khối chọn loại vì API tạo chi nhánh chưa nhận `enabledSpecialties`; thêm khi cần.

## 4. KẾ TIẾP — N1 (mockup đã duyệt; mở lại artifact N0+N1 để đối chiếu TỪNG phần tử)
- Migration: `vital_sign.head_circumference_mm` (INT mm) + bảng 1–1 `patient_birth_history` (8 cột bắt buộc, FORCE RLS, `patient_id` duy nhất khi chưa xoá, theo bệnh nhân = CHUNG cả công ty) — nhãn audit tiếng Việt mọi action/entityType, `@AuditView` cho GET chi tiết, dọn trong `tenant-fixture.ts`, test cô lập tenant B + 2 chi nhánh cùng tenant, `rls-coverage.spec.ts`. Đọc `docs/ERD-3.md` + `.claude/docs/data-model.md` trước.
- Quyền mới "Ghi tiền sử sinh" (mặc định lễ tân + bác sĩ, cấp xem riêng): nhãn `permission-grouping`, ma trận quyền, `db:seed`, `role-access-sweep`, thử vai trò không quyền; lễ tân vẫn bị chặn xem dữ liệu lâm sàng khác.
- Web: ô Vòng đầu (dưới 6 tuổi, chi nhánh Nhi) ở Tiếp nhận N1-1 + hộp sinh hiệu N1-2 (3 cột chỉ ở Nhi; cân nặng lưu `weight_gram`, bước 10 g, kiểm lại ngưỡng sinh hiệu); khung Tiền sử sinh ở hồ sơ N1-3/N1-8/N1-9, màn khám N1-5, hộp N1-4, khối ở Tiếp nhận N1-7 (nháp rồi ghi sau khi tạo hồ sơ); tuổi theo tháng/ngày dưới 36 tháng áp mọi công ty (N1-6, hàm dùng chung ở `packages/shared`, đã có `calculateAgeMonths`); chi nhánh khác Nhi chỉ ĐỌC khi đã có dữ liệu. Khả năng theo loại khai báo ở MỘT bảng (`features/branch/useBranchSpecialty.ts` hoặc tương đương), KHÔNG `if (nhi)` rải rác; đã có `branch-specialty.ts` (`SPECIALTY_CHOICES`, `selectedSpecialty`…).
- Quy tắc chung mọi chức năng mới: 4 câu hỏi chi nhánh, chạy được ở LAN HTTP, tự xử lý lỗi + màn lỗi cụ thể (ui-guidelines 17b), Enter-to-submit, kiểm Chrome thật (cả trạng thái lỗi). Báo cô lập tenant/chi nhánh Ở ĐẦU tổng kết. Trước push: typecheck + lint toàn cục + test liên quan, full API ĐÚNG 1 lượt nếu đổi máy chủ.
- Sau N1: N2 (tăng trưởng WHO) và N3 (liều theo cân nặng) — mỗi cái mockup riêng, chờ duyệt rõ ràng ("duyệt"/"làm đi") rồi mới code.

## 5. Trạng thái máy dev + bẫy
- Đang chạy nền lúc chốt: dev web LAN (`pnpm dev:lan`, cổng 5174, khôi phục `config.json` khi dừng — **`config.json` đang trỏ công ty `01a2307a…` KHÁC công ty thử; script kiểm dùng `UI_AUDIT_TENANT=01a23273-51f5-78ff-a4bd-3643591a2b40` + route giả, đừng sửa `config.json`**), API dev 3001, Postgres 5433, và lượt full API ở nền. Công ty thử: `dev.admin` / `Dev@12345`, tài khoản `rl.<vai trò>` / `12345678` (đã có đủ 7). Đổi `packages/shared` → `pnpm --filter @nexamed/shared build` trước khi chạy test API/khởi động API.
- Playwright: `PLAYWRIGHT_CORE=C:/Users/ADMINI~1/AppData/Local/Temp/claude/s/656038016909/scratchpad/pw/node_modules/playwright-core` (thư mục tạm; mất thì cài lại playwright-core vào thư mục tạm khác); Chrome ở `C:/Program Files/Google/Chrome/Application/chrome.exe`. IP LAN máy dev: `192.168.56.1`.
- **Vá file**: dùng `node scripts/patch-file.mjs <edits.json>` (JSON ghi bằng công cụ Write) hoặc Edit/Write; shell ăn dấu `\` (here-doc `sed`/regex làm hỏng chuỗi có `\n`, `\\`). File repo đa số CRLF.
- Đăng mockup lên artifact: `publish_files` chỉ đọc được file trong thư mục làm việc/scratchpad (không đọc `C:\Projects\NEXAMed-demo-package`) → chép sang scratchpad rồi đăng; artifact Design `0bb72a58-0236-4846-91d4-951251b638c6` (N0b). Hỏi nhiều câu chốt bằng `AskUserQuestion` (tối đa 4 câu/lượt).
- Việc treo ngoài gói Nhi (nguyên từ 04/12): chủ dự án nâng cấp thử `C:\NEXAMed-onprem-test` lên `0.9.9` + gỡ ảnh Docker cũ + nén VHDX; tự xoá `C:\NEXAMed-sbx` và `…\NEXAMed-0.9.9-beta.1`; chưa xem CI GitHub cho các commit từ `29fa6fe3`; chưa thử CÀI MỚI từ ZIP `0.9.9`; chưa thêm số liên hệ hỗ trợ vào `HUONG-DAN-CAI-DAT.txt`; `CURRENT.md` ~12 KB (còn trong ngưỡng).
- ZIP giao khách bằng `tar.exe -a -c -f`; push `master` và tag riêng (DECISIONS #301).

## 6. Quy ước giữ nguyên
Hội thoại tiếng Việt toàn bộ. Dữ liệu mẫu phải sạch (không tạo `KIEM*` ở công ty Hòa Hưng). Không lưu ảnh chụp kiểm tra vào repo (để scratchpad). Làm đủ MỌI phần tử của mockup đã duyệt, báo mọi chỗ lệch bằng câu hỏi lựa chọn, không tự cắt. Đầu phiên chỉ đọc: file bàn giao mới nhất + `docs/CURRENT.md`; các tài liệu khác grep đúng mục.
