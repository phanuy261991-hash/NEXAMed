import { Module } from '@nestjs/common';
import { CervicalScreeningRepository } from './cervical-screening.repository';
import { ContraceptiveRepository } from './contraceptive.repository';
import { GynFollowUpRepository } from './gyn-follow-up.repository';
import { ProcedureRecordRepository } from './procedure-record.repository';

/** Repository phụ khoa (#368), tách riêng để kết quả cận lâm sàng và gộp hồ sơ ghi cùng transaction của mình mà không phụ thuộc vòng vào `GynCareModule`. */
@Module({
  providers: [CervicalScreeningRepository, ContraceptiveRepository, ProcedureRecordRepository, GynFollowUpRepository],
  exports: [CervicalScreeningRepository, ContraceptiveRepository, ProcedureRecordRepository, GynFollowUpRepository],
})
export class GynCareDataModule {}
