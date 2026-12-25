import { useEffect, useState, type FormEvent } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { VaccinationSite } from '@nexamed/shared';
import { VACCINATION_SITE_LABELS } from './vaccination-labels';
import { ApiError } from '../../shared/api/client';
import { formatAgeLabel } from '../../shared/format/age';
import { formatDobDisplay } from '../../shared/format/date';
import { formatClockTime, toVnDateAndTime, vnDateAndTimeToIso } from '../../shared/format/time';
import { formatWeightKg } from '../../shared/format/weight';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TimeInput } from '../../shared/ui/TimeInput';
import { useHasAnyPermission } from '../auth/usePermission';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { GENDER_LABEL } from '../patient/patient-form.utils';
import { VaccinationKindBadge } from '../vaccination-order/VaccinationKindBadge';
import { IMMUNIZATION_PROFILE_WRITE } from '../vaccination-interop/ImmunizationProfileCard';
import { ImmunizationProfileDialog } from '../vaccination-interop/ImmunizationProfileDialog';
import { needsPatientInfo } from '../vaccination-interop/vaccination-interop-view';
import { useProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { NotGivenDialog } from './NotGivenDialog';
import { useAdministerVaccinationMutation, useVaccinationAdministerQuery } from './vaccination-queue.queries';

const INPUT =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-600';
const READONLY = 'flex min-h-[38px] items-center gap-2 rounded-md border border-slate-200 bg-slate-100 px-3 py-1.5 text-sm text-slate-600';
const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';
const SITE_OPTIONS: ComboboxOption[] = (Object.keys(VACCINATION_SITE_LABELS) as VaccinationSite[]).map((code) => ({ value: code, label: VACCINATION_SITE_LABELS[code] }));

/** "MM/YYYY" của hạn dùng `YYYY-MM-DD`. */
const expiryLabel = (d: string | null) => (d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : 'không hạn');

/**
 * "Ghi mũi tiêm" (docs/DECISIONS.md #341 lát 4b, mockup 2): điều dưỡng thực hiện ĐÚNG chỉ định (không đổi vắc-xin/mũi), chọn lô của đúng sản phẩm ở kho chi nhánh (FEFO gợi ý;
 * lô khác bắt buộc lý do), giờ tiêm trong hôm nay, vị trí tiêm. "Ký & bắt đầu theo dõi" khoá bản ghi + trừ kho. Lỗi giữ nguyên dữ liệu đang nhập.
 */
export function AdministerDialog({ itemId, onClose, onDone }: { itemId: string; onClose: () => void; onDone: () => void }) {
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const query = useVaccinationAdministerQuery(itemId, warehouseId);
  const data = query.data;
  const productNames = useProductNameLookup();
  const caps = useBranchCapabilities();
  const mutation = useAdministerVaccinationMutation();
  const { saveError, run } = useSaveAttempt();
  const [batchId, setBatchId] = useState('');
  const [lotReason, setLotReason] = useState('');
  const [time, setTime] = useState(() => toVnDateAndTime().time);
  const [siteCode, setSiteCode] = useState<VaccinationSite | ''>('');
  const [siteNote, setSiteNote] = useState('');
  const [showIssues, setShowIssues] = useState(false);
  const [notGivenOpen, setNotGivenOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const canEditProfile = useHasAnyPermission(IMMUNIZATION_PROFILE_WRITE);
  const interopMissing = data?.interopMissing ?? [];

  // Lô gợi ý (FEFO) chọn sẵn mỗi khi danh sách lô đổi (mở hộp / đổi kho); lô đang chọn còn trong danh sách thì giữ.
  useEffect(() => {
    if (!data) return;
    setBatchId((cur) => (data.lots.some((l) => l.batchId === cur) ? cur : (data.lots[0]?.batchId ?? '')));
  }, [data]);

  const suggested = data?.lots[0];
  const lotChanged = batchId !== '' && suggested !== undefined && batchId !== suggested.batchId;
  const today = toVnDateAndTime().date;
  const administeredAt = vnDateAndTimeToIso(today, time);
  const futureTime = administeredAt !== null && new Date(administeredAt).getTime() > Date.now() + 60_000;
  const issues = {
    lot: !batchId ? 'Chọn lô xuất kho.' : null,
    reason: lotChanged && !lotReason.trim() ? 'Ghi lý do đổi lô.' : null,
    time: !administeredAt ? 'Nhập giờ tiêm.' : futureTime ? 'Giờ tiêm không được sau thời điểm hiện tại.' : null,
    site: !siteCode ? 'Chọn vị trí tiêm.' : siteCode === 'OTHER' && !siteNote.trim() ? 'Ghi rõ vị trí tiêm.' : null,
  };
  const shown = showIssues ? issues : { lot: null, reason: null, time: null, site: null };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setShowIssues(true);
    if (!data || Object.values(issues).some(Boolean) || !administeredAt || !siteCode || !data.warehouseId) return;
    const ok = await run(() =>
      mutation.mutateAsync({
        itemId,
        body: {
          warehouseId: data.warehouseId as string,
          batchId,
          lotChangeReason: lotChanged ? lotReason.trim() : undefined,
          administeredAt,
          siteCode,
          siteNote: siteCode === 'OTHER' ? siteNote.trim() : undefined,
        },
      }),
    );
    if (ok) onDone();
  }

  const session = data?.session;
  const lotOptions: ComboboxOption[] = (data?.lots ?? []).map((l, i) => ({
    value: l.batchId,
    label: `${l.batchNo} · HSD ${expiryLabel(l.expiryDate)} · còn ${l.quantityOnHand} liều${i === 0 ? ' (FEFO gợi ý)' : ''}`,
  }));
  const weight = data?.patient.weightGram != null ? `${formatWeightKg(data.patient.weightGram, caps.weightStepGram)} kg` : null;

  if (notGivenOpen && data) {
    return <NotGivenDialog itemId={itemId} patientName={data.patient.fullName} doseLabel={`${data.dose.vaccineName} · mũi ${data.dose.doseNo}/${data.dose.doseCount}`} kind={data.dose.kind} onClose={() => setNotGivenOpen(false)} onDone={onDone} />;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-8" role="dialog" aria-modal="true" aria-label="Ghi mũi tiêm">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-[760px] rounded-xl bg-white p-6 shadow-xl">
        <ModalHeader
          icon={Syringe}
          title={data ? `Ghi mũi tiêm · ${data.patient.fullName}` : 'Ghi mũi tiêm'}
          right={session ? <span className="text-[13px] text-slate-600">{`${session.roomName} · ${session.stationName} · ${session.userName}`}</span> : undefined}
          onClose={onClose}
        />

        {query.isPending && <Skeleton className="h-64 w-full" />}
        {query.isError && (
          <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được thông tin mũi tiêm.'} onRetry={() => void query.refetch()} />
        )}
        {data && (
          <div className="space-y-4">
            <div className="rounded-md bg-slate-100 px-3 py-2.5 text-sm leading-relaxed text-slate-700">
              <div>
                {[
                  data.patient.patientCode,
                  data.patient.gender ? (GENDER_LABEL[data.patient.gender] ?? null) : null,
                  data.patient.dob ? formatAgeLabel(data.patient.dob) : null,
                  weight,
                  `Dị ứng: ${data.patient.allergies.length > 0 ? data.patient.allergies.join(', ') : 'không ghi nhận'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span>
                  Chỉ định{data.order.signedByName ? ` của bác sĩ ${data.order.signedByName}` : ''}, ký {formatClockTime(data.order.signedAt)} ·
                </span>
                <VaccinationKindBadge kind={data.dose.kind} />
                {data.dose.pack ? (
                  <span>
                    <span className="font-semibold">{data.dose.pack.name}</span>, mũi {data.dose.pack.position}/{data.dose.pack.itemCount}
                    {data.dose.paidAt ? ` · đã thanh toán khi mua gói (${formatDobDisplay(toVnDateAndTime(data.dose.paidAt).date)})` : ''}
                  </span>
                ) : (
                  <span>{data.dose.paidAt ? `Đã thanh toán ${formatClockTime(data.dose.paidAt)}` : ''}</span>
                )}
              </div>
            </div>

            {interopMissing.length > 0 && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <span>Thiếu {interopMissing.length} mục để gửi hệ thống tiêm chủng quốc gia. Vẫn tiêm được.</span>
                {needsPatientInfo(interopMissing) ? (
                  canEditProfile && (
                    <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setProfileOpen(true)}>
                      Bổ sung
                    </Button>
                  )
                ) : (
                  <span className="text-[13px]">Nhập ở danh mục Vắc-xin.</span>
                )}
              </div>
            )}

            <div className="grid grid-cols-[1fr_120px] gap-4">
              <div>
                <div className={LABEL}>Vắc-xin (theo chỉ định)</div>
                <div className={READONLY}>
                  <span className="min-w-0 flex-1">{[data.dose.vaccineName, productLabel(data.dose.product, productNames), data.dose.note].filter(Boolean).join(' · ')}</span>
                  <VaccinationKindBadge kind={data.dose.kind} />
                </div>
              </div>
              <div>
                <div className={LABEL}>Mũi số</div>
                <div className={`${READONLY} tabular-nums`}>{`${data.dose.doseNo} / ${data.dose.doseCount}`}</div>
              </div>
            </div>

            {data.warehouses.length > 1 && (
              <div>
                <label htmlFor="vx-warehouse" className={LABEL}>
                  Kho xuất <span className="text-rose-500">*</span>
                </label>
                <Combobox
                  id="vx-warehouse"
                  value={data.warehouseId ?? ''}
                  options={data.warehouses.map((w) => ({ value: w.id, label: w.isDefault ? `${w.name} (kho chính)` : w.name }))}
                  onChange={(id) => setWarehouseId(id)}
                />
              </div>
            )}

            <div>
              <label htmlFor="vx-lot" className={LABEL}>
                Lô xuất kho <span className="text-rose-500">*</span>
              </label>
              {data.lots.length === 0 ? (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Kho đang chọn hết lô dùng được của {data.dose.product.name}. Nhập kho hoặc chọn kho khác.
                </p>
              ) : (
                <Combobox id="vx-lot" value={batchId} options={lotOptions} onChange={setBatchId} />
              )}
              {shown.lot && data.lots.length > 0 && <p className="mt-1 text-[13px] text-rose-600">{shown.lot}</p>}
              <p className="mt-1 text-[13px] text-slate-500">Chỉ có lô của đúng sản phẩm đã chỉ định ở chi nhánh đang làm việc.</p>
            </div>

            {lotChanged && (
              <div>
                <label htmlFor="vx-lot-reason" className={LABEL}>
                  Lý do đổi lô <span className="text-rose-500">*</span>
                </label>
                <input
                  id="vx-lot-reason"
                  className={INPUT}
                  value={lotReason}
                  maxLength={500}
                  onChange={(e) => setLotReason(e.target.value)}
                  placeholder={`Ví dụ: lô gợi ý bị vỡ ống, đổi sang lô khác`}
                />
                {shown.reason && <p className="mt-1 text-[13px] text-rose-600">{shown.reason}</p>}
              </div>
            )}

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label htmlFor="vx-time" className={LABEL}>
                  Giờ tiêm
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600 tabular-nums">{formatDobDisplay(today)}</span>
                  <TimeInput id="vx-time" value={time} onChange={setTime} className={INPUT} required />
                </div>
                {shown.time && <p className="mt-1 text-[13px] text-rose-600">{shown.time}</p>}
              </div>
              <div>
                <label htmlFor="vx-site" className={LABEL}>
                  Vị trí tiêm <span className="text-rose-500">*</span>
                </label>
                <Combobox id="vx-site" value={siteCode} options={SITE_OPTIONS} placeholder="Chọn vị trí" onChange={(v) => setSiteCode(v as VaccinationSite)} />
                {shown.site && siteCode !== 'OTHER' && <p className="mt-1 text-[13px] text-rose-600">{shown.site}</p>}
              </div>
              <div>
                <div className={LABEL}>Người tiêm</div>
                <div className={READONLY}>{session?.userName}</div>
              </div>
            </div>
            {siteCode === 'OTHER' && (
              <div>
                <label htmlFor="vx-site-note" className={LABEL}>
                  Ghi rõ vị trí tiêm <span className="text-rose-500">*</span>
                </label>
                <input id="vx-site-note" className={INPUT} value={siteNote} maxLength={200} onChange={(e) => setSiteNote(e.target.value)} />
                {shown.site && <p className="mt-1 text-[13px] text-rose-600">{shown.site}</p>}
              </div>
            )}

            <p className="rounded-md bg-slate-100 px-3 py-2.5 text-[13px] text-slate-600">
              Bấm <span className="font-semibold">Ký &amp; bắt đầu theo dõi</span>: bản ghi mũi tiêm khoá (sửa sau phải đính chính có lý do), Phiếu xuất kho trừ đúng lô.
            </p>
            <RecordFormNotice saveError={saveError} />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {data && (
            <Button type="button" variant="dangerGhost" onClick={() => setNotGivenOpen(true)}>
              Không tiêm được
            </Button>
          )}
          <Button type="submit" loading={mutation.isPending} disabled={!data || data.lots.length === 0}>
            Ký &amp; bắt đầu theo dõi
          </Button>
        </div>
      </form>
      {/* Hộp có <form> riêng nên nằm ngoài <form> ghi mũi tiêm. */}
      {profileOpen && data && <ImmunizationProfileDialog patientId={data.patient.id} subtitle={`${data.patient.fullName}, ${data.patient.patientCode}`} onClose={() => setProfileOpen(false)} />}
    </div>
  );
}
