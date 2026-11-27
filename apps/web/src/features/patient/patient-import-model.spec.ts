import { describe, expect, it, vi } from 'vitest';
import type { PatientImportCommitResponse } from '@nexamed/shared';
import { codeMapCsvRows, describePatientImportResult } from './patient-import-model';

const result = (over: Partial<PatientImportCommitResponse> = {}): PatientImportCommitResponse => ({
  createdCount: 2,
  duplicateCount: 1,
  skippedByChoiceCount: 3,
  errorCount: 4,
  newCatalogItemCount: 5,
  firstPatientCode: 'BN2611000301',
  lastPatientCode: 'BN2611000302',
  codeMap: [
    { rowNumber: 2, legacyCode: 'BN-1', patientCode: 'BN2611000301', fullName: 'Nguyễn Văn An' },
    { rowNumber: 3, legacyCode: null, patientCode: 'BN2611000302', fullName: 'Lê Thị Hoa' },
  ],
  ...over,
});

describe('describePatientImportResult', () => {
  it('bảng tóm tắt đủ 5 dòng, dòng lỗi tô đỏ, ghi chú khoảng mã vừa cấp', () => {
    const view = describePatientImportResult(result(), vi.fn());
    expect(view.title).toBe('Đã nhập 2 hồ sơ bệnh nhân');
    expect(view.rows).toEqual([
      ['Nhập thành công', 2],
      ['Bỏ qua, đã có hồ sơ', 1],
      ['Bỏ qua theo lựa chọn nghi trùng', 3],
      ['Dòng lỗi, không nhập', 4, true],
      ['Mục danh mục tạo mới', 5],
    ]);
    expect(view.note).toContain('từ BN2611000301 đến BN2611000302');
    expect(view.note).toContain('Mã hồ sơ cũ');
  });

  it('chỉ một hồ sơ: ghi mã đó, không "từ… đến…"; không có mã cũ thì không nhắc "Mã hồ sơ cũ"', () => {
    const view = describePatientImportResult(
      result({ createdCount: 1, lastPatientCode: 'BN2611000301', codeMap: [{ rowNumber: 2, legacyCode: null, patientCode: 'BN2611000301', fullName: 'A' }] }),
      vi.fn(),
    );
    expect(view.note).toBe('Mã bệnh nhân mới: BN2611000301. Tải bảng đối chiếu để cập nhật sổ sách.');
  });

  it('không nhập được hồ sơ nào: không ghi chú mã, không nút tải bảng đối chiếu', () => {
    const view = describePatientImportResult(result({ createdCount: 0, firstPatientCode: null, lastPatientCode: null, codeMap: [] }), vi.fn());
    expect(view.note).toBeUndefined();
    expect(view.actions).toBeUndefined();
  });

  it('nút tải bảng đối chiếu gọi đúng hàm được truyền', () => {
    const onDownload = vi.fn();
    const view = describePatientImportResult(result(), onDownload);
    view.actions![0]!.onClick();
    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(view.actions![0]!.label).toContain('đối chiếu');
  });
});

describe('codeMapCsvRows', () => {
  it('mỗi dòng: số dòng, mã cũ (trống nếu không có), mã mới, họ tên', () => {
    expect(codeMapCsvRows(result().codeMap)).toEqual([
      ['2', 'BN-1', 'BN2611000301', 'Nguyễn Văn An'],
      ['3', '', 'BN2611000302', 'Lê Thị Hoa'],
    ]);
  });

  it('ô bắt đầu bằng = + - @ được thêm dấu nháy đơn để Excel không hiểu là công thức', () => {
    const rows = codeMapCsvRows([{ rowNumber: 2, legacyCode: '=HYPERLINK("http://x")', patientCode: 'BN1', fullName: '+cmd|calc' }]);
    expect(rows[0]![1]).toBe(`'=HYPERLINK("http://x")`);
    expect(rows[0]![3]).toBe(`'+cmd|calc`);
  });
});
