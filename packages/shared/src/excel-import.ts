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
});
export type ImportInspectResponse = z.infer<typeof importInspectResponseSchema>;
