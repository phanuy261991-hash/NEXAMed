import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { evaluateLabValue, formatLabReferenceText, type MedicalRecordDeclinedItem, type MedicalRecordParaclinicalResult, type MedicalRecordPdfFileRef, type ParaclinicalReadOptions, type ParaclinicalResultsReaderPort, type SignedServiceResult } from '@nexamed/core';
import { RESTRICTED_INFO_NOTICE, ultrasoundText, type AntenatalLabUse, type ParaclinicalReference } from '@nexamed/shared';
import { UnitOfWorkService } from '../persistence/unit-of-work.service';
import { ClinicalOrderRepository } from '../../modules/clinical-order/clinical-order.repository';
import { ParaclinicalResultRepository } from '../../modules/paraclinical-result/paraclinical-result.repository';
import { toReferenceRow } from '../../modules/paraclinical-result/paraclinical-result.service';
import { scanDate, storedMeasurements } from '../../modules/paraclinical-result/ultrasound-scan';
import { isRestrictedResult, isRestrictedValue, maskText } from '../../modules/paraclinical-result/restricted-result';

const blank = (v: string | null | undefined): boolean => v === null || v === undefined || v.trim() === '';
/** Mô tả in ra bệnh án: số đo siêu âm (nếu có) đứng trước lời mô tả. */
function withMeasurements(r: { descriptionText: string | null; measurements: Prisma.JsonValue; resultedAt: Date | null; signedAt: Date | null }): string | null {
  const m = storedMeasurements(r.measurements);
  return [m && ultrasoundText(m, scanDate(r)), r.descriptionText?.trim()].filter(Boolean).join('\n') || null;
}
const isPdf = (contentType: string): boolean => contentType.toLowerCase() === 'application/pdf';

/**
 * Adapter thật cho `ParaclinicalResultsReaderPort` — đọc kết quả ĐÃ KÝ qua `ParaclinicalResultRepository` (module `paraclinical-result`), tự mở transaction riêng qua
 * `UnitOfWorkService` (port chỉ nhận `tenantId`, cùng khuôn `StockAvailabilityAdapter`). Bản đã duyệt dùng nguyên tên/đơn vị/khoảng tham chiếu ĐÃ CHỤP LẠI lúc lưu nên
 * bệnh án in ra không đổi dù danh mục bị sửa sau đó. Đăng ký ở `ParaclinicalResultsReaderModule` (`@Global()`) — KHÔNG ở `PortsModule` (module đó không phụ thuộc module nghiệp vụ).
 */
