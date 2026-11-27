import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Patient } from '@prisma/client';
import { escapeLikePattern } from '../../common/like-pattern';

export interface CreatePatientData {
  patientCode: string;
  /** Mã trong sổ/phần mềm cũ (Nhập Excel, #308); vắng = không có. */
  legacyCode?: string | null;
  fullName: string;
  dob: Date;
  gender: string;
  phone: string;
  nationalIdEnc: Buffer | null;
  nationalIdHash: string | null;
  // Cột Json nullable của Prisma cần marker Prisma.JsonNull thay vì `null` thuần để set DB NULL
  // (khác Json bắt buộc, nơi `null` bị hiểu là literal JSON "null") — xem prisma.io/docs.
  addressJson: Prisma.InputJsonValue | typeof Prisma.JsonNull;
  allergyNote: string | null;
  // Ghi chú bổ sung tự do (docs/DECISIONS.md #068) — `familyHistory` (text cũ, cùng khuôn) đã
  // chuyển sang bảng `patient_family_history` có cấu trúc (Sprint 5), KHÔNG còn nhận qua đây; cột
  // DB `family_history` vẫn còn nhưng không ai ghi nữa.
  personalHistory: string | null;
  // Mở rộng hồ sơ hành chính (docs/DECISIONS.md #034) — text/date tự do, không danh mục.
  nationalIdIssuedAt: Date | null;
  nationalIdIssuedPlace: string | null;
  ethnicity: string | null;
  nationality: string | null;
  occupation: string | null;
  insuranceNumber: string | null;
  relativeFullName: string | null;
  relativeRelationship: string | null;
  relativePhone: string | null;
  relativeAddress: string | null;
}

/**
 * Chỉ field thật sự đổi mới nằm trong object — service tự quyết field nào có mặt. `photoKey`
 * không thuộc `CreatePatientData` (ảnh chỉ đổi qua endpoint upload riêng, `PatientService.
 * uploadPhoto()` — không tạo được lúc `POST /patients` vì chưa có `id` để đặt tên key).
 */
/** `mergedIntoId` chỉ ghi qua `PatientMergeService` (S5-06, PAT-04), không thuộc `CreatePatientData`. */
export type UpdatePatientData = Partial<CreatePatientData> & { photoKey?: string | null; mergedIntoId?: string };

