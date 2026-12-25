import { Global, Module } from '@nestjs/common';
import { VACCINATION_BOOK_READER_PORT } from '@nexamed/core';
import { VaccinationBookReaderAdapter } from '../../infrastructure/vaccine/vaccination-book-reader.adapter';
import { VaccineModule } from './vaccine.module';

/** Module RIÊNG chỉ để bind `VACCINATION_BOOK_READER_PORT` — cùng khuôn `VaccinePackBillingModule`: `EncounterModule` chỉ `@Inject` token, không import module tiêm chủng. */
@Global()
@Module({
  imports: [VaccineModule],
  providers: [{ provide: VACCINATION_BOOK_READER_PORT, useClass: VaccinationBookReaderAdapter }],
  exports: [VACCINATION_BOOK_READER_PORT],
})
export class VaccinationBookReaderModule {}
