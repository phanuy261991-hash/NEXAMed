import { Injectable } from '@nestjs/common';
import { matchesIngredientSet, mgPerDoseUnitOf, NO_DOSE_RULES, type DoseRulesData, type DoseRulesReaderPort } from '@nexamed/core';
import { UnitOfWorkService } from '../persistence/unit-of-work.service';
import { fromMilli } from '../../common/dose-rule-columns';
import { DrugDoseRuleRepository, toCoreDoseRule, toDoseRuleItem } from '../../modules/drug/drug-dose-rule.repository';
import { IngredientDoseRepository } from '../../modules/ingredient-dose/ingredient-dose.repository';
import { ReferenceCatalogRepository } from '../../modules/reference-catalog/reference-catalog.repository';

/**
 * Adapter thật cho `DoseRulesReaderPort` ("Kiểm soát liều", #334; liều trẻ em theo hoạt chất, #366), tự mở transaction riêng
 * (cùng mẫu `StockAvailabilityAdapter`). Đăng ký ở `DoseRulesReaderModule` (`@Global()`).
 */
@Injectable()
export class DoseRulesReaderAdapter implements DoseRulesReaderPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly drugDoseRuleRepository: DrugDoseRuleRepository,
    private readonly ingredientDoseRepository: IngredientDoseRepository,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  getForDrugs(tenantId: string, drugIds: string[]): Promise<DoseRulesData> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const drugs = await this.drugDoseRuleRepository.listForDrugs(tx, tenantId, [...new Set(drugIds)]);
      const result: DoseRulesData = { ...NO_DOSE_RULES, byDrug: {}, ingredientByDrug: {} };
      for (const d of drugs) {
        if (d.doseRules.length === 0) continue;
        result.byDrug[d.id] = {
          rules: d.doseRules.map((r) => toCoreDoseRule(toDoseRuleItem(r))),
          mgPerDoseUnit: d.doseStrengthMg !== null && d.doseStrengthPer !== null ? d.doseStrengthMg / d.doseStrengthPer : null,
          doseStep: d.doseStepMilli / 1000,
        };
      }

      const byIngredient = drugs.filter((d) => d.doseRules.length === 0 && d.ingredients.length > 0);
      if (byIngredient.length === 0) return result;
      const rules = await this.ingredientDoseRepository.listActiveRules(tx, tenantId);
      result.hasIngredientRules = rules.length > 0;
      result.defaultRulesPending = !rules.some((r) => r.tier === 'DEFAULT') && (await this.ingredientDoseRepository.hasPendingDefault(tx, tenantId));
      if (rules.length === 0) return result;

      const ingredientCodes = byIngredient.flatMap((d) => d.ingredients.map((i) => i.activeIngredientCode));
      const unitCodes = byIngredient.flatMap((d) => [...d.ingredients.map((i) => i.strengthUnitCode), ...(d.baseUnitCode ? [d.baseUnitCode] : [])]);
      const ingredients = new Map((await this.referenceCatalogRepository.listByCodes(tx, tenantId, 'ACTIVE_INGREDIENT', ingredientCodes)).map((i) => [i.code, i]));
      const unitName = new Map((await this.referenceCatalogRepository.listByCodes(tx, tenantId, 'UNIT', unitCodes)).map((u) => [u.code, u.name]));
      for (const d of byIngredient) {
        const list = d.ingredients.map((i) => ({
          name: ingredients.get(i.activeIngredientCode)?.name ?? '',
          altNames: ingredients.get(i.activeIngredientCode)?.altNames ?? [],
          strength: i.strengthValue / 1000,
          strengthUnit: unitName.get(i.strengthUnitCode) ?? i.strengthUnitCode,
        }));
        // Có hoạt chất không còn tra được tên thì không biết đủ bộ, không kiểm.
        if (list.some((i) => i.name === '')) continue;
        const unitInfo = {
          ingredients: list,
          doseStrengthMg: fromMilli(d.doseStrengthMg),
          doseStrengthPer: fromMilli(d.doseStrengthPer),
          baseUnitName: d.baseUnitCode ? (unitName.get(d.baseUnitCode) ?? null) : null,
          dosePerBaseUnit: d.dosePerBaseUnit === null ? null : Number(d.dosePerBaseUnit),
        };
        result.ingredientByDrug[d.id] = {
          ingredientNames: list.map((i) => i.name),
          rules: rules.filter((r) => matchesIngredientSet(r.names, list)).map((r) => ({ ...r, mgPerDoseUnit: mgPerDoseUnitOf(unitInfo, r.basisName) })),
          doseStep: d.doseStepMilli / 1000,
        };
      }
      return result;
    });
  }
}
