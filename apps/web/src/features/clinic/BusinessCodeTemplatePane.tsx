import { useState } from 'react';
import { PencilSimple } from '@phosphor-icons/react';
import type { BusinessCodeTemplateItem } from '@nexamed/shared';
import { useHasPermission } from '../auth/usePermission';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { ApiError } from '../../shared/api/client';
import { useBusinessCodeTemplatesQuery, useUpdateBusinessCodeTemplateMutation } from './clinic.queries';
import { BusinessCodeTemplateFormModal } from './BusinessCodeTemplateFormModal';

/**
 * "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114, chủ dự án yêu cầu trực tiếp 2026-09-03) —
 * danh sách 7 loại mã nghiệp vụ (Bệnh nhân/Khoa-Phòng/Nhân viên/Lịch hẹn/Lượt khám/Phiếu thu/Phiếu
 * chốt ca), cho phép tự cấu hình khuôn mã + số bắt đầu đếm theo từng tenant. Pill phẳng riêng
 * (không mục con) trong "Cấu hình hệ thống", đúng khuôn `PaymentConfigPane`/`ExamConfigPane`.
 */
export function BusinessCodeTemplatePane() {
  const canManage = useHasPermission('clinic_config', 'update');

  const [editing, setEditing] = useState<BusinessCodeTemplateItem | null>(null);
  const query = useBusinessCodeTemplatesQuery();
  const updateMutation = useUpdateBusinessCodeTemplateMutation();
  const mutationErrorMessage = updateMutation.error instanceof ApiError ? updateMutation.error.message : undefined;

  const items = query.data?.items ?? [];

  const columns: DataTableColumn<BusinessCodeTemplateItem>[] = [
    { key: 'label', header: 'Loại mã', cell: (i) => <span className="font-semibold">{i.label}</span> },
    {
      key: 'template',
      header: 'Khuôn mẫu',
      cell: (i) => (
        <span className="flex flex-wrap items-center gap-2 text-slate-700">
          {i.mode === 'STANDARD' && <StatusBadge tone="info">Chuẩn Bộ Y tế</StatusBadge>}
          {i.template}
        </span>
      ),
    },
    {
      key: 'next',
      header: 'Mã kế tiếp',
      align: 'center',
      nowrap: true,
      widthClassName: 'w-48',
      cell: (i) => <TwoLineCell main={<span className="tabular-nums">{i.exampleNextCode}</span>} sub={i.mode === 'STANDARD' ? 'theo chi nhánh đang làm' : undefined} />,
    },
    {
      key: 'start',
      header: 'Số bắt đầu',
      align: 'right',
      nowrap: true,
      widthClassName: 'w-32',
      cell: (i) =>
        i.locked ? (
          <span title="Đã phát sinh mã đầu tiên, không sửa lại được">
            <StatusBadge tone="neutral">Đã khoá</StatusBadge>
          </span>
        ) : (
          i.startingValue
        ),
    },
    ...(canManage
      ? [{ key: 'actions', header: 'Thao tác', align: 'right' as const, nowrap: true, widthClassName: 'w-28', cell: (i: BusinessCodeTemplateItem) => <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setEditing(i)} /> }]
      : []),
  ];

  return (
    <div className="flex h-full flex-col">
      <p className="mb-4 text-xs text-slate-500">
        Danh sách mẫu mã tự sinh cho mọi loại mã nghiệp vụ hiện có. Đổi khuôn mẫu chỉ áp dụng cho mã tạo MỚI từ lúc lưu — mã đã cấp trước đó giữ nguyên.
      </p>

      {query.isError && <ErrorBanner message="Không tải được cấu hình mẫu mã phát sinh." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && (
        <DataTable ariaLabel="Mẫu mã phát sinh" fill columns={columns} rows={items} getRowKey={(i) => i.codeType} />
      )}

      {editing && (
        <BusinessCodeTemplateFormModal
          item={editing}
          submitting={updateMutation.isPending}
          submitError={mutationErrorMessage}
          onCancel={() => setEditing(null)}
          onSubmit={(dto) =>
            updateMutation.mutate({ codeType: editing.codeType, body: { ...dto } }, { onSuccess: () => setEditing(null) })
          }
        />
      )}
    </div>
  );
}
