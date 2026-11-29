import { z } from 'zod';

/**
 * Hợp đồng dùng chung của hộp thoại "Nhập Excel" nhiều bước (docs/DECISIONS.md #306). Bước 1 gọi `import/inspect` để liệt kê sheet và nhận diện cột (chưa đọc dữ liệu
 * nghiệp vụ, chưa chạm CSDL); các bước sau là `import/preview` và `import/commit` của từng chức năng.
 */

/** Một sheet trong file: `usable=false` khi không thấy dòng tiêu đề hợp lệ (kèm `note` giải thích). */
export const importSheetInfoSchema = z.object({
  name: z.string(),
  rowCount: z.number().int(),
  usable: z.boolean(),
  note: z.string().optional(),
});
export type ImportSheetInfo = z.infer<typeof importSheetInfoSchema>;

/** Một cột trong file: `target` là tên cột của hệ thống mà nó được nhận diện thành, `null` = không có cột tương ứng (bỏ qua). */
export const importColumnInfoSchema = z.object({
  header: z.string(),
  target: z.string().nullable(),
  required: z.boolean(),
  /** Giải thích ngắn khi `target=null` (ví dụ đối tác đã ngừng dùng); vắng = "không có cột tương ứng". */
  note: z.string().optional(),
});
export type ImportColumnInfo = z.infer<typeof importColumnInfoSchema>;

export const importInspectResponseSchema = z.object({
  /** `true` = người dùng chọn một sheet để nhập (file có nhiều sheet độc lập); `false` = các sheet đi kèm nhau, đọc tất cả. */
  selectable: z.boolean(),
  sheets: z.array(importSheetInfoSchema),
  /** Sheet đang được nhận diện cột (sheet chính hoặc sheet được chọn); `null` khi file không có sheet dùng được. */
  sheet: z.string().nullable(),
  columns: z.array(importColumnInfoSchema),
  /** Nhãn cột bắt buộc còn thiếu ở sheet đang xem. */
  missing: z.array(z.string()),
  /** Nhãn mọi cột bắt buộc của sheet — để giải thích khi thiếu. */
  required: z.array(z.string()),
  /** Giá trị gợi ý cho các tham số riêng của chức năng (ví dụ `month` = tháng đoán từ file); hộp thoại điền sẵn vào ô tham số. */
  hints: z.record(z.string(), z.string()).optional(),
});
export type ImportInspectResponse = z.infer<typeof importInspectResponseSchema>;

/**
 * Bước "Ghép tên" (docs/DECISIONS.md #306 GĐ3): tên trong file chưa khớp danh mục dùng chung thì người dùng chọn một mục có sẵn (`MAP`, được NHỚ cho lần nhập sau)
 * hoặc tạo mới theo đúng tên đó (`CREATE`, cần quyền quản lý danh mục). Khoá = `<danh mục>|<tên chuẩn hoá>` do máy chủ đặt, web chỉ gửi lại nguyên văn.
 */
export const importMappingChoiceSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('MAP'), code: z.string().min(1).max(100) }),
  z.object({ action: z.literal('CREATE') }),
  /** Bỏ các dòng dùng tên này (chỉ ở chức năng bật `canSkip`, ví dụ Bảng giá); không được nhớ cho lần nhập sau. */
  z.object({ action: z.literal('SKIP') }),
]);
export type ImportMappingChoice = z.infer<typeof importMappingChoiceSchema>;

export const importMappingsSchema = z.record(z.string().max(400), importMappingChoiceSchema);
export type ImportMappings = z.infer<typeof importMappingsSchema>;

/** Một tên trong file cần ghép: `choice` null = chưa chọn; `remembered` = lựa chọn lấy từ lần nhập trước (chưa bị người dùng đổi). */
export const importMappingItemSchema = z.object({
  key: z.string(),
  category: z.string(),
  categoryLabel: z.string(),
  name: z.string(),
  rowCount: z.number().int(),
  choice: importMappingChoiceSchema.nullable(),
  remembered: z.boolean(),
});
export type ImportMappingItem = z.infer<typeof importMappingItemSchema>;

export const importMappingOptionSchema = z.object({ code: z.string(), name: z.string() });
export type ImportMappingOption = z.infer<typeof importMappingOptionSchema>;

export const importMappingViewSchema = z.object({
  items: z.array(importMappingItemSchema),
  /** Mục đang dùng của từng danh mục có tên cần ghép — để chọn "Ghép với". */
  options: z.record(z.string(), z.array(importMappingOptionSchema)),
  /** Người nhập có quyền tạo mục danh mục mới không (ẩn lựa chọn "Tạo mới" khi không). */
  canCreate: z.boolean(),
  /** Cho chọn "Bỏ các dòng này" ở từng tên (vắng = không). */
  canSkip: z.boolean().optional(),
  /** Nhãn cột đếm của bảng ghép tên (mặc định "Số dòng"; lịch làm việc dùng "Số ô"). */
  rowLabel: z.string().optional(),
  /** Số tên chưa có lựa chọn nào — còn > 0 thì chưa qua được bước xem trước. */
  pendingCount: z.number().int(),
});
export type ImportMappingView = z.infer<typeof importMappingViewSchema>;

/**
 * Nhóm "nghi trùng" ở bước xem trước (docs/DECISIONS.md #308, Nhập Excel Bệnh nhân): một nhóm gồm các bên giống nhau (dòng trong file và/hoặc hồ sơ đã có) và các lựa chọn xử lý.
 * Hệ thống không tự xoá hay gộp gì: người nhập chọn, mặc định là phương án an toàn (`defaultOptionId`). Chưa chọn thì dùng mặc định. Khoá nhóm do máy chủ đặt, web gửi lại nguyên văn.
 */
export const importSuspectItemSchema = z.object({
  /** Nhãn nhỏ phía trên: "Dòng 25 trong file", "Hồ sơ có sẵn BN2611000025". */
  label: z.string(),
  /** Dòng đậm: tên người/mặt hàng. */
  title: z.string(),
  /** Các dòng chi tiết bên dưới (ngày sinh, giới tính, số điện thoại, lần khám cuối...). */
  lines: z.array(z.string()),
  /** `true` = bên đã có trong hệ thống (tô nhấn); `false` = dòng trong file. */
  existing: z.boolean(),
});
export type ImportSuspectItem = z.infer<typeof importSuspectItemSchema>;

export const importSuspectOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** Số dòng trong file SẼ được nhập nếu chọn phương án này — để hộp thoại tính "Nhập N" khi người dùng đổi lựa chọn. */
  createRows: z.array(z.number().int()),
});
export type ImportSuspectOption = z.infer<typeof importSuspectOptionSchema>;

export const importSuspectGroupSchema = z.object({
  key: z.string(),
  title: z.string(),
  items: z.array(importSuspectItemSchema),
  options: z.array(importSuspectOptionSchema).min(1),
  defaultOptionId: z.string(),
});
export type ImportSuspectGroup = z.infer<typeof importSuspectGroupSchema>;

/** Lựa chọn xử lý nghi trùng: khoá nhóm → mã phương án. */
export const importDecisionsSchema = z.record(z.string().max(100), z.string().max(60));
export type ImportDecisions = z.infer<typeof importDecisionsSchema>;
