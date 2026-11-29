import { useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { PriceListImportCommitResponse, PriceListImportError, PriceListImportRow } from '@nexamed/shared';
import type { ImportInput } from '../../shared/api/import-file';
import { ExcelImportDialog, type ImportPreviewLike, type ImportResultView, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { describeImportNote, describeLineValue, splitReplacedRows, type PriceImportRow } from './price-list-import-model';
import { PRICE_LIST_ITEM_KIND_LABELS } from './pricing-labels';
import { commitPriceListImport, downloadPriceListImportTemplate, inspectPriceListImport, previewPriceListImport } from './pricing.api';

type CommitResult = PriceListImportCommitResponse & { createdCount: number; duplicateCount: number; newCatalogItemCount: number };

/**
 * Nhập Excel vào bảng giá (docs/DECISIONS.md #212, #306 GĐ5, mockup đã duyệt 26/11/2026) — hộp thoại dùng chung `ExcelImportDialog`: File và cột → Ghép tên (tên mặt hàng, Loại giá, Đơn vị
 * chưa khớp; chọn mặt hàng có sẵn hoặc bỏ dòng, được nhớ cho lần sau) → Xem trước → Kết quả. Chưa ghi gì vào CSDL: dòng hợp lệ chỉ được GỘP vào danh sách đang soạn (file thắng dòng đã có của cùng mặt hàng),
 * người dùng vẫn bấm "Lưu bảng giá". `existing` = khoá mặt hàng → giá trị hiện có trong danh sách đang soạn, để hiện tab "Thay dòng đang soạn".
 */
export function PriceListImportDialog({ existing, onApply, onClose }: { existing: ReadonlyMap<string, string>; onApply: (rows: PriceListImportRow[]) => void; onClose: () => void }) {
  const priceTypeQuery = useReferenceCatalogQuery('PRICE_TYPE');
  const unitQuery = useReferenceCatalogQuery('UNIT');
  const scopeNames = useMemo(() => new Map([...(priceTypeQuery.data?.items ?? []), ...(unitQuery.data?.items ?? [])].map((i) => [i.code, i.name])), [priceTypeQuery.data, unitQuery.data]);

  const itemColumn: ImportRowColumn<PriceImportRow> = {
    header: 'Mặt hàng',
    render: (r) => {
      const scope = r.unitCode ?? r.priceTypeCode;
      return (
        <span>
          <span className="font-semibold">{r.item.name}</span>
          <span className="text-slate-500">{` · ${scope ? (scopeNames.get(scope) ?? scope) : PRICE_LIST_ITEM_KIND_LABELS[r.item.itemKind]}`}</span>
        </span>
      );
    },
  };
  const inFileColumn: ImportRowColumn<PriceImportRow> = { header: 'Trong file', className: 'w-44 text-left', render: (r) => <span className="font-semibold">{describeLineValue(r.mode, r.value)}</span> };
  const rowColumns = [itemColumn, inFileColumn];
  const existingColumns = [itemColumn, { header: 'Hiện có', className: 'w-44 text-left', render: (r: PriceImportRow) => r.current ?? '—' }, inFileColumn];

  const commit = useMutation({
    mutationFn: async (input: ImportInput): Promise<CommitResult> => {
      const result = await commitPriceListImport(input);
      onApply(result.validRows);
      const replacing = splitReplacedRows(result.validRows, existing).replacing.length;
      return { ...result, createdCount: result.validRows.length, duplicateCount: replacing, newCatalogItemCount: 0 };
    },
  });

  async function previewFile(input: ImportInput): Promise<ImportPreviewLike<PriceImportRow, PriceListImportError>> {
    const res = await previewPriceListImport(input);
    const { fresh, replacing } = splitReplacedRows(res.validRows, existing);
    const total = fresh.length + replacing.length;
    return {
      validRows: fresh,
      duplicateRows: replacing,
      errorRows: res.errorRows,
      newCatalogItems: [],
      exampleRowCount: res.exampleRowCount,
      mapping: res.mapping,
      meta: { confirmable: total > 0, note: describeImportNote(total, replacing.length, res.skippedCount), skippedCount: res.skippedCount },
    };
  }

  function describeResult(result: CommitResult): ImportResultView {
    return {
      title: `Đã đưa ${result.createdCount.toLocaleString('vi-VN')} dòng vào bảng giá`,
      rows: [
        ['Dòng đã đưa vào danh sách đang soạn', result.createdCount],
        ['Trong đó thay dòng đã có', result.duplicateCount],
        ['Bỏ theo lựa chọn ở bước Ghép tên', result.skippedCount],
        ['Dòng lỗi, không nhập', result.errorCount, true],
      ],
      note: 'Chưa lưu bảng giá. Kiểm tra lại danh sách đang soạn rồi bấm "Lưu bảng giá".',
      actions: [{ label: 'Xem danh sách', plain: true, onClick: onClose }],
    };
  }

  return (
    <ExcelImportDialog<PriceImportRow, PriceListImportError, CommitResult>
      onClose={onClose}
      title="Nhập mặt hàng vào bảng giá"
      itemNoun="dòng"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> — có dòng ví dụ, hướng dẫn từng cột và danh mục mã hiện có. Mặt hàng đã có trong bảng sẽ được <strong>thay bằng dòng trong file</strong>.
        </>
      }
      fileHint="1 sheet nhập — tối đa 5.000 dòng, 5 MB. Ghi Mã hoặc Tên mặt hàng đều được."
      exampleHint="mã hoặc tên bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Mặt hàng" (xoá dòng ví dụ rồi nhập mặt hàng thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadPriceListImportTemplate}
      inspectFile={inspectPriceListImport}
      previewFile={previewFile}
      commit={commit}
      rowColumns={rowColumns}
      existingColumns={existingColumns}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-bang-gia.csv"
      tabOrder={['existing', 'errors', 'valid']}
      tabLabels={{ existing: 'Thay dòng đang soạn' }}
      tileLabels={['Dòng hợp lệ', 'Thay dòng đang soạn', 'Dòng lỗi, không nhập']}
      confirmLabel="Đưa vào bảng giá"
      describeResult={describeResult}
    />
  );
}
