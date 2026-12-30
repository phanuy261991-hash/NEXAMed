import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ParaclinicalResultValue, Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  DicomDisabledError,
  DOCUMENT_CONTENT_TYPE,
  InvalidPhotoError,
  sniffDocumentKind,
  sniffImageExtension,
  STORAGE_PORT,
  type StoragePort,
  checkParaclinicalSectionComplete,
  FETAL_SEX_UNCONFIRMED_MESSAGE,
  fetalSexMessage,
  deriveQueueBucket,
  evaluateLabValue,
  formatLabReferenceText,
  getVietnamDateString,
  groupQueueItems,
  ParaclinicalItemInvalidStateError,
  ParaclinicalPaymentRequiredError,
  ParaclinicalResultIncompleteError,
  PARACLINICAL_QUEUE_BUCKETS,
  parseLabNumber,
  selectLabReference,
  type LabAgeUnit,
  type LabPatientContext,
  stripVietnameseDiacritics,
  vietnamDayRange,
  type ClinicConfigReaderPort,
  type LabReferenceRow,
  type ParaclinicalServiceKind,
} from '@nexamed/core';
import {
  calculateAgeYears,
  formatPatientAge,
  type DataScope,
  PARACLINICAL_DICOM_MAX_BYTES,
  PARACLINICAL_DICOM_MAX_COUNT,
  PARACLINICAL_IMAGE_MAX_BYTES,
  PARACLINICAL_IMAGE_MAX_COUNT,
  specimenCapLabel,
  type QueueTube,
  type ListParaclinicalQueueQuery,
  type AmendParaclinicalResultRequest,
  type ListParaclinicalQueueResponse,
  type ParaclinicalQueueBucket,
  type ParaclinicalReference,
  type ParaclinicalResultForm,
  type ParaclinicalResultSection,
  type ParaclinicalResultValueView,
  type SaveParaclinicalResultRequest,
  type ScreeningResult,
  type StartParaclinicalItemsRequest,
  type StartParaclinicalItemsResponse,
} from '@nexamed/shared';
import { CervicalScreeningRepository } from '../gyn-care/cervical-screening.repository';
import { ResultTemplateRepository } from '../technical-service/result-template.repository';
import { userBranchWhere } from '../../infrastructure/persistence/branch-membership.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { signFileToken } from '../../infrastructure/storage/signed-url';
import { ClinicalOrderRepository } from '../clinical-order/clinical-order.repository';
import { UserAccountRepository } from '../iam/user-account.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { TechnicalServiceRepository, type IndicatorLinkFullRow } from '../technical-service/technical-service.repository';
import { asCapColor, enrich, toGender, type EnrichedItem, type Gender } from './paraclinical-item.helpers';
import { ParaclinicalResultRepository, type ResultValueData, type ResultWithValues } from './paraclinical-result.repository';
import { isRestrictedResult, isRestrictedValue, maskText } from './restricted-result';
import { screeningKindOf, screeningOf, screeningProblem } from './screening-result';
import { fetalSexFieldsOf, isFetalItem, MAX_FOLLICLE_SCANS, measurementProblems, OBSTETRIC_KINDS, pregnancyOf, snapshotMeasurements, storedMeasurements, toUltrasoundContext } from './ultrasound-scan';

/**
 * Phạm vi của MỘT lần gọi (docs/DECISIONS.md #215): `dataScope` của quyền thuộc nhóm menu (`lab_result.*` hoặc `imaging_result.*`) + các loại dịch vụ mà nhóm đó phục vụ.
 * Dịch vụ ngoài `kinds` coi như không tồn tại với endpoint này (404) — tài khoản chỉ có quyền Xét nghiệm không mở được kết quả siêu âm và ngược lại.
 */
export interface ResultAccessScope {
  dataScope: DataScope;
  kinds: readonly ParaclinicalServiceKind[];
  /** Module quyền của nhóm (`lab_result` | `imaging_result`) — dùng để liệt kê bác sĩ có quyền duyệt đúng nhóm. */
  permissionModule: string;
  /** Chi nhánh đang làm việc của phiên (docs/DECISIONS.md #231): hàng đợi/kết quả chỉ thấy lượt khám của chi nhánh này, chi nhánh khác → 404. */
  branchId: string;
  /**
   * CHỈ đặt khi mở kết quả qua tab "Kết quả cận lâm sàng" của hồ sơ bệnh nhân (docs/DECISIONS.md #234): kết quả đi theo người bệnh nên bỏ lọc chi nhánh, nhưng dòng chỉ định phải thuộc đúng
   * bệnh nhân này và đã được duyệt (`COMPLETED`) — ngoài ra 404. Không đặt ở mọi đường khác.
   */
  crossBranchPatientId?: string;
}

interface PersistedSection {
  id: string;
  isFetal: boolean;
  /** Ảnh, tệp đã được xác nhận không ghi giới tính thai. */
  confirmed: boolean;
}

const blank = (v: string | null | undefined): boolean => v === null || v === undefined || v.trim() === '';
const normalizeText = (v: string | null | undefined): string | null => (blank(v) ? null : (v as string).trim());

export function toReferenceRow(r: { sex: LabReferenceRow['sex']; ageFromYears: number; ageToYears: number | null; ageFromUnit?: string; ageToUnit?: string; lowValue: number | null; highValue: number | null; lowInclusive: boolean; highInclusive: boolean; normalText: string | null; displayText: string | null }): LabReferenceRow {
  return {
    sex: r.sex,
    ageFromYears: r.ageFromYears,
    ageToYears: r.ageToYears,
    ageFromUnit: (r.ageFromUnit ?? 'YEAR') as LabAgeUnit,
    ageToUnit: (r.ageToUnit ?? 'YEAR') as LabAgeUnit,
    lowValue: r.lowValue,
    highValue: r.highValue,
    lowInclusive: r.lowInclusive,
    highInclusive: r.highInclusive,
    normalText: r.normalText,
    displayText: r.displayText,
  };
}

function choiceOptionsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

/**
 * Hàng đợi + thực hiện + nhập/duyệt kết quả cận lâm sàng (Cận lâm sàng GĐ4 đợt 1, docs/DECISIONS.md #212).
 * Luồng: ORDERED (đã thu tiền hoặc được phép thực hiện trước) → "Lấy mẫu / Gọi vào phòng" → IN_PROGRESS → nhập kết quả (nháp) → "Gửi duyệt" → RESULTED
 * → bác sĩ "Duyệt & trả kết quả" (ký) → COMPLETED. Xét nghiệm cùng phiếu + cùng trạng thái được GỘP thành 1 nhóm (một lần lấy mẫu, một màn nhập).
 */
