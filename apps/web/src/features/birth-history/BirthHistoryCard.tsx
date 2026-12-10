import { useState } from 'react';
import { Smiley } from '@phosphor-icons/react';
import type { BirthHistory } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { HistoryBoxCard } from '../patient/AllergyBanner';
import { BirthHistoryDialog } from './BirthHistoryDialog';
import { birthHistoryRows } from './birth-history-view';
import { useBirthHistoryQuery } from './birth-history.queries';

/**
 * Trạng thái hiện/ẩn + quyền sửa của khối "Tiền sử sinh" ở MỘT bệnh nhân (docs/DECISIONS.md #330): chi nhánh loại Nhi luôn hiện (kể cả chưa có dữ liệu, để
 * Thêm); chi nhánh khác chỉ hiện khi bệnh nhân ĐÃ có dữ liệu và chỉ đọc. Tài khoản không có quyền xem → không hiện, không gọi API.
 */
export function useBirthHistoryPanel(patientId: string | undefined) {
  const canRead = useHasPermission('patient_birth_history', 'read');
  const canUpdate = useHasPermission('patient_birth_history', 'update');
  const query = useBirthHistoryQuery(patientId);
  const item = query.data?.item ?? null;
  const branchAllowsWrite = query.data?.branchAllowsWrite ?? false;
  return {
    query,
    item,
    visible: canRead && (item !== null || branchAllowsWrite),
    canEdit: canUpdate && branchAllowsWrite,
  };
}

function Row({ label, value, long }: { label: string; value: string; long?: boolean }) {
  return (
    <div className={long ? 'col-span-2 sm:col-span-2' : undefined}>
      <span className="mb-0.5 block text-sm font-medium text-slate-500">{label}</span>
      <span className={long ? 'text-[15px] text-slate-900' : 'text-[15px] font-semibold text-slate-900'}>{value}</span>
    </div>
  );
}

/** Các dòng chỉ đọc của một bản tiền sử sinh — dùng chung thẻ hồ sơ, khung màn khám và khối ở Tiếp nhận. */
export function BirthHistoryRows({ item, columns }: { item: BirthHistory; columns: 'profile' | 'compact' }) {
  const rows = birthHistoryRows(item);
  if (columns === 'compact') {
    return (
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map((r) => (
          <div key={r.label} className={r.long ? 'col-span-2' : undefined}>
            <div className="text-[12px] text-slate-500">{r.label}</div>
            <div className={r.long ? 'text-[13px] text-slate-900' : 'text-[13px] font-semibold text-slate-900'}>{r.value}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
      {rows.map((r) => (
        <Row key={r.label} label={r.label} value={r.value} long={r.long} />
      ))}
    </div>
  );
}

function PanelError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <ErrorBanner message={error instanceof ApiError ? error.message : 'Không tải được tiền sử sinh.'} onRetry={onRetry} />;
}

/**
 * Thẻ "Tiền sử sinh" ở tab "Thông tin cá nhân" của hồ sơ bệnh nhân (mockup N1-3, trạng thái trống N1-9): tiêu đề có biểu tượng, bút chì Sửa khi đã có dữ liệu,
 * nút "Thêm tiền sử sinh" khi chưa có.
 */
export function BirthHistoryProfileCard({ patientId, patientName, locked = false }: { patientId: string; patientName: string; locked?: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { query, item, visible, canEdit } = useBirthHistoryPanel(patientId);
  const editable = canEdit && !locked;

  if (query.isError) return <PanelError error={query.error} onRetry={() => void query.refetch()} />;
  if (!visible) return null;

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Smiley size={16} weight="fill" className="text-blue-600" aria-hidden="true" />
          Tiền sử sinh
        </h2>
        {editable && item && <EditIconButton onClick={() => setDialogOpen(true)} />}
        {editable && !item && (
          <Button type="button" variant="secondary" onClick={() => setDialogOpen(true)}>
            Thêm tiền sử sinh
          </Button>
        )}
      </div>
      <div className="p-5">{item ? <BirthHistoryRows item={item} columns="profile" /> : <p className="text-[15px] text-slate-400">Chưa ghi nhận.</p>}</div>
      {dialogOpen && <BirthHistoryDialog patientId={patientId} patientName={patientName} item={item} onClose={() => setDialogOpen(false)} />}
    </section>
  );
}

/** Khung "Tiền sử sinh" ở cột trái màn khám (mockup N1-5, trống N1-9): cùng khuôn các khung tiền sử cạnh nó. */
export function BirthHistoryConsultCard({ patientId, patientName, locked = false }: { patientId: string; patientName: string; locked?: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { query, item, visible, canEdit } = useBirthHistoryPanel(patientId);
  const editable = canEdit && !locked;

  if (query.isError) return <PanelError error={query.error} onRetry={() => void query.refetch()} />;
  if (!visible) return null;

  return (
    <>
      <HistoryBoxCard title="Tiền sử sinh" frameKey="birth" onAdd={editable ? () => setDialogOpen(true) : undefined} actionLabel={item ? 'Sửa' : 'Thêm'}>
        {item ? <BirthHistoryRows item={item} columns="compact" /> : <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>}
      </HistoryBoxCard>
      {dialogOpen && <BirthHistoryDialog patientId={patientId} patientName={patientName} item={item} onClose={() => setDialogOpen(false)} />}
    </>
  );
}
