import { Injectable, NotFoundException } from '@nestjs/common';
import {
  buildReferenceCurve,
  computeGrowthAge,
  evaluateGrowthMeasurement,
  getVietnamDateString,
  type GrowthMeasurementResult,
  type ReferenceCurveDomain,
} from '@nexamed/core';
import {
  GROWTH_MEASUREMENTS_LIMIT,
  calculateAgeYears,
  type GrowthReferenceCurveQuery,
  type GrowthEvaluation,
  type GrowthReferenceCurveResponse,
  type GrowthSex,
  type PatientGrowthResponse,
  type PreviewGrowthInput,
  type PreviewGrowthResponse,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { GrowthRepository, type GrowthPatientRow } from './growth.repository';

/** Giới tính theo bảng WHO: chỉ nam/nữ; `other`/trống → null (không tính). */
function toGrowthSex(gender: string | null): GrowthSex | null {
  return gender === 'male' || gender === 'female' ? gender : null;
}

function toEvaluation(result: GrowthMeasurementResult): GrowthEvaluation {
  return { age: result.age, bmi: result.bmi, results: result.results };
}

/**
 * Tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #332). Gate quyền ở controller (`encounter.read_clinical`, cùng "Diễn biến" sinh hiệu #317). Mỗi request MỘT transaction đọc; phần tính toán là hàm
 * thuần của `packages/core`, chạy ngoài transaction. Không gate theo loại phòng khám: chỉ đọc dữ liệu đã có và là kết quả suy ra, giao diện mới quyết hiện/ẩn theo loại.
 */
@Injectable()
export class GrowthService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: GrowthRepository,
  ) {}

  private async loadPatient(tenantId: string, patientId: string): Promise<GrowthPatientRow> {
    const patient = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.findPatient(tx, tenantId, patientId));
    if (!patient) throw new NotFoundException();
    return patient;
  }

  async getPatientGrowth(tenantId: string, patientId: string, useCorrectedAge: boolean, now: Date = new Date()): Promise<PatientGrowthResponse> {
    const { patient, rows } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.repository.findPatient(tx, tenantId, patientId);
      if (!found) throw new NotFoundException();
      return { patient: found, rows: await this.repository.listMeasurements(tx, tenantId, patientId, GROWTH_MEASUREMENTS_LIMIT) };
    });
    const dob = patient.dob.toISOString().slice(0, 10);
    const sex = toGrowthSex(patient.gender);
    const today = getVietnamDateString(now);
    const items = sex
      ? rows.map((row) => {
          const measuredOn = getVietnamDateString(row.measuredAt);
          const evaluation = evaluateGrowthMeasurement({
            sex,
            dob,
            measuredOn,
            gestationalAgeWeeks: patient.gestationalAgeWeeks,
            useCorrectedAge,
            weightGram: row.weightGram,
            heightMm: row.heightMm,
            headCircumferenceMm: row.headCircumferenceMm,
          });
          return {
            ...toEvaluation(evaluation),
            vitalSignId: row.vitalSignId,
            encounterId: row.encounterId,
            encounterNo: row.encounterNo,
            branchId: row.branchId,
            branchName: row.branchName,
            measuredAt: row.measuredAt.toISOString(),
            measuredOn,
            weightGram: row.weightGram,
            heightMm: row.heightMm,
            headCircumferenceMm: row.headCircumferenceMm,
          };
        })
      : [];
    const latestOn = rows.length > 0 ? getVietnamDateString(rows[0]!.measuredAt) : today;
    return {
      sex,
      dob,
      ageYears: calculateAgeYears(dob, now),
      gestationalAgeWeeks: patient.gestationalAgeWeeks,
      correctionApplicable: computeGrowthAge(dob, latestOn, patient.gestationalAgeWeeks, true).corrected,
      useCorrectedAge,
      items,
    };
  }

  /** Tính thử Z cho số đo chưa lưu (hộp sinh hiệu). Không ghi gì. */
  async previewGrowth(tenantId: string, patientId: string, dto: PreviewGrowthInput, now: Date = new Date()): Promise<PreviewGrowthResponse> {
    const patient = await this.loadPatient(tenantId, patientId);
    const sex = toGrowthSex(patient.gender);
    if (!sex) return { evaluation: null };
    const evaluation = evaluateGrowthMeasurement({
      sex,
      dob: patient.dob.toISOString().slice(0, 10),
      measuredOn: dto.measuredOn ?? getVietnamDateString(now),
      gestationalAgeWeeks: patient.gestationalAgeWeeks,
      useCorrectedAge: dto.useCorrectedAge,
      weightGram: dto.weightGram,
      heightMm: dto.heightMm,
      headCircumferenceMm: dto.headCircumferenceMm,
    });
    return { evaluation: toEvaluation(evaluation) };
  }

  /** Đường −3, −2, 0, +2, +3 SD của WHO. Dữ liệu tĩnh, không đụng CSDL, không có dữ liệu bệnh nhân. */
  getReferenceCurve(q: GrowthReferenceCurveQuery): GrowthReferenceCurveResponse {
    const domain: ReferenceCurveDomain =
      q.kind === 'age'
        ? { kind: 'age', fromMonths: q.fromMonths, toMonths: q.toMonths, stepMonths: q.stepMonths }
        : { kind: 'length', fromCm: q.fromCm, toCm: q.toCm, stepCm: q.stepCm, lying: q.lying };
    return { points: buildReferenceCurve(q.indicator, q.sex, domain) };
  }
}
