import { Module } from '@nestjs/common';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { DrugInteractionController } from './drug-interaction.controller';
import { DrugInteractionImportController } from './drug-interaction-import.controller';
import { DrugInteractionImportService } from './drug-interaction-import.service';
import { DrugInteractionService } from './drug-interaction.service';
import { DrugInteractionRepository } from './drug-interaction.repository';

/** Tương tác thuốc hai tầng (docs/DECISIONS.md #338). `ReferenceCatalogModule` để kiểm mã Nhóm dị ứng chéo của cặp phòng khám thêm. Controller nhập/xuất Excel khai báo TRƯỚC để `import-template`/`export` không bị coi là `:id`. */
@Module({
  imports: [ReferenceCatalogModule],
  controllers: [DrugInteractionImportController, DrugInteractionController],
  providers: [DrugInteractionService, DrugInteractionImportService, DrugInteractionRepository],
  exports: [DrugInteractionRepository],
})
export class DrugInteractionModule {}
