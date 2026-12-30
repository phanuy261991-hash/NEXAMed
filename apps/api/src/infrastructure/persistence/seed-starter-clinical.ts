import type { Prisma, PrismaClient, TechnicalServiceKind } from '@prisma/client';
import { STARTER_ADVICE_TEMPLATES, STARTER_IMAGING_SERVICES, STARTER_LAB_INDICATORS, STARTER_LAB_SERVICES, toVietnamDateParts } from '@nexamed/core';
import { BUSINESS_CODE_TYPE_REGISTRY, DEFAULT_BUSINESS_CODE_TEMPLATE, defaultBusinessCodeCounterDigits, formatBusinessCode, type BusinessCodeType } from '@nexamed/shared';
import { CodeSequenceRepository } from './code-sequence.repository';

type SeedClient = Prisma.TransactionClient | PrismaClient;

const codeSequenceRepository = new CodeSequenceRepository();
const CODE_TYPE_BY_KIND: Record<TechnicalServiceKind, BusinessCodeType> = { LAB: 'TECH_SERVICE_LAB', IMAGING: 'TECH_SERVICE_IMAGING', FUNCTIONAL: 'TECH_SERVICE_FUNCTIONAL', PROCEDURE: 'TECH_SERVICE_PROCEDURE' };

/** Mã theo khuôn MẶC ĐỊNH: công ty mới chưa có cấu hình mẫu mã riêng. Cùng bộ đếm với `BusinessCodeService` nên dịch vụ thêm sau không trùng mã. */
async function nextCode(tx: Prisma.TransactionClient, tenantId: string, actorId: string, type: BusinessCodeType): Promise<string> {
  const seq = await codeSequenceRepository.next(tx, tenantId, BUSINESS_CODE_TYPE_REGISTRY[type].internalPrefix, actorId);
  return formatBusinessCode(DEFAULT_BUSINESS_CODE_TEMPLATE[type], defaultBusinessCodeCounterDigits(type), toVietnamDateParts(new Date()), seq);
}

/**
 * Danh mục chuyên môn ban đầu của công ty MỚI: chỉ số và dịch vụ xét nghiệm, dịch vụ hình ảnh kèm mẫu kết quả, mẫu lời dặn (nguồn ở
 * `packages/core/src/reference-catalog/starter-clinical-data.ts`). Không giá, không khoảng tham chiếu. Gọi SAU khi đã nạp Nhóm dịch vụ và Loại mẫu bệnh phẩm.
 * "Tạo nếu thiếu, không ghi đè": khớp theo tên kể cả dòng đã xoá mềm, nên chạy lại không tạo lại dòng phòng khám đã bỏ.
 */
export async function seedTenantStarterClinical(client: SeedClient, tenantId: string, actorId: string): Promise<void> {
  const tx = client as Prisma.TransactionClient;
  const by = { createdBy: actorId, updatedBy: actorId };

  const indicatorIds = new Map((await tx.labIndicator.findMany({ where: { tenantId }, select: { id: true, name: true } })).map((r) => [r.name, r.id]));
  const idByAbbreviation = new Map<string, string>();
  for (const [index, item] of STARTER_LAB_INDICATORS.entries()) {
    let id = indicatorIds.get(item.name);
    if (!id) {
      const code = await nextCode(tx, tenantId, actorId, 'LAB_INDICATOR');
      const value = item.choices ? { valueType: 'CHOICE' as const, choiceOptions: [...item.choices] } : { valueType: 'NUMBER' as const, decimals: item.decimals ?? 0 };
      id = (await tx.labIndicator.create({ data: { tenantId, code, name: item.name, abbreviation: item.abbreviation, unit: item.unit ?? null, sortOrder: index + 1, ...value, ...by }, select: { id: true } })).id;
    }
    idByAbbreviation.set(item.abbreviation, id);
  }

  const catalog = await tx.referenceCatalog.findMany({ where: { tenantId, category: { in: ['TECH_SERVICE_CATEGORY', 'SPECIMEN_TYPE'] } }, select: { category: true, name: true, code: true } });
  const codeOf = (category: string, name: string | undefined) => catalog.find((c) => c.category === category && c.name === name)?.code ?? null;
  const serviceNames = new Set((await tx.technicalService.findMany({ where: { tenantId }, select: { name: true } })).map((r) => r.name));

  for (const [index, item] of STARTER_LAB_SERVICES.entries()) {
    if (serviceNames.has(item.name)) continue;
    const code = await nextCode(tx, tenantId, actorId, CODE_TYPE_BY_KIND.LAB);
    const service = await tx.technicalService.create({
      data: { tenantId, code, name: item.name, serviceKind: 'LAB', resultType: 'INDICATORS', categoryCode: codeOf('TECH_SERVICE_CATEGORY', item.category), specimenTypeCode: codeOf('SPECIMEN_TYPE', item.specimen), sortOrder: index + 1, ...by },
      select: { id: true },
    });
    await tx.technicalServiceIndicator.createMany({
      data: item.indicators.map((abbreviation, i) => ({ tenantId, technicalServiceId: service.id, indicatorId: idByAbbreviation.get(abbreviation)!, sortOrder: i, ...by })),
    });
  }

  for (const [index, item] of STARTER_IMAGING_SERVICES.entries()) {
    if (serviceNames.has(item.name)) continue;
    const code = await nextCode(tx, tenantId, actorId, CODE_TYPE_BY_KIND[item.kind]);
    const service = await tx.technicalService.create({
      data: { tenantId, code, name: item.name, serviceKind: item.kind, resultType: 'NARRATIVE', categoryCode: codeOf('TECH_SERVICE_CATEGORY', item.category), sortOrder: STARTER_LAB_SERVICES.length + index + 1, ...by },
      select: { id: true },
    });
    await tx.resultTemplate.create({ data: { tenantId, technicalServiceId: service.id, name: item.template.name, descriptionText: item.template.description, conclusionText: item.template.conclusion, ...by } });
  }

  const adviceNames = new Set((await tx.adviceTemplate.findMany({ where: { tenantId }, select: { name: true } })).map((r) => r.name));
  await tx.adviceTemplate.createMany({ data: STARTER_ADVICE_TEMPLATES.filter((t) => !adviceNames.has(t.name)).map((t) => ({ tenantId, name: t.name, content: t.content, ...by })) });
}
