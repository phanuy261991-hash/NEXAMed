import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, Timeout } from '@nestjs/schedule';
import { CLINIC_CONFIG_READER_PORT, type ClinicConfigReaderPort } from '@nexamed/core';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { autoCancelMaternityPacks } from './maternity-pack-auto-cancel';
import { MaternityPackRepository } from './maternity-pack.repository';

/** Chạy sau khi khởi động (máy on-prem tắt qua đêm), lệch với job gói tiêm. */
const STARTUP_DELAY_MS = 3 * 60_000;

/** Tự huỷ gói thai sản chưa thu (docs/DECISIONS.md #369): mỗi 15 phút, lệch 5 phút với gói tiêm. Chạy thừa vô hại. */
@Injectable()
export class MaternityPackAutoCancelJob {
  private readonly logger = new Logger(MaternityPackAutoCancelJob.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: MaternityPackRepository,
    private readonly invoices: InvoiceRepository,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  @Timeout(STARTUP_DELAY_MS)
  handleAfterStartup(): Promise<void> {
    return this.run();
  }

  @Cron('5-59/15 * * * *')
  handleCron(): Promise<void> {
    return this.run();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { packs, changes } = await autoCancelMaternityPacks({ prisma: this.prisma, unitOfWork: this.unitOfWork, packs: this.packs, invoices: this.invoices, clinicConfig: this.clinicConfig });
      if (packs > 0 || changes > 0) this.logger.log(`Đã tự huỷ ${packs} gói thai sản và ${changes} lần đổi gói quá hạn chưa thu.`);
    } catch (error) {
      this.logger.error(`Tự huỷ gói thai sản thất bại: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
