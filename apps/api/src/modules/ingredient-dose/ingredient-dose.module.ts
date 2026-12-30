import { Module } from '@nestjs/common';
import { IamModule } from '../iam/iam.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { IngredientDoseController } from './ingredient-dose.controller';
import { IngredientDoseImportController } from './ingredient-dose-import.controller';
import { IngredientDoseImportService } from './ingredient-dose-import.service';
import { IngredientDoseRepository } from './ingredient-dose.repository';
import { IngredientDoseService } from './ingredient-dose.service';

/** Danh mục "Liều trẻ em" (docs/DECISIONS.md #366). `DoseRulesReaderModule` dùng repository để kiểm liều khi kê đơn. */
@Module({
  imports: [ReferenceCatalogModule, IamModule],
  controllers: [IngredientDoseImportController, IngredientDoseController],
  providers: [IngredientDoseService, IngredientDoseImportService, IngredientDoseRepository],
  exports: [IngredientDoseRepository],
})
export class IngredientDoseModule {}
