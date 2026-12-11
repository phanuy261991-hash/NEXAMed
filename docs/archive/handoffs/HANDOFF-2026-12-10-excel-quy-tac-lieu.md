# HANDOFF — chốt phiên 2026-12-10 (đang dở: Excel nhập/xuất quy tắc liều; code CHƯA commit)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo ("làm đi" chỉ cho phép CODE).

## 1. Trạng thái
- HEAD `master` = `fea5e62d` (UX kê đơn #335, đã push). CI của commit này lúc cuối phiên còn `in_progress` (run 48517148458) — CHƯA xem kết quả; đọc lại (chỉ đọc) bằng token Git Credential Manager như memory `reference_open_pr_via_git_credential`.
- Chủ dự án đã chốt (qua câu hỏi, 10/12/2026) cho Excel quy tắc liều: (1) sheet mới "Quy tắc liều" + 3 cột mới cuối sheet "Thuốc & Vật tư" (Hàm lượng tính liều mg · Hàm lượng trong mỗi · Bước liều); (2) thuốc ĐÃ CÓ (trùng mã): CẬP NHẬT phần kiểm soát liều — ô trống giữ nguyên, có dòng ở sheet Quy tắc liều thì THAY CẢ BỘ, không có dòng nào thì giữ quy tắc cũ; (3) xuất Excel kèm đủ (nhập lại được); (4) giao diện CHỈ thêm dòng/cột ở hộp nhập hiện có, KHÔNG menu/màn mới, KHÔNG cần mockup riêng. Cũng chốt: 5 chỗ lệch mockup của #335 giữ nguyên.
- Máy dev: API 3001 và `dev:lan` TẮT; `config.json` đã về nguyên. `playwright-core` đã cài ở `C:/Users/Administrator/AppData/Local/Temp/pw-ui/node_modules/playwright-core`.

## 2. Đã làm (chưa commit, `tsc` API sạch, `drug-import-http.spec` 35/35)
- `packages/core/src/drug-import/parse-cells.ts` + spec: `parseImportDoseStep` (¼ ½ 0,1), `parseImportDoseRuleKind`, `parseImportDoseAgeUnit` + bảng nhãn `IMPORT_DOSE_*_LABELS`.
- `packages/shared/src/drug-import.ts`: `doseRuleCount` ở dòng hợp lệ, `doseUpdateRows` (preview), `doseUpdatedCount` (commit).
- `apps/api/src/modules/drug/`: `drug-import.columns.ts` (3 cột mới + `DOSE_RULE_COLUMNS` + ví dụ + `SHEET_DOSE_RULES`), `drug-import.workbook.ts` (mẫu, hướng dẫn, xuất, ô chọn sẵn), `drug.repository.ts` (`listDoseControlBasics`), `drug.service.ts` (`applyDoseControlInTx`, export `assertDoseRulesValid`), `drug-import.service.ts` (đọc sheet, thuốc mới nhận hàm lượng/bước/quy tắc, thuốc có sẵn → `doseUpdate`, liều mẫu kiểm theo Bước liều của thuốc, xuất đủ, commit cập nhật), `drug-import-http.spec.ts` (sửa số sheet 7, 13 dòng ví dụ, helper `xlsx(..., doseRules)`).

## 3. Việc kế tiếp (theo thứ tự)
1. **Test API MỚI** trong `drug-import-http.spec.ts` (mẫu: khối `#306 GĐ7 — sheet "Liều mẫu"`): thuốc mới có hàm lượng + bước 0,1 + 2 quy tắc (commit, đọc lại qua `GET /drugs`); thuốc có sẵn: ô trống giữ nguyên, có dòng quy tắc thì thay cả bộ, không dòng thì giữ; xuất rồi nhập lại (round-trip) + nhập sang công ty B; lỗi: chồng khoảng tuổi (nêu hai nhóm), thiếu hàm lượng, đơn vị tuổi lạ, thiếu số tuổi, kiểu liều lạ, vật tư có dòng quy tắc, >12 quy tắc, mã có sẵn nhưng không có ở sheet 1, liều mẫu 4,1 khi Bước liều 0,1 hợp lệ / ¼ thì lỗi; cô lập tenant (thuốc công ty A không bị công ty B cập nhật); quyền (bác sĩ 403 đã có sẵn ở nơi khác).
2. **Web**: `apps/web/src/features/drug/DrugImportDialog.tsx` — `fileHint` đổi thành 5 sheet (+ Quy tắc liều); bảng xem trước thêm cột "Quy tắc liều" (`doseRuleCount`) và dòng/khối "Cập nhật quy tắc liều của N thuốc có sẵn" (`doseUpdateRows`); kết quả commit nhắc `doseUpdatedCount`. Đọc `ui-guidelines.md` (mục 2, 4, 16, 17b) trước; dùng component dùng chung của hộp nhập (xem file, ~54 dòng). `pnpm --filter @nexamed/web exec vitest run` (một số spec dựng `DrugImportPreviewResponse` có thể thiếu trường mới).
3. **Kiểm Chrome LAN** (bắt buộc): tải file mẫu → thấy 5 sheet; nhập thuốc mới có quy tắc; nhập lại file có thuốc sẵn → hộp xem trước hiện "cập nhật quy tắc liều"; lỗi file → bảng lỗi nêu sheet/cột/dòng; 1280/24"/27", độ đậm chữ ≤ 600. Viết `scripts/ui-audit/drug-dose-import-check.cjs` (mẫu `quick-band-check.cjs`; tiền tố dữ liệu thử `KIEMEXCEL`, công ty thử, KHÔNG chạy trên Hòa Hưng).
4. **Tài liệu**: `docs/DECISIONS.md` #336 (4 điểm chốt ở mục 1 + quy tắc "ô trống giữ nguyên/thay cả bộ" + ví dụ chỉ minh hoạ không phải khuyến cáo + 4 câu hỏi chi nhánh: danh mục thuốc = CHUNG), `CHANGELOG`, `TASK`, `CURRENT` (xoá "Excel quy tắc liều làm sau"), `scripts/ui-audit/README.md` nếu thêm script. KHÔNG đổi DB/ERD.
5. **Trước commit**: `pnpm typecheck`, `pnpm lint`, `pnpm db:check-schema`, full API đúng MỘT lượt (~20 phút, tắt API dev + Chrome trước, chạy nền), web vitest đủ. Chỉ commit/push khi chủ dự án bảo.

## 4. Bẫy
- Nhãn cột Excel KHÔNG được chứa `*` hay `(` (bộ đọc cắt từ ký tự đó); công thức ô chọn sẵn tách bằng dấu phẩy nên không đưa "0,1" vào danh sách (đã bỏ ô chọn của Bước liều).
- `addListValidation` tạo ~2.000 dòng nên `sheet.rowCount` của sheet có ô chọn là 2001 — test đếm theo mã thuốc ở cột đầu, không theo `rowCount`.
- Xuất rồi nhập lại file xuất sẽ coi MỌI thuốc có quy tắc là "cập nhật" (thay cả bộ bằng đúng bộ đang có) — chấp nhận được, chỉ ghi nhật ký `drug.dose_control_imported`; nếu chủ dự án thấy ồn thì so sánh bộ cũ trước khi ghi.
- Dừng `dev:lan` bằng `Stop-Process` thì `config.json` KHÔNG tự khôi phục: chuyển `apps/web/public/config.json.lan-backup` về `config.json` bằng tay. Python chạy script tiếng Việt cần `-X utf8`.
- Vá file có CRLF: dùng script Node đọc → đổi `\r\n` thành `\n` → thay chuỗi thuần → trả CRLF (mẫu ở `$TEMP/*.mjs` phiên này, hoặc `scripts/patch-file.mjs`); không here-doc/`sed` có dấu `\`.
- Full API từng đỏ 1 ca vì lưới liều 1/20 làm lọt liều mẫu 0,3 ở Excel — đã sửa (#335); nay liều mẫu kiểm theo Bước liều của thuốc.
