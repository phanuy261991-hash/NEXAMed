import { describe, expect, it } from 'vitest';
import type { LabPartnerPriceImportChange, LabPartnerPriceImportPreviewResponse } from '@nexamed/shared';
import {
  canWritePriceImport,
  describePriceChange,
  describePriceImportResult,
  priceImportNote,
  priceImportWriteLabel,
  splitErrorReason,
  summarizePriceImport,
  toImportCommit,
  toImportPreview,
} from './lab-partner-price-import-model';

const change = (result: LabPartnerPriceImportChange['result']): LabPartnerPriceImportChange => ({
  rowNumber: 2,
  serviceName: 'HbA1c',
  partnerCode: 'DT0001',
  partnerName: 'Bình Minh',
  currentAmount: result === 'ADD' ? null : 150_000,
  newAmount: result === 'SAME' ? 150_000 : 155_000,
  result,
});

const error = { sheet: 'Giá trả đối tác', rowNumber: 5, name: 'X', reason: 'Cột "Tên dịch vụ": không có dịch vụ.' };

const preview = (over: Partial<LabPartnerPriceImportPreviewResponse>): LabPartnerPriceImportPreviewResponse => ({
  changes: [],
  defaultChangeCount: 0,
  blankCellCount: 0,
  serviceRowCount: 1,
  errorRows: [],
  ignoredColumns: [],
  exampleRowCount: 0,
  ...over,
});

describe('summarizePriceImport', () => {
  it('đếm ô đổi/thêm là sẽ ghi, ô trùng giá không tính', () => {
    const t = summarizePriceImport({ changes: [change('CHANGE'), change('ADD'), change('SAME')], errorRows: [], defaultChangeCount: 1 });
    expect(t).toEqual({ writeCount: 2, errorCount: 0, defaultChangeCount: 1 });
  });

  it('file lỗi: số lỗi theo dòng lỗi', () => {
    expect(summarizePriceImport({ changes: [], errorRows: [error, error], defaultChangeCount: 0 }).errorCount).toBe(2);
  });
});

describe('canWritePriceImport + priceImportWriteLabel', () => {
  it('chỉ ghi được khi hết lỗi và có gì đó đổi', () => {
    expect(canWritePriceImport({ writeCount: 3, errorCount: 0, defaultChangeCount: 0 })).toBe(true);
    expect(canWritePriceImport({ writeCount: 0, errorCount: 0, defaultChangeCount: 1 })).toBe(true);
    expect(canWritePriceImport({ writeCount: 0, errorCount: 0, defaultChangeCount: 0 })).toBe(false);
    expect(canWritePriceImport({ writeCount: 3, errorCount: 1, defaultChangeCount: 0 })).toBe(false);
  });

  it('nhãn nút theo số giá; chỉ đổi mặc định thì "Ghi thay đổi"', () => {
    expect(priceImportWriteLabel({ writeCount: 11, errorCount: 0, defaultChangeCount: 0 })).toBe('Ghi 11 giá');
    expect(priceImportWriteLabel({ writeCount: 0, errorCount: 0, defaultChangeCount: 2 })).toBe('Ghi thay đổi');
  });

  it('ghi chú chân hộp thoại nhắc số dịch vụ đổi đối tác mặc định', () => {
    expect(priceImportNote({ writeCount: 1, errorCount: 0, defaultChangeCount: 0 })).toBe('Ô giá để trống giữ nguyên giá hiện có. Có lỗi thì không ghi gì.');
    expect(priceImportNote({ writeCount: 1, errorCount: 0, defaultChangeCount: 2 })).toContain('Đổi đối tác mặc định của 2 dịch vụ.');
  });
});

describe('splitErrorReason', () => {
  it('tách tên cột khỏi nội dung lỗi', () => {
    expect(splitErrorReason('Cột "Giá trả [DT0002]": "abc" không phải số.')).toEqual({ column: 'Giá trả [DT0002]', message: '"abc" không phải số.' });
  });

  it('lý do không theo dạng thì giữ nguyên, cột rỗng', () => {
    expect(splitErrorReason('Có lỗi khác')).toEqual({ column: '', message: 'Có lỗi khác' });
  });
});

