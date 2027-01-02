# 🌟 CLINIC SYSTEM - ADVANCED UI/UX & ENGINEERING GUIDELINES (PROMAX)

## 0. CHỈ THỊ CỐT LÕI DÀNH CHO AI (CORE AI DIRECTIVES)
- **Vai trò của bạn (AI):** Bạn là một Senior Frontend Engineer và UX/UI Expert chuyên xây dựng phần mềm y tế cấp doanh nghiệp.
- **Tính tuân thủ:** Đây là bộ luật TỐI CAO. Mọi đoạn code giao diện bạn sinh ra PHẢI ánh xạ trực tiếp đến các quy tắc trong tài liệu này. 
- **Không tự biên tự diễn:** KHÔNG sáng tạo class CSS ngoài hệ thống, KHÔNG thêm animation rườm rà, KHÔNG sử dụng màu sắc ngoài bảng màu chuẩn.
- **Tiêu chuẩn Code:** Phải áp dụng thiết kế Nguyên tử (Atomic Design), phân tách rõ ràng UI logic và Business logic.

---

## 1. TRIẾT LÝ UX Y TẾ (HEALTHCARE UX PHILOSOPHY)
- **Tối ưu hóa mật độ dữ liệu (Data Density):** Bác sĩ cần xem nhiều thông tin cùng lúc trên một màn hình mà không bị rối. Sử dụng padding nhỏ gọn (compact spacing) cho các bảng biểu và hồ sơ bệnh án.
- **Giảm tải nhận thức (Low Cognitive Load):** Nguyên tắc F-Pattern. Các nút hành động chính (Lưu toa thuốc, Duyệt khám) luôn cố định ở góc trên bên phải hoặc dưới cùng form.
- **Keyboard-First (Ưu tiên bàn phím):** Lễ tân và bác sĩ gõ rất nhanh. Tất cả Form và Table phải hỗ trợ điều hướng bằng phím Tab, Enter và mũi tên.

---

## 2. HỆ THỐNG BIẾN THIẾT KẾ NÂNG CAO (ADVANCED DESIGN TOKENS)

### 2.1. Bảng màu theo ngữ cảnh (Semantic Colors)
*Chỉ sử dụng các biến CSS/Tailwind này, tuyệt đối không dùng mã HEX cứng trong code component.*
- **Brand (Thương hiệu):** `bg-blue-600` (Hover: `bg-blue-700`, Active: `bg-blue-800`) — dùng cho điều hướng/hành động chính (nút Lưu, sidebar active, link).
- **Brand phụ — Lựa chọn (Selection accent, chốt 2026-08-14):** `bg-brand-teal` (`#099078`, Active/pressed: `bg-brand-teal-active`) — token định nghĩa ở `apps/web/src/app/index.css` (`@theme`), KHÔNG viết hex trực tiếp trong component. Dùng cho trạng thái ĐÃ CHỌN của thành phần lựa chọn 1-trong-nhiều dạng thẻ/chip (ví dụ "Nguồn đặt lịch", chọn Bác sĩ ở `AppointmentQuickCreatePanel.tsx`) — tách khỏi `blue-600` để tránh lạm dụng một màu xanh cho mọi trạng thái "đang chọn" trên cùng một form. **Không dùng cho điều hướng/nút hành động chính** — phạm vi đó vẫn là `blue-600`.
  - **Hover (chưa chọn) kết hợp cả 2 màu thương hiệu**: viền `hover:border-blue-400` (màu chủ đạo, báo hiệu "bấm được") + nền `hover:bg-brand-teal-tint` (báo trước sắc thái sẽ có khi chọn) — không dùng thuần viền/nền teal cho hover (dễ lẫn với trạng thái đã chọn). Mẫu chuẩn cho thẻ/chip lựa chọn: unselected mặc định `border-slate-300`, hover `border-blue-400 bg-brand-teal-tint`, selected `border-brand-teal bg-brand-teal text-white`.
- **Surface (Bề mặt lớp):** 
  - Nền app: `bg-slate-50`
  - Nền Card/Section: `bg-white`
  - Nền Header/Sidebar: `bg-slate-900 text-white`
- **Tín hiệu Y tế (Medical Signals):**
  - **Triage - Bình thường/Thành công:** `bg-emerald-500`
  - **Triage - Lưu ý/Đang chờ:** `bg-amber-500`
  - **Triage - Khẩn cấp/Lỗi:** `bg-rose-600`
  - **Trạng thái vô hiệu/Đã khám xong:** `bg-slate-300 text-slate-500`

