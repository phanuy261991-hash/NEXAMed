import { Module } from '@nestjs/common';
import { GrowthController } from './growth.controller';
import { GrowthRepository } from './growth.repository';
import { GrowthService } from './growth.service';

/** Tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #332): chỉ đọc, không phụ thuộc module khác (đọc thẳng bảng qua repository riêng, cùng khuôn đọc theo bệnh nhân của `EncounterRepository`). */
@Module({
  controllers: [GrowthController],
  providers: [GrowthService, GrowthRepository],
})
export class GrowthModule {}
