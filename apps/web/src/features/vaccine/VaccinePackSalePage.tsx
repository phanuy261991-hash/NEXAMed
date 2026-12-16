import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Warning } from '@phosphor-icons/react';
import type { VaccinePackListTab } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { formatWeightKg } from '../../shared/format/weight';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { ModulePackGate } from '../module-pack/ModulePackGate';
import { useProductNameLookup } from './useProductNameLookup';
import { quoteFromDetail } from './vaccine-pack-quote';
import { getVaccinePack } from './vaccine-pack-sale.api';
import { useVaccinePackListQuery, useVaccinePackSaleCatalogQuery } from './vaccine-pack-sale.queries';
import { emptySession, isSessionDirty, sessionFromDetail, VaccinePackConsultTab, type ConsultSession } from './VaccinePackConsultTab';
import { VaccinePackListTab as PackListTab } from './VaccinePackListTab';
import { VaccinePackQuotePrintView, type QuoteData } from './VaccinePackQuotePrintView';
import type { VaccinePackSaleNavState } from './PatientVaccinationTab';
import { emptySaleForm, saleFormSnapshot } from './vaccine-pack-sale-form';

type Tab = 'consult' | VaccinePackListTab;

/**
 * "Bán gói tiêm" — menu Tiêm chủng (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H/H2/H3/L). Ba tab: Tư vấn gói mới · Gói chờ thanh toán · Gói đã bán hôm nay. Người có quyền
 * `vaccine_pack.sell` ở cùng chi nhánh thấy và mở được mọi gói của chi nhánh. Phiên tư vấn giữ ở đây nên chuyển tab không mất dữ liệu đang nhập.
 */
export function VaccinePackSalePage() {
  return (
    <ModulePackGate packId="vaccination">
      <SalePage />
    </ModulePackGate>
  );
}

