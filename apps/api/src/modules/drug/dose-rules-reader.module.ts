import { Global, Module } from '@nestjs/common';
import { DOSE_RULES_READER_PORT } from '@nexamed/core';
import { DoseRulesReaderAdapter } from '../../infrastructure/drug/dose-rules-reader.adapter';
import { IngredientDoseModule } from '../ingredient-dose/ingredient-dose.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { DrugModule } from './drug.module';

/**
 * Bind `DOSE_RULES_READER_PORT` ("Kiểm soát liều", #334) cho `EncounterModule` — module RIÊNG `@Global()`, cùng khuôn `StockAvailabilityModule`: chiều phụ thuộc MỘT phía
 * (`DoseRulesReaderModule → DrugModule`), `EncounterModule` chỉ `@Inject` token, không import `DrugModule`.
 */
@Global()
@Module({
  imports: [DrugModule, IngredientDoseModule, ReferenceCatalogModule],
  providers: [{ provide: DOSE_RULES_READER_PORT, useClass: DoseRulesReaderAdapter }],
  exports: [DOSE_RULES_READER_PORT],
})
export class DoseRulesReaderModule {}
