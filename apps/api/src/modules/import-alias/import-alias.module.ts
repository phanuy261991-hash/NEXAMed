import { Module } from '@nestjs/common';
import { ImportAliasRepository } from './import-alias.repository';
import { ImportAliasService } from './import-alias.service';

/** Sổ nhớ lựa chọn "Ghép tên" của các chỗ Nhập Excel (docs/DECISIONS.md #306 giai đoạn 3); `DrugModule` và `TechnicalServiceModule` dùng qua `ImportAliasService`. */
@Module({
  providers: [ImportAliasRepository, ImportAliasService],
  exports: [ImportAliasService],
})
export class ImportAliasModule {}
