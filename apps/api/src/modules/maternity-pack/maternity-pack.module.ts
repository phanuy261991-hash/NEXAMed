import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { ClinicModule } from '../clinic/clinic.module';
import { ClinicalOrderModule } from '../clinical-order/clinical-order.module';
import { PatientModule } from '../patient/patient.module';
import { PricingModule } from '../pricing/pricing.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { TechnicalServiceModule } from '../technical-service/technical-service.module';
import { MaternityCatalogService } from './maternity-catalog.service';
import { MaternityPackAutoCancelJob } from './maternity-pack-auto-cancel.job';
import { MaternityPackChangeService } from './maternity-pack-change.service';
import { MaternityPackExportService } from './maternity-pack-export.service';
import { MaternityPackRefundService } from './maternity-pack-refund.service';
import { MaternityPackSaleService } from './maternity-pack-sale.service';
import { MaternityPackTemplateController } from './maternity-pack-template.controller';
import { MaternityPackTemplateRepository } from './maternity-pack-template.repository';
import { MaternityPackTemplateService } from './maternity-pack-template.service';
import { MaternityPackUsageService } from './maternity-pack-usage.service';
import { MaternityPackController } from './maternity-pack.controller';

/** Màn Gói thai sản (docs/DECISIONS.md #369): module điều phối, dùng Repository của các module dưới trong cùng transaction. Lõi trừ lượt ở `MaternityPackCoreModule`. */
@Module({
  imports: [BillingModule, CareEpisodeModule, ClinicModule, ClinicalOrderModule, PatientModule, PricingModule, ReferenceCatalogModule, TechnicalServiceModule],
  controllers: [MaternityPackTemplateController, MaternityPackController],
  providers: [
    MaternityCatalogService,
    MaternityPackTemplateRepository,
    MaternityPackTemplateService,
    MaternityPackSaleService,
    MaternityPackChangeService,
    MaternityPackRefundService,
    MaternityPackUsageService,
    MaternityPackExportService,
    MaternityPackAutoCancelJob,
  ],
})
export class MaternityPackModule {}
