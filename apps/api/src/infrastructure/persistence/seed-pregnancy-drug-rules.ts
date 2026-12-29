import type { Prisma, PrismaClient } from '@prisma/client';
import { PREGNANCY_DRUG_DEFAULT_SEED, PREGNANCY_DRUG_DEFAULT_VERSION, type PregnancyDrugSeed } from './data/pregnancy-drug-default.data';

/**
 * Nạp bộ quy tắc mặc định "Thuốc cho thai phụ" cho MỘT công ty (docs/DECISIONS.md #364), dữ liệu CHUNG cả công ty. Dòng mới luôn ở trạng thái chờ duyệt.
 * Nâng cấp bản: dòng chưa duyệt thì cập nhật tại chỗ; dòng đã duyệt KHÔNG bị sửa, nội dung khác thì thêm một dòng chờ duyệt, bản cũ còn áp dụng tới khi phòng khám duyệt bản mới.
 * Không chạm quy tắc phòng khám. Chạy lại an toàn.
 */
export async function seedPregnancyDrugRulesForTenant(
  client: Prisma.TransactionClient | PrismaClient,
  tenantId: string,
  actorId: string,
  seeds: readonly PregnancyDrugSeed[] = PREGNANCY_DRUG_DEFAULT_SEED,
  sourceVersion: string = PREGNANCY_DRUG_DEFAULT_VERSION,
): Promise<void> {
  const tx = client as Prisma.TransactionClient;
  const rows = await tx.pregnancyDrugRule.findMany({ where: { tenantId, tier: 'DEFAULT', deletedAt: null } });
  const toCreate: Prisma.PregnancyDrugRuleCreateManyInput[] = [];
  for (const { ref, names, ...rest } of seeds) {
    const content = { ...rest, names: [...names] };
    const same = (row: (typeof rows)[number]): boolean => (Object.keys(content) as (keyof typeof content)[]).every((k) => JSON.stringify(row[k]) === JSON.stringify(content[k]));
    const current = rows.filter((r) => r.sourceRef === ref);
    if (current.some(same)) continue;
    const pending = current.find((r) => r.approvedAt === null);
    if (pending) await tx.pregnancyDrugRule.updateMany({ where: { tenantId, id: pending.id, approvedAt: null, version: pending.version }, data: { ...content, sourceVersion, updatedBy: actorId, version: { increment: 1 } } });
    else toCreate.push({ tenantId, tier: 'DEFAULT', sourceRef: ref, sourceVersion, createdBy: actorId, updatedBy: actorId, ...content });
  }
  if (toCreate.length > 0) await tx.pregnancyDrugRule.createMany({ data: toCreate, skipDuplicates: true });
}
