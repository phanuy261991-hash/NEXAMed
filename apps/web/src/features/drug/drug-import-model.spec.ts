import { describe, expect, it } from 'vitest';
import type { DrugImportCommitResponse, DrugImportPreviewResponse } from '@nexamed/shared';
import { describeDoseUpdateCell, describeDoseUpdateNote, describeDrugImportResult, hasDoseUpdates, toDrugImportPreview } from './drug-import-model';

const row = (code: string, doseRuleCount = 0) => ({ rowNumber: 2, code, name: `Thuốc ${code}`, itemType: 'MEDICINE' as const, ingredientCount: 1, unitCount: 0, doseRuleCount });

const preview = (over: Partial<DrugImportPreviewResponse> = {}): DrugImportPreviewResponse => ({
  validRows: [],
  duplicateRows: [],
  doseUpdateRows: [],
  errorRows: [],
  newCatalogItems: [],
  mapping: { items: [], pendingCount: 0 } as unknown as DrugImportPreviewResponse['mapping'],
  exampleRowCount: 0,
  ...over,
});

describe('toDrugImportPreview', () => {
  it('không có thuốc cập nhật → giữ nguyên kết quả máy chủ (không ghi đè câu chữ mặc định của hộp thoại)', () => {
    const data = preview({ validRows: [row('A')], duplicateRows: [row('B')] });
    const view = toDrugImportPreview(data);
    expect(view.meta).toBeUndefined();
    expect(view.duplicateRows).toEqual(data.duplicateRows);
  });

  it('đánh dấu đúng dòng "Đã có sẵn" sẽ cập nhật, cho bấm nhập kể cả khi không có mặt hàng mới', () => {
    const view = toDrugImportPreview(
      preview({ duplicateRows: [row('B'), row('C'), row('D')], doseUpdateRows: [{ rowNumber: 3, code: 'C', name: 'Thuốc C', doseRuleCount: 2 }, { rowNumber: 4, code: 'D', name: 'Thuốc D', doseRuleCount: 0 }] }),
    );
    expect(view.duplicateRows.map((r) => (r as { doseUpdate?: unknown }).doseUpdate)).toEqual([undefined, { ruleCount: 2 }, { ruleCount: 0 }]);
    expect(view.meta?.confirmable).toBe(true);
    expect(view.meta?.note).toBe('Không có mặt hàng mới để nhập, cập nhật quy tắc liều của 2 thuốc có sẵn, bỏ 1 đã có sẵn');
  });
});

describe('hasDoseUpdates', () => {
  it('chỉ true khi có thuốc đã có sẵn được cập nhật — quyết định hiện cột "Cập nhật" và nhãn ô số', () => {
    expect(hasDoseUpdates(toDrugImportPreview(preview({ duplicateRows: [row('B')] })))).toBe(false);
    expect(hasDoseUpdates(toDrugImportPreview(preview({ validRows: [row('A')] })))).toBe(false);
    expect(hasDoseUpdates(toDrugImportPreview(preview({ duplicateRows: [row('B')], doseUpdateRows: [{ rowNumber: 2, code: 'B', name: 'B', doseRuleCount: 0 }] })))).toBe(true);
  });
});

describe('describeDoseUpdateNote', () => {
  it('đủ các vế: nhập mới, cập nhật, dòng lỗi, bỏ qua', () => {
    const note = describeDoseUpdateNote(
      preview({
        validRows: [row('A'), row('B')],
        duplicateRows: [row('C'), row('D')],
        doseUpdateRows: [{ rowNumber: 4, code: 'C', name: 'C', doseRuleCount: 1 }],
        errorRows: [{ sheet: 'Quy tắc liều', rowNumber: 5, code: 'X', reason: 'lỗi' } as DrugImportPreviewResponse['errorRows'][number]],
      }),
    );
    expect(note).toBe('Sẽ nhập 2 mặt hàng, cập nhật quy tắc liều của 1 thuốc có sẵn, bỏ 1 dòng lỗi, bỏ 1 đã có sẵn');
  });
});

describe('describeDoseUpdateCell', () => {
  it('Bỏ qua / Thay bằng N quy tắc / Đổi hàm lượng-bước liều', () => {
    expect(describeDoseUpdateCell(row('A'))).toBe('Bỏ qua');
    expect(describeDoseUpdateCell({ ...row('A'), doseUpdate: { ruleCount: 3 } })).toBe('Thay bằng 3 quy tắc');
    expect(describeDoseUpdateCell({ ...row('A'), doseUpdate: { ruleCount: 0 } })).toBe('Đổi hàm lượng/bước liều');
  });
});

describe('describeDrugImportResult', () => {
  const commit = (over: Partial<DrugImportCommitResponse>): DrugImportCommitResponse => ({ createdCount: 0, duplicateCount: 0, doseUpdatedCount: 0, errorCount: 0, newCatalogItemCount: 0, ...over });

  it('không có cập nhật → đúng 4 dòng như trước, không thêm dòng mới', () => {
    const view = describeDrugImportResult(commit({ createdCount: 3, duplicateCount: 2 }));
    expect(view.title).toBe('Đã nhập 3 mặt hàng');
    expect(view.rows.map(([label]) => label)).toEqual(['Nhập thành công', 'Bỏ qua, đã có sẵn', 'Dòng lỗi, không nhập', 'Mục danh mục tạo mới']);
  });

  it('có cập nhật → thêm dòng riêng, "Bỏ qua" trừ số thuốc đã cập nhật; chỉ cập nhật thì tiêu đề nói đúng việc đã làm', () => {
    const view = describeDrugImportResult(commit({ duplicateCount: 5, doseUpdatedCount: 3 }));
    expect(view.title).toBe('Đã cập nhật quy tắc liều của 3 thuốc');
    expect(view.rows).toEqual([['Nhập thành công', 0], ['Cập nhật quy tắc liều, thuốc có sẵn', 3], ['Bỏ qua, đã có sẵn', 2], ['Dòng lỗi, không nhập', 0, true], ['Mục danh mục tạo mới', 0]]);
    expect(describeDrugImportResult(commit({ createdCount: 1, duplicateCount: 1, doseUpdatedCount: 1 })).title).toBe('Đã nhập 1 mặt hàng');
  });
});
