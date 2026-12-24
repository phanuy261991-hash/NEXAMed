import { ArrowSquareOut, DownloadSimple, Eye, PencilSimple, ArrowRight, Trash } from '@phosphor-icons/react';
import type { PatientDocument, PatientDocumentAccess } from '@nexamed/shared';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { RowActionMenu, type RowActionMenuItem } from '../../shared/ui/RowActionMenu';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { DocumentThumb } from './DocumentThumb';
import { canDeleteDocument, canEditDocument, canOpenResult, formatBytes, formatIsoDateVi, sourceText } from './patient-document-view';
import { downloadPatientDocument } from './patient-document.api';

/**
 * Bảng tệp trong một thư mục (mockup màn 3, 3b, 11, 12). Dòng tệp lấy từ nơi khác chỉ có Xem và Tải về; tệp tải tay còn có menu Sửa, Chuyển thư mục, Xoá theo quyền.
 * Công ty nhiều chi nhánh hiện chi nhánh dưới tên nguồn và tô nền xanh nhạt tệp tải lên ở chi nhánh khác.
 */
export function DocumentTable({
  items,
  access,
  multiBranch,
  currentBranchId,
  onOpen,
  onOpenResult,
  onOriginalLoad,
  onEdit,
  onDelete,
}: {
  items: PatientDocument[];
  access: PatientDocumentAccess;
  multiBranch: boolean;
  currentBranchId: string;
  onOpen: (doc: PatientDocument) => void;
  /** Mở phiếu kết quả cận lâm sàng của dòng tham chiếu (chỉ dòng có `sourceRef`). Bỏ trống khi người xem không có quyền xem kết quả cận lâm sàng. */
  onOpenResult?: (doc: PatientDocument) => void;
  /** Ô ảnh vừa tải xong ảnh gốc chưa có ảnh thu nhỏ (để tạo bù). */
  onOriginalLoad?: (doc: PatientDocument, img: HTMLImageElement) => void;
  onEdit: (doc: PatientDocument) => void;
  onDelete: (doc: PatientDocument) => void;
}) {
  const menuOf = (doc: PatientDocument): RowActionMenuItem[] => {
    const menu: RowActionMenuItem[] = [
      { key: 'view', label: 'Xem', icon: <Eye size={16} aria-hidden="true" />, onClick: () => onOpen(doc) },
      { key: 'download', label: 'Tải về', icon: <DownloadSimple size={16} aria-hidden="true" />, onClick: () => downloadPatientDocument(doc) },
    ];
    if (canEditDocument(doc, access)) {
      menu.push(
        { key: 'edit', label: 'Đổi tên, ghi chú', icon: <PencilSimple size={16} aria-hidden="true" />, onClick: () => onEdit(doc) },
        { key: 'move', label: 'Chuyển thư mục', icon: <ArrowRight size={16} aria-hidden="true" />, onClick: () => onEdit(doc) },
      );
    }
    if (canDeleteDocument(doc, access)) {
      menu.push({ key: 'delete', label: 'Xoá', icon: <Trash size={16} aria-hidden="true" />, danger: true, onClick: () => onDelete(doc) });
    }
    return menu;
  };
  const columns: DataTableColumn<PatientDocument>[] = [
    {
      key: 'name',
      header: 'Tên tệp',
      widthClassName: 'w-[38%]',
      cell: (doc) => (
        <button type="button" onClick={() => onOpen(doc)} className="flex items-center gap-2.5 text-left font-semibold text-slate-900 hover:text-blue-700">
          <span className="block h-8 w-[42px] flex-none overflow-hidden rounded border border-slate-200 bg-slate-100">
            <DocumentThumb kind={doc.kind} url={doc.url} thumbnailUrl={doc.thumbnailUrl} category={doc.category} onOriginalLoad={onOriginalLoad ? (img) => onOriginalLoad(doc, img) : undefined} />
          </span>
          <span className="line-clamp-2 [overflow-wrap:anywhere]" title={doc.displayName}>
            {doc.displayName}
          </span>
        </button>
      ),
    },
    {
      key: 'source',
      header: multiBranch ? 'Nguồn · Chi nhánh' : 'Nguồn',
      cell: (doc) => (
        <TwoLineCell
          strong={false}
          truncate={false}
          main={
            canOpenResult(doc) && doc.sourceLabel ? (
              <>
                Kết quả CLS · <span className="font-semibold text-blue-700">{doc.sourceLabel}</span>
              </>
            ) : (
              sourceText(doc)
            )
          }
          sub={multiBranch ? (doc.branchName ?? '—') : undefined}
        />
      ),
    },
    { key: 'uploaded', header: 'Ngày tải · Người tải', nowrap: true, cell: (doc) => <TwoLineCell strong={false} main={formatIsoDateVi(doc.uploadDate)} sub={doc.uploadedByName} /> },
    { key: 'size', header: 'Dung lượng', align: 'right', nowrap: true, cell: (doc) => formatBytes(doc.sizeBytes) },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (doc) => {
        const menu = menuOf(doc);
        return (
          <div className="flex items-center justify-end gap-1.5">
            <RowActionButton icon={Eye} label="Xem" onClick={() => onOpen(doc)} />
            <RowActionButton icon={DownloadSimple} label="Tải về" onClick={() => downloadPatientDocument(doc)} />
            {onOpenResult && canOpenResult(doc) && <RowActionButton icon={ArrowSquareOut} label="Mở kết quả" onClick={() => onOpenResult(doc)} />}
            {menu.length > 2 && <RowActionMenu label="Thêm thao tác" items={menu} />}
          </div>
        );
      },
    },
  ];

  return (
    <DataTable
      ariaLabel="Danh sách tệp"
      minWidth={680}
      columns={columns}
      rows={items}
      getRowKey={(doc) => doc.id}
      rowClassName={(doc) => (multiBranch && doc.branchId !== currentBranchId ? 'bg-blue-50' : undefined)}
    />
  );
}
