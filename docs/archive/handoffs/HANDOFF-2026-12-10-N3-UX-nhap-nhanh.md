# HANDOFF — chốt phiên 2026-12-10 (N3 đã commit; đang dở: UX kê đơn "dải nhập nhanh" + bước liều 0,1 mL, CHƯA commit)

Chỉ giữ những gì `docs/CURRENT.md` KHÔNG có. Hội thoại tiếng Việt; commit + push thẳng `master`, không PR, chỉ commit khi chủ dự án bảo. "Làm đi" của chủ dự án chỉ cho phép CODE, chưa phải cho phép commit.

## 0. CẬP NHẬT CUỐI PHIÊN (10/12/2026) — các mục 1–6 ở mục 3 ĐÃ XONG
Đã làm: sửa `timesFromGapHours` (so `24 / gap > 4`), cập nhật spec shared/web theo lưới 1/20 + thêm test (`isDoseOnDrugGrid`, 67,5 mL, `parseDoseInput` bước 0,1), test API `prescription-dose-control-http.spec` 19 ca, `pnpm typecheck` + `pnpm lint` sạch, `scripts/ui-audit/quick-band-check.cjs` đạt toàn bộ (Chrome LAN), tài liệu #335 (DECISIONS, CHANGELOG, ERD-2/3, ERD v2.07, TASK, CURRENT). Sửa thêm 1 lỗi thật: thuốc đầu tiên của đơn mất con trỏ (khoá dòng đổi khi đơn mới có id) — xem #335.
**Còn lại**: mục 7 (full API đúng một lượt, tắt API dev + Chrome trước, chạy nền; `pnpm db:check-schema`), rồi commit + push `master` KHI chủ dự án bảo; 5 chỗ lệch mockup (mục 4) chủ dự án ĐÃ đồng ý giữ cả 5 (không cần báo lại); mục 8 chờ. Bẫy mới: dừng `dev:lan` bằng Stop-Process thì `config.json` KHÔNG tự khôi phục — chuyển `config.json.lan-backup` về `config.json` bằng tay.

## 1. Trạng thái
- HEAD `master` = `05acd400` (N3 kiểm soát liều, đã push). Mọi thứ dưới đây là thay đổi CHƯA commit, chưa chạy full API.
- Chủ dự án đã **chốt**: phương án **B** (không hộp thoại, không trộn A) + ô "Cách nhau N tiếng" + màn "Cách nhau 4 tiếng" + **làm luôn bước 0,1 mL**. Mockup: https://claude.ai/artifact/18gBDhqtPLbYJ69PicM4v9 (A giữ để so sánh, không chọn).
- Máy dev: API 3001 và `dev:lan` đã TẮT. DB dev (cổng 5433) ĐÃ áp migration mới `20261210110000_dose_grid_twentieth`.

## 2. Đã làm (chưa commit)
- **Lưới liều 1/20** (bội chung của ¼ và 0,1). Đổi tên: `doseToQuarters→doseToUnits`, `doseQuarterSchema→doseAmountSchema`, `computePrescriptionExactQuarters→…ExactUnits`, `quartersPerBaseUnit→unitsPerBaseUnit` (+ bản `…Preview` ở web, `formatQuarterTotalVi→formatUnitTotalVi`, `lineExactQuarters→lineExactUnits`); hằng `DOSE_GRID = 20` (shared), `DOSE_GRID_PREVIEW` (web). Mới: `isDoseOnDrugGrid(dose, step)` và `areItemDosesOnDrugGrid(item, step)` — quy tắc LỎNG: ¼ luôn hợp lệ, thuốc bước 0,1 nhận thêm bội của 0,1 (không chặn đơn cũ ¼).
- **DB**: migration `20261210110000_dose_grid_twentieth` nới CHECK `prescription_item` / `prescription_template_item` (`*_dose_grid_check` thay `*_dose_quarter_check`, và `*_dose_mode_check`) / `drug_dose_preset_dose_check` sang `* 20`.
- **API**: `DrugDoseConfig.doseStep` (prescription.repository), kiểm lưới trong `toCreateItemData` (encounter.service), `prescription-template.service`, và liều mẫu trong `drug.service` (`assertPresetsOnDoseGrid`) → 400 tiếng Việt.
- **Web**: `prescription-dose-preview.ts` (lưới 1/20, `parseDoseInput(text, step)`, `isDoseOnDrugGridPreview`); `dose-quick-fill.ts` + spec (rải liều: 1 lần=Sáng, 2=Sáng+Tối, 3=Sáng+Trưa+Tối, 4=đủ; `inferQuickFill`, `timesFromGapHours`, `withGapSentence`, `describeSlots`); `DoseQuickBand.tsx` (dải nhập nhanh: Mỗi lần × Số lần hoặc Cách nhau × Số ngày, hàng ¼ ½ 1 2 Xoá chỉ thuốc viên/gói, khung vàng + nút "Chuyển sang Khi cần"); `DoseLineEditor` (gắn dải, bỏ hàng dãy liều gợi ý + chip cũ, `config.doseStep`); `dose-controls.tsx` (`SuffixField`/`INPUT_BOX` chuyển vào đây, bỏ `DosePatternPills`/`DOSE_PATTERNS`, `DoseInput` có `step`); `PrescriptionPanel` (`quickDays`, con trỏ nhảy vào "Mỗi lần" sau khi thêm thuốc, `LineInput` có `id`); `PrescriptionTemplatePane` (`quickDays`); form Thuốc mở bước `0,1 (thuốc nước mL)`, `drug-dose-config` kiểm liều mẫu theo bước.
- Đã đạt: `tsc` của web và API sau các sửa này (chưa chạy lint).

