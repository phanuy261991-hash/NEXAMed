import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Warning } from '@phosphor-icons/react';
import type { MaternityPackTab } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { useHasPermission } from '../auth/usePermission';
import { getMaternityPack, getMaternityPackContext } from './maternity-pack.api';
import { useMaternityPackListQuery, useMaternityPackTemplatesQuery } from './maternity-pack.queries';
import { TAB_LABELS } from './maternity-pack-view';
import { MaternityPackDialog, type PackDialogStart } from './MaternityPackDialog';
import { emptySession, isSessionDirty, sessionFromDetail, type PackSession } from './pack-session';
import { PackConsultTab } from './PackConsultTab';
import { PackListTab } from './PackListTab';
import { PackQuotePrintView, type QuoteSheet } from './PackPrintViews';

type Tab = 'consult' | MaternityPackTab;
type Opening = { pack?: string; patient?: string };

/**
 * Gói thai sản trả trước (docs/DECISIONS.md #369): tư vấn và bán, danh sách chờ thu, đang dùng, đã kết thúc. Mở từ màn khám hoặc hồ sơ bằng `?patient=`, sửa một gói bằng `?pack=`.
 */
export function MaternityPackPage() {
  useBreadcrumb([{ label: 'Sản phụ khoa' }, { label: 'Gói thai sản' }]);
  const canSell = useHasPermission('maternity_pack', 'sell');
  const catalog = useMaternityPackTemplatesQuery();
  const counts = useMaternityPackListQuery({ tab: 'PENDING', ended: 'ALL' }).data?.counts;
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(canSell ? 'consult' : 'ACTIVE');
  const [session, setSession] = useState<PackSession>(emptySession);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ message: string; opening: Opening } | null>(null);
  const [waiting, setWaiting] = useState<Opening | null>(null);
  const [dialog, setDialog] = useState<{ packId: string; start: PackDialogStart } | null>(null);
  const { job, print } = usePrintJob<QuoteSheet>();
  const templates = catalog.data?.items ?? [];
  const services = catalog.data?.services ?? [];

  async function open(opening: Opening) {
    setFailed(null);
    setWaiting(null);
    setNotice(null);
    try {
      if (opening.pack) {
        const detail = await getMaternityPack(opening.pack);
        if (detail.status !== 'DRAFT' && detail.status !== 'PENDING_PAYMENT') {
          setDialog({ packId: detail.id, start: 'view' });
          return;
        }
        setSession(sessionFromDetail(detail, templates, services));
      } else if (opening.patient) setSession(emptySession((await getMaternityPackContext(opening.patient)).buyer));
      setTab('consult');
    } catch (err) {
      setFailed({ message: describeSaveError(err), opening });
    }
  }
  const request = (opening: Opening) => (isSessionDirty(session) ? setWaiting(opening) : void open(opening));

  // Đợi danh mục tải xong mới mở được gói; dùng tham số một lần rồi xoá để tải lại trang không lặp.
  useEffect(() => {
    const [pack, patient, target] = ['pack', 'patient', 'tab'].map((k) => params.get(k) ?? undefined);
    if (!pack && !patient && !target) return;
    if (target) {
      setDialog(null);
      if (target in TAB_LABELS) setTab(target as MaternityPackTab);
    } else if (!catalog.isSuccess) return;
    else if (canSell) request({ pack, patient });
    else if (pack) setDialog({ packId: pack, start: 'view' });
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi tham số đổi hoặc danh mục vừa tải xong
  }, [params, catalog.isSuccess]);

  return (
    <div className="flex h-full flex-col p-3">
      <h1 className="sr-only">Gói thai sản</h1>
      <TabBar
        variant="underline"
        className="flex-shrink-0 px-1"
        active={tab}
        onChange={(next) => {
          setTab(next);
          setNotice(null);
          setFailed(null);
        }}
        tabs={[
          ...(canSell ? [{ id: 'consult' as const, label: 'Tư vấn gói mới' }] : []),
          { id: 'PENDING', label: counts ? `${TAB_LABELS.PENDING} (${counts.pending})` : TAB_LABELS.PENDING },
          { id: 'ACTIVE', label: counts ? `${TAB_LABELS.ACTIVE} (${counts.active})` : TAB_LABELS.ACTIVE },
          { id: 'ENDED', label: TAB_LABELS.ENDED },
        ]}
      />
      <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-1">
        {failed && (
          <div className="pt-3">
            <ErrorBanner message={failed.message} onRetry={() => void open(failed.opening)} />
          </div>
        )}
        {tab === 'consult' && (
          <>
            {notice && (
              <p role="status" className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
                {notice}
              </p>
            )}
            {catalog.isError && (
              <div className="pt-3">
                <ErrorBanner message={describeSaveError(catalog.error)} onRetry={() => void catalog.refetch()} />
              </div>
            )}
            {catalog.isPending && <Skeleton className="mt-3 h-96 w-full" />}
            {catalog.isSuccess && (
              <PackConsultTab
                key={session.pack?.id ?? 'new'}
                session={session}
                templates={templates}
                services={services}
                onSessionChange={(next, message) => {
                  setSession(next);
                  if (message !== undefined) setNotice(message);
                }}
                onPrint={print}
                onEditPack={(pack) => void open({ pack })}
                onViewPack={(packId, start) => setDialog({ packId, start })}
              />
            )}
          </>
        )}
        {tab !== 'consult' && <PackListTab key={tab} tab={tab} onEdit={(pack) => request({ pack })} onView={(packId, start) => setDialog({ packId, start })} onPrintQuote={print} />}
      </div>
      {waiting && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Bỏ phiên tư vấn đang nhập"
          note="Thẻ Tư vấn còn thông tin chưa lưu."
          onClose={() => setWaiting(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setWaiting(null)}>
                Ở lại
              </Button>
              <Button type="button" variant="danger" onClick={() => void open(waiting)}>
                Bỏ và mở
              </Button>
            </>
          }
        />
      )}
      {dialog && <MaternityPackDialog packId={dialog.packId} start={dialog.start} onClose={() => setDialog(null)} />}
      {job && <PackQuotePrintView key={job.key} sheet={job.data} />}
    </div>
  );
}
