import type { PrismaClient } from '@prisma/client';
import { SYSTEM_TEST_ACTOR } from './tenant-fixture';

const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };

/** Bật kê đơn “N” cho công ty và đưa người dùng vào danh sách được kê (Thông tư 26/2025, Đợt 3) — cho test cần KÝ đơn có thuốc gây nghiện. */
export async function allowNarcoticPrescribing(prisma: PrismaClient, tenantId: string, userIds: string[]): Promise<void> {
  const key = 'narcotic_prescription_enabled';
  await prisma.tenantSetting.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, valueJson: true, ...audit }, update: { valueJson: true } });
  await prisma.narcoticPrescriber.createMany({ data: userIds.map((userId) => ({ tenantId, userId, ...audit })) });
}

/** Cam kết đã nhận bản ký cho đơn đang hiệu lực của lượt khám. Số giấy tờ là dữ liệu giả, không giải mã được. */
export async function addNarcoticCommitment(prisma: PrismaClient, tenantId: string, encounterId: string): Promise<void> {
  const prescription = await prisma.prescription.findFirstOrThrow({ where: { tenantId, encounterId, deletedAt: null } });
  if ((await prisma.narcoticCommitment.count({ where: { tenantId, prescriptionId: prescription.id, deletedAt: null } })) > 0) return;
  await prisma.narcoticCommitment.create({
    data: { tenantId, prescriptionId: prescription.id, signerType: 'PATIENT', signerName: 'Người bệnh thử', signerIdNoEnc: Buffer.from('gia'), signedDate: new Date('2026-01-01'), signedCopyReceived: true, ...audit },
  });
}
