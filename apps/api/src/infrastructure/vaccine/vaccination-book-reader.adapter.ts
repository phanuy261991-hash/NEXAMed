import { Injectable } from '@nestjs/common';
import type { MedicalRecordVaccineCount, VaccinationBookReaderPort } from '@nexamed/core';
import { TenantModuleService } from '../../modules/tenant-module/tenant-module.service';
import { VaccinationRecordRepository } from '../../modules/vaccine/vaccination-record.repository';
import { UnitOfWorkService } from '../persistence/unit-of-work.service';

/** Adapter thật cho `VaccinationBookReaderPort` — tự mở transaction đọc riêng (gọi NGOÀI transaction của nơi dùng). Đăng ký ở `VaccinationBookReaderModule` (`@Global()`). */
@Injectable()
export class VaccinationBookReaderAdapter implements VaccinationBookReaderPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly modules: TenantModuleService,
    private readonly records: VaccinationRecordRepository,
  ) {}

  async countDosesBefore(tenantId: string, patientId: string, before: Date): Promise<MedicalRecordVaccineCount[]> {
    // Gói Tiêm chủng tắt thì sổ tiêm không hiện ở đâu cả — bản in cũng theo như vậy.
    if (!(await this.modules.isEnabled(tenantId, 'vaccination'))) return [];
    const names = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.records.listVaccineNamesBefore(tx, tenantId, patientId, before));
    const doses = new Map<string, number>();
    for (const name of names) doses.set(name, (doses.get(name) ?? 0) + 1);
    return [...doses].map(([vaccineName, count]) => ({ vaccineName, doses: count }));
  }
}
