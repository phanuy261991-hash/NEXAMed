import type { Prisma, PrismaClient } from '@prisma/client';

type PresetItem = { kind: 'EXAM_TYPE' | 'TECHNICAL_SERVICE'; label: string; fromWeek: number; toWeek: number; quantity: number };
const service = (label: string, fromWeek: number, toWeek: number, quantity = 1): PresetItem => ({ kind: 'TECHNICAL_SERVICE', label, fromWeek, toWeek, quantity });

export const MATERNITY_PACK_PRESET_NAME = 'Gói khám thai theo lịch Bộ Y tế';
/** Theo lịch 6 lần khám của Quyết định 1139/QĐ-BYT, cùng mốc với `DEFAULT_ANTENATAL_SCHEDULE`. Chỉ có tên gợi ý: phòng khám tự chọn dịch vụ và đặt giá rồi mới bật bán. */
export const MATERNITY_PACK_PRESET_ITEMS: readonly PresetItem[] = [
  { kind: 'EXAM_TYPE', label: 'Khám thai', fromWeek: 6, toWeek: 40, quantity: 6 },
  service('Siêu âm xác định thai', 6, 13),
  service('Công thức máu', 6, 13),
  service('Nhóm máu ABO, Rh', 6, 13),
  service('HIV', 6, 13),
  service('Giang mai', 6, 13),
  service('HBsAg', 6, 13),
  service('Siêu âm độ mờ da gáy', 11, 13),
  service('Siêu âm hình thái', 18, 20),
  service('Dung nạp glucose', 24, 27),
  service('Công thức máu', 28, 32),
  service('Liên cầu nhóm B', 36, 40),
  service('Tổng phân tích nước tiểu', 6, 40, 6),
];

/** Gói thai sản mẫu kèm phần mềm (docs/DECISIONS.md #369): chưa bật, chưa có giá. Mỗi công ty nhận đúng một lần; đã xoá hoặc đã sửa thì không nạp lại. */
export async function seedMaternityPackPresetForTenant(client: Prisma.TransactionClient | PrismaClient, tenantId: string, actorId: string): Promise<void> {
  const tx = client as Prisma.TransactionClient;
  if (await tx.maternityPackTemplate.findFirst({ where: { tenantId, isPreset: true }, select: { id: true } })) return;
  const audit = { tenantId, createdBy: actorId, updatedBy: actorId };
  // Trùng tên với gói phòng khám tự tạo thì bỏ qua, không làm hỏng cả lần nạp.
  const [created] = await tx.maternityPackTemplate.createManyAndReturn({ data: [{ ...audit, name: MATERNITY_PACK_PRESET_NAME, isPreset: true }], skipDuplicates: true, select: { id: true } });
  if (!created) return;
  await tx.maternityPackTemplateItem.createMany({
    data: MATERNITY_PACK_PRESET_ITEMS.map(({ kind, ...item }, sortOrder) => ({ ...audit, ...item, itemKind: kind, templateId: created.id, sortOrder })),
  });
}
