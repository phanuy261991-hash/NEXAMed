import { Injectable } from '@nestjs/common';
import type { NarcoticCommitment, Prisma } from '@prisma/client';

export type NarcoticCommitmentData = Pick<NarcoticCommitment, 'signerType' | 'signerName' | 'signerAddress' | 'signerPhone' | 'signedDate' | 'signedCopyReceived'> & { signerIdNoEnc: Buffer };

/** Đơn thuốc “N” (Thông tư 26/2025, Đợt 3): người được kê và bản cam kết theo đơn. */
@Injectable()
export class NarcoticCommitmentRepository {
  async isPrescriberListed(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<boolean> {
    return (await tx.narcoticPrescriber.count({ where: { tenantId, userId, deletedAt: null } })) > 0;
  }

  findForPrescription(tx: Prisma.TransactionClient, tenantId: string, prescriptionId: string): Promise<NarcoticCommitment | null> {
    return tx.narcoticCommitment.findFirst({ where: { tenantId, prescriptionId, deletedAt: null } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, prescriptionId: string, actorId: string, data: NarcoticCommitmentData): Promise<NarcoticCommitment> {
    return tx.narcoticCommitment.create({ data: { tenantId, prescriptionId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  async update(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: NarcoticCommitmentData): Promise<number> {
    const result = await tx.narcoticCommitment.updateMany({ where: { tenantId, id, version: expectedVersion, deletedAt: null }, data: { ...data, version: { increment: 1 }, updatedBy: actorId } });
    return result.count;
  }

  /** Đính chính: bản mới giữ nguyên cam kết của đơn gốc. */
  async copyToAmendment(tx: Prisma.TransactionClient, tenantId: string, fromPrescriptionId: string, toPrescriptionId: string, actorId: string): Promise<void> {
    const source = await this.findForPrescription(tx, tenantId, fromPrescriptionId);
    if (!source) return;
    const { signerType, signerName, signerIdNoEnc, signerAddress, signerPhone, signedDate, signedCopyReceived, patientDocumentId } = source;
    await tx.narcoticCommitment.create({
      data: { tenantId, prescriptionId: toPrescriptionId, signerType, signerName, signerIdNoEnc, signerAddress, signerPhone, signedDate, signedCopyReceived, patientDocumentId, createdBy: actorId, updatedBy: actorId },
    });
  }
}
