import type { Prisma, PrismaClient } from '@prisma/client';
import { doseRuleColumnsOf } from '../../common/dose-rule-columns';
import { INGREDIENT_DOSE_DEFAULT_SEED, INGREDIENT_DOSE_DEFAULT_VERSION, type IngredientDoseSeed } from './data/ingredient-dose-default.data';

/**
 * Nạp bộ quy tắc mặc định "Liều trẻ em" cho MỘT công ty (docs/DECISIONS.md #366). Dòng mới luôn chờ duyệt.
 * Nâng cấp bản như "Thuốc cho thai phụ" (#364): dòng chưa duyệt cập nhật tại chỗ; dòng đã duyệt KHÔNG bị sửa, nội dung khác thì thêm một dòng chờ duyệt.
 * Không chạm quy tắc phòng khám. Chạy lại an toàn.
 */
export async function seedIngredientDoseRulesForTenant(
  client: Prisma.TransactionClient | PrismaClient,
  tenantId: string,
  actorId: string,
  seeds: readonly IngredientDoseSeed[] = INGREDIENT_DOSE_DEFAULT_SEED,
  sourceVersion: string = INGREDIENT_DOSE_DEFAULT_VERSION,
): Promise<void> {
  if (seeds.length === 0) return;
  const tx = client as Prisma.TransactionClient;
  const rows = await tx.ingredientDoseRule.findMany({ where: { tenantId, tier: 'DEFAULT', deletedAt: null } });
  const toCreate: Prisma.IngredientDoseRuleCreateManyInput[] = [];
  for (const { ref, names, basisName, source, ...dose } of seeds) {
    const content = { names: [...names], basisName, source, ...doseRuleColumnsOf(dose), ageToValue: dose.ageTo.value, ageToUnit: dose.ageTo.unit };
    const same = (row: (typeof rows)[number]): boolean => (Object.keys(content) as (keyof typeof content)[]).every((k) => JSON.stringify(row[k]) === JSON.stringify(content[k]));
    const current = rows.filter((r) => r.sourceRef === ref);
    if (current.some(same)) continue;
    const pending = current.find((r) => r.approvedAt === null);
    if (pending) await tx.ingredientDoseRule.updateMany({ where: { tenantId, id: pending.id, approvedAt: null, version: pending.version }, data: { ...content, sourceVersion, updatedBy: actorId, version: { increment: 1 } } });
    else toCreate.push({ tenantId, tier: 'DEFAULT', sourceRef: ref, sourceVersion, createdBy: actorId, updatedBy: actorId, ...content });
  }
  if (toCreate.length > 0) await tx.ingredientDoseRule.createMany({ data: toCreate, skipDuplicates: true });
}
