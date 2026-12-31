import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import ExcelJS from 'exceljs';
import {
  CLINIC_CONFIG_READER_PORT,
  DOCTOR_DIRECTORY_PORT,
  PARACLINICAL_RESULTS_READER_PORT,
  REFERENCE_CATALOG_READER_PORT,
  buildAntenatalRegisterRow,
  getVietnamDateString,
  vietnamDayRange,
  vietnamDayStartUtc,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type ParaclinicalResultsReaderPort,
  type ReferenceCatalogReaderPort,
  type RegisterVisit,
  type SignedServiceResult,
} from '@nexamed/core';
import {
  ANTENATAL_REGISTER_COLUMNS,
  ANTENATAL_REGISTER_FIRST_PART,
  ANTENATAL_REGISTER_LIMITS,
  gestationalDaysOn,
  type AntenatalRegisterQuery,
  type AntenatalRegisterResponse,
  type AntenatalRegisterRow,
  type DataScope,
  type PatientAddress,
  type PregnancyOutcome,
  RESTRICTED_INFO_NOTICE,
} from '@nexamed/shared';
import { addReportExcelHeader } from '../../common/report-excel-header';
import type { RequestMeta } from '../../common/request-meta';
import { tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { RestrictedDiagnosisService } from '../restricted-diagnosis/restricted-diagnosis.service';
import { GeoRepository } from '../geo/geo.repository';
import { PatientInsuranceCardService } from '../patient/patient-insurance-card.service';
import { PatientObgynHistoryRepository, type ObgynHistoryRow } from '../patient/patient-obgyn-history.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { readAntenatalContent, toAntenatalVitals } from './antenatal-exam.service';
import { AntenatalRegisterRepository, type AntenatalRegisterEntry } from './antenatal-register.repository';
import { pregnancyStart } from './antenatal-schedule.service';

interface Viewer {
  tenantId: string;
  userId: string;
  branchId: string;
  dataScope: DataScope;
}

const isoDay = (d: Date | null | undefined): string | null => d?.toISOString().slice(0, 10) ?? null;
const COLUMN_WIDTHS = [5, 24, 12, 16, 18, 36, 14, 10, 13, 32, 20, 9, 10, 10, 10, 9, 9, 13, 14, 10, 12, 12, 12, 12, 13, 14, 14, 22, 30];

/**
 * Sổ khám thai theo mẫu A3/CSYT (gói Sản phụ khoa S3, docs/DECISIONS.md #362): máy chủ dựng sẵn từng ô để trang, bản in và Excel giống nhau và phần hạn chế bị che ngay ở đây.
 * Sổ theo chi nhánh; kết quả xét nghiệm và tiền sử đi theo người bệnh nên lấy ở mọi chi nhánh. Xem hàng loạt nên không dùng phiên mở khẩn: phiên đó chỉ cho đúng một hồ sơ.
 */
@Injectable()
export class AntenatalRegisterService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: AntenatalRegisterRepository,
    private readonly historyRepository: PatientObgynHistoryRepository,
    private readonly historyService: PatientObgynHistoryService,
    private readonly restrictedDiagnosis: RestrictedDiagnosisService,
    private readonly insuranceCardService: PatientInsuranceCardService,
    private readonly geoRepository: GeoRepository,
    private readonly clinicProfileService: ClinicProfileService,
    private readonly configService: ConfigService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalog: ReferenceCatalogReaderPort,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(PARACLINICAL_RESULTS_READER_PORT) private readonly results: ParaclinicalResultsReaderPort,
  ) {}

  async list(viewer: Viewer, query: AntenatalRegisterQuery): Promise<AntenatalRegisterResponse> {
    return { columns: [...ANTENATAL_REGISTER_COLUMNS], firstPart: ANTENATAL_REGISTER_FIRST_PART, ...(await this.buildRows(viewer, query, ANTENATAL_REGISTER_LIMITS.screenRows)) };
  }

  async exportExcel(viewer: Viewer, query: AntenatalRegisterQuery, meta: RequestMeta): Promise<Buffer> {
    const { tenantId, userId, branchId } = viewer;
    const [header, names] = await Promise.all([this.clinicProfileService.getPrintHeader(tenantId, branchId), this.doctorDirectory.getUserFullNames(tenantId, [userId])]);
    const { rows, truncated } = await this.buildRows(viewer, query, ANTENATAL_REGISTER_LIMITS.exportRows);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sổ khám thai', { pageSetup: { paperSize: 8 as ExcelJS.PaperSize, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const used = addReportExcelHeader(sheet, { clinicName: header.name, branchName: header.branchName ?? null, title: 'Sổ khám thai', from: query.from, to: query.to, exportedByName: names.get(userId) ?? 'Không rõ', exportedAt: new Date() });
    const table = [[...ANTENATAL_REGISTER_COLUMNS], ANTENATAL_REGISTER_COLUMNS.map((_, i) => String(i + 1)), ...rows.map((r) => r.cells)];
    const line = { style: 'thin' } as const;
    table.forEach((cells, i) => {
      const row = sheet.getRow(used + 1 + i);
      row.values = cells;
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.alignment = { wrapText: true, vertical: 'top', horizontal: i < 2 ? 'center' : 'left' };
        cell.border = { top: line, bottom: line, left: line, right: line };
      });
      if (i === 0) row.font = { bold: true };
    });
    if (truncated) sheet.addRow([`Chỉ xuất ${rows.length} lượt đầu, chọn khoảng ngày ngắn hơn để lấy phần còn lại.`]);
    sheet.columns.forEach((column, i) => (column.width = COLUMN_WIDTHS[i] ?? 12));
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      writeAuditLog(tx, tenantId, {
        actorId: userId,
        action: 'antenatal_register.exported',
        entityType: 'antenatal_register',
        entityId: branchId,
        afterJson: { from: query.from, to: query.to, doctorFiltered: !!query.doctorId, rowCount: rows.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      }),
    );
    return buffer;
  }

  private async buildRows(viewer: Viewer, query: AntenatalRegisterQuery, limit: number): Promise<{ rows: AntenatalRegisterRow[]; truncated: boolean }> {
    const { tenantId, userId, branchId } = viewer;
    // Port tự mở transaction nên đọc trước và sau, không đọc bên trong.
    const [insuranceEnabled, occupations, ethnicities, deliveryNames] = await Promise.all([
      this.clinicConfigReader.getInsuranceEnabled(tenantId),
      this.referenceCatalog.listByCategory(tenantId, 'OCCUPATION'),
      this.referenceCatalog.listByCategory(tenantId, 'ETHNICITY'),
      this.historyService.deliveryMethodNames(tenantId),
    ]);
    const doctorIds = [query.doctorId, viewer.dataScope === 'personal' ? userId : undefined].filter((id): id is string => id !== undefined);

    const data = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.repository.listEntries(
        tx,
        { tenantId, branchId, startUtc: vietnamDayStartUtc(query.from), endUtc: vietnamDayRange(query.to).endUtc, ...(doctorIds.length > 0 ? { doctorIds } : {}) },
        limit + 1,
      );
      const entries = found.slice(0, limit);
      const patientIds = [...new Set(entries.map((e) => e.patientId))];
      const addresses = entries.map((e) => e.patient.addressJson as PatientAddress | null);
      const codes = (pick: (a: PatientAddress) => string | null | undefined) => [...new Set(addresses.flatMap((a) => (a && pick(a) ? [pick(a)!] : [])))];
      return {
        entries,
        truncated: found.length > limit,
        patientIds,
        provinces: new Map((await this.geoRepository.findProvincesByCodes(tx, codes((a) => a.province))).map((p) => [p.code, p.name])),
        wards: new Map((await this.geoRepository.findWardsByCodes(tx, codes((a) => a.ward))).map((w) => [w.code, w.name])),
        histories: await this.historyRepository.findByPatients(tx, tenantId, patientIds),
        isRestricted: await this.restrictedDiagnosis.restrictedMatcher(tx, tenantId),
        allowed: await this.historyRepository.findStandingRestrictedAccess(tx, tenantId, userId, patientIds),
        heights: await this.repository.findLatestHeights(tx, tenantId, [...new Set(entries.filter((e) => !e.vitalSigns[0]?.heightMm).map((e) => e.patientId))]),
        serviceIds: await this.repository.listLabServiceIds(tx, tenantId),
      };
    });
    if (data.entries.length === 0) return { rows: [], truncated: false };

    const results = await this.readResults(tenantId, data);
    const nameOf = (items: { code: string; name: string }[], code: string | null) => (code ? (items.find((i) => i.code === code)?.name ?? code) : null);
    const key = this.configService.getOrThrow<string>('ENCRYPTION_KEY');

    const rows = data.entries.map((entry, i): AntenatalRegisterRow => {
      const { patient, vitalSigns, antenatalExams } = entry;
      const episode = entry.careEpisode!;
      const address = patient.addressJson as PatientAddress | null;
      const visitOn = getVietnamDateString(entry.checkedInAt);
      const dueDate = isoDay(episode.dueDate);
      const days = dueDate === null ? null : gestationalDaysOn(dueDate, visitOn);
      const startOn = pregnancyStart(episode);
      const visit: RegisterVisit = {
        index: i + 1,
        encounterId: entry.id,
        careEpisodeId: episode.id,
        visitOn,
        patient: {
          fullName: patient.fullName,
          dob: isoDay(patient.dob)!,
          nationalId: patient.nationalIdEnc ? tryDecryptPii(Buffer.from(patient.nationalIdEnc), key) : null,
          insuranceCardNo: this.insuranceCardService.toEncounterInsurance(entry.insuranceSnapshot, insuranceEnabled)?.cardNo ?? null,
          address: [address?.street, address?.neighborhood, address?.ward && (data.wards.get(address.ward) ?? address.ward), address?.province && (data.provinces.get(address.province) ?? address.province)].filter(Boolean).join(', '),
          occupation: nameOf(occupations, patient.occupation),
          ethnicity: nameOf(ethnicities, patient.ethnicity),
          conditions: [...new Set(patient.conditions.map((c) => (!data.allowed.has(patient.id) && data.isRestricted(c.icd10Code) ? RESTRICTED_INFO_NOTICE : c.icd10.nameVi)))],
          personalHistory: patient.personalHistory,
        },
        history: toRegisterHistory(data.histories.get(patient.id), deliveryNames),
        canViewRestricted: data.allowed.has(patient.id),
        lastPeriodOn: isoDay(episode.datings[0]?.referenceOn),
        gestationalDays: days !== null && days >= 0 ? days : null,
        dueDate,
        heightMm: vitalSigns[0]?.heightMm ?? data.heights.get(patient.id) ?? null,
        vitals: vitalSigns[0] ? toAntenatalVitals(vitalSigns[0], null) : null,
        exam: readAntenatalContent(antenatalExams[0]!),
        doctorName: entry.doctor?.fullName ?? null,
        results: (results.get(patient.id) ?? []).filter((r) => r.signedOn >= startOn),
      };
      return { encounterId: entry.id, ...buildAntenatalRegisterRow(visit) };
    });
    return { rows, truncated: data.truncated };
  }

  /** Đọc thành hai nhóm: người bệnh mà người xem được thấy phần hạn chế, và số còn lại (kết quả HIV, giang mai đã che sẵn từ cổng đọc). */
  private async readResults(tenantId: string, data: { entries: AntenatalRegisterEntry[]; patientIds: string[]; allowed: Set<string>; serviceIds: string[] }) {
    const since = vietnamDayStartUtc(data.entries.map((e) => pregnancyStart(e.careEpisode!)).reduce((a, b) => (a < b ? a : b)));
    const read = (patientIds: string[], revealRestricted: boolean) => this.results.listSignedByServices(tenantId, { patientIds, technicalServiceIds: data.serviceIds, since }, { revealRestricted });
    const groups = [await read(data.patientIds.filter((id) => data.allowed.has(id)), true), await read(data.patientIds.filter((id) => !data.allowed.has(id)), false)];
    const byPatient = new Map<string, (SignedServiceResult & { signedOn: string })[]>();
    for (const r of groups.flat()) {
      const list = byPatient.get(r.patientId) ?? [];
      list.push({ ...r, signedOn: getVietnamDateString(r.signedAt) });
      byPatient.set(r.patientId, list);
    }
    return byPatient;
  }
}

function toRegisterHistory(row: ObgynHistoryRow | undefined, deliveryNames: ReadonlyMap<string, string>): RegisterVisit['history'] {
  if (!row) return null;
  return {
    pregnancies: row.pregnancies.map((p) => ({
      year: p.year,
      outcome: p.outcome as PregnancyOutcome,
      livingCount: p.livingCount,
      deliveryMethodName: p.deliveryMethod === null ? null : (deliveryNames.get(p.deliveryMethod) ?? null),
      restricted: p.restricted,
      careEpisodeId: p.careEpisodeId,
    })),
    manualPara: row.paraTerm === null ? null : { term: row.paraTerm, preterm: row.paraPreterm!, abortion: row.paraAbortion!, living: row.paraLiving! },
    hasRestrictedNote: row.restrictedNote !== null,
    surgeries: row.surgeries,
    gynecologicalDiseases: row.gynecologicalDiseases,
  };
}
