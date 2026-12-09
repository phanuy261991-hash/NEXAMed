# HANDOFF — chốt phiên 2026-12-09 (gói Nhi N0–N1 xong, kế tiếp N2/N3)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo.

## 1. Trạng thái
Mọi việc đã commit + push (HEAD `master` ≥ `a9d825f3`), CI xanh đến `89daf59b` (commit tài liệu sau đó chưa có kết quả CI, chỉ đổi `.md`), working tree sạch. Không có việc dở. Dev API/web đã tắt, `apps/web/public/config.json` về nguyên trạng (nếu thấy thiếu `apiBaseUrl` do `pnpm dev:lan` bị tắt đột ngột thì trả `"apiBaseUrl": "http://localhost:3001"`).

**Đã dọn tài liệu nạp đầu phiên (09/12)**: `CLAUDE.md` còn ~16 KB, `CURRENT.md` ~7 KB, bàn giao ~3,5 KB; ngưỡng mới ghi ở `CLAUDE.md` mục "Quy ước tài liệu dài" (CURRENT ~15 KB, bàn giao ~6 KB). Memory còn 69 file + chỉ mục gọn (bản sao lưu cũ ở `C:\Users\Administrator\.claude\projects\c--Projects-NEXAMed\memory-backup-2026-12-09\`, xoá được khi thấy ổn). Khi chốt phiên sau: viết bàn giao MỚI (chỉ phần CURRENT không có), chuyển bản cũ sang `docs/archive/handoffs/`, cập nhật `CURRENT.md` tại chỗ.

## 2. Chỉ đạo chủ dự án còn hiệu lực
- Mockup chỉ là bố cục tham chiếu: dùng component thật + phông Be Vietnam Pro; làm đủ MỌI phần tử mockup đã duyệt, muốn bỏ/hoãn phải hỏi bằng câu hỏi lựa chọn; chữ giao diện ngắn, không viết HOA nhấn mạnh.
- N2/N3: mockup riêng → chờ chủ dự án duyệt RÕ RÀNG ("duyệt"/"làm đi") rồi mới code. "Tiếp tục" không phải duyệt.
- Danh mục nhỏ phải quản lý được (có sẵn + thêm): chủ dự án yêu cầu 09/12 với "Cách sinh"; danh mục chỉ có nghĩa với loại Nhi thì chỉ hiện khi công ty có chi nhánh Nhi (`useCompanyHasSpecialty`). Áp tinh thần này cho danh mục mới của N2/N3.
- Phân gói tính tiền làm SAU; loại phòng khám không tính tiền (DECISIONS #330 cuối).
- Báo cô lập tenant/chi nhánh Ở ĐẦU tổng kết; kiểm Chrome thật qua IP LAN cả trạng thái lỗi; trước push chạy `pnpm typecheck` + `pnpm lint` toàn cục, full API ĐÚNG 1 lượt nếu đổi máy chủ.

## 3. Kế tiếp
1. **N2 tăng trưởng WHO**: cần (a) dữ liệu LMS của WHO sinh bằng script (không tự gõ số, bác sĩ nhi đối chiếu vài mốc), (b) `GrowthChart`, (c) mockup riêng. Đọc `docs/product/pediatric-pack-plan.md` mục 4 (7 câu đã chốt) và DECISIONS #329–#331; dữ liệu theo bệnh nhân = chung công ty; capability mới khai báo ở `specialty-capabilities.ts` (web) + `specialty.ts` (shared) + spec chống lệch.
2. **N3 liều theo cân nặng**: quy tắc do phòng khám tự nhập theo từng thuốc, hệ thống chỉ cảnh báo/chặn theo công tắc; thuốc nước tính mL bước 0,1.
3. Việc treo ngoài gói Nhi: xem `docs/CURRENT.md` mục "Đang chờ" (chủ yếu việc của chủ dự án; cài mới qua Docker + nginx chưa thử).

## 4. Mẫu có sẵn để tái dùng cho N2/N3
- Module nhỏ theo bệnh nhân: `apps/api/src/modules/patient/patient-birth-history.*` + `apps/web/src/features/birth-history/` (api, queries, mô hình thuần có spec, Fields, Dialog, Card, khối ở Tiếp nhận).
- Danh mục quản lý được: thêm giá trị enum ở migration RIÊNG (Postgres không cho dùng ngay), seed dòng mặc định ở `seedSystemReferenceDataForTenant`, tiền tố mã ở `code-prefixes.ts`, `AUTO_CODE_CATEGORIES` + pill ở `CatalogAdminPage`.
- Script kiểm: `scripts/ui-audit/birth-history-check.cjs` (thao tác thật), `birth-history-font-check.cjs` (đo phông thật qua CDP), `role-access-sweep.cjs` (UI_AUDIT_ONLY=patients|encounters|reception). Chạy trên công ty thử `01a23273-51f5-78ff-a4bd-3643591a2b40` (`dev.admin` / `Dev@12345`, tài khoản `rl.<vai trò>` / `12345678`); công ty thử còn dữ liệu `KIEMNHI*` (không xoá được, không ảnh hưởng Hòa Hưng).
