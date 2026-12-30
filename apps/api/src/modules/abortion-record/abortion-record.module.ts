import { Module } from '@nestjs/common';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { EncounterModule } from '../encounter/encounter.module';
import { PatientModule } from '../patient/patient.module';
import { AbortionRecordController } from './abortion-record.controller';
import { AbortionRecordRepository } from './abortion-record.repository';
import { AbortionRecordService } from './abortion-record.service';

/** Hồ sơ phá thai an toàn (gói Sản phụ khoa S6, docs/DECISIONS.md #367). Ký xong thì đóng thai kỳ và ghi tiền sử trong CÙNG transaction nên dùng chung service của hai module kia (#042). Repository export cho gộp hồ sơ. */
@Module({
  imports: [PatientModule, EncounterModule, CareEpisodeModule],
  controllers: [AbortionRecordController],
  providers: [AbortionRecordRepository, AbortionRecordService],
  exports: [AbortionRecordRepository],
})
export class AbortionRecordModule {}
