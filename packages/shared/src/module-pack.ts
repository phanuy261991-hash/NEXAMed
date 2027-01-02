import { z } from 'zod';
import type { TechnicalServiceKind } from './technical-service';

/**
 * "Gói chức năng bổ sung" theo CÔNG TY (docs/DECISIONS.md #341, N4 Tiêm chủng) — mô-đun phòng khám có thể bật thêm cho mọi loại phòng khám.
 * Khác "loại phòng khám" (`specialty.ts`, theo chi nhánh, không tính tiền): đây là thứ TÍNH TIỀN theo gói. Gói tắt thì ẩn menu/tab và API trả 409.
 * On-prem chọn ở trình cài đặt; SaaS do nhà vận hành bật cho từng công ty. Lưu ở bảng `tenant_module`, công ty chưa có dòng nào = mọi gói bổ sung tắt.
 */
export const MODULE_PACK_IDS = ['lab', 'imaging', 'vaccination'] as const;
export const modulePackIdSchema = z.enum(MODULE_PACK_IDS);
export type ModulePackId = z.infer<typeof modulePackIdSchema>;

export interface ModulePackOption {
  id: ModulePackId;
  label: string;
  description: string;
}

/** Thứ tự = thứ tự hiện ở trình cài đặt và màn quản trị SaaS. */
export const MODULE_PACK_OPTIONS: readonly ModulePackOption[] = [
  {
    id: 'lab',
    label: 'Xét nghiệm',
    description: 'Lấy mẫu, nhập và duyệt kết quả, gửi mẫu đối tác.',
  },
  {
    id: 'imaging',
    label: 'Hình ảnh & Thăm dò',
    description: 'Siêu âm, X-quang, điện tim, tệp DICOM.',
  },
  {
    id: 'vaccination',
    label: 'Tiêm chủng & vắc-xin',
    description: 'Sổ tiêm chủng, kho vắc-xin theo lô, bán gói tiêm, phòng tiêm và theo dõi sau tiêm.',
  },
];

/** Gói cần có để làm một loại dịch vụ kỹ thuật tại phòng khám (docs/DECISIONS.md #378). `null` = không cần gói. Chỉ định ra ngoài không bao giờ cần gói. */
export const SERVICE_KIND_MODULE_PACK: Readonly<Record<TechnicalServiceKind, ModulePackId | null>> = { LAB: 'lab', IMAGING: 'imaging', FUNCTIONAL: 'imaging', PROCEDURE: null };

export function isServiceKindEnabled(kind: TechnicalServiceKind, enabled: readonly ModulePackId[]): boolean {
  const pack = SERVICE_KIND_MODULE_PACK[kind];
  return pack === null || enabled.includes(pack);
}

/** Danh sách mô-đun bật: không trùng, không mã lạ; rỗng = không bật gói nào. */
export const enabledModulePacksSchema = z
  .array(modulePackIdSchema)
  .max(MODULE_PACK_IDS.length)
  .refine((list) => new Set(list).size === list.length, 'Gói chức năng bị trùng.');

export function modulePackLabel(id: string): string {
  return MODULE_PACK_OPTIONS.find((o) => o.id === id)?.label ?? id;
}

/** Mô-đun đang bật = các dòng còn hiệu lực có `is_enabled`; mã lạ (dữ liệu cũ/hỏng) bị bỏ qua thay vì ném lỗi. */
export function resolveEnabledModulePacks(rows: readonly { moduleCode: string; isEnabled: boolean }[]): ModulePackId[] {
  const result: ModulePackId[] = [];
  for (const row of rows) {
    if (!row.isEnabled) continue;
    const parsed = modulePackIdSchema.safeParse(row.moduleCode);
    if (parsed.success && !result.includes(parsed.data)) result.push(parsed.data);
  }
  return result;
}

/** Phản hồi `GET /clinic/modules` — web dùng để ẩn menu/tab khi gói tắt. */
export const clinicModulesResponseSchema = z.object({ enabled: enabledModulePacksSchema });
export type ClinicModulesResponse = z.infer<typeof clinicModulesResponseSchema>;