describe('toImportPreview', () => {
  it('chia ô đổi/thêm vào tab Thay đổi, ô trùng giá vào Không đổi', () => {
    const view = toImportPreview(preview({ changes: [change('CHANGE'), change('ADD'), change('SAME')] }));
    expect(view.validRows.map((r) => r.result)).toEqual(['CHANGE', 'ADD']);
    expect(view.duplicateRows.map((r) => r.result)).toEqual(['SAME']);
    expect(view.newCatalogItems).toEqual([]);
    expect(view.meta?.confirmable).toBe(true);
  });

  it('còn lỗi thì không cho ghi, dù vẫn liệt kê các ô sạch', () => {
    const view = toImportPreview(preview({ changes: [change('CHANGE')], errorRows: [error] }));
    expect(view.validRows).toHaveLength(1);
    expect(view.meta?.confirmable).toBe(false);
  });

  it('dòng lỗi bỏ tiền tố cột khỏi lý do và lấy cột từ lý do khi máy chủ chưa gửi', () => {
    const [row] = toImportPreview(preview({ errorRows: [error] })).errorRows;
    expect(row).toMatchObject({ column: 'Tên dịch vụ', reason: 'không có dịch vụ.' });
  });

  it('giữ cột và giá trị máy chủ gửi', () => {
    const [row] = toImportPreview(preview({ errorRows: [{ ...error, column: 'Giá trả [DT0002]', value: 'abc' }] })).errorRows;
    expect(row).toMatchObject({ column: 'Giá trả [DT0002]', value: 'abc' });
  });

  it('chỉ đổi đối tác mặc định (không ô giá nào đổi) vẫn cho ghi', () => {
    expect(toImportPreview(preview({ changes: [change('SAME')], defaultChangeCount: 1 })).meta?.confirmable).toBe(true);
  });
});

describe('toImportCommit + describePriceImportResult', () => {
  it('quy kết quả ghi về dạng hộp thoại chung', () => {
    const commit = toImportCommit({ updatedPriceCount: 38, updatedServiceCount: 30, defaultChangeCount: 2 });
    expect(commit).toMatchObject({ createdCount: 38, duplicateCount: 0, errorCount: 0, newCatalogItemCount: 0 });
    expect(describePriceImportResult(commit)).toEqual({
      title: 'Đã ghi 38 giá',
      rows: [['Giá đã ghi', 38], ['Dịch vụ được cập nhật', 30], ['Dịch vụ đổi đối tác mặc định', 2]],
    });
  });

  it('không đổi mặc định thì không có dòng đó', () => {
    const rows = describePriceImportResult(toImportCommit({ updatedPriceCount: 1, updatedServiceCount: 1, defaultChangeCount: 0 })).rows;
    expect(rows).toHaveLength(2);
  });
});

describe('describePriceChange', () => {
  it('chưa có giá cho cặp này là "Mới"', () => {
    expect(describePriceChange(change('ADD'))).toEqual({ label: 'Mới', tone: 'warning' });
  });

  it('giá giảm: xanh; giá tăng: vàng; kèm số tiền chênh', () => {
    expect(describePriceChange({ result: 'CHANGE', currentAmount: 45_000, newAmount: 42_000 })).toEqual({ label: 'Giảm 3.000', tone: 'success' });
    expect(describePriceChange({ result: 'CHANGE', currentAmount: 30_000, newAmount: 33_000 })).toEqual({ label: 'Tăng 3.000', tone: 'warning' });
  });

  it('trùng giá hiện có là "Giữ nguyên"', () => {
    expect(describePriceChange(change('SAME'))).toEqual({ label: 'Giữ nguyên', tone: 'neutral' });
  });
});