@Injectable()
export class ParaclinicalResultService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly orderRepository: ClinicalOrderRepository,
    private readonly resultRepository: ParaclinicalResultRepository,
    private readonly technicalServiceRepository: TechnicalServiceRepository,
    private readonly userRepository: UserAccountRepository,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly configService: ConfigService,
    private readonly obgynHistoryService: PatientObgynHistoryService,
    private readonly templateRepository: ResultTemplateRepository,
    private readonly screeningRepository: CervicalScreeningRepository,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Hàng đợi
  // ---------------------------------------------------------------------------------------------

  async listQueue(tenantId: string, actorId: string, scope: ResultAccessScope, query: ListParaclinicalQueueQuery): Promise<ListParaclinicalQueueResponse> {
    const allowBeforePayment = await this.clinicConfigReader.getParaclinicalBeforePaymentEnabled(tenantId);
    // "Gửi mẫu đối tác" (#291): công tắc bật thì mẫu ĐÃ LẤY của dịch vụ gửi đối tác sang hàng đợi riêng, không còn ở đây (chưa lấy mẫu thì vẫn ở "Chờ lấy mẫu").
    const partnerEnabled = await this.clinicConfigReader.getLabPartnerEnabled(tenantId);
    const date = query.date ?? getVietnamDateString();
    const { startUtc, endUtc } = vietnamDayRange(date);

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const scopeDepartmentId = await this.resolveScopeDepartment(tx, tenantId, actorId, scope.dataScope);
      // Scope `department` mà actor chưa gán Khoa/Phòng thì không khớp phòng nào → hàng đợi rỗng (không lỗi).
      const items = enrich(await this.orderRepository.listQueueItems(tx, tenantId, scope.branchId, { from: startUtc, to: endUtc })).filter(
        (i) =>
          scope.kinds.includes(i.serviceKind) &&
          // Lọc TỪNG DÒNG trước khi gộp nhóm (các dịch vụ cùng phiếu + cùng trạng thái gộp một nhóm; bỏ cả nhóm sẽ làm mất dịch vụ tại phòng khám đi chung).
          !(partnerEnabled && i.row.technicalService?.sentToPartner && (i.status === 'IN_PROGRESS' || i.status === 'RESULTED')) &&
          (scopeDepartmentId === undefined || (scopeDepartmentId !== null && i.row.technicalService?.departmentId === scopeDepartmentId)),
      );
      const groups = groupQueueItems(items);

      const counts = Object.fromEntries(PARACLINICAL_QUEUE_BUCKETS.map((b) => [b, 0])) as Record<ParaclinicalQueueBucket, number>;
      const needle = query.q ? stripVietnameseDiacritics(query.q).toLowerCase() : null;
      const rows: ListParaclinicalQueueResponse['items'] = [];
      const collectorIds = new Set<string>();
      const collectorOfRow = new Map<string, string>();
      // Tên + màu nắp của loại Mẫu bệnh phẩm (cho ống dự kiến) — tra 1 lần mỗi mã.
      const specimenInfoCache = new Map<string, Promise<{ name: string | null; capColor: string | null }>>();
      const specimenInfoOf = (code: string | null): Promise<{ name: string | null; capColor: string | null }> => {
        const key = code ?? '';
        if (!specimenInfoCache.has(key)) {
          specimenInfoCache.set(
            key,
            code ? this.referenceCatalogRepository.findByCategoryAndCode(tx, tenantId, 'SPECIMEN_TYPE', code).then((r) => ({ name: r?.name ?? null, capColor: r?.capColor ?? null })) : Promise.resolve({ name: null, capColor: null }),
          );
        }
        return specimenInfoCache.get(key)!;
      };
      // Tên Mẫu bệnh phẩm / Nhóm dịch vụ theo mã — tra 1 lần mỗi mã trong lượt gọi này.
      const catalogNames = new Map<string, Promise<string | null>>();
      const nameOf = (category: 'SPECIMEN_TYPE' | 'TECH_SERVICE_CATEGORY', code: string | null | undefined): Promise<string | null> => {
        if (!code) return Promise.resolve(null);
        const key = `${category}:${code}`;
        if (!catalogNames.has(key)) catalogNames.set(key, this.referenceCatalogRepository.findByCategoryAndCode(tx, tenantId, category, code).then((r) => r?.name ?? null));
        return catalogNames.get(key)!;
      };

      for (const group of groups) {
        const first = group[0]!;
        const bucket = deriveQueueBucket(first.status, first.paid, allowBeforePayment);
        if (bucket === null) continue;
        counts[bucket] += 1;
        if (query.bucket && query.bucket !== bucket) continue;

        const service = first.row.technicalService!;
        if (query.departmentId && service.departmentId !== query.departmentId) continue;

        const patient = first.row.order.encounter.patient;
        const serviceNames = group.map((g) => g.row.technicalService!.name);
        if (needle !== null) {
          const haystack = stripVietnameseDiacritics([patient.fullName, patient.patientCode, first.row.order.orderNo, ...serviceNames].join(' ')).toLowerCase();
          if (!haystack.includes(needle)) continue;
        }

        const specimenNames = [...new Set((await Promise.all(group.map((g) => nameOf('SPECIMEN_TYPE', g.row.technicalService!.specimenTypeCode)))).filter((n): n is string => n !== null))];
        const categoryNames = [...new Set((await Promise.all(group.map((g) => nameOf('TECH_SERVICE_CATEGORY', g.row.technicalService!.categoryCode)))).filter((n): n is string => n !== null))];
        const waitingSince = first.status === 'IN_PROGRESS' && first.row.collectedAt ? first.row.collectedAt : first.row.order.createdAt;

        // Ống mẫu của dòng (chỉ xét nghiệm): ống đã sinh SID, và ống DỰ KIẾN gộp theo loại mẫu cho dòng chưa mở hộp thoại lấy mẫu (docs/DECISIONS.md #220).
        const tubes: QueueTube[] = [];
        if (first.serviceKind === 'LAB') {
          const seenTubes = new Set<string>();
          const plannedSpecimens = new Map<string, string | null>();
          for (const g of group) {
            const tube = g.row.specimenTube;
            if (tube && tube.status !== 'CANCELLED') {
              if (seenTubes.has(tube.id)) continue;
              seenTubes.add(tube.id);
              const capColor = asCapColor(tube.capColor);
              tubes.push({ id: tube.id, sid: tube.sid, status: tube.status, specimenName: tube.specimenName, capColor, capLabel: specimenCapLabel(capColor) });
            } else if (!tube && g.status === 'ORDERED') {
              const code = g.row.technicalService!.specimenTypeCode;
              plannedSpecimens.set(code ?? '', code);
            }
          }
          for (const code of plannedSpecimens.values()) {
            const info = await specimenInfoOf(code);
            const capColor = asCapColor(info.capColor);
            tubes.push({ id: null, sid: null, status: 'PLANNED', specimenName: info.name, capColor, capLabel: specimenCapLabel(capColor) });
          }
        }
        // Lúc + người lấy mẫu: lần lấy MỚI NHẤT trong nhóm (lấy nhiều ống ở các thời điểm khác nhau).
        const collectedItem = group.reduce<EnrichedItem | null>((best, g) => (g.row.collectedAt && (!best || g.row.collectedAt > best.row.collectedAt!) ? g : best), null);
        if (collectedItem?.row.collectedBy) collectorIds.add(collectedItem.row.collectedBy);
        const rowKey = first.id;
        if (collectedItem?.row.collectedBy) collectorOfRow.set(rowKey, collectedItem.row.collectedBy);
        rows.push({
          key: first.id,
          orderId: first.row.order.id,
          tubes,
          collectedAt: collectedItem?.row.collectedAt?.toISOString() ?? null,
          collectedByName: null,
          hasDraft: group.some((g) => g.row.results.some((r) => r.signedAt === null)),
          itemIds: group.map((g) => g.id),
          orderNo: first.row.order.orderNo,
          encounterId: first.row.order.encounter.id,
          patientId: patient.id,
          patientName: patient.fullName,
          patientCode: patient.patientCode,
          ageYears: calculateAgeYears(patient.dob.toISOString()),
          ageLabel: formatPatientAge(patient.dob.toISOString()),
          gender: toGender(patient.gender),
          serviceKind: first.serviceKind,
          serviceNames,
          specimenNames,
          categoryNames,
          isAmendment: group.some((g) => g.row.results.some((r) => r.supersedesId !== null)),
          departmentId: service.department?.id ?? null,
          departmentName: service.department?.name ?? null,
          bucket,
          paid: group.every((g) => g.paid),
          waitingSince: waitingSince.toISOString(),
        });
      }

      // Tên người lấy mẫu: tra 1 lần cho cả danh sách.
      if (collectorIds.size > 0) {
        const collectorNames = new Map((await this.userRepository.findFullNamesByIds(tx, tenantId, [...collectorIds])).map((u) => [u.id, u.fullName]));
        for (const row of rows) {
          const collectorId = collectorOfRow.get(row.key);
          if (collectorId) row.collectedByName = collectorNames.get(collectorId) ?? null;
        }
      }

      // Tab "Đã trả kết quả": mới nhất lên đầu; các tab còn lại: chờ lâu nhất lên đầu.
      rows.sort((a, b) => (query.bucket === 'COMPLETED' ? b.waitingSince.localeCompare(a.waitingSince) : a.waitingSince.localeCompare(b.waitingSince)));
      return { items: rows, counts, allowBeforePayment };
    });
  }

  /** "Lấy mẫu" / "Gọi vào phòng": các dòng cùng phiếu ORDERED → IN_PROGRESS. */
  async startItems(tenantId: string, actorId: string, scope: ResultAccessScope, dto: StartParaclinicalItemsRequest, meta: RequestMeta): Promise<StartParaclinicalItemsResponse> {
    const allowBeforePayment = await this.clinicConfigReader.getParaclinicalBeforePaymentEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const ids = [...new Set(dto.itemIds)];
      const items = enrich(await this.orderRepository.findQueueItemsByIds(tx, tenantId, scope.branchId, ids));
      if (items.length !== ids.length) throw new NotFoundException();
      for (const item of items) await this.assertInDepartmentScope(tx, tenantId, actorId, scope, item);
      const orderId = items[0]!.clinicalOrderId;
      if (items.some((i) => i.clinicalOrderId !== orderId)) throw new ParaclinicalItemInvalidStateError('Chỉ lấy mẫu / gọi vào phòng được các dịch vụ cùng một phiếu chỉ định.');
      await this.lockOrder(tx, tenantId, orderId);
      this.assertEncounterOpen(items[0]!);
      for (const item of items) {
        if (item.status !== 'ORDERED') throw new ParaclinicalItemInvalidStateError(`"${item.row.name}" không ở trạng thái chờ lấy mẫu / gọi vào phòng.`);
        if (!item.paid && !allowBeforePayment) throw new ParaclinicalPaymentRequiredError();
      }

      const count = await this.orderRepository.markStarted(tx, tenantId, ids, actorId, new Date());
      if (count !== ids.length) throw new ParaclinicalItemInvalidStateError('Dịch vụ vừa được người khác xử lý — tải lại hàng đợi.');

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'paraclinical.started',
        entityType: 'clinical_order',
        entityId: orderId,
        afterJson: { itemIds: ids, count },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { itemId: ids[0]! };
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Màn nhập / duyệt kết quả
  // ---------------------------------------------------------------------------------------------

  async getForm(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.buildForm(tx, tenantId, actorId, scope, itemId, meta));
  }

  /** Lưu nháp, hoặc gửi duyệt khi `dto.submit`. Người có quyền `enter` (không cần quyền duyệt). */
  async save(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, dto: SaveParaclinicalResultRequest, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    const partnerEnabled = await this.clinicConfigReader.getLabPartnerEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      this.assertNotPartnerService(partnerEnabled, group);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEditable(group);

      const results = await this.persistSections(tx, tenantId, actorId, group, dto, { strict: dto.submit, canConfirm: `${scope.permissionModule}.approve` in (await findAllPermissionsForUser(tx, tenantId, actorId)) });
      const ids = group.map((g) => g.id);
      if (dto.submit) {
        await this.orderRepository.transitionStatus(tx, tenantId, ids, ['IN_PROGRESS', 'RESULTED'], 'RESULTED', actorId);
      }
      for (const r of results) {
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: dto.submit ? 'paraclinical_result.submitted' : 'paraclinical_result.saved',
          entityType: 'paraclinical_result',
          entityId: r.id,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  /** "Duyệt & trả kết quả" (ký): lưu nội dung gửi kèm, kiểm đủ rồi ký mọi kết quả của nhóm trong CÙNG transaction. Người có quyền `approve`. */
  async approve(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, dto: SaveParaclinicalResultRequest, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    const partnerEnabled = await this.clinicConfigReader.getLabPartnerEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      this.assertNotPartnerService(partnerEnabled, group);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEditable(group);

      const results = await this.persistSections(tx, tenantId, actorId, group, dto, { strict: true, canConfirm: true });
      await this.assertFilesConfirmed(tx, tenantId, results);
      const saved = await this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id));
      const supersededBy = new Map(saved.filter((r) => r.supersedesId !== null).map((r) => [r.id, r.supersedesId as string]));
      const signedAt = new Date();
      for (const r of results) {
        const signed = await this.resultRepository.sign(tx, tenantId, r.id, actorId, signedAt);
        if (signed !== 1) throw new ParaclinicalItemInvalidStateError('Kết quả đã được duyệt trước đó.');
        const supersedes = supersededBy.get(r.id);
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: supersedes ? 'paraclinical_result.amended' : 'paraclinical_result.approved',
          entityType: 'paraclinical_result',
          entityId: r.id,
          afterJson: supersedes ? { signedAt: signedAt.toISOString(), supersedesId: supersedes } : { signedAt: signedAt.toISOString() },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      const ids = group.map((g) => g.id);
      const moved = await this.orderRepository.transitionStatus(tx, tenantId, ids, ['IN_PROGRESS', 'RESULTED'], 'COMPLETED', actorId);
      if (moved !== ids.length) throw new ParaclinicalItemInvalidStateError('Dịch vụ vừa được người khác xử lý — tải lại.');
      for (const item of group) await this.syncScreening(tx, tenantId, actorId, scope.branchId, item, screeningOf(saved.find((r) => r.clinicalOrderItemId === item.id)));
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  /** Đường dẫn ký có hạn 60 phút (đủ cho 1 ca làm việc ở màn nhập + in phiếu) — cùng cơ chế `signFileToken` của ảnh đại diện bệnh nhân. */
  private signImageUrl(tenantId: string, key: string, encryptionKey: string): string {
    const exp = Math.floor(Date.now() / 1000) + 60 * 60;
    return `/api/v1/files/${signFileToken({ tenantId, key, exp }, encryptionKey)}`;
  }

  /**
   * Thêm ảnh đính kèm (siêu âm, X-quang...) vào kết quả của một dịch vụ đang thực hiện. Kiểm magic-byte (không tin Content-Type của client), ≤ 5 MB, tối đa 8 ảnh;
   * tạo bản nháp kết quả nếu chưa có. Chỉ khi chưa duyệt (đã duyệt là bản ký — DB còn trigger chặn lần nữa).
   */
  async addImage(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, file: { buffer: Buffer; originalname: string }, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    if (file.buffer.byteLength > PARACLINICAL_IMAGE_MAX_BYTES) throw new InvalidPhotoError('Ảnh vượt quá 5MB, vui lòng chọn ảnh nhỏ hơn.');
    const extension = sniffImageExtension(file.buffer);
    if (!extension) throw new InvalidPhotoError('Chỉ nhận ảnh định dạng JPG hoặc PNG.');
    return this.attachResultFile(tenantId, actorId, scope, itemId, file, meta, {
      extension,
      contentType: extension === 'jpg' ? 'image/jpeg' : 'image/png',
      dicom: false,
      maxCount: PARACLINICAL_IMAGE_MAX_COUNT,
      limitMessage: `Mỗi kết quả tối đa ${PARACLINICAL_IMAGE_MAX_COUNT} ảnh.`,
      labMessage: 'Xét nghiệm không có ảnh đính kèm.',
      auditAction: 'paraclinical_result.image_added',
    });
  }

  /**
   * Đính tệp DICOM gốc vào kết quả chẩn đoán hình ảnh/thăm dò (docs/DECISIONS.md #299 bổ sung 6): chỉ khi công tắc "Dùng tệp DICOM" BẬT (đọc TRƯỚC transaction — #264), nhận diện bằng magic byte
   * (128 byte tự do rồi `DICM`), ≤ 50 MB, tối đa 4 tệp/kết quả. Cùng quy tắc với ảnh: tạo bản nháp nếu chưa có, chỉ khi chưa duyệt (sau duyệt phải "Đính chính").
   */
  async addDicom(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, file: { buffer: Buffer; originalname: string }, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    if (!(await this.clinicConfigReader.getDicomEnabled(tenantId))) throw new DicomDisabledError();
    if (file.buffer.byteLength > PARACLINICAL_DICOM_MAX_BYTES) throw new InvalidPhotoError('Tệp DICOM vượt quá 50MB, vui lòng chọn tệp nhỏ hơn.');
    if (sniffDocumentKind(file.buffer) !== 'dcm') throw new InvalidPhotoError('Chỉ nhận tệp DICOM (.dcm).');
    return this.attachResultFile(tenantId, actorId, scope, itemId, file, meta, {
      extension: 'dcm',
      contentType: DOCUMENT_CONTENT_TYPE.dcm,
      dicom: true,
      maxCount: PARACLINICAL_DICOM_MAX_COUNT,
      limitMessage: `Mỗi kết quả tối đa ${PARACLINICAL_DICOM_MAX_COUNT} tệp DICOM.`,
      labMessage: 'Xét nghiệm không có tệp DICOM.',
      auditAction: 'paraclinical_result.dicom_added',
    });
  }

  /** Phần chung của đính ảnh và đính DICOM: khoá phiếu chỉ định, kiểm còn sửa được, tạo nháp nếu chưa có, đếm theo loại, lưu tệp rồi ghi DB (lỗi DB thì dọn tệp vừa lưu). */
  private async attachResultFile(
    tenantId: string,
    actorId: string,
    scope: ResultAccessScope,
    itemId: string,
    file: { buffer: Buffer; originalname: string },
    meta: RequestMeta,
    opts: { extension: string; contentType: string; dicom: boolean; maxCount: number; limitMessage: string; labMessage: string; auditAction: 'paraclinical_result.image_added' | 'paraclinical_result.dicom_added' },
  ): Promise<ParaclinicalResultForm> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEditable(group);
      const item = group.find((g) => g.id === itemId) ?? group[0]!;
      if (item.serviceKind === 'LAB') throw new ParaclinicalItemInvalidStateError(opts.labMessage);

      let [result] = await this.resultRepository.findActiveByItemIds(tx, tenantId, [item.id]);
      if (!result) {
        const created = await this.resultRepository.createResult(tx, tenantId, actorId, { clinicalOrderItemId: item.id, descriptionText: null, conclusionText: null, performedBy: actorId, resultedAt: null, approverId: null });
        result = { ...created, values: [] };
      }
      const count = opts.dicom ? await this.resultRepository.countDicom(tx, tenantId, result.id) : await this.resultRepository.countImages(tx, tenantId, result.id);
      if (count >= opts.maxCount) throw new ParaclinicalItemInvalidStateError(opts.limitMessage);

      const key = `paraclinical/${result.id}/${randomUUID()}.${opts.extension}`;
      await this.storage.save(tenantId, key, file.buffer, opts.contentType);
      try {
        const image = await this.resultRepository.createImage(tx, tenantId, actorId, {
          resultId: result.id,
          storageKey: key,
          fileName: file.originalname.slice(0, 200),
          contentType: opts.contentType,
          sizeBytes: file.buffer.byteLength,
          sortOrder: count,
        });
        await this.resultRepository.clearFetalSexConfirmation(tx, tenantId, result.id, actorId);
        await writeAuditLog(tx, tenantId, { actorId, action: opts.auditAction, entityType: 'paraclinical_result', entityId: result.id, afterJson: { imageId: image.id }, ip: meta.ip, userAgent: meta.userAgent });
      } catch (err) {
        await this.storage.delete(tenantId, key); // ghi DB lỗi thì dọn file vừa lưu, không để rác không ai trỏ tới
        throw err;
      }
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  /** Gỡ ảnh đính kèm (soft-delete; file giữ lại trong kho để truy vết). Chỉ khi kết quả chưa duyệt. */
  async removeImage(tenantId: string, actorId: string, scope: ResultAccessScope, imageId: string, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const image = await this.resultRepository.findImage(tx, tenantId, imageId);
      if (!image) throw new NotFoundException();
      const itemId = image.result.clinicalOrderItemId;
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEditable(group);
      await this.resultRepository.softDeleteImage(tx, tenantId, imageId, actorId, 'removed_by_user');
      await writeAuditLog(tx, tenantId, { actorId, action: 'paraclinical_result.image_removed', entityType: 'paraclinical_result', entityId: image.resultId, afterJson: { imageId }, ip: meta.ip, userAgent: meta.userAgent });
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  /** Ghi audit mỗi lần in phiếu kết quả (dữ liệu y tế đưa ra giấy) — web tự dựng bản in từ dữ liệu đã tải. Một dòng audit cho mỗi kết quả trong nhóm. */
  async recordPrint(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      if (group[0]!.status === 'ORDERED') throw new ParaclinicalItemInvalidStateError('Chưa có kết quả để in.');
      const results = await this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id));
      if (results.length === 0) throw new NotFoundException();
      await this.assertDraftPrintable(tx, tenantId, group, results.filter((r) => r.signedAt === null));
      for (const r of results) {
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'paraclinical_result.printed',
          entityType: 'paraclinical_result',
          entityId: r.id,
          afterJson: { signed: r.signedAt !== null },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
    });
  }

  /** Kết quả về thai có ảnh hoặc tệp (kể cả DICOM, PDF): người duyệt phải xác nhận đã kiểm, không ghi giới tính thai (#363). */
  private async assertFilesConfirmed(tx: Prisma.TransactionClient, tenantId: string, results: readonly PersistedSection[]): Promise<void> {
    const unconfirmed = results.filter((r) => r.isFetal && !r.confirmed);
    if ((await this.resultRepository.listImages(tx, tenantId, unconfirmed.map((r) => r.id))).length > 0) throw new ParaclinicalResultIncompleteError(FETAL_SEX_UNCONFIRMED_MESSAGE);
  }

  /** Bản CHƯA duyệt về thai cũng không được in khi còn chữ chỉ giới tính hoặc tệp chưa kiểm. */
  private async assertDraftPrintable(tx: Prisma.TransactionClient, tenantId: string, group: EnrichedItem[], drafts: ResultWithValues[]): Promise<void> {
    if (drafts.length === 0) return;
    const kinds = await this.templateRepository.listMeasureKinds(tx, tenantId, group.map((g) => g.row.technicalServiceId!));
    const fetal = drafts.filter((r) => {
      const item = group.find((g) => g.id === r.clinicalOrderItemId)!;
      return isFetalItem(item, r.measurementKind, kinds.get(item.row.technicalServiceId!) ?? []);
    });
    const fields = fetal.flatMap((r) => fetalSexFieldsOf({ ...r, measurements: storedMeasurements(r.measurements) }));
    if (fields.length > 0) throw new ParaclinicalResultIncompleteError(fetalSexMessage([...new Set(fields)]));
    await this.assertFilesConfirmed(tx, tenantId, fetal.map((r) => ({ id: r.id, isFetal: true, confirmed: r.noFetalSexConfirmedAt !== null })));
  }

  /**
   * "Đính chính" kết quả ĐÃ DUYỆT (docs/DECISIONS.md #215, luồng chủ dự án chốt): người có quyền Nhập của nhóm đề nghị kèm lý do bắt buộc (Thông tư 46/2018/TT-BYT (đã hết hiệu lực 06/06/2025, xem docs/DECISIONS.md #270));
   * bản đã ký được giữ nguyên (soft-delete, không xoá) và thay bằng bản NHÁP sao chép nội dung + chỉ số + ảnh, dịch vụ quay lại "Đang thực hiện" để sửa rồi gửi duyệt;
   * bác sĩ có quyền Duyệt ký lại. Toàn bộ nhóm (xét nghiệm cùng phiếu) đính chính cùng lúc vì cùng một phiếu kết quả.
   */
  async startAmendment(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, dto: AmendParaclinicalResultRequest, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEncounterOpen(group[0]!);
      if (group.some((g) => g.status !== 'COMPLETED')) throw new ParaclinicalItemInvalidStateError('Chỉ đính chính được kết quả đã duyệt.');

      const results = await this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id));
      if (results.length !== group.length || results.some((r) => r.signedAt === null)) throw new ParaclinicalItemInvalidStateError('Kết quả chưa có bản đã duyệt để đính chính.');
      const images = await this.resultRepository.listImages(tx, tenantId, results.map((r) => r.id));

      for (const original of results) {
        const draft = await this.resultRepository.createAmendmentDraft(tx, tenantId, actorId, original, images.filter((img) => img.resultId === original.id), dto.reason);
        if (!draft) throw new ParaclinicalItemInvalidStateError('Kết quả vừa được người khác đính chính — tải lại.');
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'paraclinical_result.amendment_started',
          entityType: 'paraclinical_result',
          entityId: draft.id,
          afterJson: { supersedesId: original.id, reason: dto.reason },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      const ids = group.map((g) => g.id);
      const moved = await this.orderRepository.transitionStatus(tx, tenantId, ids, ['COMPLETED'], 'IN_PROGRESS', actorId);
      if (moved !== ids.length) throw new ParaclinicalItemInvalidStateError('Dịch vụ vừa được người khác xử lý — tải lại.');
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  /** Huỷ đính chính đang soạn/chờ duyệt: bỏ bản nháp, KHÔI PHỤC bản đã duyệt cũ và đưa dịch vụ về "Đã trả kết quả". Người có quyền Nhập của nhóm. */
  async cancelAmendment(tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
      await this.lockOrder(tx, tenantId, group[0]!.clinicalOrderId);
      this.assertEncounterOpen(group[0]!);
      const results = await this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id));
      const drafts = results.filter((r) => r.supersedesId !== null && r.signedAt === null);
      if (drafts.length === 0) throw new ParaclinicalItemInvalidStateError('Không có đính chính nào đang soạn để huỷ.');

      for (const draft of drafts) {
        const restored = await this.resultRepository.restoreOriginal(tx, tenantId, actorId, draft);
        if (!restored) throw new ParaclinicalItemInvalidStateError('Đính chính vừa được người khác xử lý — tải lại.');
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'paraclinical_result.amendment_cancelled',
          entityType: 'paraclinical_result',
          entityId: draft.id,
          afterJson: { restoredId: draft.supersedesId },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      const draftItemIds = drafts.map((d) => d.clinicalOrderItemId);
      const moved = await this.orderRepository.transitionStatus(tx, tenantId, draftItemIds, ['IN_PROGRESS', 'RESULTED'], 'COMPLETED', actorId);
      if (moved !== draftItemIds.length) throw new ParaclinicalItemInvalidStateError('Dịch vụ vừa được người khác xử lý — tải lại.');
      return this.buildForm(tx, tenantId, actorId, scope, itemId, meta);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Kết quả đối tác (docs/DECISIONS.md #316): người nhận kết quả gõ số chỉ số từ PDF, bác sĩ đối chiếu rồi duyệt.
  // Các hàm này nằm Ở ĐÂY vì cần phần dựng khoảng tham chiếu/cờ dùng chung với kết quả nội bộ; gọi từ module "Gửi mẫu đối tác" bên trong giao dịch của nó.
  // ---------------------------------------------------------------------------------------------

  /** Dòng chỉ định của dịch vụ đối tác + định nghĩa chỉ số + kết quả đang hiệu lực. 404 khi không thấy dòng (hoặc thuộc chi nhánh khác). */
  private async loadPartnerItem(tx: Prisma.TransactionClient, tenantId: string, branchId: string, itemId: string) {
    const [item] = enrich(await this.orderRepository.findQueueItemsByIds(tx, tenantId, branchId, [itemId]));
    if (!item || item.status === 'CANCELLED') throw new NotFoundException();
    const service = item.row.technicalService!;
    const wantsIndicators = service.resultType === 'INDICATORS' || service.resultType === 'BOTH';
    const links = wantsIndicators ? await this.technicalServiceRepository.listIndicatorLinksFull(tx, tenantId, [service.id]) : [];
    const [result] = await this.resultRepository.findActiveByItemIds(tx, tenantId, [itemId]);
    return { item, service, links, result: result ?? null, ctx: this.patientContext(item) };
  }

  /** Bảng chỉ số của một dịch vụ đã nhận kết quả đối tác: khoảng tham chiếu theo giới tính × tuổi, giá trị đã nhập, cờ ↑ ↓; kèm người nhập gần nhất. */
  async getPartnerIndicatorSheet(tx: Prisma.TransactionClient, tenantId: string, branchId: string, itemId: string) {
    const { item, links, result, ctx } = await this.loadPartnerItem(tx, tenantId, branchId, itemId);
    const filledValues = (result?.values ?? []).filter((v) => !blank(v.valueText));
    const latest = filledValues.reduce<ParaclinicalResultValue | null>((best, v) => (best === null || v.updatedAt > best.updatedAt ? v : best), null);
    return {
      serviceName: item.row.name,
      editable: result !== null && result.signedAt === null,
      indicators: this.buildIndicatorViews(links, result, ctx),
      screeningKind: screeningKindOf(item, result),
      screening: screeningOf(result),
      enteredBy: latest?.updatedBy ?? null,
      enteredAt: latest?.updatedAt ?? null,
    };
  }

  /** Phân loại tầm soát lúc duyệt kết quả đối tác: bắt buộc khi dịch vụ có khai; `null` = dịch vụ không cần. */
  async resolvePartnerScreening(tx: Prisma.TransactionClient, tenantId: string, branchId: string, itemId: string, input: ScreeningResult | undefined): Promise<ScreeningResult | null> {
    const { item, result } = await this.loadPartnerItem(tx, tenantId, branchId, itemId);
    const problem = screeningProblem(item, screeningKindOf(item, result), input ?? screeningOf(result), true);
    if (problem) throw new ParaclinicalResultIncompleteError(problem);
    return input ?? screeningOf(result);
  }

  /** Đưa phân loại của kết quả đối tác vừa ký vào dòng thời gian tầm soát. */
  async syncPartnerScreening(tx: Prisma.TransactionClient, tenantId: string, actorId: string, branchId: string, itemId: string): Promise<void> {
    const { item, result } = await this.loadPartnerItem(tx, tenantId, branchId, itemId);
    await this.syncScreening(tx, tenantId, actorId, branchId, item, screeningOf(result));
  }

  /** Kết quả vừa ký có phân loại tầm soát thì thêm hoặc sửa lần tầm soát tương ứng, cùng transaction (#368). Ngày tính theo lúc lấy mẫu. */
  private async syncScreening(tx: Prisma.TransactionClient, tenantId: string, actorId: string, branchId: string, item: EnrichedItem, screening: ScreeningResult | null): Promise<void> {
    if (item.serviceKind !== 'LAB') return;
    const { encounter } = item.row.order;
    await this.screeningRepository.syncFromOrderItem(tx, tenantId, actorId, {
      branchId,
      patientId: encounter.patient.id,
      encounterId: encounter.id,
      orderItemId: item.id,
      source: 'RESULT',
      performedOn: getVietnamDateString(item.row.collectedAt ?? new Date()),
      result: screening,
      awaitingHistology: false,
    });
  }

  /**
   * Lưu số chỉ số đã gõ của một kết quả đối tác CHƯA duyệt (đã duyệt là bản ký). Chỉ ghi các chỉ số có trong `inputs`; số sai định dạng bị báo cả loạt và KHÔNG ghi gì.
   * Trả số chỉ số đã có giá trị / tổng số chỉ số của dịch vụ sau khi lưu.
   */
  async savePartnerIndicatorValues(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    branchId: string,
    itemId: string,
    inputs: { indicatorId: string; valueText: string | null }[],
  ): Promise<{ resultId: string; total: number; filled: number }> {
    const { item, links, result, ctx } = await this.loadPartnerItem(tx, tenantId, branchId, itemId);
    await this.lockOrder(tx, tenantId, item.clinicalOrderId);
    if (!result) throw new ParaclinicalItemInvalidStateError('Dịch vụ chưa có kết quả của đối tác để nhập chỉ số.');
    if (result.signedAt !== null) throw new ParaclinicalItemInvalidStateError('Kết quả đã duyệt là bản ký — không sửa trực tiếp được.');
    const known = new Set(links.map((l) => l.indicatorId));
    const seen = new Set<string>();
    for (const input of inputs) {
      if (!known.has(input.indicatorId) || seen.has(input.indicatorId)) throw new ParaclinicalItemInvalidStateError('Có chỉ số không thuộc dịch vụ này hoặc bị trùng.');
      seen.add(input.indicatorId);
    }
    const inputByIndicator = new Map(inputs.map((i) => [i.indicatorId, { valueText: i.valueText }]));
    const valueData = this.buildValueData(links, inputByIndicator, ctx).filter((v) => inputByIndicator.has(v.labIndicatorId));
    const problems = valueData.filter((v) => v.valueType === 'NUMBER' && v.valueText !== null && parseLabNumber(v.valueText) === null).map((v) => `${v.indicatorName}: "${v.valueText}" không phải số hợp lệ.`);
    if (problems.length > 0) throw new ParaclinicalResultIncompleteError(problems.join(' '));
    await this.resultRepository.upsertValues(tx, tenantId, actorId, result.id, result.values, valueData);
    const stored = new Map(result.values.map((v) => [v.labIndicatorId, v.valueText]));
    for (const v of valueData) stored.set(v.labIndicatorId, v.valueText);
    const filled = links.filter((l) => !blank(stored.get(l.indicatorId))).length;
    return { resultId: result.id, total: links.length, filled };
  }

  // ---------------------------------------------------------------------------------------------
  // Nội bộ
  // ---------------------------------------------------------------------------------------------

  /**
   * Phòng thực hiện actor được thấy: `undefined` = không giới hạn (scope global); `null` = scope `department` nhưng chưa gán Khoa/Phòng (không thấy gì);
   * chuỗi = chỉ thấy dịch vụ do ĐÚNG Khoa/Phòng đó thực hiện (`technical_service.department_id`) — phòng xét nghiệm và phòng chẩn đoán hình ảnh không thấy việc của nhau.
   */
  /** "Gửi mẫu đối tác" (#291): công tắc bật thì dịch vụ "Gửi đối tác" KHÔNG nhập/duyệt ở màn kết quả thường — kết quả là file PDF của đối tác, nhận và duyệt ở "Gửi mẫu đối tác". */
  private assertNotPartnerService(partnerEnabled: boolean, group: EnrichedItem[]): void {
    if (partnerEnabled && group.some((g) => g.row.technicalService?.sentToPartner)) {
      throw new ParaclinicalItemInvalidStateError('Dịch vụ này gửi đối tác — nhận và duyệt kết quả ở "Gửi mẫu đối tác".');
    }
  }

  private async resolveScopeDepartment(tx: Prisma.TransactionClient, tenantId: string, actorId: string, dataScope: DataScope): Promise<string | null | undefined> {
    if (dataScope !== 'department') return undefined;
    return this.userRepository.findDepartmentId(tx, tenantId, actorId);
  }

  /** Chặn 404 (không phải 403, đúng multi-tenancy.md) khi dịch vụ không thuộc phòng của actor (scope `department`). */
  private async assertInDepartmentScope(tx: Prisma.TransactionClient, tenantId: string, actorId: string, scope: ResultAccessScope, item: EnrichedItem): Promise<void> {
    if (!scope.kinds.includes(item.serviceKind)) throw new NotFoundException();
    const scopeDepartmentId = await this.resolveScopeDepartment(tx, tenantId, actorId, scope.dataScope);
    if (scopeDepartmentId === undefined) return;
    if (scopeDepartmentId === null || item.row.technicalService?.departmentId !== scopeDepartmentId) throw new NotFoundException();
  }

  private async lockOrder(tx: Prisma.TransactionClient, tenantId: string, orderId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:paraclinical:${orderId}`}, 0))`;
  }

  private assertEncounterOpen(item: EnrichedItem): void {
    if (item.row.order.encounter.status === 'CANCELLED') throw new ParaclinicalItemInvalidStateError('Lượt khám đã huỷ — không thực hiện dịch vụ này được nữa.');
  }

  /** Nhập/sửa/gửi duyệt chỉ khi chưa duyệt xong (IN_PROGRESS hoặc RESULTED); kết quả đã duyệt là bản ký, chỉ đính chính (đợt sau). */
  private assertEditable(group: EnrichedItem[]): void {
    this.assertEncounterOpen(group[0]!);
    for (const item of group) {
      if (item.status === 'ORDERED') throw new ParaclinicalItemInvalidStateError('Chưa lấy mẫu / gọi vào phòng — thực hiện bước đó trước khi nhập kết quả.');
      if (item.status === 'COMPLETED') throw new ParaclinicalItemInvalidStateError('Kết quả đã duyệt là bản ký — không sửa trực tiếp được.');
    }
  }

  /** Nhóm dòng cùng màn nhập với `itemId`: xét nghiệm cùng phiếu + cùng trạng thái + cùng tình trạng thu tiền; dịch vụ khác loại thì đứng một mình. */
  private async resolveGroup(tx: Prisma.TransactionClient, tenantId: string, itemId: string, actorId: string, scope: ResultAccessScope): Promise<EnrichedItem[]> {
    const lookupBranchId = scope.crossBranchPatientId ? null : scope.branchId;
    const [anchor] = enrich(await this.orderRepository.findQueueItemsByIds(tx, tenantId, lookupBranchId, [itemId]));
    if (!anchor) throw new NotFoundException();
    if (anchor.status === 'CANCELLED') throw new NotFoundException();
    if (scope.crossBranchPatientId && (anchor.row.order.encounter.patient.id !== scope.crossBranchPatientId || anchor.status !== 'COMPLETED')) throw new NotFoundException();
    await this.assertInDepartmentScope(tx, tenantId, actorId, scope, anchor);
    if (anchor.serviceKind !== 'LAB') return [anchor];
    const siblings = enrich(await this.orderRepository.findQueueItemsByOrder(tx, tenantId, lookupBranchId, anchor.clinicalOrderId));
    return siblings.filter((s) => s.serviceKind === 'LAB' && s.status === anchor.status && s.paid === anchor.paid);
  }

  private patientContext(item: EnrichedItem): LabPatientContext & { gender: Gender | null } {
    const patient = item.row.order.encounter.patient;
    // Tuổi tính theo NGÀY LỊCH Việt Nam (mốc ngày/tháng của khoảng tham chiếu, #339): ngày sinh + hôm nay.
    return { gender: toGender(patient.gender), ageYears: calculateAgeYears(patient.dob.toISOString()), dob: patient.dob.toISOString().slice(0, 10), asOf: getVietnamDateString() };
  }

  /**
   * Người đang xem có được thấy kết quả HIV, giang mai không (#362). Ở màn làm việc xét nghiệm: người nhập, người duyệt của nhóm. Mở từ hồ sơ người bệnh: theo quyền thông tin
   * hạn chế với đúng người bệnh đó.
   */
  private async canSeeRestricted(tx: Prisma.TransactionClient, tenantId: string, actorId: string, scope: ResultAccessScope, meta: RequestMeta): Promise<boolean> {
    if (scope.crossBranchPatientId) return this.obgynHistoryService.canViewRestricted(tx, { tenantId, userId: actorId, meta }, scope.crossBranchPatientId, true);
    const permissions = await findAllPermissionsForUser(tx, tenantId, actorId);
    return `${scope.permissionModule}.enter` in permissions || `${scope.permissionModule}.approve` in permissions;
  }

  private async buildForm(tx: Prisma.TransactionClient, tenantId: string, actorId: string, scope: ResultAccessScope, itemId: string, meta: RequestMeta): Promise<ParaclinicalResultForm> {
    const group = await this.resolveGroup(tx, tenantId, itemId, actorId, scope);
    const first = group[0]!;
    if (first.status === 'ORDERED') throw new ParaclinicalItemInvalidStateError('Chưa lấy mẫu / gọi vào phòng — thực hiện bước đó trước khi nhập kết quả.');
    const ctx = this.patientContext(first);
    const patient = first.row.order.encounter.patient;

    const serviceIds = [...new Set(group.map((g) => g.row.technicalServiceId!))];
    const [links, results] = await Promise.all([
      this.technicalServiceRepository.listIndicatorLinksFull(tx, tenantId, serviceIds),
      this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id)),
    ]);
    const linksByService = new Map<string, IndicatorLinkFullRow[]>();
    for (const link of links) {
      const list = linksByService.get(link.technicalServiceId) ?? [];
      list.push(link);
      linksByService.set(link.technicalServiceId, list);
    }
    const resultByItem = new Map(results.map((r) => [r.clinicalOrderItemId, r]));
    const images = await this.resultRepository.listImages(tx, tenantId, results.map((r) => r.id));
    const measureKinds = await this.templateRepository.listMeasureKinds(tx, tenantId, serviceIds);
    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    const restrictedItems = new Set(
      group.filter((g) => isRestrictedResult(resultByItem.get(g.id)?.values ?? [], { indicators: (linksByService.get(g.row.technicalServiceId!) ?? []).filter(isRestrictedValue) })).map((g) => g.id),
    );
    const anyHidden = restrictedItems.size > 0 && !(await this.canSeeRestricted(tx, tenantId, actorId, scope, meta));

    const sections: ParaclinicalResultSection[] = [];
    for (const item of group) {
      const service = item.row.technicalService!;
      const result = resultByItem.get(item.id) ?? null;
      const hidden = anyHidden && restrictedItems.has(item.id);
      const files = result && !hidden ? images.filter((img) => img.resultId === result.id) : [];
      const specimen = service.specimenTypeCode ? await this.referenceCatalogRepository.findByCategoryAndCode(tx, tenantId, 'SPECIMEN_TYPE', service.specimenTypeCode) : null;
      const category = service.categoryCode ? await this.referenceCatalogRepository.findByCategoryAndCode(tx, tenantId, 'TECH_SERVICE_CATEGORY', service.categoryCode) : null;
      sections.push({
        itemId: item.id,
        technicalServiceId: service.id,
        code: item.row.code,
        name: item.row.name,
        serviceKind: item.serviceKind,
        resultType: service.resultType,
        specimenTypeName: specimen?.name ?? null,
        departmentName: service.department?.name ?? null,
        categoryName: category?.name ?? null,
        status: item.status,
        indicators: this.buildIndicatorViews(linksByService.get(service.id) ?? [], result, ctx, hidden),
        descriptionText: hidden ? maskText(result?.descriptionText) : (result?.descriptionText ?? null),
        conclusionText: hidden ? maskText(result?.conclusionText) : (result?.conclusionText ?? null),
        images: files.filter((img) => img.contentType !== DOCUMENT_CONTENT_TYPE.dcm).map((img) => ({ id: img.id, fileName: img.fileName, contentType: img.contentType, url: this.signImageUrl(tenantId, img.storageKey, encryptionKey) })),
        dicomFiles: files.filter((img) => img.contentType === DOCUMENT_CONTENT_TYPE.dcm).map((img) => ({ id: img.id, fileName: img.fileName, sizeBytes: img.sizeBytes, url: this.signImageUrl(tenantId, img.storageKey, encryptionKey) })),
        measurements: storedMeasurements(result?.measurements),
        screeningKind: screeningKindOf(item, result),
        screening: screeningOf(result),
        ultrasound: item.serviceKind === 'LAB' ? null : await this.loadUltrasoundContext(tx, tenantId, item),
        isFetal: isFetalItem(item, result?.measurementKind, measureKinds.get(service.id) ?? []),
        noFetalSexConfirmed: result?.noFetalSexConfirmedAt != null,
      });
    }

    const signed = results.find((r) => r.signedAt !== null) ?? null;
    const firstResult = results[0] ?? null;
    // Bác sĩ duyệt: chỉ người được làm việc ở chi nhánh đang xem (công ty 1 chi nhánh: không lọc).
    const approverRows = await this.userRepository.listActiveUsersWithPermission(tx, tenantId, scope.permissionModule, 'approve', await userBranchWhere(tx, tenantId, scope.branchId));
    const amended = results.find((r) => r.supersedesId !== null) ?? null;
    const original = amended?.supersedesId ? await this.resultRepository.findByIdIncludingDeleted(tx, tenantId, amended.supersedesId) : null;
    const nameIds = [actorId, first.row.order.encounter.doctorId, firstResult?.performedBy, signed?.signedBy, original?.signedBy].filter((x): x is string => typeof x === 'string');
    const names = new Map((await this.userRepository.findFullNamesByIds(tx, tenantId, [...new Set(nameIds)])).map((u) => [u.id, u.fullName]));
    const performedById = firstResult?.performedBy ?? actorId;

    return {
      orderNo: first.row.order.orderNo,
      encounterId: first.row.order.encounter.id,
      encounterNo: first.row.order.encounter.encounterNo,
      patientId: patient.id,
      patientName: patient.fullName,
      patientCode: patient.patientCode,
      patientGender: ctx.gender,
      patientDob: patient.dob.toISOString().slice(0, 10),
      patientPhone: patient.phone || null,
      ageYears: ctx.ageYears,
      registeredAt: first.row.order.createdAt.toISOString(),
      doctorName: first.row.order.encounter.doctorId ? (names.get(first.row.order.encounter.doctorId) ?? null) : null,
      collectedAt: first.row.collectedAt?.toISOString() ?? null,
      bucket: deriveQueueBucket(first.status, first.paid, true) as ParaclinicalQueueBucket,
      sections,
      performedById,
      performedByName: names.get(performedById) ?? null,
      resultedAt: firstResult?.resultedAt?.toISOString() ?? null,
      approverId: firstResult?.approverId ?? null,
      approvers: approverRows.map((u) => ({ id: u.id, fullName: u.displayName ?? u.fullName })),
      signedAt: signed?.signedAt?.toISOString() ?? null,
      signedByName: signed?.signedBy ? (names.get(signed.signedBy) ?? null) : null,
      amendment: amended
        ? { reason: (anyHidden ? maskText(amended.amendmentReason) : amended.amendmentReason) ?? '', originalSignedAt: original?.signedAt?.toISOString() ?? null, originalSignedByName: original?.signedBy ? (names.get(original.signedBy) ?? null) : null }
        : null,
    };
  }

  /** Lần siêu âm thai trước của thai kỳ và các lần đo nang noãn của người bệnh. */
  private async loadUltrasoundContext(tx: Prisma.TransactionClient, tenantId: string, item: EnrichedItem) {
    const careEpisodeId = pregnancyOf(item)?.id;
    const scans = careEpisodeId ? await this.resultRepository.listSignedScans(tx, tenantId, { careEpisodeId, measureKinds: OBSTETRIC_KINDS, exceptItemId: item.id, take: 1 }) : [];
    const patientId = item.row.order.encounter.patient.id;
    const follicles = await this.resultRepository.listSignedScans(tx, tenantId, { patientId, measureKinds: ['FOLLICLE'], exceptItemId: item.id, take: MAX_FOLLICLE_SCANS });
    return toUltrasoundContext(item, scans, follicles);
  }

  /**
   * Danh sách chỉ số của một dịch vụ. Bản NHÁP/chưa có kết quả: theo định nghĩa HIỆN TẠI, khoảng tham chiếu chọn lại theo giới tính × tuổi bệnh nhân.
   * Bản ĐÃ DUYỆT: lấy nguyên các dòng đã lưu (tên/đơn vị/khoảng tham chiếu đã chụp lại) — in lại sau này không đổi dù danh mục bị sửa.
   */
  private buildIndicatorViews(links: IndicatorLinkFullRow[], result: ResultWithValues | null, ctx: LabPatientContext & { gender: Gender | null }, hideRestricted = false): ParaclinicalResultValueView[] {
    const mask = (view: ParaclinicalResultValueView): ParaclinicalResultValueView => ({ ...view, unit: null, reference: null, referenceText: '', valueText: maskText(view.valueText), note: null, interpretationText: null, flag: null });
    const signed = result?.signedAt != null;
    if (signed && result) {
      return result.values.map((v) => {
        const reference = (v.referenceSnapshot as ParaclinicalReference | null) ?? null;
        const row = reference ? toReferenceRow(reference) : null;
        const view: ParaclinicalResultValueView = {
          indicatorId: v.labIndicatorId,
          code: v.indicatorCode,
          name: v.indicatorName,
          abbreviation: v.abbreviation,
          unit: v.unit,
          valueType: v.valueType,
          decimals: v.decimals,
          choiceOptions: [],
          reference,
          referenceText: formatLabReferenceText(row, v.decimals),
          valueText: v.valueText,
          note: v.note,
          interpretationText: v.interpretationText,
          flag: !blank(v.valueText) ? evaluateLabValue(v.valueType, v.valueText as string, row) : null,
        };
        return hideRestricted && isRestrictedValue(v) ? mask(view) : view;
      });
    }

    const stored = new Map<string, ParaclinicalResultValue>((result?.values ?? []).map((v) => [v.labIndicatorId, v]));
    return links.map((link) => {
      const indicator = link.indicator;
      const row = selectLabReference(indicator.references.map(toReferenceRow), ctx);
      const current = stored.get(indicator.id);
      const valueText = current?.valueText ?? null;
      const view: ParaclinicalResultValueView = {
        indicatorId: indicator.id,
        code: indicator.code,
        name: indicator.name,
        abbreviation: indicator.abbreviation,
        unit: indicator.unit,
        valueType: indicator.valueType,
        decimals: indicator.decimals,
        choiceOptions: choiceOptionsOf(indicator.choiceOptions),
        reference: row,
        referenceText: formatLabReferenceText(row, indicator.decimals),
        valueText,
        note: current?.note ?? null,
        interpretationText: link.interpretationText,
        flag: !blank(valueText) ? evaluateLabValue(indicator.valueType, valueText as string, row) : null,
      };
      return hideRestricted && isRestrictedValue(link) ? mask(view) : view;
    });
  }

  /** Dựng dòng giá trị chỉ số để lưu: chụp lại định nghĩa + khoảng tham chiếu theo giới tính × tuổi bệnh nhân. Chỉ số không có trong `inputByIndicator` được lưu với giá trị trống. */
  private buildValueData(
    serviceLinks: IndicatorLinkFullRow[],
    inputByIndicator: Map<string, { valueText?: string | null; note?: string | null }>,
    ctx: LabPatientContext & { gender: Gender | null },
  ): ResultValueData[] {
    return serviceLinks.map((link, index) => {
      const indicator = link.indicator;
      const input = inputByIndicator.get(indicator.id);
      const row = selectLabReference(indicator.references.map(toReferenceRow), ctx);
      return {
        labIndicatorId: indicator.id,
        indicatorCode: indicator.code,
        indicatorName: indicator.name,
        abbreviation: indicator.abbreviation,
        unit: indicator.unit,
        valueType: indicator.valueType,
        decimals: indicator.decimals,
        valueText: normalizeText(input?.valueText),
        note: normalizeText(input?.note),
        interpretationText: link.interpretationText,
        referenceSnapshot: row as unknown as Prisma.InputJsonObject | null,
        sortOrder: index,
      };
    });
  }

  /**
   * Ghi nội dung các mục gửi lên vào `paraclinical_result` (+ giá trị chỉ số). `strict` = gửi duyệt/duyệt: kiểm kết quả đã ĐỦ (mọi dịch vụ của nhóm phải có mặt
   * trong request) và kết quả về thai không có chữ chỉ giới tính. `canConfirm` = người gọi có quyền Duyệt nên đặt được lời xác nhận ảnh, tệp. Trả danh sách kết quả của cả nhóm (đã tạo nếu chưa có).
   */
  private async persistSections(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    group: EnrichedItem[],
    dto: SaveParaclinicalResultRequest,
    { strict, canConfirm }: { strict: boolean; canConfirm: boolean },
  ): Promise<PersistedSection[]> {
    const byItem = new Map(group.map((g) => [g.id, g]));
    const seen = new Set<string>();
    for (const section of dto.sections) {
      if (!byItem.has(section.itemId) || seen.has(section.itemId)) throw new ParaclinicalItemInvalidStateError('Mục kết quả không thuộc nhóm đang nhập hoặc bị trùng.');
      seen.add(section.itemId);
    }
    if (strict && seen.size !== group.length) throw new ParaclinicalResultIncompleteError('Thiếu kết quả của một số dịch vụ trong nhóm — nhập đủ rồi mới gửi duyệt/duyệt.');

    const ctx = this.patientContext(group[0]!);
    const serviceIds = [...new Set(group.map((g) => g.row.technicalServiceId!))];
    const links = await this.technicalServiceRepository.listIndicatorLinksFull(tx, tenantId, serviceIds);
    const linksByService = new Map<string, IndicatorLinkFullRow[]>();
    for (const link of links) {
      const list = linksByService.get(link.technicalServiceId) ?? [];
      list.push(link);
      linksByService.set(link.technicalServiceId, list);
    }
    const existing = new Map((await this.resultRepository.findActiveByItemIds(tx, tenantId, group.map((g) => g.id))).map((r) => [r.clinicalOrderItemId, r]));
    const measureKinds = await this.templateRepository.listMeasureKinds(tx, tenantId, serviceIds);
    const resultedAt = dto.resultedAt ? new Date(dto.resultedAt) : new Date();
    const approverId = dto.approverId ?? null;

    const out: PersistedSection[] = [];
    const problems: string[] = [];
    for (const section of dto.sections) {
      const item = byItem.get(section.itemId)!;
      const service = item.row.technicalService!;
      const wantsIndicators = service.resultType === 'INDICATORS' || service.resultType === 'BOTH';
      const wantsNarrative = service.resultType === 'NARRATIVE' || service.resultType === 'BOTH';
      const serviceLinks = wantsIndicators ? (linksByService.get(service.id) ?? []) : [];

      const inputByIndicator = new Map(section.values.map((v) => [v.indicatorId, v]));
      for (const id of inputByIndicator.keys()) {
        if (!serviceLinks.some((l) => l.indicatorId === id)) throw new ParaclinicalItemInvalidStateError('Có chỉ số không thuộc dịch vụ này.');
      }

      const valueData = this.buildValueData(serviceLinks, inputByIndicator, ctx);

      const descriptionText = wantsNarrative ? normalizeText(section.descriptionText) : null;
      // Nhận xét/kết luận của người thực hiện lưu ở MỌI loại dịch vụ (xét nghiệm cũng có "Nhận xét"); chỉ NARRATIVE/BOTH mới BẮT BUỘC (xem checkParaclinicalSectionComplete).
      const conclusionText = normalizeText(section.conclusionText);
      const measurements = wantsNarrative && service.serviceKind !== 'LAB' && section.measurements ? snapshotMeasurements(section.measurements, item, resultedAt) : null;
      const isFetal = isFetalItem(item, measurements?.kind, measureKinds.get(service.id) ?? []);
      const current = existing.get(item.id);
      const screening = section.screening === undefined ? screeningOf(current) : section.screening;
      const screeningIssue = screeningProblem(item, screeningKindOf(item, current), screening, strict);
      if (screeningIssue) problems.push(screeningIssue);

      if (strict) {
        problems.push(
          ...checkParaclinicalSectionComplete({
            serviceName: item.row.name,
            resultType: service.resultType,
            indicators: serviceLinks.map((l, i) => ({ name: l.indicator.name, valueType: l.indicator.valueType, choiceOptions: choiceOptionsOf(l.indicator.choiceOptions), valueText: valueData[i]!.valueText })),
            descriptionText,
            conclusionText,
            hasMeasurements: measurements !== null,
          }),
        );
        if (measurements) problems.push(...measurementProblems(item.row.name, measurements, { descriptionText, conclusionText }));
        const sexFields = isFetal ? fetalSexFieldsOf({ descriptionText, conclusionText, measurements, values: valueData }) : [];
        if (sexFields.length > 0) problems.push(fetalSexMessage(sexFields));
      } else {
        // Bản nháp vẫn không được lưu giá trị SỐ sai định dạng (tránh dữ liệu rác) — chỉ báo lỗi, không bắt phải đủ.
        for (const v of valueData) {
          if (v.valueType === 'NUMBER' && v.valueText !== null && parseLabNumber(v.valueText) === null) problems.push(`"${item.row.name}" — ${v.indicatorName}: "${v.valueText}" không phải số hợp lệ.`);
        }
      }

      const confirmed = canConfirm ? section.noFetalSexConfirmed : undefined;
      const base = { descriptionText, conclusionText, performedBy: actorId, resultedAt, approverId, measurements, screening, noFetalSexConfirmed: confirmed };
      let resultId: string;
      if (current) {
        if (current.signedAt !== null) throw new ParaclinicalItemInvalidStateError('Kết quả đã duyệt là bản ký — không sửa trực tiếp được.');
        const updated = await this.resultRepository.updateDraft(tx, tenantId, current.id, actorId, base);
        if (updated !== 1) throw new ParaclinicalItemInvalidStateError('Kết quả vừa được người khác duyệt — tải lại.');
        resultId = current.id;
        if (problems.length === 0) await this.resultRepository.upsertValues(tx, tenantId, actorId, resultId, current.values, valueData);
      } else {
        const created = await this.resultRepository.createResult(tx, tenantId, actorId, { clinicalOrderItemId: item.id, ...base });
        resultId = created.id;
        if (problems.length === 0) await this.resultRepository.upsertValues(tx, tenantId, actorId, resultId, [], valueData);
      }
      out.push({ id: resultId, isFetal, confirmed: confirmed ?? current?.noFetalSexConfirmedAt != null });
    }

    if (problems.length > 0) throw new ParaclinicalResultIncompleteError(problems.join(' '));
    return out;
  }
}
