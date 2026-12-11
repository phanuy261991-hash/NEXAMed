import type { Prisma, PrismaClient } from '@prisma/client';
import { DRUG_INTERACTION_BYT_SEED, DRUG_INTERACTION_BYT_VERSION } from './data/drug-interactions-qd5948.data';

type SeedClient = Prisma.TransactionClient | PrismaClient;

/**
 * Nạp tương tác thuốc tầng Bộ Y tế (QĐ 5948/QĐ-BYT, docs/DECISIONS.md #338) cho MỘT công ty. Khoá là `source_ref`:
 * cặp CHƯA có thì tạo; cặp đã có nhưng thuộc phiên bản nguồn cũ thì cập nhật NỘI DUNG (nhãn, tên, cơ chế, hậu quả, xử trí) theo bản mới và GIỮ NGUYÊN cờ tạm tắt + lý do
 * của phòng khám; cặp đúng phiên bản thì không đụng. Cặp phòng khám tự thêm (tầng CLINIC) không bao giờ bị chạm. Chạy lại bao nhiêu lần cũng an toàn.
 * Dữ liệu CHUNG cả công ty (không theo chi nhánh).
 */
export async function seedDrugInteractionsForTenant(client: SeedClient, tenantId: string, actorId: string): Promise<void> {
  const tx = client as Prisma.TransactionClient;
  const existing = await tx.drugInteraction.findMany({ where: { tenantId, tier: 'BYT' }, select: { id: true, sourceRef: true, sourceVersion: true } });
  const byRef = new Map(existing.map((e) => [e.sourceRef, e]));

  const toCreate: Prisma.DrugInteractionCreateManyInput[] = [];
  for (const seed of DRUG_INTERACTION_BYT_SEED) {
    const content = {
      sourceVersion: DRUG_INTERACTION_BYT_VERSION,
      sideALabel: seed.a.label,
      sideANames: [...seed.a.names],
      sideBLabel: seed.b.label,
      sideBNames: [...seed.b.names],
      conditional: seed.conditional,
      mechanism: seed.mechanism,
      consequence: seed.consequence,
      management: seed.management,
    };
    const found = byRef.get(seed.ref);
    if (!found) {
      toCreate.push({ tenantId, tier: 'BYT', sourceRef: seed.ref, severity: 'CONTRAINDICATED', createdBy: actorId, updatedBy: actorId, ...content });
    } else if (found.sourceVersion !== DRUG_INTERACTION_BYT_VERSION) {
      await tx.drugInteraction.updateMany({ where: { tenantId, id: found.id }, data: { ...content, version: { increment: 1 }, updatedBy: actorId } });
    }
  }
  if (toCreate.length > 0) await tx.drugInteraction.createMany({ data: toCreate, skipDuplicates: true });
}
