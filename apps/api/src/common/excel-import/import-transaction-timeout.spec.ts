import { describe, expect, it } from 'vitest';
import { DrugImportService } from '../../modules/drug/drug-import.service';
import { LabPartnerPriceImportService } from '../../modules/technical-service/lab-partner-price-import.service';
import { TechnicalServiceImportService } from '../../modules/technical-service/technical-service-import.service';
import { IMPORT_TRANSACTION_TIMEOUT_MS } from './excel-import';

/**
 * Lỗi thật khi kiểm tải 27/11/2026 (máy chủ 1 CPU/640 MB như NAS): xem trước file 2.000 dòng báo 500 "Transaction already closed" vì giao dịch dùng hạn mặc định 5 giây của Prisma.
 * Mọi giao dịch đọc + đối chiếu / ghi cả file nhập PHẢI mang hạn dài, không phụ thuộc tốc độ máy — test này chặn quên truyền `timeoutMs` ở chỗ nhập mới.
 */
describe('hạn giao dịch của các chỗ Nhập Excel', () => {
  /** Đơn vị công việc giả: ghi lại hạn được cấp rồi trả về mà không chạy việc bên trong. */
  function fakeUnitOfWork() {
    const calls: { timeoutMs: number | undefined }[] = [];
    return {
      calls,
      runInTenantScope: async (_tenantId: string, _work: unknown, options?: { timeoutMs?: number }) => {
        calls.push({ timeoutMs: options?.timeoutMs });
        return {};
      },
    };
  }

  it('xem trước Thuốc & Vật tư', async () => {
    const uow = fakeUnitOfWork();
    const service = new DrugImportService(uow as never, {} as never, {} as never, {} as never, {} as never);
    await service.preview('t', 'u', Buffer.from(''));
    expect(uow.calls).toEqual([{ timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS }]);
  });

  it('xem trước Dịch vụ kỹ thuật', async () => {
    const uow = fakeUnitOfWork();
    const service = new TechnicalServiceImportService(uow as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await service.preview('t', 'u', Buffer.from(''));
    expect(uow.calls).toEqual([{ timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS }]);
  });

  it('xem trước và ghi giá trả đối tác (sau khi kiểm công tắc)', async () => {
    const uow = fakeUnitOfWork();
    const service = new LabPartnerPriceImportService(uow as never, {} as never, {} as never);
    (service as unknown as { assertEnabled: () => Promise<void> }).assertEnabled = async () => undefined;
    await service.preview('t', Buffer.from(''));
    await service.commit('t', 'u', Buffer.from(''), {} as never).catch(() => undefined);
    expect(uow.calls.map((c) => c.timeoutMs)).toEqual([IMPORT_TRANSACTION_TIMEOUT_MS, IMPORT_TRANSACTION_TIMEOUT_MS]);
  });

  it('hạn đủ dài cho máy chủ yếu: không dưới 60 giây', () => {
    expect(IMPORT_TRANSACTION_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });
});
