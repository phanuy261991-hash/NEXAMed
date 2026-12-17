import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, Timeout } from '@nestjs/schedule';
import { CLINIC_CONFIG_READER_PORT, type ClinicConfigReaderPort } from '@nexamed/core';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { autoCancelVaccinePacksForAllTenants } from './vaccine-pack-auto-cancel';

/** Máy on-prem tắt qua đêm: chạy ít phút sau khi khởi động (sáng bật máy là huỷ các gói tới hạn), lệch với các job dọn dẹp lúc khởi động. */
const STARTUP_DELAY_MS = 2 * 60_000;

/**
 * Job tự huỷ gói tiêm chưa thu (docs/DECISIONS.md #341 mục 6): mỗi 15 phút (00:00 là phút đầu tiên của ngày tự huỷ) và một lần sau khi máy chủ khởi động.
 * Việc huỷ idempotent (chỉ đụng bản ghi còn chờ thu, khoá lạc quan) nên chạy thừa vô hại.
 */
@Injectable()
export class VaccinePackAutoCancelJob {
  private readonly logger = new Logger(VaccinePackAutoCancelJob.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: VaccinePackRepository,
    private readonly invoices: InvoiceRepository,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  @Timeout(STARTUP_DELAY_MS)
  async handleAfterStartup(): Promise<void> {
    await this.run();
  }

  @Cron('*/15 * * * *')
  async handleCron(): Promise<void> {
    await this.run();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { packs, changes } = await autoCancelVaccinePacksForAllTenants({
        prisma: this.prisma,
        unitOfWork: this.unitOfWork,
        packs: this.packs,
        invoices: this.invoices,
        clinicConfig: this.clinicConfig,
      });
      if (packs > 0 || changes > 0) this.logger.log(`Đã tự huỷ ${packs} gói tiêm và ${changes} lần đổi sản phẩm quá hạn chưa thu.`);
    } catch (error) {
      this.logger.error(`Tự huỷ gói tiêm thất bại: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
