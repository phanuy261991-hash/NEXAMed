import { z } from 'zod';

/** Cấu hình đơn “N” (Thông tư 26/2025/TT-BYT), CHUNG cả công ty: công tắc “Được kê đơn N” và danh sách người được kê. */
const narcoticPrescriberSchema = z.object({
  userId: z.string().uuid(),
  name: z.string(),
  licenseNo: z.string().nullable(),
});

export const narcoticSettingsResponseSchema = z.object({
  enabled: z.boolean(),
  /** `isActive=false`: tài khoản đã ngừng hoạt động, còn trong danh sách nhưng không in vào danh sách chữ ký mẫu. */
  prescribers: z.array(narcoticPrescriberSchema.extend({ isActive: z.boolean() })),
  /** Người thêm được: đang hoạt động, có quyền ký đơn, chưa có trong danh sách. */
  candidates: z.array(narcoticPrescriberSchema),
});
export type NarcoticSettingsResponse = z.infer<typeof narcoticSettingsResponseSchema>;

/** Gửi phần THAY ĐỔI, không gửi cả danh sách, để hai người cùng sửa không xoá mất của nhau. */
export const updateNarcoticSettingsRequestSchema = z.object({
  enabled: z.boolean(),
  addUserIds: z.array(z.string().uuid()).max(200),
  removeUserIds: z.array(z.string().uuid()).max(200),
});
export type UpdateNarcoticSettingsRequest = z.infer<typeof updateNarcoticSettingsRequestSchema>;