/** Chỗ DUY NHẤT gọi Prisma cho bảng `patient` — theo .claude/docs/coding-standards.md. */
@Injectable()
export class PatientRepository {
  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreatePatientData): Promise<Patient> {
    return tx.patient.create({
      data: {
        tenantId,
        ...data,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<Patient | null> {
    return tx.patient.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  /**
   * `search`: `raw` khớp `patientCode`/`phone` (startsWith — cả hai đều có tiền tố cố định,
   * người dùng thường gõ từ đầu); `normalized` (đã bỏ dấu + viết thường qua
   * `stripVietnameseDiacritics`, tính ở service) khớp `searchKey` — cột dẫn xuất tận dụng GIN
   * trigram index `patient_tenant_id_search_key_trgm_idx` (S2-02, PAT-02).
   */
  list(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { cursor?: string; take: number; search?: { raw: string; normalized: string; cardPatientIds?: string[] }; sort?: 'asc' | 'desc' },
  ): Promise<Patient[]> {
    const where: Prisma.PatientWhereInput = { tenantId, deletedAt: null };
    if (params.search) {
      // Prisma KHÔNG tự thoát ký tự đại diện của LIKE: gõ "%" hay "_" sẽ khớp mọi hồ sơ nếu không thoát.
      const raw = escapeLikePattern(params.search.raw);
      where.OR = [
        { patientCode: { startsWith: raw, mode: 'insensitive' } },
        { phone: { startsWith: raw } },
        // Mã hồ sơ cũ (Nhập Excel, #308) — gõ từ đầu mã như `patientCode`.
        { legacyCode: { startsWith: raw, mode: 'insensitive' } },
        { searchKey: { contains: escapeLikePattern(params.search.normalized) } },
        // Số thẻ BHYT khớp chính xác (S2-04, #243) — id đã tra qua mã băm ở service.
        ...(params.search.cardPatientIds && params.search.cardPatientIds.length > 0 ? [{ id: { in: params.search.cardPatientIds } }] : []),
      ];
    }
    return tx.patient.findMany({
      where,
      // `id` là UUIDv7 (time-ordered) — sắp theo `id` tương đương sắp theo thời điểm tạo, không cần
      // sắp theo `createdAt` riêng. `desc` phục vụ popup "Tìm kiếm khách hàng" (hồ sơ mới nhất trước).
      orderBy: { id: params.sort ?? 'asc' },
      take: params.take,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  /**
   * PAT-03 — trùng "mềm": khớp CHÍNH XÁC `searchKey` (cột dẫn xuất, đã bỏ dấu + viết thường —
   * xem S2-02) + `dob`, khác `list()` dùng `contains` cho tìm kiếm gợi ý. `take: 10` chặn kết quả
   * phòng trường hợp bất thường (nhiều hồ sơ trùng cả tên lẫn ngày sinh) — về nghiệp vụ số này
   * gần như luôn 0 hoặc 1.
   */
  findPossibleDuplicates(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { normalizedFullName: string; dob: Date },
  ): Promise<Patient[]> {
    return tx.patient.findMany({
      where: { tenantId, deletedAt: null, searchKey: params.normalizedFullName, dob: params.dob },
      orderBy: { id: 'asc' },
      take: 10,
    });
  }

  /**
   * Tra trùng SĐT — khớp CHÍNH XÁC (không `startsWith` như `list()`), dùng index có sẵn
   * `(tenant_id, phone)`. `excludePatientId`: loại chính hồ sơ đang sửa. Xem
   * `packages/shared/src/patient.ts` (`patientByPhoneQuerySchema`) — KHÁC PAT-03
   * (`findPossibleDuplicates`, khớp tên+ngày sinh): SĐT được phép trùng thật sự, đây chỉ liệt kê
   * để cảnh báo mềm hoặc để lễ tân chọn đúng người ở trang Tiếp nhận, không phải phát hiện trùng
   * hồ sơ.
   */
  findByPhone(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { phone: string; excludePatientId?: string },
  ): Promise<Patient[]> {
    return tx.patient.findMany({
      where: {
        tenantId,
        deletedAt: null,
        phone: params.phone,
        ...(params.excludePatientId ? { id: { not: params.excludePatientId } } : {}),
      },
      orderBy: { id: 'asc' },
      take: 10,
    });
  }

  /**
   * Tra trùng CCCD (màn hình "Tiếp nhận bệnh nhân", mockup đã duyệt) — khớp CHÍNH XÁC
   * `nationalIdHash` (đã băm ở service qua `hashForLookup`, cùng cơ chế C3 chặn trùng lúc tạo/sửa
   * — .claude/docs/data-model.md). Về nghiệp vụ tối đa 1 kết quả (CCCD là duy nhất trong tenant)
   * nhưng vẫn trả mảng, cùng hình dạng `findByPhone()` để nơi gọi dùng chung một kiểu xử lý.
   */
  findByNationalIdHash(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { nationalIdHash: string; excludePatientId?: string },
  ): Promise<Patient[]> {
    return tx.patient.findMany({
      where: {
        tenantId,
        deletedAt: null,
        nationalIdHash: params.nationalIdHash,
        ...(params.excludePatientId ? { id: { not: params.excludePatientId } } : {}),
      },
      orderBy: { id: 'asc' },
      take: 10,
    });
  }

  /**
   * `updateMany` + kiểm `count` (không phải `update`) vì cần điều kiện `version = ?` trong cùng
   * `WHERE` cho optimistic locking (.claude/docs/data-model.md) — `update()` của Prisma chỉ nhận
   * unique field làm điều kiện, không ghép thêm được `version`.
   */
  /**
   * Batch resolve tên/mã hồ sơ theo id — hạ tầng cho `PatientReaderPort` (S5-05, ADM-03). Không lọc
   * `deletedAt` (patient không xoá cứng) và KHÔNG loại hồ sơ đã gộp (`mergedIntoId` khác null) — nhật
   * ký hoạt động vẫn phải hiện đúng tên hồ sơ tại thời điểm thao tác xảy ra.
   */
  findSummariesByIds(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ids: string[],
  ): Promise<{ id: string; fullName: string; patientCode: string }[]> {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    return tx.patient.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, fullName: true, patientCode: true },
    });
  }

  /**
   * Hồ sơ ĐÃ CÓ có thể trùng với các dòng của file nhập (#308): cùng họ tên đã chuẩn hoá (`searchKey`, như PAT-03), cùng băm CCCD hoặc cùng Mã hồ sơ cũ. MỘT truy vấn cho cả file;
   * ngày sinh/điều kiện còn lại do người gọi lọc tiếp. Bỏ hồ sơ đã gộp (`mergedIntoId`) — chúng không còn là hồ sơ sống.
   */
  findPossibleDuplicatesForImport(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { searchKeys: string[]; nationalIdHashes: string[]; legacyCodes: string[] },
  ): Promise<Pick<Patient, 'id' | 'patientCode' | 'fullName' | 'dob' | 'gender' | 'phone' | 'searchKey' | 'nationalIdHash' | 'legacyCode'>[]> {
    const or: Prisma.PatientWhereInput[] = [];
    if (params.searchKeys.length > 0) or.push({ searchKey: { in: params.searchKeys } });
    if (params.nationalIdHashes.length > 0) or.push({ nationalIdHash: { in: params.nationalIdHashes } });
    if (params.legacyCodes.length > 0) or.push({ legacyCode: { in: params.legacyCodes } });
    if (or.length === 0) return Promise.resolve([]);
    return tx.patient.findMany({
      where: { tenantId, deletedAt: null, mergedIntoId: null, OR: or },
      select: { id: true, patientCode: true, fullName: true, dob: true, gender: true, phone: true, searchKey: true, nationalIdHash: true, legacyCode: true },
      orderBy: { id: 'asc' },
    });
  }

  /** Lần khám gần nhất (giờ tiếp nhận) của từng bệnh nhân — hiện ở thẻ "đã có hồ sơ" khi nhập Excel. Mọi chi nhánh (hồ sơ bệnh nhân dùng chung cả công ty). */
  async lastVisitByPatient(tx: Prisma.TransactionClient, tenantId: string, patientIds: string[]): Promise<Map<string, Date>> {
    if (patientIds.length === 0) return new Map();
    const rows = await tx.encounter.groupBy({
      by: ['patientId'],
      where: { tenantId, patientId: { in: patientIds }, deletedAt: null },
      _max: { checkedInAt: true },
    });
    return new Map(rows.flatMap((r) => (r._max.checkedInAt ? [[r.patientId, r._max.checkedInAt] as const] : [])));
  }

  async updateIfVersionMatches(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    data: UpdatePatientData,
  ): Promise<number> {
    const result = await tx.patient.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }
}
