# Bàn giao 25/12/2026: xong khung N9 và nhóm menu "Liên thông"

## Trạng thái

- Đã push `master` đến `ee6b36c8`, CI xanh. Chưa phát hành (bản mới nhất `0.10.3`).
- **Gói Nhi đã viết xong mọi phần trong kế hoạch** (N0–N5, N7–N9, N-HT; N6 chuyển sang gói Sản phụ khoa).
- **N9 (#353)**: khung liên thông tiêm chủng quốc gia và nhóm menu "Liên thông" xong, **mới thử với máy chủ giả**.
- Không có việc nào đang làm dở.

## N9 còn lại, cần tài khoản và tài liệu API từ Sở Y tế

1. Đối chiếu tên trường đăng nhập và token (`username`/`password` đang là giả định), cấu trúc trả lời lỗi.
2. Hỏi cách gửi mũi tiếp theo cho người đã có, cách sửa mũi đã gửi, cách chống gửi trùng khi hệ thống trả lời quá giờ chờ.
3. Hỏi danh sách kháng nguyên và cách khai IP cho máy chủ tại phòng khám (thường không có IP cố định).
4. Tới khi thử được thật, phòng khám vẫn phải nhập thẳng lên hệ thống quốc gia; cần nói rõ khi bán gói Tiêm chủng.

## Việc kế tiếp

Chưa có việc được giao. Đề xuất: phát hành `0.11.0` gom các thay đổi sau `0.10.3` (danh sách ở `docs/SO-DO-CHUC-NANG.md` mục 6). Trước khi phát hành, chạy lại `role-access-sweep.cjs` đủ mọi màn: lượt 25/12 dừng giữa chừng do hết RAM, mới quét đủ 7 vai trò cho hai màn liên thông.

## Chờ chủ dự án trả lời

- Có phát hành `0.11.0` không.
- Phím tắt hai nhóm còn lại (#346); nâng giới hạn nhập 2.000 mặt hàng mỗi lần; cách chia lãi gộp của gói dịch vụ.
- Cảnh báo thiếu hàng ở hộp bán gói nhanh; nhiệt độ bảo quản vắc-xin; nhãn "Hoàn tiền mặt"; ẩn số chuyển khoản ở bước 1 chốt ca.
- Kiểm tự động menu mới có trong sơ đồ chức năng; file giới thiệu sản phẩm.
- Bác sĩ nhi đối chiếu số liệu WHO và ngưỡng vòng đầu ±5; giấy phép mã ATC của WHO; số hỗ trợ và thông tin bản quyền; chữ ký điện tử bệnh án (mốc 31/12/2026).

## Bẫy

- **Máy dev chỉ có 7,8 GB RAM.** Full test API: tắt máy chủ kiểm và Chrome, chạy lần lượt `npx vitest run --shard=N/4 --maxWorkers=3` với N = 1 đến 4 (khoảng 30 phút, trông như treo nhưng vẫn chạy). Tối đa 2 kịch bản Chrome cùng lúc.
- **Thêm nhật ký** phải có nhãn tiếng Việt cho cả hành động (`packages/shared/src/audit/action-labels.ts`) và loại bản ghi (`entity-type-labels.ts`). Chạy trước `npx vitest run src/common/audit-labels-coverage.spec.ts` trong `apps/api`, chỉ vài giây.
- **Kịch bản Chrome**: build rồi chạy API `PORT=3001 COOKIE_SECURE=false node dist/main.js` (từ `apps/api`) và web `VITE_DEV_API_PROXY=http://localhost:3001 npx vite preview --port 5174 --host 0.0.0.0`.
- `vaccination-interop-check.cjs` tự dựng máy chủ quốc gia giả ở 127.0.0.1. Không gọi hệ thống quốc gia thật khi kiểm.
- Dữ liệu cho kịch bản: `scripts/ui-audit/audit-seed.cjs base|partner|history`. `partner` bật công tắc "Dùng đối tác xét nghiệm", xong phải tắt lại. Kịch bản đối chiếu tiền phải chạy một mình.
- `apps/web/public/config.json` để ở công ty thử `01a269a1-afaa-725a-af13-567938a5b813` (`dev.admin`), không trả về Hòa Hưng. Dữ liệu `KIEM*` chỉ tạo ở công ty này.
- `scripts/ui-audit` nằm ngoài phạm vi ESLint.
