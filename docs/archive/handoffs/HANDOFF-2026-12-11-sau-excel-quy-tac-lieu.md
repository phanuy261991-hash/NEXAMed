# HANDOFF — chốt phiên 2026-12-11 (Excel quy tắc liều #336 đã xong, commit + push)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo ("làm đi" chỉ cho phép CODE). Chủ dự án có lúc GIAO QUYẾT ("cái nào bạn cho là tốt thì làm") — khi đó chọn phương án tốt hơn, làm luôn, báo lý do.

## 1. Trạng thái
- `master` đã push: `6e1a6604` (Excel quy tắc liều) + `7bf6d730` (nhãn nhật ký) + một commit cuối phiên (quyền `drug.update` + giao diện có điều kiện + tài liệu + handoff này). CI `7bf6d730` xanh (`build` + `pool-stress`). **CI của commit cuối phiên CHƯA xem** — đọc lại (chỉ đọc) bằng token Git Credential Manager như memory `reference_open_pr_via_git_credential` (script Python `git credential fill` → `GET /repos/phanuy261991-hash/NEXAMed/actions/runs?head_sha=<SHA đầy đủ>`; SHA rút gọn không tra được).
- Full API chạy MỘT lượt trước push: 2670 đạt, 1 đỏ (thiếu nhãn nhật ký, đã sửa). Sau đó thêm kiểm `drug.update` chỉ chạy riêng `drug-import-http.spec` (42/42) + web 1074 ca + `tsc`/`lint` toàn cục — KHÔNG chạy lại full API. Nếu CI đỏ ở API thì nghi đầu tiên là `drug-import.service.ts` (`canUpdateDrug`).
- Máy dev: API 3001 và `dev:lan` TẮT; `config.json` đã về Hòa Hưng (`tenantId` `01a2307a-…`). `playwright-core` ở `C:/Users/Administrator/AppData/Local/Temp/pw-ui/node_modules/playwright-core`. Công ty thử `01a23273-51f5-78ff-a4bd-3643591a2b40` (`dev.admin` / `Dev@12345`) đang có hơn 2.100 mặt hàng `KIEM*` (không xoá được; mỗi lần chạy `drug-dose-import-check.cjs` thêm 3 mặt hàng `KIEMEXCEL*`).

## 2. Chủ dự án đã chốt phiên này (đã ghi ở DECISIONS #336)
- Cập nhật thuốc CÓ SẴN qua Excel cần thêm `drug.update` (thuốc mới vẫn `drug.create`); thiếu quyền → dòng lỗi, không ghi gì.
- Nhãn ô số "Đã có sẵn" + cột "Cập nhật" CHỈ hiện khi file có thuốc được cập nhật; không có dữ liệu liều thì hộp nhập y như trước.
- Liều mẫu: lưới ¼ luôn hợp lệ ở mọi bước liều (cố ý lỏng, #335) — đừng siết khi chưa hỏi.

## 3. Việc kế tiếp (chờ chủ dự án chọn)
1. Xem CI commit cuối phiên; nếu xanh thì ghi vào `CURRENT.md` (dòng "CI GitHub xanh đến …").
2. Chưa có việc nào đang dở. Còn lại ở gói Nhi, mỗi cái cần MOCKUP RIÊNG, chờ chủ dự án duyệt rõ ràng ("duyệt"/"làm đi") rồi mới code: N-HT hoàn thiện nhỏ, N4 sổ tiêm chủng + kho vắc-xin, N5 mẫu bệnh án nhi, N6 hồ sơ quản lý dài hạn (`pediatric-pack-plan.md` mục 3b, #332). Hỏi chủ dự án chọn việc kế tiếp; "Cần chủ dự án" và "Ưu tiên thấp" ở `CURRENT.md` vẫn nguyên.
3. Khi ghi DECISIONS/CHANGELOG tiếp theo: `DECISIONS.md` đã ~147 KB (ngưỡng 150 KB), `CHANGELOG.md` ~118 KB (ngưỡng 120 KB) — cắt phần cũ nhất NGUYÊN VĂN sang `docs/archive/` trước, theo quy ước tài liệu dài ở CLAUDE.md.

## 4. Bẫy
- Thêm action ghi nhật ký (`writeAuditLog`) mới thì PHẢI thêm nhãn tiếng Việt ở `packages/shared/src/audit/action-labels.ts` — nếu thiếu, `audit-labels-coverage.spec` đỏ ở full API (đã dính một lần). Thêm cả nhãn quyền (`packages/core/src/rbac/permissions.ts` `description` + `MODULE_LABELS` ở `apps/web/src/features/role/permission-grouping.ts`) khi có quyền mới; phiên này KHÔNG thêm quyền nào (đã đối chiếu 157 quyền/60 nhóm đều có nhãn).
- Dừng `dev:lan` bằng `TaskStop`/`Stop-Process` thì `config.json` KHÔNG tự khôi phục và API có thể còn nghe cổng 3001: `mv apps/web/public/config.json.lan-backup apps/web/public/config.json`, rồi `Stop-Process` theo PID của cổng 3001/5174. Python chạy script tiếng Việt cần `-X utf8`.
- Playwright `innerText` áp `text-transform: uppercase` của đầu cột ("QUY TẮC LIỀU") — regex kiểm chữ đầu cột phải không phân biệt hoa thường. Cột của `ExcelImportDialog.RowTable` có `className` thì MẤT `text-left` mặc định (đầu cột bị căn giữa) — luôn kèm `text-left`.
- Hộp nhập Excel: lỗi xem trước (500) hiện ngay TRONG hộp (không có hộp phụ); chỉ lỗi lúc bấm Nhập (mutation) mới ra hộp lỗi hệ thống. File Excel dựng cho kiểm Chrome nên lấy từ chính file xuất của công ty thử (dùng đúng tên danh mục có sẵn) để không rơi vào bước Ghép tên.
- Vá file có CRLF/dấu `\`: dùng script Node (`$TEMP/*.mjs`, thay chuỗi thuần, `split(from).length === 2` để chắc khớp đúng 1 lần) hoặc `scripts/patch-file.mjs`; không here-doc/`sed` có dấu `\`.