## 3. Việc kế tiếp (theo thứ tự)
1. **Sửa lỗi đã biết**: `timesFromGapHours(5)` đang ra `uneven`; phải là `tooMany` (mockup: dưới 6 tiếng = cần hơn 4 lần). Đổi điều kiện thành `24 / gap > MAX_TIMES_PER_DAY`, `maxPerDay = floor(24/gap)`.
2. **Cập nhật spec cũ theo lưới mới** (đang đỏ): `packages/shared/src/prescription.spec.ts` (`ExactUnits` 14→70; `doseAmountSchema` 0,3 nay hợp lệ → đổi ca sai thành 0,33), `prescription-dose-mode.spec.ts` (`unitsPerBaseUnit` 4→20, 240→1200, 10→50; `singleDose 0.3`→0,33), `apps/web/.../prescription-dose-preview.spec.ts` (4→20, 240→1200). Thêm test: `isDoseOnDrugGrid`/`areItemDosesOnDrugGrid`, tổng 4,5×3×5 = 67,5 mL → 2 chai, `parseDoseInput('4,1', 0.1)` đúng và `('4,1')` sai.
3. **Test API HTTP** (mẫu `prescription-dose-control-http.spec.ts`): thuốc bước 0,1 nhận 4,5 và 4,1; thuốc bước ¼ từ chối 4,1 (400); đơn mẫu; liều mẫu; CHECK DB; cô lập 2 công ty. Chạy `pnpm --filter @nexamed/shared build` và `core` trước.
4. **Web**: test spec cho `DoseQuickBand` nếu tách được phần thuần; `pnpm typecheck` + `pnpm lint` toàn cục; vitest web đủ.
5. **Chrome LAN** (bắt buộc, CLAUDE.md): viết `scripts/ui-audit/quick-band-check.cjs` — thêm thuốc viên → con trỏ vào "Mỗi lần"; gõ ½/1/2, 3 lần → Sáng+Trưa+Tối; Cách nhau 12 → 2 lần + câu dặn "Uống cách nhau 12 tiếng"; Cách nhau 4 → khung vàng → "Chuyển sang Khi cần" điền Khi cần (tối đa 6 lần, cách 4 tiếng); thuốc mL bước 0,1 gõ 4,5/4,1; Enter đi Mỗi lần→Số lần→Số ngày→Hướng dẫn dùng→ô tìm thuốc; kiểm 1280/24"/27", kích cỡ độ đậm chữ (mục 16), lỗi mạng khi lưu. Đối chiếu từng phần tử mockup.
6. **Tài liệu**: `docs/DECISIONS.md` #335 (phương án B + lưới 1/20 + quy tắc lỏng; sửa dòng "Bước 0,1 mL CHƯA mở" của #334 thành đã mở), `CHANGELOG`, `ERD-3.md` (tên CHECK mới), `TASK`, `CURRENT` (xoá mục UX/0,1 đang chờ).
7. **Trước commit**: full API đúng MỘT lượt (~1100 s, tắt API dev + Chrome trước, chạy nền), `pnpm typecheck`, `pnpm lint`, `pnpm db:check-schema`. Hai file hay timeout khi chạy full (chạy riêng thì đạt): `encounter-http.spec.ts`, `lab-partner-dispatch-http.spec.ts`.
8. Còn chờ: Excel nhập/xuất quy tắc liều; nhãn bước liều ở chi tiết thuốc hiển thị ¼/½/0,1.

## 4. Chỗ lệch mockup cần báo chủ dự án khi xong
- Ô "Số ngày" ở dải là bản thứ hai ghi cùng số ngày với ô ở hàng bốn buổi (mockup vẽ cả hai).
- Hàng ¼ ½ 1 2 Xoá luôn hiện trong dải (cũ chỉ hiện khi đứng ở ô buổi) và chỉ cho thuốc viên/gói.
- Có thêm khung vàng biến thể "không chia đều 24 tiếng" (7, 9, 10… tiếng) ngoài ca "quá dày" của mockup.
- Gõ ở "Cách nhau" tự ghi/đổi câu "Uống cách nhau N tiếng" ở ĐẦU Hướng dẫn dùng (bỏ chữ "Uống" thừa của phần còn lại).
- Khi bốn buổi bị sửa tay lệch mẫu thì "Mỗi lần/Số lần" trên dải trống.

## 5. Bẫy
- Tệp web/shared CRLF: vá bằng `node scripts/patch-file.mjs <edits.json>` (JSON ghi bằng Write/heredoc `'EOF'`); `sed` đơn giản không dấu `\` thì được (đã dùng đổi tên).
- Quy tắc lỏng cố ý: thuốc bước ½ hay ¼ vẫn nhận liều ¼ (đơn cũ nạp lại để sửa không bị 400); bước chỉ quyết nút/gợi ý. Đừng "siết" mà không hỏi.
- Thuốc nước tính mL không có ký hiệu ½ ¼ (gõ 2,5); `formatDoseAmount` rơi về số thập phân nếu liều không nằm trên lưới ¼.
- `prisma generate` lỗi EPERM khi API dev chạy; mục đơn đổi id sau mỗi lần lưu nháp (khớp theo `drugId`); hộp vẽ bằng portal nhớ `stopPropagation` submit.
- Chủ dự án: "duyệt lần luôn" từng bị hiểu nhầm là duyệt — nếu một câu có thể là duyệt hoặc chưa, HỎI LẠI. Còn hiệu lực: bám mockup, đủ phần tử, chữ ngắn không HOA, bản in đơn thuốc giữ nguyên, phân gói tính tiền làm SAU.
