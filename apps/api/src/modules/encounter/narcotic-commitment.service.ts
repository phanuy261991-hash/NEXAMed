import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { ConcurrentModificationError, PrescriptionAlreadySignedError, getVietnamDateString } from '@nexamed/core';
import type { DataScope, NarcoticCommitmentResponse, SaveNarcoticCommitmentRequest } from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { encryptPii, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { EncounterRepository } from './encounter.repository';
import { NarcoticCommitmentRepository, type NarcoticCommitmentWithAttachment } from './narcotic-commitment.repository';
import { PrescriptionRepository, type PrescriptionWithItems } from './prescription.repository';

/** Cam kết sử dụng thuốc gây nghiện của đơn “N” (Phụ lục IV, Thông tư 26/2025): mỗi đơn một bản, bất biến sau khi đơn đã ký. */
@Injectable()
export class NarcoticCommitmentService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly configService: ConfigService,
    private readonly encounterRepository: EncounterRepository,
    private readonly prescriptionRepository: PrescriptionRepository,
    private readonly repository: NarcoticCommitmentRepository,
  ) {}

  async get(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, encounterId: string): Promise<NarcoticCommitmentResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const { prescription } = await this.loadPrescription(tx, tenantId, branchId, actorId, dataScope, encounterId);
      const row = await this.repository.findForPrescription(tx, tenantId, prescription.id);
      return row ? this.toResponse(row) : null;
    });
  }

  async save(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, encounterId: string, dto: SaveNarcoticCommitmentRequest, meta: RequestMeta): Promise<NarcoticCommitmentResponse> {
    if (dto.signedDate > getVietnamDateString(new Date())) throw new BadRequestException('Ngày ký cam kết không được sau hôm nay.');
    const data = {
      signerType: dto.signerType,
      signerName: dto.signerName,
      signerIdNoEnc: encryptPii(dto.signerIdNo, this.encryptionKey()),
      signerAddress: dto.signerAddress || null,
      signerPhone: dto.signerPhone || null,
      signedDate: new Date(dto.signedDate),
      signedCopyReceived: dto.signedCopyReceived,
      patientDocumentId: dto.patientDocumentId,
    };
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const { prescription, patientId } = await this.loadPrescription(tx, tenantId, branchId, actorId, dataScope, encounterId);
      const existing = await this.repository.findForPrescription(tx, tenantId, prescription.id);
      // Đơn đã ký chưa có cam kết (ký trước khi có chức năng này, hoặc sắp thêm thuốc gây nghiện khi đính chính) thì được lập MỘT lần.
      if (prescription.signedAt !== null && existing) throw new PrescriptionAlreadySignedError();
      if (prescription.signedAt !== null && !dto.signedCopyReceived) throw new BadRequestException('Đơn đã ký thì phải nhận bản có chữ ký của người cam kết trước khi lưu.');
      if (dto.patientDocumentId && !(await this.repository.isPatientDocument(tx, tenantId, patientId, dto.patientDocumentId))) throw new BadRequestException('Không tìm thấy tệp bản đã ký trong hồ sơ của bệnh nhân này. Hãy đính kèm lại.');

      if (!existing) {
        if (dto.version !== undefined) throw new ConcurrentModificationError();
        await this.repository.create(tx, tenantId, prescription.id, actorId, data);
      } else if (dto.version === undefined || (await this.repository.update(tx, tenantId, existing.id, dto.version, actorId, data)) === 0) {
        throw new ConcurrentModificationError();
      }
      // Không ghi họ tên, số giấy tờ vào nhật ký.
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'prescription.narcotic_commitment_saved',
        entityType: 'encounter',
        entityId: encounterId,
        afterJson: { signerType: dto.signerType, signedCopyReceived: dto.signedCopyReceived },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const saved = await this.repository.findForPrescription(tx, tenantId, prescription.id);
      return this.toResponse(saved!);
    });
  }

  private async loadPrescription(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, dataScope: DataScope, encounterId: string): Promise<{ prescription: PrescriptionWithItems; patientId: string }> {
    const encounter = await this.encounterRepository.findById(tx, tenantId, branchId, encounterId);
    if (!encounter || (dataScope === 'personal' && encounter.doctorId !== actorId)) throw new NotFoundException();
    const prescription = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, encounterId);
    if (!prescription) throw new NotFoundException();
    return { prescription, patientId: encounter.patientId };
  }

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }

  private toResponse(row: NarcoticCommitmentWithAttachment): NonNullable<NarcoticCommitmentResponse> {
    return {
      signerType: row.signerType === 'REPRESENTATIVE' ? 'REPRESENTATIVE' : 'PATIENT',
      signerName: row.signerName,
      signerIdNo: tryDecryptPii(Buffer.from(row.signerIdNoEnc), this.encryptionKey()),
      signerAddress: row.signerAddress,
      signerPhone: row.signerPhone,
      signedDate: row.signedDate.toISOString().slice(0, 10),
      signedCopyReceived: row.signedCopyReceived,
      attachment: row.patientDocument && row.patientDocument.deletedAt === null ? { id: row.patientDocument.id, name: row.patientDocument.displayName } : null,
      version: row.version,
    };
  }
}
