import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { VaccinationSubmissionService } from './vaccination-submission.service';

/** Bộ gửi nền mũi tiêm lên hệ thống quốc gia (docs/DECISIONS.md #353), mỗi phút một lượt, không chạy chồng. Cùng khuôn `PrescriptionSubmissionJob`. */
@Injectable()
export class VaccinationSubmissionJob {
  private readonly logger = new Logger(VaccinationSubmissionJob.name);
  private running = false;

  constructor(private readonly service: VaccinationSubmissionService) {}

  @Cron('* * * * *')
  async handleCron(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const processed = await this.service.runDueForAllTenants();
      if (processed > 0) this.logger.log(`Bộ gửi mũi tiêm đã xử lý ${processed} mũi.`);
    } catch (err) {
      this.logger.error(`Bộ gửi mũi tiêm lỗi: ${err instanceof Error ? err.name : 'không rõ'}`);
    } finally {
      this.running = false;
    }
  }
}