@Injectable()
export class ParaclinicalResultsReaderAdapter implements ParaclinicalResultsReaderPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly resultRepository: ParaclinicalResultRepository,
    private readonly orderRepository: ClinicalOrderRepository,
  ) {}

  async listDeclinedForEncounters(tenantId: string, encounterIds: string[]): Promise<Record<string, MedicalRecordDeclinedItem[]>> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.orderRepository.listDeclinedByEncounterIds(tx, tenantId, encounterIds);
      if (rows.length === 0) return {};
      const names = await this.orderRepository.findDeclineNames(
        tx,
        tenantId,
        [...new Set(rows.map((r) => r.declineReasonCode).filter((v): v is string => v !== null))],
        [...new Set(rows.map((r) => r.declinedBy).filter((v): v is string => v !== null))],
      );
      const byEncounter: Record<string, MedicalRecordDeclinedItem[]> = {};
      for (const r of rows) {
        if (r.declinedAt === null) continue;
        (byEncounter[r.order.encounterId] ??= []).push({
          orderItemId: r.id,
          serviceName: r.name,
          // Mã không còn trong danh mục (đã ẩn/đổi) → in chính mã, không để mất lý do khỏi hồ sơ.
          reasonLabel: r.declineReasonCode === null ? '—' : (names.reasons.get(r.declineReasonCode) ?? r.declineReasonCode),
          note: r.declineNote,
          declinedAt: r.declinedAt.toISOString(),
          declinedByName: r.declinedBy === null ? null : (names.users.get(r.declinedBy) ?? null),
        });
      }
      return byEncounter;
    });
  }

  async listSignedPdfFilesForEncounters(tenantId: string, encounterIds: string[], options: ParaclinicalReadOptions = {}): Promise<Record<string, MedicalRecordPdfFileRef[]>> {
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.resultRepository.listSignedByEncounterIds(tx, tenantId, encounterIds));
    const ordered = [...rows].sort((a, b) => a.orderItem.sortOrder - b.orderItem.sortOrder || a.orderItem.createdAt.getTime() - b.orderItem.createdAt.getTime());
    // Tệp gắn cho nhiều dịch vụ mà MỘT dịch vụ hạn chế thì cả tệp bị giữ lại.
    const hiddenKeys = new Set(options.revealRestricted ? [] : rows.filter((r) => isRestrictedResult(r.values, r.orderItem.technicalService)).flatMap((r) => r.images.map((i) => i.storageKey)));
    const byEncounter: Record<string, MedicalRecordPdfFileRef[]> = {};
    for (const r of ordered) {
      if (!r.signedAt) continue;
      const list = (byEncounter[r.orderItem.order.encounterId] ??= []);
      for (const image of r.images.filter((i) => isPdf(i.contentType) && !hiddenKeys.has(i.storageKey))) {
        // Một tệp PDF có thể gắn cho nhiều dịch vụ (một lần nhận kết quả): ghép MỘT lần, nhớ các dịch vụ dùng chung.
        const existing = list.find((f) => f.storageKey === image.storageKey);
        if (existing) existing.itemIds.push(r.orderItem.id);
        else list.push({ storageKey: image.storageKey, fileName: image.fileName, itemIds: [r.orderItem.id] });
      }
    }
    return byEncounter;
  }

  async listSignedByServices(tenantId: string, filter: { patientIds: string[]; technicalServiceIds: string[]; since: Date }, options: ParaclinicalReadOptions = {}): Promise<SignedServiceResult[]> {
    if (filter.patientIds.length === 0 || filter.technicalServiceIds.length === 0) return [];
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.resultRepository.listSignedByServices(tx, tenantId, filter));
    return rows.map((r) => {
      const hidden = !options.revealRestricted && isRestrictedResult(r.values, r.orderItem.technicalService);
      return {
        patientId: r.orderItem.order.encounter.patientId,
        encounterId: r.orderItem.order.encounterId,
        technicalServiceId: r.orderItem.technicalServiceId!,
        itemId: r.orderItem.id,
        serviceKind: r.orderItem.technicalService!.serviceKind,
        signedAt: r.signedAt!,
        values: r.values.filter((v) => !blank(v.valueText)).map((v) => {
          const base = { code: v.indicatorCode, name: v.abbreviation ?? v.indicatorName, antenatalUse: v.indicator.antenatalUse as AntenatalLabUse | null };
          return hidden && isRestrictedValue(v) ? { ...base, valueText: RESTRICTED_INFO_NOTICE, unit: null } : { ...base, valueText: v.valueText!.trim(), unit: v.unit };
        }),
        conclusionText: hidden ? maskText(r.conclusionText) : blank(r.conclusionText) ? null : r.conclusionText!.trim(),
        hasHidden: hidden,
      };
    });
  }

  async listSignedForEncounters(tenantId: string, encounterIds: string[], options: ParaclinicalReadOptions = {}): Promise<Record<string, MedicalRecordParaclinicalResult[]>> {
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.resultRepository.listSignedByEncounterIds(tx, tenantId, encounterIds));
    const ordered = [...rows].sort((a, b) => a.orderItem.sortOrder - b.orderItem.sortOrder || a.orderItem.createdAt.getTime() - b.orderItem.createdAt.getTime());

    const byEncounter: Record<string, MedicalRecordParaclinicalResult[]> = {};
    for (const r of ordered) {
      const serviceKind = r.orderItem.technicalService?.serviceKind;
      if (!serviceKind || serviceKind === 'PROCEDURE' || !r.signedAt) continue;
      const hidden = !options.revealRestricted && isRestrictedResult(r.values, r.orderItem.technicalService);
      const entry: MedicalRecordParaclinicalResult = {
        itemId: r.orderItem.id,
        serviceName: r.orderItem.name,
        serviceKind,
        signedAt: r.signedAt.toISOString(),
        indicators: r.values.map((v) => {
          const name = v.abbreviation ? `${v.indicatorName} (${v.abbreviation})` : v.indicatorName;
          if (hidden && isRestrictedValue(v)) return { name, valueText: maskText(v.valueText), referenceText: '', unit: null, abnormal: false };
          const row = v.referenceSnapshot ? toReferenceRow(v.referenceSnapshot as unknown as ParaclinicalReference) : null;
          const flag = !blank(v.valueText) ? evaluateLabValue(v.valueType, v.valueText as string, row) : null;
          return {
            name,
            valueText: v.valueText,
            referenceText: formatLabReferenceText(row, v.decimals),
            unit: v.unit,
            abnormal: flag === 'HIGH' || flag === 'LOW' || flag === 'ABNORMAL',
          };
        }),
        descriptionText: hidden ? maskText(r.descriptionText) : withMeasurements(r),
        conclusionText: hidden ? maskText(r.conclusionText) : blank(r.conclusionText) ? null : (r.conclusionText as string).trim(),
        imageCount: hidden ? 0 : r.images.filter((i) => !isPdf(i.contentType)).length,
        pdfCount: hidden ? 0 : r.images.filter((i) => isPdf(i.contentType)).length,
        ...(hidden ? { hasHidden: true } : {}),
      };
      (byEncounter[r.orderItem.order.encounterId] ??= []).push(entry);
    }
    return byEncounter;
  }
}
