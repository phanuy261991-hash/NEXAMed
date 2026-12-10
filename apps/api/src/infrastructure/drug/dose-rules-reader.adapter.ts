import { Injectable } from '@nestjs/common';
import type { DoseControlDrugData, DoseRulesReaderPort } from '@nexamed/core';
import { UnitOfWorkService } from '../persistence/unit-of-work.service';
import { DrugDoseRuleRepository, toCoreDoseRule, toDoseRuleItem } from '../../modules/drug/drug-dose-rule.repository';

/**
 * Adapter thật cho `DoseRulesReaderPort` ("Kiểm soát liều", #334) — đọc quy tắc + hàm lượng qua `DrugDoseRuleRepository` (module `drug`), tự mở transaction riêng
 * (cùng mẫu `StockAvailabilityAdapter`). Đăng ký ở `DoseRulesReaderModule` (`@Global()`).
 */
@Injectable()
export class DoseRulesReaderAdapter implements DoseRulesReaderPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly drugDoseRuleRepository: DrugDoseRuleRepository,
  ) {}

  async getForDrugs(tenantId: string, drugIds: string[]): Promise<Record<string, DoseControlDrugData>> {
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.drugDoseRuleRepository.listForDrugs(tx, tenantId, [...new Set(drugIds)]));
    const result: Record<string, DoseControlDrugData> = {};
    for (const row of rows) {
      result[row.id] = {
        rules: row.doseRules.map((r) => toCoreDoseRule(toDoseRuleItem(r))),
        mgPerDoseUnit: row.doseStrengthMg !== null && row.doseStrengthPer !== null ? row.doseStrengthMg / row.doseStrengthPer : null,
        doseStep: row.doseStepMilli / 1000,
      };
    }
    return result;
  }
}
