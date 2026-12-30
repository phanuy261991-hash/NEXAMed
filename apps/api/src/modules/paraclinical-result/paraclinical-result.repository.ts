import { Injectable } from '@nestjs/common';
import { DOCUMENT_CONTENT_TYPE } from '@nexamed/core';
import { Prisma, type ParaclinicalResult, type ParaclinicalResultImage, type ParaclinicalResultValue } from '@prisma/client';
import type { ScreeningResult, UltrasoundMeasurements } from '@nexamed/shared';
import { RESTRICTED_LINKS_SELECT, VALUE_USE_INCLUDE } from './restricted-result';

/** Tệp DICOM gốc nằm chung bảng ảnh, phân biệt bằng `content_type` (cùng cách tệp PDF của đối tác); mọi truy vấn "ảnh" phải loại nó ra. */
const DICOM_CONTENT_TYPE = DOCUMENT_CONTENT_TYPE.dcm;

export type ResultWithValues = ParaclinicalResult & { values: (ParaclinicalResultValue & { indicator: { antenatalUse: string | null } })[] };

/** Trần số kết quả đã duyệt đọc cho MỘT bệnh nhân ở tab "Kết quả cận lâm sàng" (mới nhất trước). */
export const MAX_PATIENT_RESULTS = 2000;

/** Phần nội dung sửa được của bản nháp. Bỏ trống `measurements`, `screening` hoặc `noFetalSexConfirmed` là giữ nguyên. */
export interface ResultContentData {
  descriptionText: string | null;
  conclusionText: string | null;
  performedBy: string;
  resultedAt: Date | null;
  approverId: string | null;
  measurements?: UltrasoundMeasurements | null;
  /** Phân loại tầm soát cổ tử cung (#368). */
  screening?: ScreeningResult | null;
  /** Người duyệt xác nhận ảnh, tệp không ghi giới tính thai; `false` = bỏ xác nhận (#363). */
  noFetalSexConfirmed?: boolean;
}

function toContentColumns({ measurements, screening, noFetalSexConfirmed, ...rest }: ResultContentData, actorId: string) {
  return {
    ...rest,
    ...(measurements === undefined ? {} : { measurementKind: measurements?.kind ?? null, measurements: measurements ? (measurements as unknown as Prisma.InputJsonObject) : Prisma.DbNull }),
    ...(screening === undefined ? {} : { screening: screening ?? Prisma.DbNull }),
    ...(noFetalSexConfirmed === undefined ? {} : { noFetalSexConfirmedAt: noFetalSexConfirmed ? new Date() : null, noFetalSexConfirmedBy: noFetalSexConfirmed ? actorId : null }),
  };
}

export interface ResultValueData {
  labIndicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  abbreviation: string | null;
  unit: string | null;
  valueType: 'NUMBER' | 'TEXT' | 'CHOICE';
  decimals: number | null;
  valueText: string | null;
  note: string | null;
  interpretationText: string | null;
  /** Dòng khoảng tham chiếu đã chọn cho bệnh nhân (chụp lại); `null` = chỉ số chưa khai khoảng nào. */
  referenceSnapshot: Prisma.InputJsonObject | null;
  sortOrder: number;
}