function SalePage() {
  useBreadcrumb([{ label: 'Tiêm chủng' }, { label: 'Bán gói tiêm' }]);
  const catalog = useVaccinePackSaleCatalogQuery();
  const counts = useVaccinePackListQuery({ tab: 'pending' }).data?.counts;
  const productNames = useProductNameLookup();
  const caps = useBranchCapabilities();
  const [tab, setTab] = useState<Tab>('consult');
  const [session, setSession] = useState<ConsultSession>(emptySession);
  const [notice, setNotice] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [pendingOpen, setPendingOpen] = useState<string | null>(null);
  const [printJob, setPrintJob] = useState<{ data: QuoteData; at: string; key: number } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const navHandled = useRef(false);
  // Mở gói từ hồ sơ (điều hướng) mà gói không còn / không xem được → màn thông báo toàn trang có nút quay về (ui-guidelines mục 17).
  const [navError, setNavError] = useState<{ error: unknown; packId: string; returnTo?: VaccinePackSaleNavState['returnTo'] } | null>(null);

  // Dựng xong tờ in (ẩn trên màn hình) rồi mới mở hộp in của trình duyệt; chờ ngắn để đầu trang phòng khám kịp tải.
  useEffect(() => {
    if (!printJob) return;
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, [printJob]);

  const templates = catalog.data?.items ?? [];
  const vaccines = catalog.data?.vaccines ?? [];

  function print(data: QuoteData) {
    setPrintJob((job) => ({ data, at: new Date().toISOString(), key: (job?.key ?? 0) + 1 }));
  }

  async function printPack(id: string) {
    const detail = await getVaccinePack(id);
    const weight = detail.buyer.latestWeightGram;
    print(quoteFromDetail(detail, productNames, weight === null ? null : `${formatWeightKg(weight, caps.weightStepGram)} kg`));
  }

  async function openPack(id: string, fromNav?: VaccinePackSaleNavState['returnTo'] | true) {
    setOpenError(null);
    setPendingOpen(null);
    setNavError(null);
    try {
      const detail = await getVaccinePack(id);
      if (detail.status !== 'DRAFT' && detail.status !== 'PENDING_PAYMENT') {
        setOpenError(`Gói ${detail.packNo} đã ${detail.status === 'PAID' ? 'thu tiền' : 'huỷ'}, không sửa được nữa.`);
        return;
      }
      setSession(sessionFromDetail(detail, templates));
      setNotice(null);
      setTab('consult');
    } catch (err) {
      if (fromNav) setNavError({ error: err, packId: id, returnTo: fromNav === true ? undefined : fromNav });
      else setOpenError(describeSaveError(err));
    }
  }

  // Tới từ hồ sơ bệnh nhân (#341 mục 5b): "Bán gói tiêm" chọn sẵn người mua, "Sửa gói" mở gói chờ thu. Chờ danh mục gói mẫu tải xong (mở gói cần gói mẫu), xử lý một lần rồi xoá state
  // để tải lại trang không lặp lại.
  useEffect(() => {
    const nav = location.state as VaccinePackSaleNavState | null;
    if (navHandled.current || !catalog.isSuccess || !nav) return;
    navHandled.current = true;
    if (nav.openPackId) void openPack(nav.openPackId, nav.returnTo ?? true);
    else if (nav.buyer) {
      const form = { ...emptySaleForm(), patient: nav.buyer };
      setSession({ form, pack: null, baseline: saleFormSnapshot(form) });
    }
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi danh mục vừa tải xong
  }, [catalog.isSuccess]);

  function requestOpen(id: string) {
    if (isSessionDirty(session)) setPendingOpen(id);
    else void openPack(id);
  }

  if (navError) {
    return (
      <div className="p-6">
        <RecordLoadError
          error={navError.error}
          fallbackMessage="Không mở được gói tiêm."
          onRetry={() => void openPack(navError.packId, navError.returnTo ?? true)}
          fallbackTo={navError.returnTo?.to ?? '/vaccination/packs'}
          fallbackLabel={navError.returnTo?.label ?? 'Về Bán gói tiêm'}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col p-3">
      <h1 className="sr-only">Bán gói tiêm</h1>
      <TabBar
        variant="underline"
        active={tab}
        onChange={(next) => {
          setTab(next);
          setOpenError(null);
        }}
        className="flex-shrink-0 px-1"
        tabs={[
          { id: 'consult', label: 'Tư vấn gói mới' },
          { id: 'pending', label: counts ? `Gói chờ thanh toán (${counts.pending})` : 'Gói chờ thanh toán' },
          { id: 'sold_today', label: counts ? `Gói đã bán hôm nay (${counts.soldToday})` : 'Gói đã bán hôm nay' },
        ]}
      />

      <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-1">
        {openError && (
          <div className="pt-3">
            <ErrorBanner message={openError} onRetry={() => setOpenError(null)} />
          </div>
        )}
        {tab === 'consult' && (
          <>
            {notice && (
              <p role="status" className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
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
              <VaccinePackConsultTab
                session={session}
                onSessionChange={(next, message) => {
                  setSession(next);
                  if (message !== undefined) setNotice(message);
                }}
                templates={templates}
                vaccines={vaccines}
                productNames={productNames}
                onPrint={print}
                onReloadPack={(id) => void openPack(id)}
              />
            )}
          </>
        )}
        {tab !== 'consult' && <PackListTab key={tab} tab={tab} onOpen={requestOpen} onPrint={printPack} />}
      </div>

      {pendingOpen && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Bỏ phiên tư vấn đang nhập?"
          note="Tab Tư vấn còn thông tin chưa lưu. Mở gói này sẽ bỏ các thông tin đó."
          onClose={() => setPendingOpen(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setPendingOpen(null)}>
                Ở lại
              </Button>
              <Button type="button" variant="danger" onClick={() => void openPack(pendingOpen)}>
                Bỏ và mở gói
              </Button>
            </>
          }
        />
      )}
      {printJob && <VaccinePackQuotePrintView key={printJob.key} data={printJob.data} printedAt={printJob.at} />}
    </div>
  );
}
