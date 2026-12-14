import { Module } from '@nestjs/common';
import { VaccineController } from './vaccine.controller';
import { VaccineRepository } from './vaccine.repository';
import { VaccineService } from './vaccine.service';

/** Danh mục vắc-xin + lịch mũi (docs/DECISIONS.md #341, N4 lát 2a). Guard gói "Tiêm chủng" lấy từ `TenantModuleModule` (global). Sản phẩm theo hãng + mặt hàng kho thêm ở lát 2b. */
@Module({
  controllers: [VaccineController],
  providers: [VaccineService, VaccineRepository],
  exports: [VaccineRepository],
})
export class VaccineModule {}
