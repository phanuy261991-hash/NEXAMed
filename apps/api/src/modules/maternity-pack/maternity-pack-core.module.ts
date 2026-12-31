import { Global, Module } from '@nestjs/common';
import { MATERNITY_PACK_PORT } from '@nexamed/core';
import { MaternityPackAdapter } from '../../infrastructure/maternity-pack/maternity-pack.adapter';
import { MaternityPackCoverageService } from './maternity-pack-coverage.service';
import { MaternityPackPaymentService } from './maternity-pack-payment.service';
import { MaternityPackRepository } from './maternity-pack.repository';

/**
 * Lõi gói thai sản (docs/DECISIONS.md #369): không phụ thuộc module nào. `@Global()` để Thu ngân, Tiếp nhận, Chỉ định, Lượt khám chỉ `@Inject` `MATERNITY_PACK_PORT` (import
 * ngược sẽ thành vòng). Màn bán, đổi, hoàn ở `MaternityPackModule`.
 */
@Global()
@Module({
  providers: [MaternityPackRepository, MaternityPackCoverageService, MaternityPackPaymentService, { provide: MATERNITY_PACK_PORT, useClass: MaternityPackAdapter }],
  exports: [MaternityPackRepository, MaternityPackCoverageService, MaternityPackPaymentService, MATERNITY_PACK_PORT],
})
export class MaternityPackCoreModule {}
