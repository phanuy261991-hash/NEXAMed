import { Module } from '@nestjs/common';
import { EncounterModule } from '../encounter/encounter.module';
import { PatientModule } from '../patient/patient.module';
import { CareEpisodeController } from './care-episode.controller';
import { CareEpisodeRepository } from './care-episode.repository';
import { CareEpisodeService } from './care-episode.service';

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, docs/DECISIONS.md #359). `CareEpisodeRepository` export: Tiếp nhận tự gắn lượt khám vào hồ sơ đang mở, gộp hồ sơ
 * bệnh nhân chuyển hồ sơ dài hạn, cả hai trong CÙNG transaction của mình (chia sẻ Repository, #042).
 */
@Module({
  imports: [PatientModule, EncounterModule],
  controllers: [CareEpisodeController],
  providers: [CareEpisodeRepository, CareEpisodeService],
  exports: [CareEpisodeRepository, CareEpisodeService],
})
export class CareEpisodeModule {}
