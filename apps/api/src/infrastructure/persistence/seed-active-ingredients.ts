import type { Prisma, PrismaClient } from '@prisma/client';
import {
  ACTIVE_INGREDIENT_SEED,
  CATALOG_SEQUENCE_PREFIX,
  CROSS_ALLERGY_GROUP_SEED,
  formatShortSequentialCode,
  planActiveIngredientSeed,
  REFERENCE_CATALOG_SHORT_CODE_PREFIXES,
} from '@nexamed/core';
import { CodeSequenceRepository } from './code-sequence.repository';
import { insertMissing } from './seed-reference-catalog';

const codeSequenceRepository = new CodeSequenceRepository();

type SeedClient = Prisma.TransactionClient | PrismaClient;

/**
 * Kho hoạt chất + Nhóm dị ứng chéo mặc định (docs/DECISIONS.md #338). "Tạo nếu thiếu, không ghi đè": nhóm theo mã cố định; hoạt chất
 * trùng mục đã có (so tên/tên khác, bỏ hậu tố muối) chỉ được ĐIỀN phần còn thiếu (ATC, nhóm, tên khác) — không đổi tên/mã, không đè giá trị
 * phòng khám đã nhập; mục chưa có được tạo với mã `HC` tuần tự. Chạy lại bao nhiêu lần cũng an toàn (lần hai không còn gì để làm).
 * Dữ liệu CHUNG cả công ty (không theo chi nhánh).
 */
export async function seedActiveIngredientCatalogForTenant(client: SeedClient, tenantId: string, actorId: string): Promise<void> {
  const tx = client as Prisma.TransactionClient;
  const base = { tenantId, createdBy: actorId, updatedBy: actorId };

  await insertMissing(
    client,
    CROSS_ALLERGY_GROUP_SEED.map((g, index) => ({
      ...base,
      category: 'CROSS_ALLERGY_GROUP' as const,
      code: g.code,
      name: g.name,
      altNames: [...g.altNames],
      sortOrder: index,
    })),
  );

  const existing = await tx.referenceCatalog.findMany({
    where: { tenantId, category: 'ACTIVE_INGREDIENT' },
    select: { id: true, code: true, name: true, altNames: true, atcCode: true, crossAllergyGroupCode: true },
  });
  const plan = planActiveIngredientSeed(existing, ACTIVE_INGREDIENT_SEED);

  for (const patch of plan.fill) {
    await tx.referenceCatalog.updateMany({
      where: { tenantId, id: patch.id },
      data: {
        ...(patch.atcCode !== undefined ? { atcCode: patch.atcCode } : {}),
        ...(patch.crossAllergyGroupCode !== undefined ? { crossAllergyGroupCode: patch.crossAllergyGroupCode } : {}),
        ...(patch.altNames !== undefined ? { altNames: [...patch.altNames] } : {}),
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });
  }

  const prefix = REFERENCE_CATALOG_SHORT_CODE_PREFIXES.ACTIVE_INGREDIENT;
  if (!prefix) throw new Error('REFERENCE_CATALOG_SHORT_CODE_PREFIXES.ACTIVE_INGREDIENT không được cấu hình.');
  // Bộ đếm có thể đang THẤP hơn mã đã có (mã cũ do bản cài trước sinh) — bỏ qua mã đã dùng thay vì đụng ràng buộc duy nhất.
  const usedCodes = new Set(existing.map((e) => e.code));
  for (const seed of plan.create) {
    let code: string;
    do {
      code = formatShortSequentialCode(prefix, await codeSequenceRepository.next(tx, tenantId, CATALOG_SEQUENCE_PREFIX + prefix, actorId));
    } while (usedCodes.has(code));
    usedCodes.add(code);
    await tx.referenceCatalog.create({
      data: {
        ...base,
        category: 'ACTIVE_INGREDIENT',
        code,
        name: seed.name,
        altNames: [...seed.altNames],
        atcCode: seed.atc,
        crossAllergyGroupCode: seed.group,
        sortOrder: 0,
      },
    });
  }
}
