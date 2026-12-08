# HANDOFF — Gói Nhi khoa: mockup N0 + N1 viết xong, CHƯA đăng lên Artifact — chốt phiên 2026-12-08

Hội thoại tiếng Việt; commit + push thẳng `master`, không PR. Bản bàn giao này là bản duy nhất (bản 04/12 đã gộp vào đây và gỡ). Phiên này CHỈ đọc tài liệu + dựng mockup, **không đổi dòng mã nào trong repo**.

## 1. Đã làm trong phiên
- Đọc đủ tài liệu bắt buộc: `CLAUDE.md`, `prd.md`, `plan.md`, `ERD-3.md`, `CURRENT.md`, `TASK.md` (đầu file + việc chưa xong), `CHANGELOG.md` (đầu file), `DECISIONS.md` #329, `pediatric-pack-plan.md`, `docs/design/*`, `multi-tenancy.md`, `clinical-workflow.md`, `data-model.md` (dòng 1–150), `ui-guidelines.md` (dòng 1–499, đủ).
- Đọc component thật để vẽ mockup: `BranchPane.tsx`, `BranchFormModal.tsx`, `VitalSignsDialog.tsx`, khối "Sinh hiệu" của `ReceptionIntakeForm.tsx`, `PatientDetailPage.tsx` (tab Thông tin), `PersonalHistoryCard.tsx`/`HistoryBoxCard`, `registry.ts` chuyên khoa.
- **Viết xong 9 màn mockup + `canvas.json`** (nguồn `.dc.html` ở `C:\Projects\NEXAMed-demo-package\mockup-nhi\`, bản gốc ở thư mục scratchpad của phiên, có thể mất):
  - N0-1 `Main` Chi nhánh có cột "Loại phòng khám" · N0-2 `BranchEdit` hộp Sửa chi nhánh có khối "Loại phòng khám" (2 thẻ chọn 1) · N0-3 `SpecialtyConfirm` hộp xác nhận đổi loại hai chiều (Đa khoa→Nhi, Nhi→Đa khoa).
  - N1-1 `IntakeVitals` Tiếp nhận: ô Vòng đầu cùng hàng với BMI · N1-2 `VitalDialog` hộp sinh hiệu 3 cột · N1-3 `PatientProfile` tuổi theo tháng + khung "Tiền sử sinh" · N1-4 `BirthHistoryDialog` · N1-5 `ConsultHeader` màn khám (pill tuổi, pill "Lượt khám: Nhi khoa", khung Tiền sử sinh) · N1-6 `AgeRules` bảng cách hiển thị tuổi.
  - Mỗi màn có sticky ghi rõ "theo chi nhánh / theo lượt khám / theo bệnh nhân (chung công ty)" trong `canvas.json`.
- Artifact đã tạo nhưng **RỖNG**: https://claude.ai/artifact/NHjDNaFBVQqeatWhcvftDN (slug `ac65d3b9-f27f-4da1-acda-e0fa3a01a799`, version lúc tạo `1796708277-e4fa`, riêng tư). Lần `publish_files` đầu bị từ chối: "only files this session is allowed to read can be attached" — lúc đó tôi dùng đường dẫn rút gọn 8.3 (`C:\Users\ADMINI~1\...`). Chưa thử lại bằng đường dẫn đầy đủ.

## 2. Việc kế tiếp (đúng thứ tự)
1. **Đăng mockup**: `publish_files` với slug + base_version (đọc lại bằng `get_artifact`, version có thể đã đổi), `mode: "patch"`, mỗi tệp `as: "project/<tên>"` + `path` = đường dẫn ĐẦY ĐỦ (`C:\Projects\NEXAMed-demo-package\mockup-nhi\<tên>` hoặc `C:\Users\Administrator\AppData\Local\Temp\claude\s\682697120119\scratchpad\nhi\project\`), `canvas.json` gửi cùng lúc. Nếu vẫn bị từ chối: nhờ chủ dự án `/add-dir` thư mục đó. Sau khi đăng: làm bước "kiểm tra lần cuối" (đọc lại bố cục, không chụp màn hình), sửa lỗi cắt chữ nếu có.
2. **Hỏi chủ dự án đủ mọi câu chốt** (`AskUserQuestion`, tối đa 4 câu/lượt, chia 2 lượt; không tự bỏ câu):
   - (a) Chọn "Loại phòng khám" ở đâu: hộp Sửa chi nhánh + cột ở bảng (đề xuất, như mockup) hay thêm lối tắt ở nơi khác?
   - (b) Ô "Vòng đầu" hiện cho mọi bệnh nhân ở chi nhánh Nhi hay chỉ bệnh nhân dưới 6 tuổi (biểu đồ WHO chỉ tới 5 tuổi — đề xuất dưới 6 tuổi)?
   - (c) Định dạng tuổi dưới 36 tháng: như N1-6 (ngày / tháng + ngày / chỉ tháng) hay chỉ "N tháng" cho mọi bé dưới 36 tháng?
   - (d) Khung "Tiền sử sinh": chỉ hiện ở chi nhánh Nhi (đề xuất) hay hiện cho mọi chi nhánh khi bệnh nhân đã có dữ liệu (chỉ đọc ở chi nhánh không phải Nhi)?
   - (e) Trường của Tiền sử sinh: thêm Vòng đầu lúc sinh? Ghi chú tự do đã có; còn trường nào thiếu (tiền sử thai kỳ của mẹ…)?
   - (f) Cân nặng ở chi nhánh Nhi nhập 2 số lẻ (8,45 kg, bước 10 g) — xác nhận; hộp sinh hiệu 3 cột riêng cho Nhi — xác nhận.
3. Chờ "duyệt"/"ok làm đi" RÕ RÀNG (không phải "tiếp tục") rồi mới code. Bám mockup ≥ 95%; liệt kê mọi chỗ lệch; đối chiếu từng phần tử mockup (không tự cắt tab/phần tử); KHÔNG chép các sticky chú thích vào sản phẩm.
4. Code theo giai đoạn N0 → N1 → N2 (tăng trưởng WHO, `GrowthChart` dùng chung) → N3 (liều theo cân nặng). Mỗi bảng mới: 8 cột bắt buộc, RLS + FORCE, dọn trong `tenant-fixture.ts`, nhãn audit tiếng Việt (`audit-labels-coverage.spec.ts`), `@AuditView` cho GET chi tiết lâm sàng, test cô lập 2 chi nhánh cùng tenant, quyền mới cần nhãn + `db:seed` + ma trận quyền; bảng mới ghi vào `docs/ERD-3.md`. Báo cô lập tenant/chi nhánh ở ĐẦU tổng kết.
5. Quyết định thiết kế đã chốt (DECISIONS #329) dùng làm nền: loại phòng khám theo từng chi nhánh (`branch.enabled_specialties`, mặc định `general`, bản đầu chỉ chọn MỘT loại), đổi được lúc nào cũng được nhưng chỉ áp cho lượt khám mới (`encounter.specialty` đóng dấu lúc tiếp nhận), có hộp xác nhận + nhật ký kiểm toán, không `if (nhi)` trong lõi (registry `packages/core/src/specialty/registry.ts`), vòng đầu = cột `vital_sign.head_circumference_mm`, tiền sử sinh = bảng 1–1 `patient_birth_history` (chung công ty), WHO LMS do tôi tải + sinh file bằng script, quy tắc liều nhi do phòng khám tự nhập, mL bước 0,1.

## 3. Điểm cần nhớ khi làm giao diện (từ ui-guidelines + memory)
- Thẻ chọn 1-trong-nhiều: mặc định chưa chọn → `border-slate-300`, hover `border-blue-400 bg-brand-teal-tint`, đã chọn `border-brand-teal bg-brand-teal text-white`. Hộp xác nhận dùng `ConfirmDialog` (tiêu đề là hành động, ≤ ~40 ký tự hậu quả). Form Thêm/Sửa bọc `<form>`, Enter-to-submit; độ đậm tối đa semibold; ô nhập nét 400; chữ giao diện ngắn, không viết HOA nhấn; không mã `font-mono`; `crypto.randomUUID` bị cấm (dùng `generateUuid()`); lỗi dẫn về màn thông báo cụ thể (ui-guidelines 17b).
- Công ty 1 chi nhánh: không cột/ô/bộ chọn chi nhánh nào (`showBranchInfo`). Kiểm Chrome thật qua IP LAN HTTP và nhiều cỡ màn hình.

## 4. Việc còn treo ngoài gói Nhi (nguyên từ bản 04/12)
- Chủ dự án nâng cấp thử `C:\NEXAMed-onprem-test` (đang `0.9.8-beta.2`) lên `0.9.9`; sau đó gỡ ảnh `*:0.9.8-beta.2` + `*:0.9.8` (~7,8 GB) rồi nén VHDX.
- Xoá `C:\NEXAMed-sbx` (~1,1 GB) và `C:\Projects\NEXAMed-demo-package\NEXAMed-0.9.9-beta.1` (~1,1 GB): lệnh xoá bị chặn, chủ dự án tự xoá.
- CHƯA xem CI GitHub cho `29fa6fe3`/`7c8ac4d9`/`3b42c296`; chưa thử CÀI MỚI từ ZIP `0.9.9`; chưa thêm số liên hệ hỗ trợ vào `HUONG-DAN-CAI-DAT.txt`.
- Việc chờ cũ: Let's Encrypt thật, NAS thật, chữ ký điện tử bệnh án (TT 13/2025, mốc 31/12/2026), `1.0.0` sau pilot, Hình thức điều trị khi có file Bộ Y tế — xem `docs/CURRENT.md` mục "Đang chờ".

## 5. Trạng thái máy dev
- Dev server API 3001/web 5173 ĐANG TẮT; container `nexamed-postgres-1` (cổng 5433) chạy, CSDL dev Hòa Hưng nguyên vẹn. Ổ C: trống ~105 GB; RAM chỉ ~1 GB trống khi rảnh (không chạy full API cùng dev server + Chrome).
- Git: `master` = `origin/master` (`3b42c296`) lúc đầu phiên; phiên này chỉ thêm file bàn giao này + cập nhật `CURRENT.md`/`TASK.md` + gỡ bản bàn giao 04/12 (CHƯA commit). Tag `v0.9.9` đã lên GitHub.
- Docker còn ảnh `nexamed-*:0.9.9`, `0.9.8`, `0.9.8-beta.2` (+ ảnh `sgy-*` của dự án khác, KHÔNG đụng) và môi trường `nexamed-onprem-test-*` của chủ dự án (đã dừng).

## 6. Bẫy đã gặp (quy trình phát hành/đóng gói — giữ từ bản 04/12)
- ZIP giao khách tạo bằng `tar.exe -a -c -f` (dấu `/`); `ZipFile.CreateFromDirectory` của PowerShell 5.1 ghi `\` làm hỏng Linux/NAS. Kiểm 0 entry còn `\`, tính lại SHA-256.
- Bản beta rồi bản chính: `apps/api/release-notes/<số>-beta.N.json` chỉ ở máy dev (KHÔNG commit, XOÁ trước `release.mjs`); dựng bản dev `build-and-export.ps1 -Version X-beta.1 -AllowUnreleased -PackageDir <thư mục mới>` bằng `powershell -File` chạy nền; bản chính: commit `release-notes/<số>.json` → `pnpm --filter @nexamed/core --filter @nexamed/shared build` → `node scripts/release.mjs <số>` → push → dựng từ tag (cây git phải sạch). DECISIONS #301.
- `git push origin master --tags` một lệnh có thể bị GitHub từ chối tạm thời; push riêng `master` rồi push tag.
- Cài thử gói vào sandbox: copy gói vào thư mục riêng, chạy `nexamed-setup.ps1 -Port 8099 -NoBrowser`, gọi `POST /api/review` rồi `POST /api/install` (`{profile:'lan', lanAddress, webPort:8097, clinicName, adminFullName, adminUsername, backupDir, backupHourVn, backupRetentionDays}`), đọc mật khẩu tạm ở `GET /api/result`; gỡ bằng `docker rm -f nexamed-setup` + `docker compose -p <tên> ... down -v`.
- Công cụ chặn `sleep N` + lệnh nối: chờ tác vụ nền bằng vòng `for` kiểm `tasklist //FI "PID eq <pid>"` chạy `run_in_background`.
- Bẫy mới của phiên này: `publish_files` từ chối đường dẫn rút gọn 8.3 (`ADMINI~1`) — dùng đường dẫn đầy đủ; thư mục scratchpad có thể mất nên nguồn mockup đã copy ra `C:\Projects\NEXAMed-demo-package\mockup-nhi\`.

## 7. Quy ước giữ nguyên
Hội thoại tiếng Việt toàn bộ. Dữ liệu mẫu phải sạch (không tạo `KIEM*` ở công ty Hòa Hưng). Không lưu ảnh chụp kiểm tra vào repo. Mọi chức năng mới trả lời 4 câu hỏi chi nhánh, chạy được ở LAN HTTP, có màn lỗi cụ thể, kiểm bảng phân quyền. Trước push: typecheck + lint toàn cục + test liên quan (full API đúng 1 lượt khi đổi máy chủ).
