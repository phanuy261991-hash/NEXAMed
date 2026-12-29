import { Module } from '@nestjs/common';
import { IamModule } from '../iam/iam.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { PregnancyDrugController } from './pregnancy-drug.controller';
import { PregnancyDrugImportController } from './pregnancy-drug-import.controller';
import { PregnancyDrugImportService } from './pregnancy-drug-import.service';
import { PregnancyDrugRepository } from './pregnancy-drug.repository';
import { PregnancyDrugService } from './pregnancy-drug.service';

/** Danh mục "Thuốc cho thai phụ" (docs/DECISIONS.md #364). `EncounterModule` dùng repository để kiểm khi kê đơn. */
@Module({
  imports: [ReferenceCatalogModule, IamModule],
  controllers: [PregnancyDrugImportController, PregnancyDrugController],
  providers: [PregnancyDrugService, PregnancyDrugImportService, PregnancyDrugRepository],
  exports: [PregnancyDrugRepository],
})
export class PregnancyDrugModule {}