/** Chỗ DUY NHẤT gọi Prisma cho `paraclinical_result` + `paraclinical_result_value` (Cận lâm sàng GĐ4, docs/DECISIONS.md #212). */
@Injectable()
export class ParaclinicalResultRepository {
  /** Kết quả ĐANG hiệu lực (chưa bị đính chính thay thế) của các dòng chỉ định, kèm giá trị chỉ số. */
  findActiveByItemIds(tx: Prisma.TransactionClient, tenantId: string, itemIds: string[]): Promise<ResultWithValues[]> {
    if (itemIds.length === 0) return Promise.resolve([]);
    return tx.paraclinicalResult.findMany({
      where: { tenantId, clinicalOrderItemId: { in: itemIds }, deletedAt: null },
      include: { values: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: VALUE_USE_INCLUDE } },
    });
  }

  /**
   * Kết quả ĐÃ KÝ còn hiệu lực của các lượt khám (cho "Xuất bệnh án PDF"): dòng chỉ định chưa gỡ/huỷ, có kèm giá trị chỉ số (bản chụp tên/đơn vị/khoảng tham chiếu), tên dịch vụ,
   * loại dịch vụ, mã lượt khám của phiếu chỉ định và số ảnh đính kèm. Sắp theo thứ tự chỉ định.
   */
  listSignedByEncounterIds(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]) {
    if (encounterIds.length === 0) return Promise.resolve([]);
    return tx.paraclinicalResult.findMany({
      where: {
        tenantId,
        deletedAt: null,
        signedAt: { not: null },
        orderItem: { deletedAt: null, status: { not: 'CANCELLED' }, order: { encounterId: { in: encounterIds }, deletedAt: null } },
      },
      include: {
        values: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: VALUE_USE_INCLUDE },
        orderItem: {
          select: { id: true, name: true, sortOrder: true, createdAt: true, order: { select: { encounterId: true } }, technicalService: { select: { serviceKind: true, ...RESTRICTED_LINKS_SELECT } } },
        },
        _count: { select: { images: { where: { deletedAt: null, contentType: { not: DICOM_CONTENT_TYPE } } } } },
        images: { where: { deletedAt: null, contentType: { not: DICOM_CONTENT_TYPE } }, select: { contentType: true, storageKey: true, fileName: true, sortOrder: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      },
    });
  }

  /** Kết quả đã duyệt của các dịch vụ nêu ra, theo bệnh nhân, mọi chi nhánh, cũ nhất trước (#362). */
  listSignedByServices(tx: Prisma.TransactionClient, tenantId: string, filter: { patientIds: string[]; technicalServiceIds: string[]; since: Date }) {
    return tx.paraclinicalResult.findMany({
      where: {
        tenantId,
        deletedAt: null,
        signedAt: { gte: filter.since },
        orderItem: {
          deletedAt: null,
          status: { not: 'CANCELLED' },
          technicalServiceId: { in: filter.technicalServiceIds },
          order: { deletedAt: null, encounter: { patientId: { in: filter.patientIds }, deletedAt: null } },
        },
      },
      include: {
        values: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: VALUE_USE_INCLUDE },
        orderItem: { select: { id: true, technicalServiceId: true, technicalService: { select: { serviceKind: true, ...RESTRICTED_LINKS_SELECT } }, order: { select: { encounterId: true, encounter: { select: { patientId: true } } } } } },
      },
      orderBy: [{ signedAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Kết quả ĐÃ KÝ còn hiệu lực của MỘT BỆNH NHÂN (tab "Kết quả cận lâm sàng" ở hồ sơ bệnh nhân, docs/DECISIONS.md #234): mọi lượt khám của bệnh nhân ở MỌI chi nhánh (kết quả đi theo người
   * bệnh), chỉ dịch vụ làm tại phòng khám thuộc `kinds`, scope `department` giới hạn theo Khoa/Phòng thực hiện. Mới nhất trước. Giới hạn cứng `MAX_PATIENT_RESULTS` để một hồ sơ bất thường
   * không kéo cả bảng; lọc theo ngày/trạng thái/từ khoá làm ở service (bộ chỉ số bất thường cần giá trị chỉ số nên không đẩy xuống SQL được).
   */
  listSignedForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string, filter: { kinds: readonly ('LAB' | 'IMAGING' | 'FUNCTIONAL')[]; departmentId?: string }) {
    return tx.paraclinicalResult.findMany({
      where: {
        tenantId,
        deletedAt: null,
        signedAt: { not: null },
        orderItem: {
          deletedAt: null,
          status: { not: 'CANCELLED' },
          performance: 'IN_HOUSE',
          technicalService: { serviceKind: { in: [...filter.kinds] }, ...(filter.departmentId ? { departmentId: filter.departmentId } : {}) },
          order: { deletedAt: null, encounter: { patientId, deletedAt: null } },
        },
      },
      include: {
        values: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: VALUE_USE_INCLUDE },
        orderItem: {
          select: {
            id: true,
            name: true,
            sortOrder: true,
            technicalService: { select: { serviceKind: true, categoryCode: true, ...RESTRICTED_LINKS_SELECT } },
            order: { select: { orderNo: true, encounter: { select: { id: true, encounterNo: true, branchId: true, doctorId: true } } } },
            // Kết quả do đối tác trả về (#316): tên đối tác hiện ở dòng phụ của danh sách và chú thích điểm trên biểu đồ.
            partnerDispatchItems: { where: { deletedAt: null, status: 'RECEIVED' }, select: { dispatch: { select: { supplier: { select: { name: true } } } } }, take: 1 },
          },
        },
        _count: { select: { images: { where: { deletedAt: null, contentType: { not: DICOM_CONTENT_TYPE } } } } },
      },
      orderBy: [{ signedAt: 'desc' }, { id: 'desc' }],
      take: MAX_PATIENT_RESULTS,
    });
  }

  /**
   * Siêu âm đã duyệt có ô số (#363), mới nhất trước, mọi chi nhánh: theo một thai kỳ hoặc theo người bệnh. `technicalServiceIds` lấy thêm kết quả chỉ có chữ của các dịch vụ này.
   */
  listSignedScans(
    tx: Prisma.TransactionClient,
    tenantId: string,
    filter: { careEpisodeId?: string; patientId?: string; measureKinds: string[]; technicalServiceIds?: string[]; exceptItemId?: string; departmentId?: string; take?: number },
  ) {
    return tx.paraclinicalResult.findMany({
      where: {
        tenantId,
        deletedAt: null,
        signedAt: { not: null },
        ...(filter.exceptItemId ? { clinicalOrderItemId: { not: filter.exceptItemId } } : {}),
        orderItem: {
          deletedAt: null,
          status: { not: 'CANCELLED' },
          technicalService: { serviceKind: { not: 'LAB' }, ...(filter.departmentId ? { departmentId: filter.departmentId } : {}) },
          order: { deletedAt: null, encounter: { deletedAt: null, ...(filter.careEpisodeId ? { careEpisodeId: filter.careEpisodeId } : {}), ...(filter.patientId ? { patientId: filter.patientId } : {}) } },
        },
        OR: [{ measurementKind: { in: filter.measureKinds } }, ...(filter.technicalServiceIds ? [{ orderItem: { technicalServiceId: { in: filter.technicalServiceIds } } }] : [])],
      },
      select: { clinicalOrderItemId: true, resultedAt: true, signedAt: true, measurements: true, orderItem: { select: { name: true, order: { select: { encounterId: true } } } } },
      orderBy: [{ resultedAt: 'desc' }, { signedAt: 'desc' }, { id: 'desc' }],
      take: filter.take ?? MAX_PATIENT_RESULTS,
    });
  }

  /** Tệp mới đính vào bản nháp chưa ai kiểm: bỏ lời xác nhận cũ. */
  async clearFetalSexConfirmation(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<void> {
    await tx.paraclinicalResult.updateMany({
      where: { tenantId, id, deletedAt: null, signedAt: null, noFetalSexConfirmedAt: { not: null } },
      data: { noFetalSexConfirmedAt: null, noFetalSexConfirmedBy: null, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  createResult(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    { clinicalOrderItemId, ...data }: ResultContentData & { clinicalOrderItemId: string },
  ): Promise<ParaclinicalResult> {
    return tx.paraclinicalResult.create({ data: { tenantId, clinicalOrderItemId, ...toContentColumns(data, actorId), createdBy: actorId, updatedBy: actorId } });
  }

  /** Kết quả theo id, KỂ CẢ bản đã bị thay thế (soft-delete) — dùng để hiện thông tin bản gốc của bản đính chính. */
  findByIdIncludingDeleted(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<ParaclinicalResult | null> {
    return tx.paraclinicalResult.findFirst({ where: { tenantId, id } });
  }

  /**
   * Đính chính: soft-delete bản ĐÃ KÝ (giữ nguyên nội dung — trigger DB chỉ chặn sửa nội dung) rồi tạo bản NHÁP thay thế trỏ về bản gốc (`supersedes_id` + lý do),
   * sao chép nội dung, các chỉ số (kèm khoảng tham chiếu đã chụp) và ảnh để người sửa chỉ việc chỉnh chỗ sai. Thứ tự soft-delete → tạo mới là bắt buộc vì
   * chỉ mục duy nhất cho phép đúng 1 kết quả hiệu lực mỗi dịch vụ. Trả `null` nếu bản gốc vừa bị người khác đính chính.
   */
  async createAmendmentDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    original: ResultWithValues,
    images: ParaclinicalResultImage[],
    reason: string,
  ): Promise<ParaclinicalResult | null> {
    const retired = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id: original.id, deletedAt: null, signedAt: { not: null } },
      data: { deletedAt: new Date(), deletedReason: `Đính chính: ${reason}`, updatedBy: actorId, version: { increment: 1 } },
    });
    if (retired.count !== 1) return null;
    const draft = await tx.paraclinicalResult.create({
      data: {
        tenantId,
        clinicalOrderItemId: original.clinicalOrderItemId,
        descriptionText: original.descriptionText,
        conclusionText: original.conclusionText,
        // Lời xác nhận ảnh, tệp không ghi giới tính thai KHÔNG chép: người duyệt bản mới phải kiểm lại.
        measurementKind: original.measurementKind,
        measurements: (original.measurements as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
        screening: (original.screening as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
        performedBy: actorId,
        resultedAt: original.resultedAt,
        approverId: null,
        supersedesId: original.id,
        amendmentReason: reason,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    if (original.values.length > 0) {
      await tx.paraclinicalResultValue.createMany({
        data: original.values.map((v) => ({
          tenantId,
          resultId: draft.id,
          labIndicatorId: v.labIndicatorId,
          indicatorCode: v.indicatorCode,
          indicatorName: v.indicatorName,
          abbreviation: v.abbreviation,
          unit: v.unit,
          valueType: v.valueType,
          decimals: v.decimals,
          valueText: v.valueText,
          note: v.note,
          interpretationText: v.interpretationText,
          referenceSnapshot: (v.referenceSnapshot as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
          sortOrder: v.sortOrder,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    if (images.length > 0) {
      await tx.paraclinicalResultImage.createMany({
        data: images.map((img) => ({
          tenantId,
          resultId: draft.id,
          storageKey: img.storageKey,
          fileName: img.fileName,
          contentType: img.contentType,
          sizeBytes: img.sizeBytes,
          sortOrder: img.sortOrder,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    return draft;
  }

  /**
   * Huỷ đính chính: soft-delete bản NHÁP đính chính rồi KHÔI PHỤC bản gốc đã ký (bỏ soft-delete). Thứ tự bắt buộc (chỉ mục duy nhất 1 kết quả hiệu lực/dịch vụ).
   * Trả `false` nếu bản nháp đã bị người khác duyệt/huỷ trước.
   */
  async restoreOriginal(tx: Prisma.TransactionClient, tenantId: string, actorId: string, draft: ParaclinicalResult): Promise<boolean> {
    if (draft.supersedesId === null) return false;
    const dropped = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id: draft.id, deletedAt: null, signedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'Huỷ đính chính — khôi phục bản đã duyệt', updatedBy: actorId, version: { increment: 1 } },
    });
    if (dropped.count !== 1) return false;
    const restored = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id: draft.supersedesId, deletedAt: { not: null } },
      data: { deletedAt: null, deletedReason: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return restored.count === 1;
  }

  /** Sửa NHÁP — `WHERE signed_at IS NULL` (DB còn trigger chặn lần nữa); trả số dòng cập nhật. */
  async updateDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    actorId: string,
    data: ResultContentData,
  ): Promise<number> {
    const r = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id, deletedAt: null, signedAt: null },
      data: { ...toContentColumns(data, actorId), updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Ký (duyệt & trả kết quả): chỉ khi chưa ký; trả số dòng cập nhật (0 = đã có người ký trước). */
  async sign(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, at: Date): Promise<number> {
    const r = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id, deletedAt: null, signedAt: null },
      data: { signedAt: at, signedBy: actorId, approverId: actorId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Lưu giá trị từng chỉ số: sửa dòng đã có theo `labIndicatorId`, thêm dòng mới nếu chưa có (không xoá). */
  async upsertValues(tx: Prisma.TransactionClient, tenantId: string, actorId: string, resultId: string, existing: ParaclinicalResultValue[], items: ResultValueData[]): Promise<void> {
    const byIndicator = new Map(existing.map((v) => [v.labIndicatorId, v]));
    for (const item of items) {
      const { referenceSnapshot, ...rest } = item;
      const snapshot = referenceSnapshot ?? Prisma.DbNull;
      const current = byIndicator.get(item.labIndicatorId);
      if (current) {
        await tx.paraclinicalResultValue.update({
          where: { id: current.id },
          data: { ...rest, referenceSnapshot: snapshot, updatedBy: actorId, version: { increment: 1 } },
        });
      } else {
        await tx.paraclinicalResultValue.create({
          data: { tenantId, resultId, ...rest, referenceSnapshot: snapshot, createdBy: actorId, updatedBy: actorId },
        });
      }
    }
  }

  // ---- ảnh đính kèm ----

  listImages(tx: Prisma.TransactionClient, tenantId: string, resultIds: string[]): Promise<ParaclinicalResultImage[]> {
    if (resultIds.length === 0) return Promise.resolve([]);
    return tx.paraclinicalResultImage.findMany({ where: { tenantId, resultId: { in: resultIds }, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  findImage(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<(ParaclinicalResultImage & { result: ParaclinicalResult }) | null> {
    return tx.paraclinicalResultImage.findFirst({ where: { tenantId, id, deletedAt: null }, include: { result: true } });
  }

  /** Số ảnh (KHÔNG tính tệp DICOM gốc) — giới hạn 8 ảnh/kết quả. */
  countImages(tx: Prisma.TransactionClient, tenantId: string, resultId: string): Promise<number> {
    return tx.paraclinicalResultImage.count({ where: { tenantId, resultId, deletedAt: null, contentType: { not: DICOM_CONTENT_TYPE } } });
  }

  /** Số tệp DICOM gốc của kết quả (#299 bổ sung 6) — giới hạn 4 tệp/kết quả. */
  countDicom(tx: Prisma.TransactionClient, tenantId: string, resultId: string): Promise<number> {
    return tx.paraclinicalResultImage.count({ where: { tenantId, resultId, deletedAt: null, contentType: DICOM_CONTENT_TYPE } });
  }

  createImage(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    data: { resultId: string; storageKey: string; fileName: string; contentType: string; sizeBytes: number; sortOrder: number },
  ): Promise<ParaclinicalResultImage> {
    return tx.paraclinicalResultImage.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  /** Gỡ NHÁP kết quả (chưa ký) kèm ảnh/tệp đính kèm — dùng khi trả kết quả đối tác lại cho kỹ thuật viên; `WHERE signed_at IS NULL`, trả số dòng đã gỡ. */
  async softDeleteDraftWithImages(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, reason: string): Promise<number> {
    const now = new Date();
    const r = await tx.paraclinicalResult.updateMany({
      where: { tenantId, id, deletedAt: null, signedAt: null },
      data: { deletedAt: now, deletedReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    if (r.count > 0) {
      await tx.paraclinicalResultImage.updateMany({ where: { tenantId, resultId: id, deletedAt: null }, data: { deletedAt: now, deletedReason: reason, updatedBy: actorId, version: { increment: 1 } } });
    }
    return r.count;
  }

  async softDeleteImage(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, reason: string): Promise<void> {
    await tx.paraclinicalResultImage.updateMany({
      where: { tenantId, id, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