### 2.1a. Badge trạng thái (Status Badge) — nền ĐẶC, không dùng kiểu nhạt (chốt 2026-09-03)
- **Mọi badge/pill thể hiện TRẠNG THÁI CỦA MỘT THỰC THỂ** (Đang hoạt động/Ngưng dùng, Có/Không, trạng thái lượt khám/lịch hẹn/phiếu thu...) dùng nền ĐẶC + chữ trắng đậm — đúng token "Tín hiệu Y tế" ở mục 2.1 (`bg-emerald-500`/`bg-amber-500`/`bg-rose-600` + `text-white`; vô hiệu `bg-slate-300 text-slate-600`, không trắng vì nền quá nhạt). **Cấm** kiểu nhạt `bg-*-50/text-*-700` hoặc `bg-*-100/text-*-700` cho badge trạng thái — nhìn nhợt nhạt, khó đọc (phản hồi trực tiếp chủ dự án, xem `docs/DECISIONS.md` #105).
- Dùng `shared/ui/StatusBadge.tsx` (`tone: success|warning|danger|neutral|info|accent|dark|teal|toxic`; `toxic` chỉ dùng cho nhãn thuốc độc) cho badge 2 trạng thái đơn giản (isActive, invoice status...). `info` (`bg-blue-600`) dùng cho cờ cấu hình có/không không thuộc 4 tín hiệu y tế gốc; `accent` (`bg-violet-500`) dành riêng cho trạng thái đặc thù cần tách màu (ví dụ phiếu thu "Đã hoàn tiền"); `dark` (`bg-slate-600` chữ trắng, chốt 17/12/2026) cho nhãn phân loại trung tính còn hiệu lực (ví dụ "Tiêm lẻ") — `neutral` nhạt chỉ dành cho vô hiệu; `teal` (`bg-teal-700` chữ trắng, chốt 17/12/2026) cho nhãn "Trong gói" của gói tiêm, không dùng thay `success`.
- Badge có nhiều biến thể/dùng logic riêng (ví dụ `ENCOUNTER_STATUS_META`/`APPOINTMENT_STATUS_META`) thì đổi trực tiếp giá trị màu trong file nguồn thay vì bọc `StatusBadge` — miễn đúng token đặc ở trên.
- **Ngoại lệ CHỦ ĐÍCH, không đổi** (khác bản chất "badge trạng thái nhỏ"): (1) nền TOÀN Ô của thẻ lịch hẹn trên lưới (`AppointmentGridView.tsx`, dùng `APPOINTMENT_STATUS_META.bg`/`.text` NHẠT — chữ tối `text-slate-900` đè lên phải đọc được; badge nhỏ ở nơi khác dùng `.badgeBg`/`.badgeText` ĐẶC riêng); (2) cảnh báo mềm ICD-10 (giới tính/hạn chế sử dụng, `docs/DECISIONS.md` #056 — cố ý nhạt, không phải lỗi cảnh báo nghiêm trọng); (3) banner/alert cảnh báo dạng khung viền (`ErrorBanner.tsx`, cảnh báo dị ứng, xác nhận lỗi form — pattern khác, đã có quyết định riêng); (4) chip/tag PHÂN LOẠI không phải trạng thái (loại tiếp nhận, "N mức giá", "hàng chờ chung"/"của tôi", PRIMARY/SECONDARY chẩn đoán — đây là nhãn phân loại, không phải on/off).

### 2.2. Elevation & Z-Index (Hệ thống phân tầng)
- `shadow-sm`: Dành cho Card thông thường.
- `shadow-md`: Dành cho Card đang được hover hoặc Form nổi.
- `shadow-lg`: Dành cho Dropdown, Popover (Z-index: 40).
- `shadow-xl`: Dành cho Modal, Dialog, Toast Notifications (Z-index: 50).
- **KHÔNG thêm `shadow-*` cho thành phần đã phân biệt rõ bằng màu nền đặc** (chốt 2026-08-14) — chủ dự án phản hồi thẻ/chip đã tô nền đặc (ví dụ trạng thái "đã chọn" ở mục 4.1c) mà còn thêm bóng đổ nhìn "rất AI tạo", không nét/không ổn. Quy tắc: đổ bóng chỉ dùng để phân TẦNG không gian (panel nổi trên nền, dropdown nổi trên trang, modal nổi trên overlay) — không dùng như hiệu ứng trang trí thêm cho chi tiết đã tự nổi bật bằng màu sắc/viền. Trước khi thêm `shadow-*` vào một trạng thái mới (hover/active/selected), tự hỏi: phần tử này có thực sự "nổi lên" khỏi một lớp khác không, hay chỉ đang đổi màu tại chỗ — nếu là vế sau thì không thêm bóng.

---

## 3. QUẢN LÝ TRẠNG THÁI GIAO DIỆN (UI STATES MANAGEMENT)
Claude PHẢI luôn code đủ 4 trạng thái này cho mọi màn hình/component có fetch dữ liệu:
1. **Loading State:** Sử dụng Hiệu ứng khung xương (Skeleton Loading) đồng bộ với hình dáng của dữ liệu thực tế (thay vì dùng cục Spinner xoay tròn nhàm chán).
2. **Empty State:** Khi không có dữ liệu (vd: Không có bệnh nhân nào chờ), phải có icon minh họa nhạt màu, một dòng text giải thích rõ ràng và một nút CTA "Thêm mới".
3. **Error State:** Khi API lỗi, hiển thị thông báo inline tại chỗ bị lỗi, kèm nút "Thử lại" (Retry).
4. **Ideal State:** Trạng thái khi dữ liệu hiển thị hoàn hảo.

---

## 4. CHI TIẾT THÀNH PHẦN (ATOMIC COMPONENTS)

### 4.1. Bố cục Form & Nhập liệu (Form Layouts & Inputs)
- **Bố cục lưới ngang (Horizontal Grid Layout):** TUYỆT ĐỐI KHÔNG xếp tất cả input thành một cột dọc đơn điệu. Mặc định trên Desktop/Tablet phải dàn đều form sang hai bên bằng CSS Grid (sử dụng class `grid grid-cols-1 md:grid-cols-2` hoặc `md:grid-cols-3` kèm khoảng cách `gap-6`). **Rà soát 2026-09-05**: các modal Thêm/Sửa nhỏ ở Quản trị (`ReferenceCatalogPane`/`RoomPane`/`DepartmentPane`/`DrugCatalogPane`/`AllergenPane`) từng xếp dọc từng ô — đã sửa lại đúng lưới `sm:grid-cols-2`, nới rộng `max-w-sm` lên `max-w-md`/`max-w-lg`/`max-w-xl` tuỳ số trường để lưới có đủ chỗ. Modal Thêm mới phát sinh sau này bắt buộc dùng lưới ngang ngay từ đầu, không đợi phản hồi mới sửa.
- **Cân bằng & Đồng điệu thị giác (Visual Balance):** 
  - Các ô nhập liệu phải lấp đầy không gian của cột, đảm bảo mép trái và mép phải của các dòng luôn thẳng hàng với nhau.
  - Không để tình trạng ô quá ngắn, ô quá dài lộn xộn. Form phải là một khối hình chữ nhật vuông vức, gọn gàng.
- **Trường dữ liệu mở rộng (Full-width Span):** Đối với các trường nhập liệu văn bản dài như "Ghi chú", "Lý do khám", "Tiền sử bệnh" (thường dùng `<textarea>`), BẮT BUỘC phải kéo giãn bằng toàn bộ chiều rộng của form (sử dụng class `col-span-full` hoặc `md:col-span-2`). Đảm bảo khung nhập ghi chú ở dòng dưới có chiều dài bằng đúng tổng 2 (hoặc 3) khung nhập liệu ở dòng trên cộng lại.
- **Validation (Ràng buộc):** Mọi trường bắt buộc (Required) phải có dấu `*` màu đỏ (`text-rose-500`).
- **Focus Ring:** Khi input đang focus, BẮT BUỘC có viền sáng nổi bật (VD: `focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500`).
- **Phản hồi tức thì:** Nút "Lưu/Xác nhận" phải chuyển sang trạng thái disabled và có icon loading nhỏ bên trong khi đang submit (gửi dữ liệu).

### 4.1c. Giá trị đã nhập BẮT BUỘC nổi bật (chốt 2026-08-14)

Chủ dự án phản hồi giá trị trong ô nhập quá mảnh/nhạt, khó chú ý — đối chiếu ảnh tham khảo đã gửi (nhãn nhỏ nhạt phía trên, giá trị đậm rõ phía dưới, khung viền rõ ràng).

- Mọi ô nhập giá trị dữ liệu (input/textarea/Combobox) trong form nghiệp vụ: `text-[15px] font-normal text-slate-900` (**đổi 22/10/2026, `docs/DECISIONS.md` #246**: trước đây `font-semibold`; 600 trên Windows làm dấu tiếng Việt dính, "vỡ nét" khi gõ — 400 mảnh và sắc hơn rõ rệt; phân cấp nhãn đậm / giá trị mảnh vẫn giữ vì nhãn là semibold). Luật `@media screen` ở `app/index.css` ép `font-weight: 400` cho mọi `input`/`textarea` (trừ checkbox/radio/range/nút) nên ô viết sau này lỡ để `font-semibold` vẫn ra nét 400 — nhưng vẫn viết `font-normal` cho đúng, không dựa vào luật. Ô tự vẽ bằng `<button>`/`<div>` giả làm ô (Combobox nút, SearchableCombobox, ô chỉ-đọc) PHẢI tự để `font-normal`.
- Ô readonly/disabled (mã tự sinh, năm sinh tính sẵn...): vẫn giữ nền `bg-slate-50` để phân biệt không sửa được, nhưng chữ đổi từ `text-slate-500` (nhạt) sang `text-slate-800` (đậm, vẫn đọc rõ) — **không dùng `text-slate-500` cho giá trị nữa**, chỉ dùng màu nhạt cho nhãn.
- **Nhãn (`label`) — chốt lại 2026-08-20, ĐẢO NGƯỢC quy tắc "nhạt hơn để tương phản" ở trên**: chủ dự án phản hồi nhãn `text-xs font-medium text-slate-500` quá nhỏ/nhạt, khó đọc — bắt buộc `text-sm font-semibold text-slate-800` cho **MỌI** nhãn trường, kể cả biến thể "dense" (nhiều ô ngắn trong cùng khung, ví dụ `Textarea dense` ở màn hình khám) — thử nghiệm giữ dense nhỏ hơn 1 bậc (`text-xs`) bị chủ dự án phản hồi "vẫn nhỏ hơn trang khác", nên **dense KHÔNG còn giảm cỡ chữ nhãn nữa, chỉ giảm cỡ/khoảng đệm của chính ô nhập** (input/textarea) để giữ mật độ. Không còn dùng màu nhạt `slate-500`/`slate-600`/`slate-700` cho bất kỳ nhãn trường nào. Nhãn mang ý nghĩa cảnh báo riêng (ví dụ "Tiền sử dị ứng" màu `rose-600`) giữ nguyên màu semantic, chỉ đồng bộ **cỡ chữ** (`text-sm`) và **độ đậm** (`font-semibold`) theo quy tắc này, không đổi màu. **Đây là quy tắc bắt buộc cho MỌI nhãn trường trong form nghiệp vụ hiện có lẫn form mới phát sinh sau này** — không quay lại màu/cỡ nhạt/nhỏ nêu ở lịch sử "chốt 2026-08-14" phía trên.
- **Tiêu đề phụ chia nhóm trong 1 khung** (ví dụ "TIỀN SỬ"/"THĂM KHÁM" ở màn hình khám, khác nhãn trường ở trên — đây là tiêu đề một CỤM nhiều trường, không phải nhãn của riêng 1 ô nhập): cùng đợt chốt 2026-08-20, đổi từ `text-slate-400`/`text-slate-500` (quá nhạt, chủ dự án khoanh đỏ yêu cầu sửa) sang `text-slate-700` — giữ nguyên `text-[11px]`/`text-xs font-bold uppercase tracking-wide`, chỉ đổi màu.
- Áp dụng đồng nhất cho MỌI nơi hiển thị dữ liệu dạng ô nhập — cả form Thêm mới lẫn form Chi tiết/Sửa (cùng component `disabled` prop), không phân biệt.
- **Ngoại lệ có chủ đích — KHÔNG áp dụng** cho ô tìm kiếm (search box, ví dụ `PatientPicker`/danh sách bệnh nhân/`GeoPane`) — giữ nguyên `text-sm text-slate-900` thường, vì đây là ô gõ-để-lọc chứ không phải giá trị dữ liệu đã lưu.
- `shared/ui/Combobox.tsx` áp dụng cùng token vì đây là component dùng chung cho MỌI dropdown (mục 4.1b) — sửa 1 chỗ, tự động đồng bộ toàn app.
- **Ngoại lệ có chủ đích (chốt 29/10/2026, `docs/DECISIONS.md` #268)**: ô "Loại giá dịch vụ" ở Tiếp nhận ĐƯỢC chọn sẵn mức mặc định — vì mức mặc định do PHÒNG KHÁM tự đánh dấu (không phải hệ thống tự gán), chỉ chọn sẵn khi dịch vụ có đơn giá cho đúng mức đó (không thì để trống), và bắt buộc kèm dòng nhắc "Loại giá … là mặc định của phòng khám — đổi được" để lễ tân không tưởng là lỗi. Không mở rộng ngoại lệ này cho ô chọn khác.
- **Chip/thẻ chọn 1-trong-nhiều KHÔNG được có giá trị mặc định tô sẵn màu "đã chọn"** khi người dùng chưa bấm gì (bug thật gặp ở "Nguồn đặt lịch" — state mặc định `'phone'` khiến ô đầu tiên tô màu ngay lúc mở form, chủ dự án phản hồi tưởng lỗi). State ban đầu phải là `null`/rỗng, chỉ tô màu sau khi người dùng bấm chọn thật; nếu trường bắt buộc thì chặn submit + dấu `*` đỏ, không tự gán giá trị mặc định.

### 4.1b. Combobox — chuẩn bắt buộc cho MỌI dropdown chọn 1 giá trị (chốt 2026-08-12, `docs/DECISIONS.md`)

**BẮT BUỘC dùng `Combobox`** (`apps/web/src/shared/ui/Combobox.tsx`) cho mọi trường chọn 1 giá trị từ danh sách — **cấm dùng thẻ `<select>` HTML thuần** trong code mới, kể cả danh sách ngắn 3-4 mục (đồng nhất thị giác toàn app quan trọng hơn việc "danh sách ngắn không cần tìm kiếm"). Lý do chốt thành chuẩn: mũi tên mặc định của trình duyệt xấu, không đồng nhất giữa các trình duyệt/hệ điều hành, và `<select>` tự chọn hướng xổ lên/xuống theo khoảng trống còn lại trên màn hình — không kiểm soát được.

Đặc tả `Combobox`:
- Mũi tên riêng (`CaretDown` Phosphor, không phải mũi tên mặc định trình duyệt) — đổi màu xanh (`text-blue-600`) và xoay 180° khi đang mở.
- Panel danh sách LUÔN mở CỐ ĐỊNH bên dưới ô nhập (`top-full`), không bao giờ xổ lên trên.
- Cao tối đa đúng **5 dòng** (~188px) rồi cuộn (`overflow-y-auto`) — không giới hạn số lượng option trong DOM, chỉ giới hạn phần hiển thị.
- Gõ trực tiếp vào ô để lọc danh sách (không phân biệt hoa/thường, khớp theo tên hiển thị hoặc mã).
- Điều hướng bàn phím đầy đủ: `↓`/`↑` di chuyển, `Enter` chọn, `Escape`/`Tab` đóng; click ra ngoài tự đóng.
- Props: `id`, `value` (string), `options: {value, label}[]`, `onChange(value)`, `disabled?`, `required?`, `placeholder?`. Giá trị không phải string (ví dụ số) tự chuyển đổi ở nơi gọi (`String(n)` lúc hiển thị, `Number(v)` lúc `onChange`).

Ví dụ đã áp dụng: Dân tộc/Quốc tịch/Giới tính (`PatientFormFields.tsx`), chọn bác sĩ + thời lượng khi đặt/sửa lịch hẹn (`AppointmentQuickCreatePanel.tsx`, `AppointmentDetailPanel.tsx`). Component mới phát sinh nhu cầu chọn 1 giá trị từ danh sách thì dùng lại `Combobox`, không viết `<select>` mới hay dựng component chọn khác.

### 4.1d. TimeInput — chuẩn bắt buộc cho MỌI ô nhập giờ (chốt 2026-08-14)

**BẮT BUỘC dùng `TimeInput`** (`apps/web/src/shared/ui/TimeInput.tsx`) cho mọi ô nhập giờ dạng `HH:mm` — **cấm dùng `<input type="time">`** trong code mới. Lý do chốt thành chuẩn: `<input type="time">` hiển thị theo locale hệ điều hành của từng máy trạm, có thể ra định dạng 12h kèm AM/PM ngoài ý muốn — không có cách ép 24h bằng CSS/JS thuần, trong khi PRD yêu cầu giờ hẹn/giờ làm việc luôn hiển thị 24h.

Đặc tả `TimeInput`: ô nhập text có mặt nạ, gõ tuần tự 4 chữ số tự chèn dấu `:` sau 2 số đầu (ví dụ `0930` → `09:30`); rời khỏi ô (blur) mới chuẩn hoá/giới hạn giờ 0-23, phút 0-59, gõ dở hoặc sai định dạng thì quay về giá trị hợp lệ gần nhất đã có. Props: `id`, `value`/`onChange` (chuỗi `"HH:mm"`, giữ nguyên định dạng cũ của `<input type="time">` nên thay tại chỗ không cần đổi state/logic nơi gọi), `required?`, `disabled?`, `className?`.

Ví dụ đã áp dụng: Giờ hẹn (`AppointmentQuickCreatePanel.tsx`), giờ dời lịch (`AppointmentDetailPanel.tsx`), giờ tiếp nhận (`ReceptionIntakeForm.tsx`), giờ mở/đóng cửa theo ngày (`ClinicHoursPane.tsx`).

### 4.1e. MoneyInput — chuẩn bắt buộc cho MỌI ô nhập số tiền (chốt 2026-08-26)

**BẮT BUỘC dùng `MoneyInput`** (`apps/web/src/shared/ui/MoneyInput.tsx`) cho mọi ô nhập số tiền (đồng) — tự nhảy **dấu chấm** phân cách hàng nghìn ngay lúc gõ (ví dụ gõ `1000000` → hiện `1.000.000`), khớp chuẩn `vi-VN` đã dùng để HIỂN THỊ (`formatVnd()`, `shared/format/currency.ts`) — **thống nhất dấu chấm, không phải dấu phẩy**, áp dụng cho mọi ô nhập tiền phát sinh sau này, không riêng một màn hình cụ thể.

Đặc tả `MoneyInput`: `<input type="text" inputMode="numeric">` (không dùng `type="number"` — không hiển thị được dấu phân cách), tự giữ chuỗi hiển thị + vị trí con trỏ nội bộ. Props: `id`, `value`/`onChange` — **là SỐ THẬT** (`number | undefined`), không phải chuỗi đã định dạng — nơi gọi không cần quan tâm định dạng hiển thị, `required?`, `disabled?`, `placeholder?`, `className?`.

Ví dụ đã áp dụng: "Đơn giá" trong khối "Đơn giá dịch vụ" (`ExamTypeFormModal.tsx`, docs/DECISIONS.md #079).

### 4.1f. SearchableCombobox — dropdown có ô tìm kiếm riêng cho danh mục DÀI (chốt 2026-08-26)

Dùng `SearchableCombobox` (`apps/web/src/shared/ui/SearchableCombobox.tsx`) thay cho `Combobox` (mục 4.1b) khi danh mục có thể lên tới hàng trăm mục (ví dụ "Đơn vị tính") — khác `Combobox` gốc ở chỗ ô ĐÓNG chỉ là NÚT hiện nhãn đã chọn (không gõ trực tiếp vào ô được), mở ra mới có ô tìm kiếm RIÊNG nằm trong panel (placeholder mặc định "Nhập từ khoá tìm kiếm..."). Lý do tách khỏi `Combobox`: với danh sách rất dài, gõ tìm ngay trong ô đóng (như `Combobox` gốc) dễ mất dấu giá trị đã chọn trước đó. Vẫn cùng ngôn ngữ thị giác (viền, mũi tên xoay, panel `top-full`) để đồng nhất toàn app — `Combobox` (danh mục ngắn/trung bình, gõ trực tiếp) vẫn là lựa chọn MẶC ĐỊNH, chỉ đổi sang `SearchableCombobox` khi danh mục thật sự dài.

Props: `id`, `value`/`onChange` (chuỗi `value` của `ComboboxOption`), `options: ComboboxOption[]`, `disabled?`, `placeholder?`, `searchPlaceholder?`.

Ví dụ đã áp dụng: "Đơn vị tính" trong khối "Đơn giá dịch vụ" (`ExamTypeFormModal.tsx`, docs/DECISIONS.md #079).

### 4.1g. `ModalHeader` — tiêu đề modal Thêm/Sửa DÙNG CHUNG (chốt 2026-09-05)

**Cấm viết header modal tay riêng từng nơi** (`<h2>` + dòng chữ phụ nhạt) — dùng `shared/ui/ModalHeader.tsx` cho MỌI modal Thêm/Sửa: badge icon vuông bo góc `bg-blue-600 text-white` (icon Phosphor `weight="fill"`, 20px) đứng cạnh tiêu đề `text-[17px] font-bold`, phụ đề (ví dụ "Danh mục: Dân tộc") hiện dạng pill xám `bg-slate-100 rounded-full` thay vì dòng chữ nhạt cũ, có viền dưới `border-slate-100` ngăn với phần thân form. Props: `icon` (component Phosphor), `title`, `subtitle?`, `description?` (một câu mô tả xám dưới tiêu đề, dùng khi hộp cần nói rõ việc sắp làm, ví dụ hộp chọn phòng), `right?` (nội dung phụ bên phải, ví dụ badge "Mã: CA00001" chỉ đọc — đặt trước nút đóng), `onClose?` (hiện nút X góc phải).

Chọn icon theo đúng bản chất thực thể của modal (không dùng chung 1 icon cho mọi nơi) — ví dụ: danh mục dùng chung `ListBullets`, Phòng khám `ChairIcon`, Tầng/Khoa-Phòng `Buildings`, Thuốc `Pill`, Dị nguyên `Warning`, Ca làm việc `Clock`, Dịch vụ khám `Stethoscope`, Tài khoản `UserCircle`.

Modal có bố cục đặc thù (ví dụ `UserAccountFormDialog.tsx` có thanh Tab ngay dưới tiêu đề, không dùng được viền-dưới mặc định của `ModalHeader`) được phép tự dựng lại ĐÚNG ngôn ngữ thị giác này (badge icon đặc + tiêu đề đậm) thay vì gọi thẳng component, miễn giữ nhất quán — không quay lại kiểu `<h2>` phẳng cũ.

### 4.1h. Card chỉ-xem (Read-only Info Card) — tiêu đề có icon nhỏ, nhãn nhạt/giá trị đậm (chốt 2026-09-08)

Áp dụng cho khung THUẦN HIỂN THỊ (không có input/validate, ví dụ `PatientAdministrativeInfoCard.tsx`/`PatientVitalHistoryTable.tsx`/`PatientHistorySummaryCard.tsx` ở trang "Hồ sơ bệnh nhân") — **khác** modal Thêm/Sửa (dùng `ModalHeader`, mục 4.1g) và **khác** nhãn trường trong FORM nghiệp vụ có nhập liệu (mục 4.1c, nhãn đậm `text-sm font-semibold text-slate-800` để tương phản với khung input). Đọc đúng mục cần trước khi áp dụng — 2 quy tắc nhãn/giá trị này CHỦ ĐÍCH khác nhau, không phải lỗi/mâu thuẫn.

- **Tiêu đề khung**: `rounded-lg border border-slate-200 bg-white shadow-sm` bọc ngoài; header `flex items-center justify-between border-b border-slate-100 px-5 py-3`. Tiêu đề LUÔN có 1 icon Phosphor nhỏ đứng trước chữ, cùng dòng (`flex items-center gap-1.5`): `size={16} weight="fill"` màu `text-blue-600`, KHÔNG bọc trong ô vuông nền màu (khác `ModalHeader` — icon ở đây chỉ là điểm nhấn nhỏ ngang tầm chữ, không phải badge). Chữ tiêu đề `text-sm font-bold text-slate-800`. Chọn icon đúng bản chất nội dung khung (ví dụ `IdentificationCard` cho thông tin hành chính, `Heartbeat` cho sinh hiệu, `ClipboardText` cho tiền sử) — không dùng chung 1 icon cho mọi khung, cùng tinh thần mục 4.1g.
- **Nút hành động phụ** (ví dụ bút sửa mở dialog riêng) đặt cuối header, đối diện tiêu đề qua `justify-between`: icon trơn `text-slate-400 hover:text-slate-600`, không nền/viền.
- **Cặp nhãn/giá trị field**: nhãn `text-sm font-medium text-slate-500` (nhạt, không cạnh tranh thị giác với giá trị); giá trị `text-base font-semibold text-slate-900` (to hơn 1 bậc, đậm vừa — **không dùng `font-bold`/`font-extrabold`**, chủ dự án phản hồi trực tiếp "nét quá đậm" khi thử `font-bold` cho giá trị và `font-extrabold` cho số liệu KPI, đã giảm lại 1 bậc). Đây là điểm khác biệt CHỦ Ý với mục 4.1c (nhãn form nhập liệu đậm hơn giá trị) — ở đây là dữ liệu đã có sẵn cần đọc nhanh, giá trị mới là trọng tâm, không phải nhãn.
- **Số liệu KPI/thống kê lớn trong card** (ví dụ dải "Sinh hiệu gần nhất"/"Tổng lượt khám"): nhãn nhỏ viết hoa `text-[11px] font-bold uppercase` màu nhạt (`text-slate-500`/màu semantic nếu card có nền màu, ví dụ `text-amber-800` trên nền `bg-amber-50`); giá trị lớn `font-bold` (không `font-extrabold`) `tabular-nums`.
- **Nhiều tiêu chí cùng cấp thì tách card riêng**, không lồng nhiều số liệu rời trong 1 card qua các ô con — mỗi card viền/bo góc/đổ bóng độc lập (`rounded-[10px] border border-slate-200 shadow-sm`), xếp cạnh nhau bằng `flex gap-3` (đã thử lồng "Cân nặng"/"Chiều cao" thành 2 ô nhỏ bên trong card BMI, chủ dự án phản hồi yêu cầu tách hẳn 3 card).

### 4.2. Bảng dữ liệu y tế (Medical Data Tables)
- **Cột:** Phải có tính năng cố định (sticky) cột "Tên bệnh nhân" ở bên trái và cột "Hành động" ở bên phải.
- **Hàng (Row):** Có thể click vào bất cứ đâu trên hàng để xem chi tiết (không chỉ click vào nút xem).
- **Phân trang (Pagination):** Hiển thị rõ "Đang xem 1-20 trên tổng số 150 bệnh nhân".
- **Hành động hàng loạt (Bulk Actions):** Khi chọn (checkbox) nhiều bệnh nhân, phải hiện thanh công cụ nổi (Floating toolbar) để thao tác.

### 4.3. Phản hồi người dùng (Feedback & Toast)
- Thành công: Toast trượt từ góc phải dưới màn hình, màu xanh lá, tự động tắt sau 3 giây.
- Lỗi nghiêm trọng (Xóa nhầm bệnh án): Modal Confirm bắt buộc người dùng gõ lại chữ "XAC NHAN" để xóa. Không dùng Toast cho lỗi nghiêm trọng.
- **Lỗi thông thường** (validate, thiếu trường bắt buộc...): hiển thị **inline tại chỗ phát sinh**, không dùng Toast (khác "Thành công" ở trên) — nhưng phải **nổi bật rõ ràng**: khung nền/viền màu đỏ (`border-rose-300 bg-rose-50`) + icon cảnh báo + chữ đậm màu đỏ (`font-semibold text-rose-700`), không phải chỉ 1 dòng chữ đỏ nhỏ dễ bị bỏ qua (chốt 2026-08-21, phản hồi thật khi dùng thử màn khám).

### 4.4. Bấm Enter để xác nhận (bắt buộc cho mọi form Thêm/Sửa)

**Chốt 2026-08-21** — phản hồi thật: form "Thêm mới"/"Sửa" ở các trang danh mục trước đó chỉ bấm được bằng chuột (nút "Lưu" là `type="button"` + `onClick`, không nằm trong `<form>`), bấm Enter trong ô nhập không có tác dụng gì — trải nghiệm kém. Từ nay **bắt buộc** cho mọi form Thêm/Sửa (modal hay trang):

- Bọc toàn bộ nội dung form (các ô nhập + nút hành động) trong `<form onSubmit={handleSubmit}>` — không dùng `<div>` + `onClick` trên nút "Lưu"/"Tạo". Nút hành động chính đổi `type="submit"` (bỏ `onClick` gọi submit thủ công); nút "Huỷ"/"Đóng" giữ `type="button"`.
- `handleSubmit(e)` gọi `e.preventDefault()` trước, kiểm điều kiện hợp lệ (đúng logic đang gán cho `disabled` của nút) rồi mới gọi hàm submit thật — **không** dựa vào mỗi `disabled` (an toàn hơn, rõ ràng hơn khi đọc code).
- Nút submit vẫn giữ `disabled={isInvalid}` như cũ — trình duyệt tự chặn Enter submit khi nút submit đang disabled, không cần code thêm.
- Đây là cách chuẩn HTML (submit-on-Enter tự nhiên của trình duyệt cho `<input>` một dòng trong `<form>`), **không** tự viết `onKeyDown` bắt phím Enter thủ công trên từng ô — trừ trường hợp bên dưới.
- **Ngoại lệ cần xử lý tay**: nếu form chứa 1 ô tìm kiếm/lọc lồng bên trong (ví dụ `PatientPicker`, `Icd10DiagnosisPicker`) mà Enter ở đó KHÔNG có nghĩa là submit cả form (chỉ để lọc danh sách, chọn kết quả là bấm chuột) — phải tự `onKeyDown` chặn Enter nổi bọt lên `<form>` cha (`e.preventDefault()`, không làm gì thêm) ở đúng ô đó. `Combobox`/`MultiSelectCombobox` (`shared/ui/`) đã tự làm việc này, dùng lại được ngay không cần sửa gì thêm.
- **Không áp dụng** cho popup xác nhận hành động **nguy hiểm/không thể hoàn tác** (xoá, ẩn vai trò...) — giữ nguyên bắt buộc bấm chuột, đúng tinh thần mục 4.3 "không tự thực thi ngay" cho hành động nguy hiểm. Enter-to-submit chỉ áp dụng cho form **nhập liệu Thêm/Sửa**, không áp dụng cho modal Confirm.
- Popup thông báo THÀNH CÔNG có đúng 1 nút hành động (ví dụ "Tiếp nhận mới", "Về Hàng đợi khám") — cũng nên cho Enter bấm được nút đó, vì đây không phải form nhập liệu (không có `<form>` để submit tự nhiên) nên dùng `useEffect` nghe `keydown` ở `window` khi popup đang mở, gọi đúng hành động của nút đó (xem `EncounterConsultationPage.tsx` popup "Hoàn tất khám thành công" làm ví dụ).

Đã áp dụng: `ReferenceCatalogPane.tsx`, `RoomPane.tsx` (Tầng + Phòng), `DepartmentPane.tsx` (Loại Khoa/Phòng + Khoa/Phòng), `ExamStationDialog.tsx`, `UserAccountFormDialog.tsx`, `RolePermissionPane.tsx` (`RoleNameDialog`), `VitalSignsDialog.tsx`. **Chưa áp dụng** (form lớn, nhiều ô tìm kiếm/picker lồng nhau, cần audit riêng trước khi bọc `<form>` để tránh Enter submit nhầm giữa chừng): `ReceptionIntakeForm.tsx`, `AppointmentQuickCreatePanel.tsx`, `AppointmentDetailPanel.tsx`, `UserAccountPane.tsx` — áp dụng dần khi có dịp sửa các màn này, không phải làm gấp.

---

### 4.5. Nút bấm — BẮT BUỘC dùng component `Button` dùng chung (chốt 2026-08-28)

**Cấm viết tay `<button className="...">` với màu/viền tự chọn** ở bất kỳ đâu trong `apps/web`, kể cả nút nhỏ/chỉ-icon trong card hoặc ô bảng dày đặc — luôn dùng `Button` (`apps/web/src/shared/ui/Button.tsx`, variant `primary`/`secondary`/`danger`/`add`/`amber`). Nút chỉ-icon vẫn dùng `Button` (icon làm children, thêm `aria-label`/`title`), chỉ chỉnh kích thước qua `className` (`px-2.5`, `flex-shrink-0`...) — **không** override màu nền/chữ qua `className` (đọc docstring trong `Button.tsx` về xung đột CSS specificity). Cần màu khác 5 variant có sẵn thì thêm variant mới vào `Button.tsx` (không override tại chỗ) — ví dụ `amber` (viền/chữ hổ phách, khớp màu trạng thái "Đang khám") thêm cho nút "Tiếp tục khám" ở `ReceptionDoctorQueuePage.tsx`, 2026-08-28.

**Lý do chốt**: chủ dự án phát hiện trực tiếp nhiều nút "Khách bỏ về/Hủy" ở `ReceptionDoctorQueuePage.tsx`/`ReceptionListPage.tsx` được viết tay với viền/màu nhạt tuỳ tiện thay vì dùng `variant="danger"` có sẵn — giao diện không nhất quán, nhợt nhạt. Chỉ viết `<button>` tay khi thực sự KHÔNG phải "nút hành động" theo nghĩa `Button` (ví dụ toggle mở/đóng sidebar, link điều hướng dạng icon thuần UI, không phải submit/thao tác dữ liệu).

### 4.5b. `ActionMenu` — nút gộp nhiều hành động phụ (chốt 2026-08-29)

`shared/ui/ActionMenu.tsx` — hiện thực thật cho quy tắc ">3 nút gộp menu" đã nêu ở mục 4.5 (trước đó mới là quy tắc, chưa có component). Nút trigger dùng `Button variant="secondary"` + label tuỳ ý (ví dụ "Xử lý") + icon `CaretDown` tự xoay khi mở; panel `role="menu"` xổ xuống dưới (`openDirection="down"`, mặc định) hoặc lên trên (`openDirection="up"` — dùng khi trigger nằm sát đáy màn hình, ví dụ thanh hành động cố định của màn khám, để menu không tràn khỏi viewport), tự đóng khi click ra ngoài/`Escape`. Mỗi mục nhận `icon?`/`label`/`onClick`, cờ `danger?` cho hành động cảnh báo (chữ `text-rose-600`) — không tự thêm màu khác ngoài 2 trạng thái này. Trích xuất từ dropdown "Đăng xuất" có sẵn ở `TopBar.tsx` (cùng cấu trúc: `relative` wrapper + click-outside) khi có nơi dùng thứ hai — gộp "Trả về hàng chờ"/"Hủy khám" thành nút "Xử lý" ở thanh hành động màn khám (`EncounterConsultationPage.tsx`).

Dùng `ActionMenu` cho MỌI trường hợp cần gộp ≥2 hành động phụ (không phải hành động chính/duy nhất của form) sau này — không viết dropdown tay mới.

### 4.6. Checkbox chọn dòng hàng loạt (Selection scaffolding, chốt 2026-08-28)

`shared/ui/SelectionCheckbox.tsx` — checkbox DÙNG CHUNG cho mọi bảng danh sách khi cần chọn dòng cho hành động hàng loạt sau này. **Không dùng checkbox mặc định của trình duyệt** (`<input type="checkbox">` trần) — checkbox hiện đại (Chromium/Windows) tự vẽ thêm bóng/độ nổi quanh ô đã chọn, chủ dự án phản hồi "nhìn không đẹp". `SelectionCheckbox` dùng class `.selection-checkbox` (`apps/web/src/app/index.css`, `appearance: none` rồi tự vẽ lại — cùng kỹ thuật `.round-checkbox` có sẵn từ #082), hỗ trợ cả trạng thái `indeterminate` (gán qua ref, không phải prop JSX).

`shared/hooks/useRowSelection.ts` — state chọn dòng dùng chung (`toggle`/`toggleAll`/`clear`/`isSelected`/`allLoadedSelected`/`someLoadedSelected`). "Chọn tất cả" ở tiêu đề CHỈ tác động các dòng **đã tải** (trang hiện tại/đã tải qua cuộn vô hạn) — không gọi API để chọn hết mọi bản ghi khớp bộ lọc trên server (phức tạp hơn, để dành khi có hành động hàng loạt thật cần tới). `shared/ui/SelectionToolbar.tsx` — thanh nổi cố định dưới màn hình khi có ≥1 dòng được chọn (đúng mục 4.2 "Bulk Actions"), hiện tại CHỈ hiện số lượng + nút "Bỏ chọn" vì **chưa có hành động hàng loạt nào được chốt** — thêm nút hành động thật vào `children` của component này khi có yêu cầu cụ thể, không tự phát minh hành động.

**Phạm vi áp dụng**: mọi bảng CRUD/quản lý thật (9 bảng: `AllergenPane`/`RoomPane`/`DepartmentPane`/`DrugCatalogPane`/`ReferenceCatalogPane`/`UserAccountPane`/`PatientListPage`/`AppointmentListView`/`ReceptionListPage`/`InvoiceListPage`). **Không áp dụng** cho danh mục chỉ đọc không có CRUD nào (ICD-10, Tỉnh/Thành-Phường/Xã) — không có hành động hàng loạt nào khả dĩ cho dữ liệu không sửa được.

### 4.7. "Lưu và nhập tiếp" — chuẩn bắt buộc cho MỌI form Thêm mới trong Quản trị (chốt 2026-09-05)

Chủ dự án yêu cầu: form "Thêm mới" phải có thêm nút lưu xong KHÔNG đóng modal mà làm trống lại để nhập tiếp bản ghi khác ngay, không phải bấm "Thêm mới" lại từ đầu mỗi lần — hữu ích khi nhập hàng loạt (ví dụ nhiều dòng danh mục liên tiếp).

**Cơ chế** (áp dụng đồng nhất, không viết lại logic riêng từng form):
- `onSubmit` prop của mọi modal Thêm/Sửa đổi kiểu trả về `Promise<void>` — cha (`XxxPane.tsx`) gọi `mutation.mutateAsync(...)` thay vì `mutation.mutate(..., {onSuccess})`, KHÔNG tự đóng modal nữa. Quyết định đóng modal (nút "Lưu") hay làm trống form (nút "Lưu và nhập tiếp") chuyển hẳn cho form CON, vì chỉ form con biết khi nào cần reset field nào.
- Nút "Lưu và nhập tiếp": `variant="secondary"`, đặt giữa "Huỷ" và "Lưu" (DOM order: Huỷ → Lưu → Lưu và nhập tiếp — "Lưu" vẫn đứng trước để giữ nguyên hành vi Enter-to-submit hiện có, mục 4.4). **CHỈ hiện khi `mode === 'create'`** — không có ý nghĩa lúc Sửa. **Bắt buộc `type="button"`**, KHÔNG phải submit thứ 2 của `<form>` — gọi thẳng hàm `handleSaveAndContinue()` (await `onSubmit(dto)` rồi tự reset field + focus lại ô đầu tiên), tách hẳn khỏi `handleSubmit(e)` (submit thật của `<form>`, vẫn gọi `onCancel()` để đóng sau khi lưu) — cách này giữ Enter luôn map đúng vào "Lưu" (đóng), không bao giờ vô tình đổi ý nghĩa phím Enter.
- Phản hồi "đã lưu" khi form không đóng: banner xanh thoáng qua `shared/ui/SaveFlashBanner.tsx` (hook `shared/hooks/useSaveFlash.ts`, tự ẩn sau ~2 giây) — dự án không dùng Toast cho form nhập liệu (mục 4.3), nên cần tín hiệu tại chỗ ngay trong modal.
- Lỗi khi lưu (validate/conflict) vẫn hiển thị qua cơ chế phản ứng có sẵn của từng form (không đổi) — `handleSaveAndContinue()` chỉ cần không tiếp tục reset nếu `onSubmit` throw (không bọc `.catch()` nuốt lỗi).

**Đã áp dụng cho toàn bộ 8 nhóm form Thêm mới trong Quản trị**: `ReferenceCatalogPane.tsx` (`ItemFormModal`, mọi category dùng chung, gồm cả `ExamTypeFormModal.tsx` riêng), `RoomPane.tsx` (Tầng + Phòng), `DepartmentPane.tsx` (Loại Khoa/Phòng + Khoa/Phòng), `DrugCatalogPane.tsx`, `AllergenPane.tsx` (Nhóm dị nguyên + Dị nguyên), `WorkShiftFormModal.tsx`, `UserAccountFormDialog.tsx`. Form Thêm mới phát sinh sau này trong Quản trị PHẢI theo đúng khuôn này ngay từ đầu.

### 4.9. `CheckTile` — ô tích chọn dạng thẻ, chọn NHIỀU mục cùng lúc (chốt 2026-10-09, `docs/DECISIONS.md` #222)

`shared/ui/CheckTile.tsx` — dùng cho danh sách lựa chọn NGẮN mà người dùng được chọn nhiều mục (ví dụ "Hướng điều trị": Kê đơn thuốc / Chuyển viện / Hẹn tái khám / Cấp cứu). Không dùng checkbox mặc định của trình duyệt (mục 4.6): ô vuông tự vẽ, trạng thái đã chọn theo token "Lựa chọn" `brand-teal` (mục 2.1); `tone="danger"` đổi màu đã chọn sang đỏ cho mục cần nổi bật (Cấp cứu); `disabled` = chỉ xem. Chọn 1-trong-nhiều vẫn dùng thẻ chọn 1 mục (mục 12) hoặc `TwoOptionToggle` (mục 4.8).

### 4.10. `TrendChart` + `StatCardRow.hint` — biểu đồ diễn biến và chú thích phụ của dải số (chốt 2026-10-15, `docs/DECISIONS.md` #234)

`shared/ui/TrendChart.tsx` — biểu đồ đường theo thời gian cho MỘT đại lượng, vẽ tay bằng SVG (KHÔNG thêm thư viện chart). Nhận dữ liệu qua props (`points: {id, label, subLabel, value, valueLabel, tone: normal|high|low, description}`, `low`/`high` = khoảng tham chiếu, `onSelect` = bấm điểm có cả bàn phím) nên dùng lại được cho sinh hiệu/cân nặng; điểm tô màu theo token `brand-teal` (trong khoảng) / `rose-600` (cao) / `amber-500` (thấp), dải tham chiếu `emerald-500/15` có nét đứt. `StatCardRow` nhận thêm `hint?` (dòng chú thích nhỏ dưới con số) — tuỳ chọn, không truyền thì ô như cũ. Thanh công cụ của tab có nhiều bộ lọc: hàng 1 chọn nhóm/kiểu xem, hàng 2 bộ lọc (không để một hàng dài tự rớt dòng).

### 4.12. Khung thu tiền (chốt 2026-12-23, `docs/DECISIONS.md` #346)

`shared/ui/CashTenderPad.tsx` — lưới 3×3 theo cỡ tờ tiền; bấm là cộng thêm một tờ, ô đã bấm đổi màu và hiện "×số tờ". "Vừa đủ" và "Xoá" là nút chữ cạnh nhãn ô tiền. Dùng cho mọi ô "Tiền khách đưa", không viết lưới mệnh giá mới. Bố cục bảng + khung thao tác 380px chỉ chia hai cột từ `xl` (1280px); hẹp hơn thì xếp dọc, cột tiền của bảng không được bị khuất.

**Không lạm dụng phím tắt** (chủ dự án chốt 2026-12-23): chỉ đặt phím khi thao tác lặp lại nhiều lần mỗi ca và phím giúp nhanh hơn rõ rệt. Việc làm một vài lần mỗi ca (mở ca, chốt ca, xuất Excel, tạo phiếu thu/chi) thì không đặt. Không thêm nút mới chỉ để có chỗ gắn phím. Nhãn phím đã hiện đủ trên nút thì không cần bảng F1. Phân vân thì bỏ.

**Phím tắt**: khai báo bằng `shared/hooks/useHotkeys.ts` (tự bỏ qua khi mở hộp thoại, giữ phím, đang gõ dấu), không tự viết `keydown`. Gợi ý phím trên nút dùng `<Kbd hint>` (ẩn ở màn cảm ứng); nút hẹp thì để chữ nhỏ ở góc, không cho xuống dòng. F1 mở `ShortcutHelpDialog`. Nghĩa chung: F3 vào ô tìm, F8 lưu nháp, F9 việc chính, Ctrl+P in. Danh sách mở dòng cả ngày thì dùng `useRowCursor` (F3, ↑ ↓, Enter) kèm `cursorKey` của bảng và `RowCursorHint`; ô tìm đang trống hiện `InputKeyHint` sát mép phải trong ô, không đặt nhãn lơ lửng ngoài ô. Phím của hộp thoại: `useHotkeys(map, dialogRef)`. Việc khó sửa lại (hoàn tất khám) thì phím mở hộp xác nhận. Không dùng phím trình duyệt cần (F5, F11, F12, Ctrl+số); không đặt phím cho thao tác huỷ/hoàn/xoá. Phím ghi tiền phải chống bấm hai lần.

### 4.11. `GrowthChart` + khung màn khám thu gọn được (chốt 2026-12-10, `docs/DECISIONS.md` #333)

`shared/ui/GrowthChart.tsx` — biểu đồ tăng trưởng WHO, vẽ tay SVG như `TrendChart`, nhận mọi thứ qua props (`curve` = các điểm `{x, values[5]}` theo −3/−2/0/+2/+3 SD, `points`, `ticks`, `size: normal|compact`, `onSelect`). Dải `emerald-500/15` là −2…+2 SD, đường giữa `brand-teal`, nét đứt `emerald-500` ở ±2 SD và `rose-500` ở ±3 SD, nhãn "+3 +2 0 −2 −3" ở mép phải; điểm đo `brand-teal`/`amber-500`/`rose-600` theo mức. Phần đặc thù (chọn chỉ số, dải tuổi, đường chuẩn từ API) nằm ở `features/growth`. Hộp có nhiều ô Z/nhãn (như hộp sinh hiệu) phải đủ rộng để mỗi dòng Z nằm trên MỘT dòng — hộp hẹp làm chữ xuống dòng và khung tóm tắt xếp dọc (lỗi đã gặp). `HistoryBoxCard` nhận `frameKey`: trong `FrameCollapseContext` (cột trái màn khám) tiêu đề bấm được để thu gọn/xổ, mặc định xổ, nhớ theo tài khoản bằng `localStorage` có try/catch (chạy được ở HTTP LAN).

### 4.8. `TwoOptionToggle` — công tắc trượt chọn 1-trong-2 (chốt 2026-09-09)

`shared/ui/TwoOptionToggle.tsx` — dùng cho MỌI trường hợp cần chọn 1-trong-2 gọn trong không gian hẹp (ví dụ chiết khấu %/Tiền, "Toàn phiếu"/"Từng dịch vụ" ở `InvoiceGroupRows.tsx`) — không viết toggle 2 nút tay mới. Hỗ trợ trạng thái CHƯA CHỌN GÌ (`value=null`, cả 2 nút chỉ hiện dạng chip xám chưa tô màu) — bấm lại đúng nút đang chọn để bỏ chọn (quay về `null`).

**Kỹ thuật bắt buộc — đo toạ độ THẬT bằng `getBoundingClientRect()`, không tính bằng `%`/`calc()`**: bản đầu dùng `width: 50%` + `translateX()` suy vị trí lý thuyết của nền trượt — lệch thật so với chữ (bug chủ dự án chụp ảnh phát hiện), nguyên nhân "static position" của phần tử `absolute` bên trong flex container không đáng tin cậy giữa các engine trình duyệt. Sửa bằng `useLayoutEffect` đo `getBoundingClientRect()` của nút đang chọn (qua `ref`) rồi đặt `left`/`width` bằng pixel thật — luôn khớp tuyệt đối bất kể cỡ chữ/khoảng đệm/độ dài nhãn khác nhau giữa 2 lựa chọn.

## 5. TIÊU CHUẨN TRUY CẬP (ACCESSIBILITY - A11y)
- Mọi thẻ `<img>` và `<svg>` (Icon) đều phải có `alt` hoặc `aria-label` mô tả bằng tiếng Việt (VD: `aria-label="Đóng cửa sổ"`).
- Contrast Ratio (Độ tương phản) của Text trên Background phải luôn đạt chuẩn WCAG AA (Tối thiểu 4.5:1). Không dùng chữ màu xám quá nhạt trên nền trắng.
- Hỗ trợ Screen Reader cho các thông báo quan trọng (dùng `aria-live="polite"`).

---

## 6. MẪU DỮ LIỆU GIẢ LẬP KHI CODE (MOCK DATA STANDARDS)
Khi tôi yêu cầu bạn viết UI nhưng chưa có backend, hãy dùng dữ liệu giả lập y tế chuyên nghiệp:
- **Tên:** Nguyễn Văn A, Trần Thị B.
- **Triệu chứng:** Đau thượng vị, Rối loạn tiền đình, Viêm phế quản cấp.
- **Trạng thái:** Chờ khám, Đang khám, Chờ cận lâm sàng, Hoàn thành.
- **Ngày giờ:** Sử dụng định dạng chuẩn `DD/MM/YYYY HH:mm`.

---
**[KẾT THÚC CHỈ THỊ]** Mọi đoạn code bạn sinh ra từ bây giờ phải tuân thủ nghiêm ngặt chuẩn Promax này.

## 7.Yêu cầu quan trọng về Icon:

BẮT BUỘC sử dụng thư viện Phosphor Icons.

- Cú pháp import chuẩn: import { [Tên_Icon] } from '@phosphor-icons/react';

- Cú pháp sử dụng: Các icon phải luôn có thuộc tính size (ví dụ: size={24} hoặc size={20}) và thuộc tính weight.

- Tôi muốn dùng giao diện gọn gàng, hãy đặt weight="regular" cho các icon menu bình thường, và weight="fill" cho các icon ở trạng thái active (đang được chọn).

- Sử dụng class của Tailwind để tô màu cho icon. Ví dụ: <Stethoscope className="text-gray-500" size="{24}" weight="regular"/>.

- Hãy chọn các icon y tế và quản lý phù hợp từ thư viện Phosphor (như Stethoscope, Pill, Users, CurrencyCircle, ChartBar...) để ráp vào giao diện."

---

## 8. App Shell v2 — Sidebar, Header, Breadcrumb (chốt 2026-08-11, triển khai xong cùng ngày)

Thay thế mô tả app shell đơn giản ở S1-08 (sidebar cố định + user card ở chân sidebar, không có thanh trên cùng). Đã triển khai đủ ở `apps/web/src/shared/layout/` (`AppShell.tsx`, `Sidebar.tsx`, `TopBar.tsx`, `breadcrumb.context.tsx`) — mọi màn hình mới dùng nguyên các component này, không viết lại.

### 8.1 Sidebar

- Ba vùng theo chiều dọc: **vùng logo** (đỉnh, tách biệt bằng đường viền dưới) → **menu điều hướng** (cuộn riêng nếu dài) → **nút thu gọn** (chân sidebar).
- Menu hỗ trợ **nhóm cha/con** (accordion): mục cha có mũi tên, bấm mở/đóng danh sách con thụt lề. Nhóm chứa route đang active tự mở sẵn. Chỉ tạo nhóm cha khi đã có ít nhất một mục con thật (không dựng nhóm rỗng chờ tương lai).
- Nút **"Thu gọn"** chuyển sidebar từ `w-60` (đầy đủ nhãn; màu chữ `text-slate-100` cho rõ nét trên nền tối; cỡ chữ: mục cha và link cấp 1 `text-base` 16px, mục con `text-[14.5px]` (thực tế ~13,7px) — chủ dự án chốt 30/11/2026 sau khi đổi sang Be Vietnam Pro, nơi `font-size-adjust` làm chữ thực tế nhỏ ~5,7%; trước đó cả hai cấp là 14px, thử con 15px thấy to, 14px thấy nhỏ nên chọn giữa) sang dạng chỉ-icon (`w-16`, không hiện chữ, nhóm cha/con ẩn hẳn phần lồng). Trạng thái này không cần lưu lại giữa các phiên ở v1 (không có yêu cầu cụ thể).
- **Khi sidebar đang thu gọn, bấm vào icon của một mục nhóm cha PHẢI mở lại sidebar (về `w-60`) và mở luôn nhóm đó** — không được để `onClick` im lặng không làm gì khi collapsed (lỗi thật đã xảy ra: `onClick={() => !collapsed && setOpen(...)}` khiến bấm icon lúc thu gọn không phản hồi gì, người dùng tưởng nút hỏng). Quy tắc chung: **mọi phần tử có thể bấm trong sidebar phải luôn có phản hồi ở MỌI trạng thái** (thu gọn hay không), không được có nhánh no-op.
- **Không còn user card (tên/đăng xuất) ở chân sidebar** — chuyển lên thanh trên cùng (mục 8.2) để không vướng khi sidebar thu gọn.

### 8.2 Thanh trên cùng (Topbar)

Dải ngang cố định (`h-14`, `border-b border-slate-200 bg-white`) phía trên vùng nội dung chính (không phủ lên sidebar), hai vùng:

- **Trái — breadcrumb phân cấp**, thay thế hoàn toàn các link "← Quay lại danh sách" trên trang con. Đặc tả thị giác đã chốt (xem `TopBar.tsx`):
  - Icon `House` (Phosphor, 15px, `text-slate-400`) mở đầu, link về `/`, khối vuông bo góc `hover:bg-slate-100`.
  - Phân cách giữa các đoạn: `CaretRight` 11px `text-slate-300` (không dùng dấu `/` hay `>` ký tự thô).
  - Đoạn **không phải cuối cùng** (có thể click): `rounded-md px-2 py-1 font-medium text-slate-500`, hover `bg-slate-100 text-slate-800`.
  - Đoạn **cuối cùng** (trang hiện tại, không click): nổi bật bằng nền — `rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-700` (không chỉ đổi đậm nhạt chữ như bản nháp đầu).
  - Dùng dạng phẳng (`Nhóm cha › Trang hiện tại`), **không dùng vòng số bước (①②...)** kiểu wizard — chỉ dùng số bước cho luồng thật sự tuần tự nhiều bước (ví dụ sau này có luồng khám bệnh nhiều bước), không dùng cho màn hình danh sách/chi tiết thông thường.
  - **Nguồn dữ liệu breadcrumb**: `BreadcrumbProvider` (bọc toàn bộ `AppShell`) + hook `useBreadcrumb(items)` gọi trong chính component trang (không phải khai báo tĩnh theo route, vì có đoạn động cần dữ liệu đã tải — ví dụ tên bệnh nhân ở trang chi tiết). **BẮT BUỘC mọi component trang (mọi phần tử trong `router.tsx`) phải gọi `useBreadcrumb([...])` ngay khi mount** — xem lỗi đã xảy ra ở mục 8.3.
  - **Breadcrumb là định danh trang DUY NHẤT (chốt 2026-08-12)** — trang KHÔNG hiển thị tiêu đề `<h1>` lặp lại tên đã có ở đoạn cuối breadcrumb (ví dụ trang Lịch hẹn không còn chữ "Lịch hẹn" to phía dưới topbar) và KHÔNG có dòng mô tả/chú thích phụ đi kèm tiêu đề đó — tránh trùng lặp thông tin và tiết kiệm không gian dọc. Vẫn giữ `<h1 className="sr-only">{tên trang}</h1>` (visually hidden, không hiện thị) ngay đầu component trang để giữ đúng cấu trúc heading cho screen reader/document outline — không được bỏ hẳn thẻ `h1`. Nội dung trang bắt đầu ngay bằng toolbar/hành động chính (nút "+"/tìm kiếm/tab...), căn theo mục 4.1/9 — nút hành động chính đặt góc phải, dùng `justify-end` nếu không còn tiêu đề để `justify-between` cùng. **Ngoại lệ**: trang chi tiết một bản ghi cụ thể (ví dụ tên bệnh nhân ở `PatientDetailPage`) vẫn hiển thị tiêu đề — đó là dữ liệu định danh bản ghi (an toàn người bệnh: xác nhận đúng bệnh nhân đang xem), không phải tên trang điều hướng, không thuộc diện bỏ.
- **Phải**: lời chào `Xin chào, {họ tên}` + avatar tròn (`bg-blue-50 text-blue-600`, chữ viết tắt tối đa 2 ký tự — lọc bỏ từ không bắt đầu bằng chữ cái trước khi lấy viết tắt, ví dụ hậu tố `(dev)` của tài khoản seed không được tính) mở dropdown nhỏ chứa "Đăng xuất". **Không có icon chuông thông báo** — v1 chưa có hệ thống thông báo trong ứng dụng (ngoài phạm vi PRD, xem `docs/product/prd.md`). **Không hiện tên khoa (`KHOA: ...`)** cạnh lời chào ở v1 — API `/auth/me` hiện chưa trả trường này và phần lớn phòng khám 1-3 bác sĩ không dùng `department`; chỉ thêm nếu có yêu cầu cụ thể sau này (cần mở rộng contract `/auth/me`).

### 8.3 Lỗi đã xảy ra thật lúc triển khai — tránh lặp lại

Hai lỗi dưới đây đã xảy ra thật khi làm màn hình bệnh nhân đầu tiên theo App Shell v2, phát hiện qua chủ dự án dùng thử (không phải review code phát hiện trước) — ghi lại làm quy tắc bắt buộc cho mọi màn hình sau:

1. **Breadcrumb tồn đọng (stale) khi trang mới không tự khai báo.** `useBreadcrumb` KHÔNG dọn về rỗng lúc unmount (cố ý — tránh nháy trắng giữa hai trang, xem comment trong `breadcrumb.context.tsx`). Hệ quả: nếu một trang được thêm vào router mà **quên** gọi `useBreadcrumb(...)`, breadcrumb của trang TRƯỚC đó (bất kỳ trang nào user vừa ở) vẫn hiển thị nguyên, sai hoàn toàn với trang đang đứng — đã xảy ra thật với `DashboardPage`/`AdminPage` lúc mới viết `TopBar`/`Sidebar` (chỉ thêm breadcrumb cho 3 trang bệnh nhân, quên 2 trang còn lại). **Quy tắc**: thêm route mới vào `router.tsx` thì bắt buộc thêm `useBreadcrumb([...])` ngay dòng đầu component đó trong cùng lúc — không tách làm hai bước.
2. **Icon trong sidebar thu gọn không phản hồi khi bấm** — xem mục 8.1. Gốc rễ: logic chặn hành động dựa trên điều kiện `collapsed` mà quên tính trường hợp bấm CHÍNH icon đó để mở lại. Quy tắc: viết `onClick` cho mọi phần tử điều hướng trong sidebar, luôn tự hỏi "bấm cái này lúc đang thu gọn thì xảy ra chuyện gì" trước khi thêm điều kiện chặn.

## 9. Mẫu màn hình danh sách dữ liệu lớn (List Screen Pattern)

Áp dụng cho mọi màn hình danh sách chính (bệnh nhân, và sau này lịch hẹn/hàng đợi tiếp nhận...), thay cho cách làm trung tâm + `max-w-[1400px]` đã dùng ở S2-08.

- **Khung rộng gần hết chiều ngang** (chỉ chừa khoảng đệm nhỏ hai bên, không căn giữa `max-w`) — áp dụng riêng cho màn hình *danh sách*. Màn hình *form* (tạo mới/chi tiết-sửa) vẫn giữ `max-w` hợp lý để dòng nhập liệu không kéo dài hết màn hình rộng, khó đọc.
  **Ngoại lệ (docs/DECISIONS.md #034)**: form nhiều trường bố cục theo lưới dày (≥4 cột, ví dụ form bệnh nhân — xem mục 9b) thì bỏ `max-w`, kéo full-width như màn hình danh sách — lý do "dòng nhập liệu quá dài khó đọc" không áp dụng cho input ngắn xếp lưới nhiều cột. Form đơn giản/ít cột vẫn giữ `max-w` theo quy tắc gốc.
- **Khung bảng cố định chiều cao**: chiếm hết phần còn lại của viewport bên dưới tiêu đề + ô tìm kiếm (hai phần này đứng yên, không cuộn theo). Bảng cuộn **bên trong** khung đó (`overflow-y-auto` trên chính bảng, không phải cuộn cả trang).
- **Phân trang cursor giữ nguyên** (đã chốt ở `.claude/docs/architecture.md`, không đổi sang offset dù một số tham khảo thiết kế bên ngoài dùng kiểu "1-N trên tổng M"). Trải nghiệm là **cuộn tới đâu tự tải thêm tới đó** (infinite scroll, sentinel ở cuối danh sách) thay cho nút "Tải thêm" thủ công — tối thiểu 50 bản ghi mỗi lần tải (không phải 20 như bản đầu S2-08). Không hiển thị tổng số bản ghi (cursor không có khái niệm này).
- **Virtualization bắt buộc** cho các danh sách có thể phình tới quy mô PRD đã nêu (ví dụ bệnh nhân, mục tiêu 50.000 hồ sơ/tenant ở `docs/product/prd.md` mục 5) — dùng `@tanstack/react-virtual` (cùng họ với `@tanstack/react-query` đã có sẵn), chỉ render các dòng nằm trong khung nhìn bất kể đã tải bao nhiêu trang. Lý do: cuộn vô hạn không giới hạn làm DOM phình to dần, ảnh hưởng hiệu năng trình duyệt (không phải hiệu năng API) khi người dùng cuộn sâu thay vì tìm kiếm.
- **Chiều cao mỗi dòng `ROW_HEIGHT_PX = 60`** (chốt 2026-08-28, chủ dự án yêu cầu đồng nhất) — áp dụng cho mọi bảng danh sách chính (`PatientListPage`, `ReceptionListPage`, `InvoiceListPage`, `AppointmentListView`). Trước đó mỗi trang tự đặt một giá trị riêng (44-52px) — không còn lệch nhau.
- **Không có nút "Thêm mới"** trên các màn hình danh sách thuần xem/tra cứu — việc tạo mới chuyển sang màn hình nghiệp vụ gốc (ví dụ bệnh nhân mới tạo tại luồng Đặt lịch hoặc Tiếp nhận, không tạo trực tiếp từ Danh sách bệnh nhân) rồi liên kết ngược lại danh sách khi cần.
- **Mở chi tiết bằng nút icon "Xem" (`Eye`) riêng trong cột "Thao tác"** (chốt 2026-09-23, thay quy tắc double-click cũ, chủ dự án yêu cầu trực tiếp sau khi rà soát toàn app thấy quá nhiều kiểu bấm khác nhau — click cột mã, double-click cả hàng, click cả hàng) — **áp dụng cho MỌI bảng danh sách CHUYỂN sang trang/modal chi tiết khác** (không phải bảng master-detail chọn-dòng-để-lọc-panel-cùng-trang, xem ngay dưới). Cột mã/tên KHÔNG còn bấm được nữa — đổi màu theo đúng nhóm 2 ở mục dưới (`font-semibold text-slate-800`, không xanh, không con trỏ tay). Nút "Xem" luôn là nút ĐẦU TIÊN trong cột Thao tác (trước Sửa/Xoá/thao tác nghiệp vụ khác), dùng `RowActionButton` (`icon={Eye}` `label="Xem"` `tone="neutral"`), hiện với MỌI actor xem được dòng đó (không gate theo quyền sửa — xem luôn nới hơn sửa). Bảng chưa có cột "Thao tác" (vì trước đây chỉ dựa vào click hàng/mã) phải thêm cột mới.
  **2 ngoại lệ CỐ Ý, KHÔNG đổi** (chốt cùng ngày, phạm vi hẹp có chủ đích): `PatientListPage.tsx` ("Danh sách bệnh nhân", vẫn double-click cột `patientCode`) và `DrugCatalogPane.tsx` ("Thuốc & Vật tư", vẫn click hàng mở panel chi tiết trượt phải). **Bảng master-detail** (chọn 1 mục ở khung bên/pill để LỌC bảng khác/hiện panel HÌNH ngay CÙNG TRANG, không điều hướng route/modal khác — ví dụ `RoomPane.tsx`/`DepartmentPane.tsx`/`AllergenPane.tsx`/`Icd10Pane.tsx`/`RolePermissionPane.tsx`) **cũng KHÔNG đổi** — bản chất là chọn/lọc, không phải "mở xem chi tiết một bản ghi", giữ nguyên cơ chế click đã có.
  Tương đương bàn phím (giữ đúng triết lý Keyboard-First mục 1): `Tab` focus vào nút "Xem", `Enter`/`Space` mở — nút thao tác vốn đã hỗ trợ sẵn, không cần thêm gì.
- **Thao tác sửa chỉ hiện với vai trò có quyền cập nhật tương ứng** (tra theo ma trận mặc định ở `.claude/docs/security-audit.md`, ví dụ `patient.update`) — ẩn hẳn nút/khả năng sửa với vai trò không có quyền (không chỉ vô hiệu hoá `disabled`), theo cùng kiểu mảng vai trò tĩnh phía client đã dùng ở `Sidebar.tsx` (`ADMIN_ROLES`/`PATIENT_ROLES`) — không phát minh cơ chế phân quyền phía client mới.
- **[ĐỔI 12/12/2026, #340: chữ 13px semibold không viết hoa, nền `slate-100`, xem 9f]** **Tiêu đề cột (header) BẮT BUỘC nổi bật** (chốt 2026-08-14, phản hồi trực tiếp "quá mờ nhạt"): `border-b-2 border-blue-600 bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-800` — áp dụng đồng nhất cho MỌI bảng danh sách (kể cả bảng `<table>` gốc như `GeoPane`/`ReferenceCatalogPane` lẫn bảng dựng bằng CSS Grid). Không dùng biến thể nhạt hơn (`font-medium`/`text-slate-500`/viền `border-slate-200`) — đã xoá các bản dùng biến thể này (`ReceptionListPage`, `AppointmentListView`) để đồng nhất toàn app.
- **Cột mã định danh BẮT BUỘC nổi bật, không chìm** (chốt 2026-08-14, đổi màu/bỏ gạch chân 2026-08-15 — `docs/DECISIONS.md` #049) — **cấm** `text-xs text-slate-500` (quá nhỏ/nhạt, nhìn như đã vô hiệu hoá). Ba nhóm, đúng kiểu chữ theo đúng nhóm — **không trộn lẫn**:
  1. **Mã có thể bấm mở chi tiết** — CHỈ còn 2 ngoại lệ `patientCode` ở `PatientListPage` (double-click) và bản thân hàng ở `DrugCatalogPane` (click hàng), sau khi đổi sang "nút Xem trong cột Thao tác" ở mục trên (2026-09-23): `font-medium text-blue-600 hover:text-blue-700`, có `cursor-pointer`. **Không còn `underline decoration-dotted`** (bỏ theo yêu cầu chủ dự án 2026-08-15) — chỉ dựa vào màu xanh + con trỏ tay để báo hiệu bấm được, không gạch chân.
  2. **Mã KHÔNG có thao tác nào trên hàng đó** — nhóm này giờ gồm CẢ `encounterNo` (`ReceptionListPage`, #044, chưa từng bấm được) LẪN mọi mã/số hiệu từng bấm được nhưng đã đổi sang nút "Xem" riêng (`transferNo`/`receiptNo`/`countNo`/`issueNo`/`invoiceNo`/`voucherNo`/`bookingCode`... — 2026-09-23): `font-semibold text-slate-800` (đổi từ `text-blue-700` — chốt 2026-08-15: mã không bấm được phải màu đen/tối, không dùng màu xanh dễ gây hiểu nhầm là link) — **cùng họ font chữ thường của app** (không `font-mono`), nhưng **không** thêm `underline`/`cursor-pointer` (tránh ngầm hiểu nhầm là bấm được — bug thật đã xảy ra: dùng `font-mono` cho `encounterNo` khiến kiểu chữ lệch hẳn khỏi `patientCode`/`bookingCode` cùng xuất hiện trong các danh sách khác, chủ dự án phản hồi "không đúng với các mã khác").
  3. **Mã danh mục ngắn, không phải mã nghiệp vụ tuần tự** (ví dụ cột "Mã" ở `GeoPane`/`ReferenceCatalogPane` — `"1"`, `"29"`, `"VNM"`): `font-bold text-slate-800` — **không còn `font-mono`** (bỏ 2026-08-15, xem cảnh báo slashed zero ngay dưới). Khác bản chất `encounterNo`/`patientCode`/`bookingCode` (không theo khuôn `<prefix><yyMM><seq6>`) nhưng vẫn dùng font chữ thường của app, chỉ đậm hơn để phân biệt là mã.
  - **CẤM tuyệt đối `font-mono` cho MỌI mã/số hiển thị trong toàn app** (chốt 2026-08-15, bug thật lặp lại 2 lần) — stack monospace mặc định của trình duyệt (`ui-monospace`/`SFMono`/`Menlo`/`Consolas`...) vẽ số `0` có gạch chéo theo THIẾT KẾ SẴN của font, **không** phải lỗi cấu hình và **không** tắt được bằng `font-variant-numeric: lining-nums` (rule global ở `apps/web/src/app/index.css`) — thuộc tính đó chỉ chọn kiểu chữ số lining vs old-style, không phải công tắc bật/tắt slashed zero của riêng từng font. Cách khắc phục DUY NHẤT đáng tin cậy: không dùng `font-mono` ở bất kỳ đâu hiển thị mã/số cho người dùng — dùng font chữ thường của app (`font-semibold`/`font-bold` để vẫn nổi bật, không cần monospace). Đã sửa lặp lại 2 lần vì sửa sót: lần 1 (2026-08-15, CHANGELOG) chỉ gỡ ở `AppointmentQuickCreatePanel.tsx`; lần 2 (cùng ngày, phát hiện qua chủ dự án dùng thử) mới gỡ hết `AppointmentDetailPanel.tsx`, `ReferenceCatalogPane.tsx`, `GeoPane.tsx` — **quét toàn bộ `grep -r "font-mono" apps/web/src` mỗi khi thêm/sửa nơi hiển thị mã**, không sửa từng chỗ bị báo riêng lẻ.
  **Quy tắc chốt**: mã bấm được → `text-blue-600`, không gạch chân. Mã không bấm được (dù cùng họ font hay mono) → `text-slate-800`, không xanh, không gạch chân — nhất quán trên toàn app, không riêng 1 nhóm.

### 9c. Bảng nhiều cột cần cuộn ngang (chốt 2026-08-14)

Áp dụng khi số cột đủ nhiều mà mỗi cột cần độ rộng tối thiểu để đọc được (không nên bóp hẹp bằng `fr`) — ví dụ "Danh sách tiếp nhận" (8 cột). Kỹ thuật:

- Đổi `GRID_COLUMNS` từ tỷ lệ `fr` sang **px cố định từng cột** (vd `'140px 200px 100px 140px 240px 170px 130px 170px'`), cộng tổng lại đặt vào một hằng số `TABLE_MIN_WIDTH_PX` — đây là điều kiện bắt buộc để `overflow-x-auto` phát huy tác dụng (nội dung phải có chiều rộng thật lớn hơn khung nhìn, `fr` sẽ tự co lại vừa khung nên không bao giờ cuộn).
- Cấu trúc 3 lớp: khung ngoài `overflow-x-auto` (cuộn ngang) → khung giữa `style={{ minWidth: TABLE_MIN_WIDTH_PX }}` chứa CẢ header lẫn thân bảng (để header luôn cuộn khớp cột theo thân bảng) → thân bảng `overflow-y-auto` (cuộn dọc, tách biệt).
- **Lỗi thật đã xảy ra — 2 thanh cuộn ngang chồng nhau**: khung thân bảng đặt `overflow-y-auto` mà KHÔNG khai `overflow-x` — theo đặc tả CSS, trình duyệt tự suy ra `overflow-x: auto` cho trục còn lại, sinh thêm một thanh cuộn ngang RIÊNG của chính khung thân bảng, tách khỏi thanh cuộn của khung ngoài. **Bắt buộc thêm `overflow-x-hidden` vào khung có `overflow-y-auto`** mỗi khi nó nằm trong một khung cha đã tự lo `overflow-x-auto` — quy tắc chung: một trục cuộn chỉ nên có đúng MỘT khung chịu trách nhiệm, khung con không tự ý sinh thêm trục còn lại.
- **Thanh cuộn ẨN mặc định, chỉ hiện khi rê chuột** (chốt 2026-08-14, phản hồi "thanh cuộn xám dày luôn hiện làm giao diện rối") — thêm class `scroll-hover` (định nghĩa ở `apps/web/src/app/index.css`) vào MỌI khung có `overflow-y-auto`/`overflow-x-auto`/`overflow-auto` trong danh sách, cả khung ngoài lẫn khung trong ở kỹ thuật cuộn ngang trên. Không viết CSS scrollbar tay ở từng nơi — luôn dùng lại class này.

### 9d. Độ đậm chữ dữ liệu trong bảng danh sách (chốt 2026-08-15, `docs/DECISIONS.md` #050)

Chủ dự án phản hồi chữ trong bảng danh sách "rất mờ nhạt, không có điểm nhấn". Đã đo thật bằng `getComputedStyle` trên trình duyệt: `font-weight` các ô dữ liệu vốn đã là `400` (không có gì đè nhẹ hơn) — cảm giác "mờ" đến từ việc 400 (thường/`font-normal`) không đủ tương phản ở font hệ thống cỡ `text-sm` trên bảng mật độ cao, không phải do một lỗi khiến chữ nhẹ hơn 400. Xử lý bằng cách NÂNG một bậc, không giữ nguyên 400:

- **Mọi ô dữ liệu chính/phụ trong bảng danh sách** (`role="cell"`/`<td>` chứa giá trị thật — họ tên, SĐT, giới tính, năm sinh, địa chỉ, bác sĩ, nguồn, tên danh mục, giá...): thêm `font-medium` (500) vào class hiện có, giữ nguyên màu (`text-slate-900` cho cột chính, `text-slate-600` cho cột phụ) — KHÔNG đổi màu, chỉ tăng độ đậm.
- **KHÔNG áp dụng** cho: placeholder `—` (cột chưa có dữ liệu, cố ý mờ `text-slate-400` để phân biệt với dữ liệu thật), badge/pill trạng thái (đã đậm sẵn `font-semibold`), cột mã định danh (đã có quy tắc riêng ở mục 9), cột metadata thứ yếu như "Thứ tự hiển thị" (`sortOrder`) — giữ nguyên độ đậm thấp hơn để không đồng hoá mọi cột về cùng một mức, mất phân cấp thị giác (chính/phụ/meta).
- Ví dụ đã áp dụng: `PatientListPage.tsx`, `AppointmentListView.tsx`, `ReceptionListPage.tsx`, `ReferenceCatalogPane.tsx`, `GeoPane.tsx`. Bảng danh sách mới sau này mặc định dùng `font-medium` cho ô dữ liệu chính/phụ ngay từ đầu, không đợi phản hồi "mờ" mới sửa.

### 9e. Cột "Thời gian" gộp giờ bắt đầu-kết thúc, 2 dòng (chốt 2026-08-15, `docs/DECISIONS.md` #050)

Áp dụng khi danh sách có cả giờ hẹn (`scheduledAt`) và thời lượng (`durationMinutes`) — thay vì 2 cột riêng ("Ngày giờ" + "Thời lượng"), gộp thành 1 cột "Thời gian" hiển thị **2 dòng**: dòng 1 khoảng giờ `HH:mm - HH:mm` (giờ kết thúc tính từ giờ bắt đầu + thời lượng, không phải cột riêng trên DB) đậm **`text-brand-teal`** (`#099078`, đổi từ `text-blue-600` — chốt 2026-08-15, chủ dự án yêu cầu dùng màu nhấn phụ để làm nổi bật mốc giờ, tách khỏi `blue-600` vốn đã dùng cho mã đặt lịch cùng hàng); dòng 2 ngày `DD-MM-YYYY` nhỏ, nhạt hơn (`text-xs font-medium text-slate-500`). Cột này đặt NGAY SAU cột mã định danh, TRƯỚC cột tên — vị trí đọc đầu tiên sau khi nhận diện bản ghi qua mã. Ví dụ đã áp dụng: `AppointmentListView.tsx` (chế độ Danh sách của Lịch hẹn).

### 9f. Dáng bảng danh sách: căn lề, kẻ hàng, ô hai dòng (ĐỔI 12/12/2026, `docs/DECISIONS.md` #340; thay quy tắc "tiêu đề luôn giữa" của #051)

Chủ dự án thấy bảng cũ khó nhìn (tiêu đề lệch dữ liệu, đường kẻ hàng gần như vô hình, nhiều cột hẹp làm chữ xuống dòng, tiền canh giữa không so sánh được). Mockup đã duyệt: https://claude.ai/artifact/FsBAiEF5ceNKukFrtkUYUM (4 màn). Áp dụng cho MỌI bảng danh sách của app, qua MỘT thành phần bảng dùng chung (đổi cả app một đợt, #340).

- **Tiêu đề cột canh GIỐNG dữ liệu của cột đó** (bỏ quy tắc "tiêu đề luôn giữa"): chữ (tên, địa chỉ, tên dịch vụ, ô hai dòng) canh TRÁI; mã ngắn, số mũi, ngày dạng cố định, badge trạng thái canh GIỮA; tiền, số lượng, nút thao tác canh PHẢI (cả tiêu đề lẫn ô).
- **Cùng lề trong**: ô tiêu đề và ô dữ liệu cùng padding ngang 16px, dọc 10px, để chữ thẳng cột với tiêu đề.
- **Đường kẻ rõ**: kẻ hàng `#e2e8f0` (`border-slate-200`), viền ngoài `#cbd5e1` (`border-slate-300`), bo 8px; hàng rê chuột nền xám nhạt, hàng đang chọn nền xanh nhạt. KHÔNG kẻ dọc (trừ bảng nhập liệu, mục 9i).
- **Tiêu đề**: nền `bg-slate-100`, chữ 13px semibold `text-slate-700`, KHÔNG viết hoa (đổi từ `text-xs uppercase` ở mục 9), viền dưới xanh 2px (giữ), cố định khi cuộn (9g). Bảng lưới của báo cáo (`ReportGridTable`) cũng 13px, KHÔNG viết hoa (22/12/2026, #345) nhưng giữ nền trắng.
- **Ô hai dòng** (dòng chính semibold, dòng phụ xám 13px) thay cho nhiều cột hẹp; TỐI ĐA 7 cột; chữ dài cắt bằng dấu ba chấm kèm tooltip; cột mã/ngày/trạng thái không xuống dòng. Cột `truncate` của `DataTable` BẮT BUỘC có `widthClassName`, thiếu thì cột co về rất hẹp và cắt cụt chữ. Tên thuốc ở danh mục thuốc không cắt bớt (xuống dòng), tránh nhầm hai thuốc tên gần giống.
- **Số/tiền**: canh phải, chữ số đều nhau (`tabular-nums`), dòng tổng ở chân bảng có đường kẻ đậm `border-t-2`, nền `slate-50`.
- **Giữ nguyên**: cột "Thao tác" luôn có (canh phải; nút "Xem" đầu tiên, mục 9), chữ dữ liệu `font-medium` (9d), nhãn trạng thái nền đặc, thanh cuộn ẩn (`scroll-hover`), cột mã theo 3 nhóm ở mục 9.

### 9i. Bảng nhập liệu / so sánh số: kẻ ô đầy đủ (chốt 12/12/2026, #340)

Chỉ dùng cho bảng người dùng phải NHẬP hoặc nhìn ngang qua nhiều cột số (kết quả xét nghiệm, bảng liều, chỉ số sinh hiệu): kẻ dọc `#e2e8f0` giữa các cột, viền ngoài `#94a3b8`, tiêu đề nền `slate-200`, padding ngang 12px, chữ số đều nhau. Bảng tra cứu (bệnh nhân, hoá đơn, lịch hẹn) KHÔNG kẻ dọc.

Thành phần dùng chung (`apps/web/src/shared/ui`): danh sách dùng `DataTable`; danh sách dài đã có đủ dữ liệu ở máy khách dùng `WindowedTable` (cuộn ảo); bảng nhập liệu dùng `DataTable` với `entry`. Bảng có hàng gộp nhóm tự dựng `<table>` bằng class của `table-style.ts`. Ô chọn/ô nhập trong bảng cần bề rộng tối thiểu (`min-w-*`), vì cột tự co theo nội dung.

Ví dụ đã áp dụng cuộn ngang: `ReceptionListPage.tsx` (cuộn ngang 8 cột), `PatientListPage.tsx`/`AppointmentListView.tsx`/`GeoPane.tsx` (chỉ cuộn dọc hoặc cả hai trục, vẫn dùng `scroll-hover`). Màn hình danh sách mới phát sinh sau này BẮT BUỘC thêm class `scroll-hover` vào khung cuộn ngay từ đầu, không đợi phản hồi mới sửa.

### 9g. Tiêu đề cột PHẢI cố định khi cuộn (chốt 2026-08-21)

Rà soát toàn app phát hiện nhiều bảng danh sách để tiêu đề cột (`thead`) cuộn trôi mất theo thân bảng — chỉ `AllergenPane.tsx` và `AppointmentGridView.tsx` làm đúng, các bảng còn lại thiếu. **Bắt buộc áp dụng cho MỌI bảng danh sách có thể dài hơn khung nhìn** (kể cả danh mục nhỏ hôm nay — quy mô dữ liệu chỉ tăng theo thời gian, không giảm), theo đúng 2 dạng bảng đã có trong app:

- **Bảng dựng bằng `<table>` thật** (`GeoPane.tsx`, `ReferenceCatalogPane.tsx`, `RoomPane.tsx`, `DepartmentPane.tsx`, `Icd10Pane.tsx`, `UserAccountPane.tsx`, `RoleMatrixTable.tsx`...): 2 điều kiện bắt buộc đi cùng nhau, thiếu một là hỏng cả hai —
  1. **Khung bảng phải có chiều cao giới hạn + tự cuộn nội bộ** (đúng "Khung bảng cố định chiều cao" đã chốt ở mục 9, không phải chỉ dành riêng cho `PatientListPage`): bọc 2 lớp `<div className="min-h-0 flex-1 overflow-hidden rounded-lg border ...">` (khung ngoài, chiếm hết phần còn lại) → `<div className="scroll-hover h-full overflow-y-auto">` (khung trong, cuộn thật) → `<table>`. **Mọi flex container cha trên đường tới khung này cũng phải có `min-h-0`** (không chỉ `flex-1`) — thiếu `min-h-0` ở bất kỳ tầng nào, bảng sẽ tự giãn theo nội dung và kéo cả trang cuộn theo thay vì cuộn nội bộ (lỗi thật gặp ở `RoomPane.tsx`/`DepartmentPane.tsx`/`Icd10Pane.tsx` — cột danh sách bên phải thiếu `min-h-0` dù bảng bên trong đã đúng `flex-1`).
  2. **`<thead className="sticky top-0 z-10">`** — dính lại đúng vị trí trong khung cuộn ở bước 1. `z-10` bắt buộc (không chỉ `sticky top-0`) để header luôn nổi trên thân bảng lúc cuộn qua, không bị hàng dữ liệu đè lên.
  - Mẫu tham khảo đầy đủ, đã kiểm chứng qua Playwright: `AllergenPane.tsx` (bảng "Dị nguyên").
- **Bảng dựng bằng CSS Grid** (virtualization, ví dụ `PatientListPage.tsx`/`AppointmentListView.tsx`/`ReceptionListPage.tsx`): không dùng `sticky` — hàng tiêu đề đã là một `<div role="row">` TÁCH RIÊNG khỏi khung cuộn (`flex-shrink-0`, đứng trước khung `overflow-y-auto` chứa thân bảng), nên tự nhiên đứng yên. Giữ đúng cấu trúc này khi thêm bảng Grid mới, không chuyển sang `sticky` (không cần thiết, hai kỹ thuật phục vụ hai cách dựng bảng khác nhau).
- Lưới điều phối theo cột (ví dụ `AppointmentGridView.tsx` — cột bác sĩ) áp dụng `sticky top-0 z-10` cho từng ô tiêu đề cột, cùng nguyên lý như `<thead>`.

## 9b. Mẫu form nhiều trường theo khối (Boxed Section Form Pattern)

Áp dụng cho form có nhiều nhóm trường trở lên và số trường lớn (ví dụ form hồ sơ bệnh nhân, `PatientFormFields.tsx`, docs/DECISIONS.md #034) — thay cho cách chia khối bằng `<h2>` + `border-t` đơn giản đã dùng ở bản đầu.

- **Mỗi nhóm trường một khối viền riêng**: `rounded-lg border border-slate-200 p-6 pt-8` (khối `relative` để badge định vị tuyệt đối lên trên). Không lồng khối trong khối — các khối xếp dọc (`space-y-8`), ngang hàng nhau về cấp độ.
- **Badge tiêu đề nổi trên viền**, không dùng heading thường: `absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white`. Áp dụng đồng nhất cho MỌI khối trong cùng form — không trộn một khối có badge với khối kia chỉ có chữ thường/divider (đã thử ở bản đầu, chủ dự án phản hồi phần không có khối viền/badge trông "nhạt" hơn hẳn phần có).
- **Lưới trường dày**: `grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 lg:grid-cols-4` — gap hẹp hơn hẳn `gap-6` mặc định của mục 4.1, vì đây là nhiều input ngắn (không phải vài input dài). Textarea/trường dài vẫn kéo full-width bằng `col-span-*` như mục 4.1.
- **Khung trang bỏ `max-w`, dùng `p-6` full-width** (xem ngoại lệ ở mục 9) — khớp cảm giác rộng rãi của khối viền, không bị bó hẹp giữa trang.
- **Ảnh/file đính kèm đặt ở khối đầu tiên**, cạnh các trường định danh cơ bản (không tách khối riêng) — dùng flex `flex-col gap-4 sm:flex-row` với khung ảnh cố định kích thước (`h-28 w-28`, hoặc tỷ lệ khác nếu ảnh không vuông — ví dụ logo phòng khám 220×110/110×110) đứng cạnh lưới trường.
- **Upload ảnh CHỈ bấm được khi đang ở chế độ Sửa** (chốt 2026-08-13, `docs/DECISIONS.md` #041) — ẩn hẳn nút "Chọn ảnh" (không chỉ `disabled`) lúc form ở chế độ xem, hiện lại khi bấm "Sửa". Nhất quán với mọi trường văn bản khác trong form — đổi lại từ `PatientAvatarUpload.tsx` bản đầu (cho phép upload độc lập với chế độ Sửa, chủ dự án phản hồi gây nhầm lẫn khi làm logo phòng khám theo đúng khuôn đó) — áp dụng cho mọi nơi upload ảnh từ nay, kể cả khi upload là request API riêng không đi qua nút "Lưu" của form.

### 9h. Danh sách trong ngày tải THEO LÔ khi cuộn (chốt 2026-10-22, `docs/DECISIONS.md` #251, mockup https://claude.ai/artifact/7UcUL7EkvP5jV7KjR3k15b)

Áp dụng cho "Bệnh nhân trong ngày" và "Thu ngân", và cho mọi danh sách trong ngày có thể phình tới hàng nghìn dòng sau này. Cuộn tới đâu tải tới đó (**không** số trang): `useInfiniteQuery` + `useInfiniteScrollSentinel` (tải trước ~8 dòng), mỗi lô **50 dòng cố định** (không có ô chọn cỡ trang). Bắt buộc:
- **Số liệu cả ngày lấy từ máy chủ, không đếm trên dòng đã tải**: thẻ KPI, số trên tab, dải tổng kết đều do API trả; lọc tab + tìm kiếm chạy ở máy chủ trên CẢ NGÀY (gõ xong chờ ~400 ms), đổi tab/từ khoá/ngày thì bảng về đầu nhưng giữ bảng cũ tới khi có dữ liệu mới (`keepPreviousData`) để ô tìm không mất tiêu điểm.
- **Chân bảng** dùng `InfiniteListFooter` ("Đang hiển thị X / Y dòng", "Đang tải thêm…", "Đã hiển thị hết", lỗi tải thêm giữ nguyên dòng đã có + nút "Thử lại") và `InfiniteScrollTail` trong vùng cuộn. **Chân bảng đặt NGOÀI vùng cuộn ngang** của bảng — đặt trong đó thì bị cắt mép phải khi màn hẹp hơn bề rộng tối thiểu của bảng (lỗi thật đã gặp).
- **Ô chọn đầu cột** chỉ chọn các dòng đã tải (`useRowSelection`), không có "chọn cả ngày". Xuất Excel vẫn xuất toàn bộ trong ngày.
- API phía sau: tham số `limit`/`cursor`/`tab`/`q`, con trỏ khoá (`packages/core/src/list-paging`); không truyền `limit` thì trả toàn bộ như trước.

## 10. Mẫu màn hình Cấu hình 2 cột (Two-panel Config Screen Pattern — chốt 2026-08-13)

Dựng mockup Artifact trước, chọn qua hỏi-đáp giữa 2 kiểu (đã chốt **Kiểu 2 — thanh nhóm + thẻ**), áp dụng lần đầu ở trang "Danh mục" (`/admin/catalog`, gộp `reference_catalog` + `geo` + cấu hình giờ phòng khám).

**Không phải mặc định/bắt buộc cho mọi trang Quản trị.** Đây là một mẫu bố cục có sẵn để dùng KHI PHÙ HỢP (nhiều màn hình con nhỏ, cùng bản chất "xem/quản lý danh mục hay cấu hình"). Việc một tính năng mới có mục sidebar riêng hay gộp vào một trang dạng này **do chủ dự án quyết định lúc tạo menu** — không tự ý gộp mọi trang Quản trị tương lai vào chung một hub "Cấu hình". Đã hỏi và chốt rõ điểm này (xem `docs/DECISIONS.md` #039) sau khi chủ dự án phản hồi "phân bố menu thế nào sẽ do tôi quyết định".

Cấu trúc (dưới `TopBar`, trong `content`):
1. **Thanh nhóm (pill bar)**: dải ngang `bg-slate-50 border-b border-slate-200`, mỗi pill là một nhóm màn hình con **thật đã có backend** — không dựng pill "Sắp có" cho tính năng chưa xây (khác cách làm ở sidebar chính, nơi mục chưa có backend đơn giản là không hiện — ở đây cũng vậy). Pill đang chọn: nền `bg-blue-600` chữ trắng bo tròn `rounded-full`; pill khác: nền trắng viền `border-slate-200` chữ `text-slate-500`. **Xuống dòng (`flex-wrap`) khi tràn hàng, KHÔNG cuộn ngang** (chốt 2026-09-05, đảo ngược cách làm cũ `overflow-x-auto`+`scroll-hover`) — cuộn ngang có rủi ro người dùng không biết còn pill ẩn bên phải, dẫn tới bỏ sót mục cấu hình; xuống dòng luôn hiện đủ mọi pill cùng lúc, đánh đổi chỉ là chiếm thêm chiều cao khi danh sách dài.
2. **Cột trái — danh sách màn hình con** (`w-56`–`w-60`, `border-r border-slate-200`): ô tìm kiếm nhỏ trên cùng (tuỳ chọn, chỉ cần khi danh sách dài); mỗi mục là icon Phosphor 15px + label, viền trái `border-l-2` trong suốt, khi active đổi `border-l-blue-600 bg-blue-50 text-blue-700 font-semibold`. Không dùng nền đặc kín hàng như menu sidebar chính (khác `Sidebar.tsx` — đây là điều hướng cấp 2, cần nhẹ hơn).
3. **Cột phải — nội dung màn hình đã chọn**: toolbar (tìm kiếm/toggle/nút hành động chính góc phải) + bảng dữ liệu, theo đúng style bảng đã chốt (`thead` `bg-slate-100 border-b-2 border-blue-600`) hoặc form theo mục 4.1 nếu màn hình đó là cấu hình dạng form (không phải danh sách).
4. **Khung phụ "Nhóm" (group sub-panel)** — CHỈ dựng thêm khi một màn hình con thật sự cần quản lý nhiều nhóm dữ liệu con **động** (số nhóm không cố định, có thể thêm mới qua UI). Khung này là cột hẹp (`w-52`, `border rounded-lg p-2 bg-slate-50` — kiểu Kiểu 2 đã chọn) nằm bên trái bảng dữ liệu, mỗi dòng nhóm hiện kèm số lượng mục (`count`), có "+ Thêm nhóm mới" dạng viền đứt nếu nhóm quản lý được qua UI. **Không dùng khung này khi màn hình con đã là danh mục cố định** (ví dụ Dân tộc và Quốc tịch mỗi cái đã là 1 mục riêng trong danh sách cấp 2 — không cần lồng thêm khung Nhóm bên trong nữa, tránh phân cấp thừa).
5. **Cột trái LUÔN hiện, kể cả pill chỉ có 1 màn hình con** — đã thử ẩn cột này khi chỉ có 1 mục (đỡ trống) nhưng chủ dự án phản hồi giữ nguyên cột trái, chỉ cần nội dung cột phải lấp đúng phần rộng còn lại (không chừa khoảng trống bên phải) — xem điểm 6.
6. **Nội dung cột phải không giới hạn `max-w` cứng** (ví dụ từng thử `max-w-2xl`/`max-w-3xl` cho form "Giờ làm việc" — để lại khoảng trống lớn bên phải, chủ dự án phản hồi "dãn ra hết bên phải và gần sát bên trái"/"còn trống quá nhiều") — form/bảng chiếm trọn `flex-1` của cột phải, dùng lưới 2 cột (mục 4.1) để lấp không gian thay vì ép hẹp lại bằng `max-w`.
7. **Mỗi nhóm trường trong 1 màn hình con bọc khung viền + badge riêng** — áp dụng Boxed Section Form Pattern (mục 9b) cho MỌI form ở cột phải có từ 2 nhóm cấu hình trở lên (ví dụ "Giờ làm việc theo tuần" và "Độ dài Slot" là 2 khung riêng, không gộp chung 1 khối), không chỉ dùng cho form hồ sơ bệnh nhân — khoanh vùng rõ ràng giúp phân biệt các phần cấu hình khác nhau trong cùng 1 màn hình.
8. **Chế độ "pill phẳng" — không cột trái (chốt 2026-08-15, `docs/DECISIONS.md` #045)**: khi mỗi pill đã tự là một màn hình lá (không có tập màn hình con bên trong), KHÔNG render cột trái (`w-56`–`w-60`) — nội dung cột phải chiếm hết phần còn lại ngay sau thanh pill, sát menu chính. Khác điểm 5 ở trên — điểm 5 nói về việc không ẩn cột trái khi 1 pill chỉ có 1 mục con (cấu trúc vẫn là "pill chứa danh sách mục"); điểm này là cấu trúc khác hẳn (pill KHÔNG chứa danh sách mục nào, bản thân pill = màn hình). Ví dụ áp dụng: `CatalogAdminPage` (`/admin/catalog`, 6 pill: Dân tộc/Phường-Xã/Tỉnh-Thành/Quốc tịch/Nguồn khách hàng/Loại khám). `ClinicConfigPage` vẫn dùng chế độ có cột trái (pill × nhiều mục con) — hai chế độ cùng tồn tại trong `ConfigScreenShell`, chọn theo việc pill đó có khai `items` hay không.
9. **Breadcrumb đoạn cuối PHẢI phản ánh đúng pill/mục đang chọn** (chốt 2026-08-15, bug thật đã xảy ra) — nếu trang dùng pill bar/danh sách cấp 2 để chuyển nội dung mà breadcrumb khai TĨNH một lần lúc mount (không phụ thuộc state đang chọn), bấm đổi pill/mục sẽ để breadcrumb đứng sai vị trí thực tế đang xem (vi phạm mục 8.2 "breadcrumb là định danh trang duy nhất"). Đoạn cuối `useBreadcrumb([...])` phải lấy `label` từ pill/mục đang active (`activePill.label`/`activeItem.label`), không phải hằng số cố định — cơ chế reactive đã có sẵn trong `useBreadcrumb` (so sánh theo nội dung `items`), chỉ cần truyền đúng giá trị theo state.

## 11. `truncate` bắt buộc đặt trên container block, không phải trên `<span>` rời (chốt 2026-08-28, bug thật lặp lại 2 lần)

Mẫu sai đã gặp 2 lần liên tiếp ở `WaitingCard`/`InProgressCard` (`apps/web/src/features/reception/queue-card.tsx`, `DoctorQueueButton.tsx`, `docs/DECISIONS.md` #088): tên + mã bệnh nhân viết thành 2 `<span>` rời trong 1 `<div className="min-w-0">`, class `truncate` đặt trên riêng `<span>` tên — không có tác dụng thật (`truncate` cần `overflow:hidden`+`white-space:nowrap` trên đúng phần tử có bề rộng bị giới hạn bởi flex/grid, một `<span>` con không tự nhận `min-w-0` từ cha). Hậu quả: tên bệnh nhân dài không bị cắt, đẩy badge cạnh bên (`flex-shrink-0`, ví dụ "Chờ lâu"/"Đang khám N phút") tràn ra ngoài khung thẻ, bị viền/bo góc của card cắt xén nhìn vỡ giao diện.

**Quy tắc**: khi một hàng flex có "cụm text co giãn" (tên, có thể kèm mã/nhãn phụ) đứng cạnh 1 phần tử cố định chiều rộng (`flex-shrink-0`, ví dụ badge trạng thái) — gộp TOÀN BỘ cụm text vào ĐÚNG MỘT container, đặt `min-w-0 truncate` ngay trên chính container đó (không đặt `truncate` riêng cho từng `<span>` con bên trong). Áp dụng cho mọi thẻ/dòng dữ liệu mới có cấu trúc tương tự (tên + mã + badge), không chỉ 2 component đã sửa.

## 12. Làm nổi bật trường bắt buộc chính; chọn Khoa/danh sách ngắn bằng thẻ; bảng trong dialog (chốt 2026-09-30, phản hồi trực tiếp "AI look")

- **Trường bắt buộc chính của màn hình** (ví dụ "Chẩn đoán bệnh (ICD-10)" ở màn khám) **trông như mọi ô khác**: nhãn `text-sm font-semibold text-slate-800` kèm `*` đỏ, ô viền thường, thiếu thì một dòng chữ ngắn dưới ô. Không khung nền xanh, không vạch màu bên trái, không dải hổ phách, không thanh tiêu đề tô đặc (chủ dự án chê, 28/12/2026). Mục đã chọn xếp thành một danh sách viền `slate-400`, chữ 15px, mã `text-blue-700`; dòng chính nền `bg-blue-100`, tên `font-semibold`, nhãn "Bệnh chính" dùng `StatusBadge`.
- **Danh sách lựa chọn NGẮN (Khoa, bác sĩ...) dùng thẻ chọn hiện sẵn, không dùng dropdown** khi nằm trong khung có `overflow-y-auto` (dialog): dropdown `Combobox` xổ xuống bị khung cuộn cắt/ẩn (bug thật ở `ReassignDoctorDialog.tsx`). Lưới `sm:grid-cols-2`, thẻ chọn theo token "Lựa chọn" mục 2.1 (chưa chọn `border-slate-300 hover:border-blue-400 hover:bg-brand-teal-tint`, đã chọn `border-brand-teal bg-brand-teal text-white`). `Combobox` vẫn dùng cho danh mục DÀI hoặc nằm ngoài khung cuộn.
- **Dialog chọn nhiều dòng kèm số lượng/cờ (ví dụ `RefundDrugItemsDialog.tsx` "Hoàn tiền thuốc") dạng BẢNG** (header `border-b-2 border-blue-600 bg-slate-100`, đường kẻ giữa các hàng, dải tổng cuối bảng) — không xếp mỗi dòng một thẻ viền + khung tím icon tròn (nhìn "AI look"). Số tiền quan trọng dùng `text-2xl font-bold tabular-nums`, không dùng khung màu bao quanh.

## 13. In ấn — chọn khổ giấy (chốt 2026-10-06, `docs/DECISIONS.md` #211)

- Mọi chứng từ in dùng `shared/print/PrintDocument` + nút `PrintButton` (không viết `window.print()` + header riêng từng màn). Bấm "In phiếu" mở **hộp thoại chọn khổ** (thẻ chọn 2 cột, khổ mặc định chọn sẵn, Enter để in, Esc huỷ) — **KHÔNG dùng menu thả xuống có mũi tên** (bị cắt ở mép dưới màn hình, khó thấy; phản hồi trực tiếp chủ dự án). Chứng từ chỉ có 1 khổ thì in thẳng.
- **Tờ in ẩn luôn gắn thẳng vào `body`** (#368): `PrintDocument` tự làm. Tờ in không dùng `PrintDocument` thì bọc `PrintPortal`; nhiều tờ trong một lần in thì bọc `PrintStack`. Đừng tự đặt `.print-area` trong khung `relative` hay trong hộp thoại: tờ in sẽ lệch, mất đầu trang. Kiểm bằng PDF, không chỉ xem trước.
- **Báo cáo** (chốt 05/11/2026, #287): MỌI báo cáo có nút "Xuất Excel" và nút "In" cạnh nhau ở thanh trên. "In" dùng `PrintButton documentType="REPORT"` + `PrintDocument` (loại chứng từ dùng chung, A4) trong tệp tên `*PrintView.tsx`; tờ in hiện sẵn trên màn hình (`display="screen"`) bọc trong `.print-stack` (nhiều tờ, ngắt trang giữa các tờ) và `print:block`; nút gọi `window.print()`. Tờ in một chi nhánh nên vừa một trang A4 (siết khoảng cách dọc, mẫu: `DailyReportPrintView`).
- Cụm nút chọn số lượng trong khung hẹp (ví dụ "Số liên") xếp `grid grid-cols-3` dưới nhãn, `whitespace-nowrap` — không đặt cạnh nhãn dài trong khung 380px (vỡ chữ).

## 14. Giao diện chi nhánh & bảng dạng lưới (chốt 14/10/2026, `docs/DECISIONS.md` #233, phản hồi trực tiếp chủ dự án)

- **Công ty 1 chi nhánh: không cột/ô/tab/nhãn chi nhánh nào.** Quyết định hiện bằng `showBranchInfo(user)` (`features/branch/branch-visibility.ts`: được gán ≥ 2 chi nhánh HOẶC `user.multiBranchCompany`); chỉ bộ chuyển/màn chọn chi nhánh dùng `hasMultipleBranches(user)` (số được gán). Không tự đếm `user.branches.length` để quyết định hiện nhãn trên chứng từ.
- **Tên chi nhánh luôn có thể dài** (tối đa 100 ký tự): ô/bảng/chip cắt chữ bằng `truncate` + `title` (chip dùng `BranchChip`, `max-w-[180px]`); khung thông tin và hộp thoại cho `break-words` (xuống dòng) — không để tên dài làm vỡ bố cục. Bản in thì xuống dòng, không cắt.
- **Chứng từ thuộc chi nhánh khác**: vẫn hiện số phiếu + số tiền + `BranchChip otherBranch` (tông hổ phách) nhưng KHÔNG làm đường dẫn/nút mở (máy chủ trả 404); dùng `useIsOtherBranch(branchId)` (`features/branch/BranchChip.tsx`), nút icon `disabled` kèm `title` giải thích. Mở bằng đường dẫn trực tiếp thì `RecordLoadError` → trang "Không có quyền xem nội dung này".
- **Bảng dạng lưới (`div role="table"` + `gridTemplateColumns`)**: dòng tiêu đề và dòng dữ liệu phải dùng CÙNG `gridTemplateColumns` VÀ CÙNG `gap-x-*` — lệch khoảng cách làm tiêu đề trôi dần so với nội dung (lỗi thật ở báo cáo hao hụt, 14/10/2026).
- **Dải số tổng hợp** luôn dùng `StatCardRow` (một dải liền, chia bằng vạch mảnh, màu nằm ở chữ số). KHÔNG dùng thẻ viền bo + thanh màu bên cạnh (chủ dự án từ chối lần nữa 14/10/2026, trùng mục 12). Mỗi ô giữ gọn một dòng: nhãn nêu nội dung, giá trị chỉ là số ("1 / 0"), không viết câu dài vào ô giá trị.
- **Báo cáo cùng nhóm gộp thành tab của một trang** (`TabBar variant="underline"`, tab nhớ trong `?tab=`) thay vì thêm menu riêng khi chủ dự án chốt như vậy (ví dụ "Hao hụt điều chuyển" nằm trong "Báo cáo Nhập-Xuất-Tồn"); đường dẫn cũ giữ lại và chuyển hướng.
- **Báo cáo gộp nhiều chi nhánh (Đợt 3, chốt 15/10/2026, `docs/DECISIONS.md` #235)**: bộ chọn "Phạm vi" nằm trong thanh lọc của từng báo cáo (cạnh "Từ ngày / Đến ngày"), dùng DUY NHẤT `ReportScopeControl` + `useReportScope` (`features/branch/`) — ghép `SegmentedToggle` (3 lựa chọn) và `MultiSelectCombobox` (khi "Chọn chi nhánh"), không dựng bộ chọn riêng từng trang. Dòng "Đang xem …" dùng `ReportScopeSummary` với `BranchChip`. Chỉ render khi tài khoản có quyền `company_report.read` ở công ty ≥ 2 chi nhánh; cột/bảng "Chi nhánh" chỉ hiện khi báo cáo gộp từ 2 chi nhánh trở lên (`isMultiBranchScope`). Quỹ/chứng từ chi nhánh khác chỉ xem: dải hổ phách `border-amber-300 bg-amber-50`, không có đường mở phiếu.

## 15. Màn đăng nhập và kiểm tra giao diện đa kích thước màn hình (chốt 16/10/2026, `docs/DECISIONS.md` #240, mockup https://claude.ai/artifact/6D99jqn8SbB6pHF2FemVDA đã duyệt)

**Màn đăng nhập** (`features/auth/LoginPage.tsx`): màn hình lớn là MỘT CỬA SỔ chia đôi nổi giữa nền (không full màn hình): panel trái `bg-brand-teal-tint` (logo, câu giới thiệu, "Một lượt khám đi qua" 5 bước có dấu check teal) + cột form căn giữa; nền phía sau là biểu tượng y khoa lơ lửng (`LoginBackdrop.tsx`, chỉ animate `transform`, tự dừng khi máy bật "giảm chuyển động"). Ô nhập kiểu "nền xám nhạt" có biểu tượng đầu ô (`LoginFields.tsx`) — CHỈ cho màn đăng nhập, các form nghiệp vụ giữ kiểu viền ở mục 4.1c. Nhãn vẫn ở TRÊN ô. Khoá tạm có đếm lùi "Tài khoản bị khoá. Thử lại sau mm:ss" trên MỘT dòng; Caps Lock có nhắc; điện thoại là màn đầy đủ không nền, header chỉ logo + tên + "Phần mềm quản lý phòng khám", không có dòng "Nhấn Enter". Chưa làm: ảnh nền do phòng khám tự tải (làm sau).

**Mốc màn hình lớn `desktop:`** (`@custom-variant` ở `app/index.css`) = rộng ≥ 900px VÀ cao ≥ 560px. Dưới mốc này (điện thoại dọc/ngang, máy tính bảng dọc) dùng bố cục một cột (cột 480px giữa trang). Lý do: `md:` (768px) làm cột form bị bó ~250px ở máy tính bảng dọc và bắt điện thoại nằm ngang (cao ~390px) dùng bố cục máy tính. Kích thước cửa sổ tăng theo màn: 1000px (<1920) → 1120px (≥1920, 24 inch Full HD) → 1280px (≥2560, 27 inch QHD), qua biến CSS `--login-w`/`--login-h` (KHÔNG xếp chồng `md:max-w` với `min-[1920px]:max-w` — lớp `md:` đè lên do thứ tự CSS), biểu tượng nền nhân hệ số `--s` (1 → 1,25 → 1,5).

**Quy tắc kiểm đa kích thước cho MỌI giao diện mới** (khách dùng 24 inch, 27 inch, laptop 13–15 inch phóng 125%, siêu rộng, 4K — không chỉ máy dev): trước khi báo xong, mở ở tối thiểu **1280×720, 1366×657, 1536×730, 1920×969, 2560×1300, 3440×1440** và kiểm: không cuộn ngang trang, không có cột/chữ bị cắt cứng, không bị bó hẹp, căn giữa/cân hai bên. Hai nguyên nhân hay gặp: (1) **cột lưới px cứng** có tổng > ~1000px (vừa 1920px nhưng vỡ ở 1280–1536px) — dùng `minmax(Npx, Xfr)` để cột co giãn, tổng tối thiểu ≤ ~900px; (2) vùng `overflow-x-hidden` che mất nội dung thay vì cuộn. Bộ kiểm tự động toàn app (Playwright, đo tràn ngang/tràn phải/chữ bị cắt/trang trắng/lỗi JS ở 10 cỡ) đã chạy lần đầu 16/10/2026 — kết quả và việc còn lại ở `docs/DECISIONS.md` #240.

### 15a. Thanh tab tràn chỗ — `OverflowTabs` (chốt 17/11/2026, `docs/DECISIONS.md` #300)

**Thanh tab trong màn làm việc KHÔNG cuộn ngang** (cuộn ngang chỉ còn là đường dự phòng của `TabBar` kiểu cũ ở trang khác). Dùng `shared/ui/OverflowTabs.tsx`: mỗi tab khai báo `label` (đầy đủ), `shortLabel`, `priority` (nhỏ ở lại lâu); thiếu chỗ thì tab ưu tiên thấp vào nút "Thêm ▾", tab đang chọn luôn hiện, chấm xanh cạnh "Thêm" khi trong menu có tab đang có số. Không tự viết thanh tab `overflow-x-auto` mới cho màn làm việc; thêm tab mới chỉ cần khai báo `priority`. Kiểm bằng `scripts/ui-audit/consultation-tabs-check.cjs`.

### 15b. `ConfirmDialog` — hộp thoại xác nhận DÙNG CHUNG (chốt 16/10/2026, phản hồi "AI look, nhiều chữ")

**Cấm viết tay hộp xác nhận kiểu cũ** ("tiêu đề nhỏ + đoạn chữ xám dài + 2 nút"). Dùng `shared/ui/ConfirmDialog.tsx`: `ModalHeader` (biểu tượng + TÊN HÀNH ĐỘNG ngắn + nút đóng; `tone="danger"` = biểu tượng đỏ cho ngưng/ẩn/xoá) → các dòng `nhãn | giá trị` có đường kẻ (đối tượng bị tác động, tình trạng) → ô nhập bổ sung (`children`, ví dụ "Lý do") → lỗi inline → MỘT dòng `note` hậu quả bên trái + nút bên phải. Quy tắc chữ: tiêu đề là hành động ("Ẩn mẫu", "Mở khoá tài khoản"), không hỏi "...?"; đối tượng đưa vào dòng thông tin chứ không nhét vào câu; hậu quả ≤ ~40 ký tự. Esc đóng. Đã chuyển: Mở khoá, Vô hiệu hoá tài khoản, Ẩn/Ngưng/Xoá ở các danh mục (mẫu lời dặn, chi nhánh, ca làm việc, mặt hàng, kho, mục danh mục, đơn thuốc mẫu, nhà cung cấp, vai trò, bản mẫu in).

## 16. Chuẩn độ đậm chữ (chốt 16/10/2026, `docs/DECISIONS.md` #240 — chủ dự án: "độ đậm phải theo MỘT chuẩn, ưu tiên nét chữ SẮC, đậm quá gây vỡ nét")

**Nguyên tắc**: chữ tiếng Việt có dấu ở cỡ nhỏ mà quá đậm thì dấu dính vào chữ, nét bị "vỡ". Vì vậy **TỐI ĐA `font-semibold` (600) trên giao diện màn hình**. KHÔNG dùng `font-bold`/`font-extrabold`/`font-black` (700–900) và `fontWeight` ≥ 700 — ESLint chặn (`no-restricted-syntax` ở `eslint.config.js`); CSS nền ở `app/index.css` cũng hạ `<b>`/`<strong>`/`<th>` về 600. **Nhấn mạnh bằng cỡ chữ, màu và khoảng cách, KHÔNG bằng độ đậm.** Bản IN (`*PrintView.tsx`, `shared/print/PrintDocument.tsx`) được miễn: chứng từ in cần chữ đậm thật (ví dụ chỉ số xét nghiệm vượt mức phải in đậm) — và CSS in giữ 700 cho `<b>`/`<strong>`/`<th>`.

**Thang 3 mức**: `font-normal` 400 (đoạn mô tả, ghi chú, dòng phụ) · `font-medium` 500 (giá trị trong bảng, nút, mục điều hướng, chữ cần chắc hơn một chút) · `font-semibold` 600 (MỌI chữ cần nhấn: tiêu đề, đầu cột, tên chính, nhãn, badge, số liệu nổi bật). **Giá trị trong ô nhập là ngoại lệ: `font-normal` 400** (xem bảng và ghi chú ngay dưới).

**Theo vai trò** (cỡ / độ đậm / màu):

| Vai trò | Cỡ | Độ đậm | Màu |
|---|---|---|---|
| Tiêu đề trang (`h1`) | `text-xl` (20px) | semibold | `text-slate-900` |
| Tiêu đề hộp thoại (`ModalHeader`) | `text-[17px]` | semibold | `text-slate-900` |
| Tiêu đề khối/thẻ | `text-[15px]` | semibold | `text-slate-900` |
| Nhãn khối nhô trên khung (`BoxedSection`), tiêu đề nhóm viết hoa | `text-[11px]`–`text-xs`, `uppercase tracking-wide` | semibold | trắng trên xanh / `text-slate-700` |
| Đầu cột bảng (ĐỔI 12/12/2026, #340) | `text-[13px]`, KHÔNG viết hoa, canh như dữ liệu của cột | semibold | `text-slate-700` |
| Ô bảng — chữ CHÍNH (tên, nội dung chính) | `text-sm` | semibold | `text-slate-900` |
| Ô bảng — giá trị thường (SĐT, ngày, số) | `text-sm` | medium | `text-slate-700` |
| Ô bảng — dòng phụ/meta | `text-xs` | normal | `text-slate-500` |
| Mã định danh (link) | `text-sm` | medium | `text-blue-600` |
| Nhãn trường (`label`) | `text-sm` | semibold | `text-slate-800` |
| Giá trị trong ô nhập | `text-[15px]` | normal | `text-slate-900` |
| Badge trạng thái | `text-[11px]` | semibold | theo tín hiệu |
| Nút (`Button`) | `text-sm` | medium | theo variant |
| Mục sidebar | `text-sm` | medium (đang chọn: semibold) | — |
| Số liệu nổi bật (KPI, tổng tiền) | `text-xl`–`text-2xl` + `tabular-nums` | semibold | `text-slate-900` |
| Đoạn mô tả, ghi chú, trợ giúp | `text-sm`/`text-xs` | normal | `text-slate-600`/`text-slate-500` |

**Giá trị trong ô nhập = `font-normal` 400 (chốt 22/10/2026, `docs/DECISIONS.md` #246 — chủ dự án: "nét chữ ô nhập vẫn đậm, nhìn vỡ nét"; ĐÃ ÁP DỤNG toàn app cùng ngày: ~140 chỗ ở 86 file + luật `index.css`; `weight-audit` có vai trò "giá-trị-ô-nhập" mong đợi 400)**. Nhãn trường vẫn semibold. Đo thật bằng Chrome: 400 nét mảnh, sắc hơn rõ rệt so với 600.

**Lưu ý hiển thị thật (phát hiện 16/10/2026, đo bằng Chrome thật trên Windows)**: font hệ thống Segoe UI KHÔNG có bậc 500, nên `font-medium` (500) hiển thị GIỐNG HỆT `font-semibold` (600) — chỉ còn 2 mức nhìn thấy (400 và ≥500). Vì thế **chữ trong ô bảng danh sách dùng 400** (tên, mã, SĐT, ngày...; `app/index.css` có luật `@media screen` hạ mọi `font-medium/semibold` màu slate/blue trong `[role=cell]`/`td` về 400, trừ số liệu `tabular-nums`, badge `rounded`, chữ `uppercase`, `button`), phân cấp bằng MÀU (tên `text-slate-900`, giá trị thường `text-slate-600`) và cỡ chữ; số tiền giữ semibold. Chủ dự án: "tên trong các danh sách quá đậm nét".

**Font Be Vietnam Pro (chốt 30/11/2026, `docs/DECISIONS.md` #314)**: font của app là Be Vietnam Pro, đóng gói trong app (KHÔNG gọi Internet). Be Vietnam Pro rộng hơn ~7% và chữ x cao hơn 6% so với Segoe UI nên `index.css` đặt `html { font-size-adjust: 0.5 }` (chữ về đúng tầm cũ, áp cho cả cỡ px cố định) — **KHÔNG giảm cỡ lẻ từng chỗ để bù font** (cộng dồn sẽ quá nhỏ). Trên MÀN HÌNH `font-semibold`/`<b>`/`<strong>`/`<th>` hiển thị Medium (500), khi in giữ đậm thật. Bảng cột cố định: dựng khuôn cột và độ rộng tối thiểu từ MỘT danh sách bằng `shared/ui/grid-columns.ts` (`buildGridColumns`/`fixedTableMinWidth`), KHÔNG khai `minWidth` riêng. Kiểm: `FONT_AUDIT=1`, `WRAP_AUDIT=1` của `scripts/ui-audit/layout-audit.cjs`.

**Bộ lọc dạng popup (chốt 30/11/2026, `docs/DECISIONS.md` #315)**: màn có TỪ 3 Ô LỌC TRỞ LÊN không trải ô lọc thành nhiều dòng — dùng `shared/ui/FilterPopover.tsx` (nút "Bộ lọc" + số đếm + hộp xổ dưới nút, `FilterChips` dưới thanh công cụ) và `shared/ui/CollapsibleSearch.tsx` (kính lúp xổ ngang) thay cho ô tìm kiếm rộng. Ô lọc vẫn áp dụng ngay khi chọn; chip "Kỳ" luôn hiện. Màn mới có ≥ 3 ô lọc PHẢI dùng cách này.

**Thẻ KPI** (vd `ReceptionListPage.tsx`): nền trắng + viền `slate-200` mảnh, KHÔNG đổ bóng, KHÔNG nền pha màu mờ (`bg-*-50/30`); màu chỉ ở ô biểu tượng nền ĐẶC (`bg-amber-500`... chữ trắng), con số `text-slate-900`.

**Kiểm tra**: đo độ đậm THẬT bằng `getComputedStyle` (script `weight-audit`: gom `font-weight` theo vai trò — tiêu đề, đầu cột, ô bảng, nhãn, nút — trên các trang chính); kết quả mong đợi: KHÔNG có giá trị ≥ 700 ngoài bản in. Lần đo đầu 16/10/2026 trước khi chuẩn hoá: 220 ô bảng và 155 đầu cột ở 700; sau chuẩn hoá: tối đa 600. UI mới phải đối chiếu bảng trên trước khi báo xong — không tự chọn độ đậm theo cảm tính.

## 17. Mọi lỗi phải dẫn về một màn thông báo cụ thể, không lộ mã hay lỗi thô (chốt 23/10/2026, `docs/DECISIONS.md` #255)

Quy tắc (chủ dự án): **không chỉ trang 404 — tổng quát mọi lỗi trên ứng dụng đều phải trỏ về một màn thông báo cụ thể, không hiện code lộ hoặc lỗi thô.**

- **Phạm vi**: URL lạ / bản ghi không tồn tại, không đủ quyền, hết phiên, lỗi máy chủ (5xx), mất mạng / quá thời gian, ngoại lệ không lường trước khi hiển thị, lỗi nhập/lưu biểu mẫu, lỗi tải tệp / in / xuất.
- **Mỗi lỗi** có một màn (hoặc khối) thông báo CỤ THỂ bằng tiếng Việt dễ hiểu: nói chuyện gì đã xảy ra và làm gì tiếp, kèm nút dẫn tới một trang có thật.
- **Tuyệt đối không hiện** ra người dùng cuối: mã lỗi (`NOT_FOUND`, `500`, `ECONNRESET`…), thông điệp thô của máy chủ/thư viện, dấu vết ngăn xếp, JSON thô, tiếng Anh mặc định, trang trắng, màn lỗi mặc định của `react-router`.
- Màn hình mới không được thêm trang/khối kiểu 404 hay mã lỗi thô; dùng thành phần lỗi dùng chung (`ErrorBanner`, `RecordLoadError`, `AccessDeniedState`, `SaveErrorBanner`) cho tới khi có bộ thiết kế mới.
- **Đã chốt (23/10/2026)**: lỗi ĐIỀU HƯỚNG (URL lạ, bản ghi không tồn tại, không có quyền, hết phiên, ngoại lệ không lường trước) → màn thông báo TOÀN TRANG có nút dẫn về trang có thật; lỗi trong MỘT THAO TÁC (mạng, 5xx, kiểm tra hợp lệ lúc lưu/tải) → HỘP thông báo đè lên trang, GIỮ NGUYÊN dữ liệu đang nhập (không được làm mất dữ liệu người dùng nhập dở).
- **Đã làm**: màn lỗi toàn cục — `shared/ui/AppErrorScreen.tsx` (3 loại: không lường trước / phần mềm vừa cập nhật / không kết nối được; hai nút "Tải lại trang" + "Về trang chủ"), `AppErrorBoundary` (lớp bắt lỗi gốc), `RouteErrorScreen` (`errorElement` của router; lỗi ở một trang chỉ thay vùng nội dung, giữ thanh bên/thanh trên), `shared/errors/app-error.ts`. Mọi ngoại lệ giao diện mới PHẢI đi qua các thành phần này; không viết màn lỗi riêng, không hiện `error.message` thô.
- **Đã làm tiếp (23/10/2026, #255)**: `NotFoundPage` thành màn thông báo `kind="notFound"` (không còn kiểu 404); `SystemFailureDialog` (hộp thông báo lỗi hệ thống giữ dữ liệu — mất mạng/máy chủ chưa bật/5xx, gắn ở `MutationCache` nên phủ mọi `useMutation`; lỗi nghiệp vụ 4xx vẫn hiện tại chỗ) — **từ 31/10/2026 (#273)** bố cục: ô biểu tượng nền nhạt (cam = lỗi tạm thời, đỏ = 5xx) + tiêu đề + MỘT câu dẫn + ba dòng thông tin có biểu tượng tròn nhỏ, chỉ nút "Đóng"; nội dung ở `shared/errors/system-failure-content.ts`, KHÔNG quay lại đoạn chữ dài trong `ConfirmDialog`; thông điệp lỗi từ máy chủ luôn qua `friendlyApiMessage` (`shared/api/api-message.ts`) nên không bao giờ lộ tiếng Anh/kỹ thuật; lời nhắn hết phiên ở màn đăng nhập; khung báo tĩnh `#boot-fallback` khi mã khởi động không tải được; nginx/Caddy trả JSON/HTML tiếng Việt khi máy chủ ứng dụng chưa lên.
- **Trang biểu mẫu dài MỚI (31/10/2026, #274)**: thêm đường dẫn của trang vào `UNSAVED_GUARD_ROUTES` (`shared/hooks/unsaved-changes.ts`) để người dùng được hỏi lại khi rời trang lúc còn dữ liệu nhập dở; trang tự lưu nháp (màn khám) thì KHÔNG thêm. Form lưu bằng `useMutation` thì cờ tự xoá khi lưu thành công — KHÔNG gọi API ghi bằng cách khác (sẽ bị hỏi nhầm).
- **Chưa làm**: nút "Sao chép thông tin kỹ thuật gửi hỗ trợ"; mẫu hộp giữ dữ liệu cho lỗi 4xx (hiện hiện tại chỗ, chờ chủ dự án xác nhận); chống ghi trùng khi mạng đứt giữa chừng (`docs/DECISIONS.md` #256).

### 17b. Checklist xử lý lỗi cho MỌI chức năng mới — AI TỰ làm, không đợi nhắc (chốt 23/10/2026, chủ dự án: "từ sau phát triển chức năng mới hãy luôn chủ động bắt lỗi và gán màn hình lỗi tương ứng, không cần tôi nhắc")

Chưa làm đủ các mục dưới đây thì chức năng CHƯA xong, không được báo hoàn thành:

1. **Tải dữ liệu** (danh sách, chi tiết, báo cáo): có trạng thái lỗi — `ErrorBanner` kèm "Thử lại"; truyền `error={query.error}` để thiếu quyền được ghi đúng lý do (#376). Biểu mẫu cần danh mục để chọn thì gắn `FormDataErrorBanner` (hộp thoại che trang thì gắn cả trong hộp). Câu "Chưa có..." chỉ hiện khi `isSuccess`. Lệnh đọc công tắc của trang cũng phải xét lỗi. Mở MỘT bản ghi theo id thì dùng `RecordLoadError` (404/403 → `AccessDeniedState`, không tiết lộ bản ghi có tồn tại hay không).
2. **Thao tác ghi** (lưu, duyệt, huỷ, thu tiền, xuất, in, tải tệp…): bắt lỗi, hiện thông báo tiếng Việt CỤ THỂ nói chuyện gì xảy ra và làm gì tiếp (`SaveErrorBanner` cho form; hộp thông báo giữ dữ liệu khi có), GIỮ NGUYÊN dữ liệu đang nhập, không để nút kẹt trạng thái "đang xử lý". Xung đột phiên bản (`version`) có nút tải lại dữ liệu mới.
3. **Route mới**: nằm trong nhóm `AppShell` ở `app/router.tsx` thì tự có màn lỗi trong vùng nội dung; route NGOÀI nhóm đó (như `/login`) phải tự gắn `errorElement: <RouteErrorScreen />`. Không tạo `ErrorBoundary`/màn lỗi riêng.
4. **Không hiện** `error.code`, thông điệp thô của thư viện/mạng, JSON, stack trace; chỉ hiện `ApiError.message` khi đó là thông điệp tiếng Việt do máy chủ chủ đích trả cho người dùng, lỗi mạng/5xx dùng câu thân thiện cố định. Không `catch {}` rỗng, không để lỗi thành trang trắng.
5. **Kiểm bằng Chrome thật** các trạng thái lỗi của chức năng đó (chặn hoặc giả lập phản hồi lỗi 4xx/5xx/mất mạng/ngoại lệ khi hiển thị, như `scratchpad` phiên 23/10/2026), không chỉ đường chạy đúng; ghi kết quả vào báo cáo hoàn thành.

---

## 18. Trang Tổng quan (dashboard) — phong cách mềm, hướng B (chốt 04/11/2026, `docs/DECISIONS.md` #283)

**Phạm vi CHẶT: chỉ các trang Tổng quan** (Tổng quan thu ngân, Tổng quan chủ phòng khám và các bản Tổng quan sau này: lễ tân, bác sĩ, "Toàn hệ thống"). **KHÔNG áp dụng cho trang khác** của ứng dụng (danh sách, form, báo cáo, hộp thoại...) — chủ dự án nói rõ "không đổi gì" ở các trang khác; các trang đó giữ nguyên kiểu ở mục 2–17. Muốn mở rộng phải hỏi lại.

- **Bộ thành phần riêng** `shared/ui/dashboard/`: `DashboardSurface` (nền `bg-slate-100` bao trang), `DashboardPanel` (khối), `DashboardTotalRow` (dòng tổng), `DashboardKpiRow` (dải KPI), `InitialsAvatar` (ô tròn chữ cái đầu), `BarStrip` (dải cột theo giờ). Trang Tổng quan mới PHẢI dùng lại, không tự viết khung. Không dùng `StatCardRow`/thẻ viền cũ ở trang Tổng quan.
- **Khối**: `rounded-2xl bg-white px-6 py-5`, **không viền, không bóng, không thanh tiêu đề tô nền**; tiêu đề `text-base font-semibold` nằm trong khối, phụ đề `text-sm text-slate-500`, liên kết phụ ở góc phải. Các khối cách nhau `gap-4`/`gap-5`.
- **Dải KPI**: mỗi chỉ số một khối riêng, ô biểu tượng `size-8 rounded-[10px]` tô nhạt theo tông (amber/emerald/rose/blue/violet), số `text-[32px] font-semibold` màu trung tính; **đúng một ô "chốt hạ" (Thực thu) nền `bg-blue-600` chữ trắng**.
- **Bảng/danh sách trong khối**: không kẻ ô, đầu cột `text-xs uppercase text-slate-400`, kẻ ngang mảnh `border-slate-100` hoặc hàng bo `rounded-xl` khi rê chuột; dòng tổng là ô `rounded-xl bg-slate-50` (`bg-blue-50` cho số chốt). Tên người dùng ô tròn chữ cái đầu. Số tiền ghi **không hậu tố "đ"**.
- **Nút/viên trong trang Tổng quan**: nút dùng `Button` dùng chung kèm `rounded-full!` (và `ring-0!` cho nút phụ trên nền xám); nhãn đếm là viên `rounded-full` nền nhạt. Không tự viết `<button>` tay.
- **Màu số tiền**: tiền chờ thu amber, tiền vào emerald, tiền ra rose, số chốt blue — như mục 2.1 nhưng gắn vào con số/ô biểu tượng, không tô nền cả khối.
- Số chỉ tải khi vào trang / bấm "Làm mới" (nút ghi giờ chụp số); đủ 4 trạng thái (Skeleton bo `rounded-2xl`, trống, lỗi có "Thử lại", đủ dữ liệu); kiểm 1280/1440/1920 và 768.
