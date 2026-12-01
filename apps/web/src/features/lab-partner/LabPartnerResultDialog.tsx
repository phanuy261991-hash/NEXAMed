import { useEffect, useState, type KeyboardEvent } from 'react';
import { ArrowSquareOut, ArrowsIn, ArrowsOut, CheckCircle, WarningCircle } from '@phosphor-icons/react';
import type { LabPartnerDoneRow, ParaclinicalResultValueView } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatClockTime, formatDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatWaitDuration, previewFlag } from '../paraclinical-result/paraclinical-result-labels';
import { buildIndicatorChanges, collectIndicatorErrors, initialIndicatorDrafts } from './lab-partner-indicators-model';
import { useApproveLabPartnerResultMutation, useLabPartnerIndicatorsQuery, useReturnLabPartnerResultMutation, useSaveLabPartnerIndicatorsMutation } from './lab-partner.queries';

/** Cột bảng chỉ số: Chỉ số | Kết quả | Đơn vị | Tham chiếu | Đánh giá (tiêu đề và dòng dữ liệu dùng CÙNG khuôn cột). */
const INDICATOR_GRID = 'minmax(120px,1.2fr) 112px 70px 104px 104px';

/**
 * Xem, NHẬP SỐ CHỈ SỐ và DUYỆT kết quả đối tác (mockup màn 5 của #291; mockup "Nhập chỉ số từ PDF đối tác" màn 2–4, docs/DECISIONS.md #316): bên trái là tệp PDF, bên phải thông tin, bảng chỉ số
 * và nhận xét/kết luận. Người nhận kết quả (`canEnterIndicators`) gõ số từ PDF vào bảng chỉ số — TUỲ CHỌN, cờ ↑ ↓ tự tính theo khoảng tham chiếu của danh mục phòng khám — rồi "Lưu chỉ số". Bác sĩ (có quyền
 * duyệt) đối chiếu, sửa số nếu lệch PDF rồi bấm "Duyệt kết quả" (hoặc "Duyệt & xem kết quả kế tiếp"): duyệt là KÝ cả PDF lẫn số. "Trả lại kỹ thuật viên" (sai tệp/thiếu trang) cần lý do, chỉ khi chưa duyệt.
 * Đã duyệt thì chỉ xem. Dịch vụ chưa khai chỉ số vẫn duyệt bằng PDF như trước.
 */
export function LabPartnerResultDialog({
  row,
  hasNext,
  canApprove,
  canReturn,
  canEnterIndicators,
  onClose,
  onApproved,
  onReturned,
  onIndicatorsSaved,
}: {
  row: LabPartnerDoneRow;
  hasNext: boolean;
  canApprove: boolean;
  canReturn: boolean;
  /** Người dùng được gõ số chỉ số (quyền nhận kết quả đối tác). */
  canEnterIndicators: boolean;
  onClose: () => void;
  /** `openNext` = người dùng bấm "Duyệt & xem kết quả kế tiếp". */
  onApproved: (openNext: boolean) => void;
  onReturned: () => void;
  /** Đã lưu số chỉ số xong (nơi gọi thường đóng hộp thoại + báo đã lưu). */
  onIndicatorsSaved: () => void;
}) {
  const approve = useApproveLabPartnerResultMutation();
  const giveBack = useReturnLabPartnerResultMutation();
  const saveIndicators = useSaveLabPartnerIndicatorsMutation();
  const sheetQuery = useLabPartnerIndicatorsQuery(row.itemId);
  const pending = row.approval === 'PENDING';
  const [conclusion, setConclusion] = useState(row.conclusionText ?? '');
  const [error, setError] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  // "Phóng to PDF": PDF chiếm cả chiều ngang hộp, thông tin + nhận xét xuống dưới (đọc kết quả nhiều trang/chữ nhỏ).
  const [zoomed, setZoomed] = useState(false);
  // Số đang gõ (chữ nguyên văn) của dòng đang mở; nạp lần đầu khi bảng chỉ số về, KHÔNG nạp lại khi làm mới nền để không mất số đang gõ.
  const [drafts, setDrafts] = useState<{ itemId: string; values: Record<string, string> } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const sheet = sheetQuery.data;
  const indicators: ParaclinicalResultValueView[] = sheet?.indicators ?? [];
  const values = drafts?.itemId === row.itemId ? drafts.values : null;
  const canEditIndicators = pending && sheet?.editable === true && (canEnterIndicators || canApprove);
  const changes = values ? buildIndicatorChanges(indicators, values) : [];
  const dirty = canEditIndicators && changes.length > 0;
  const busy = approve.isPending || saveIndicators.isPending;
  // Người nhận kết quả (không có quyền duyệt) LƯU số; bác sĩ có quyền duyệt thì số được ghi cùng lúc "Duyệt kết quả" (mockup màn 3 không có nút Lưu chỉ số).
  const saveMode = canEnterIndicators && !canApprove;

  useEffect(() => {
    setConclusion(row.conclusionText ?? '');
    setError(null);
    setFieldErrors({});
  }, [row.itemId, row.conclusionText]);

  useEffect(() => {
    if (sheet && drafts?.itemId !== row.itemId) setDrafts({ itemId: row.itemId, values: initialIndicatorDrafts(sheet.indicators) });
  }, [sheet, drafts?.itemId, row.itemId]);

  function requestClose() {
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape' && !returning && !confirmClose) requestClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function setValue(indicatorId: string, next: string) {
    setDrafts((d) => (d ? { ...d, values: { ...d.values, [indicatorId]: next } } : d));
    setFieldErrors((e) => {
      if (!e[indicatorId]) return e;
      const rest = { ...e };
      delete rest[indicatorId];
      return rest;
    });
  }

  /** Kiểm số gõ trước khi gửi: dòng sai báo ngay dưới ô, các dòng khác giữ nguyên (không gửi gì). */
  function validate(): boolean {
    if (!values) return true;
    const errors = collectIndicatorErrors(indicators, values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      document.getElementById(`lrd-v-${Object.keys(errors)[0]}`)?.focus();
      return false;
    }
    return true;
  }

  async function handleSave() {
    if (busy) return;
    setError(null);
    if (!validate()) return;
    if (changes.length === 0) return onIndicatorsSaved();
    try {
      await saveIndicators.mutateAsync({ itemId: row.itemId, body: { values: changes } });
      onIndicatorsSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không lưu được chỉ số. Số bạn nhập vẫn còn, thử lại sau.');
    }
  }

  async function handleApprove(openNext: boolean) {
    if (busy) return;
    setError(null);
    if (!validate()) return;
    try {
      await approve.mutateAsync({ itemId: row.itemId, body: { conclusionText: conclusion.trim(), ...(canEditIndicators && changes.length > 0 ? { values: changes } : {}) } });
      onApproved(openNext);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không duyệt được kết quả. Nhận xét và số bạn nhập vẫn còn, thử lại sau.');
    }
  }

  /** Enter trong ô kết quả → ô kế tiếp; ô cuối: người nhận kết quả thì LƯU, bác sĩ thì chuyển sang nút "Duyệt kết quả" (không tự ký). */
  function onFieldKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const fields = Array.from(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[data-result-field]:not(:disabled)') ?? []);
    const next = fields[fields.indexOf(e.currentTarget) + 1];
    if (next) {
      next.focus();
      next.select();
    } else if (saveMode) {
      void handleSave();
    } else {
      document.getElementById('lrd-approve')?.focus();
    }
  }

  const infoRow = (label: string, value: string) => (
    <div className="grid grid-cols-[130px_1fr] gap-2 border-b border-slate-100 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
    </div>
  );

  const hasIndicators = indicators.length > 0;
  // Dịch vụ có chỉ số: bảng cần chỗ rộng hơn (mockup: PDF 1,15 : bảng 1,35); không có chỉ số thì giữ bố cục cũ (PDF 2 : thông tin 1).
  // Đang tải/tải lỗi giữ bố cục rộng của bảng để hộp thoại không giật khi bảng chỉ số về.
  const splitClass = zoomed ? '' : hasIndicators || sheetQuery.isPending || sheetQuery.isError ? 'lg:grid-cols-[1.15fr_1.35fr]' : 'lg:grid-cols-[2fr_1fr]';
  const showIndicatorSection = sheetQuery.isPending || sheetQuery.isError || hasIndicators || (canEditIndicators && sheet !== undefined);

  const flagCell = (ind: ParaclinicalResultValueView, raw: string) => {
    const flag = previewFlag(ind.valueType, raw, ind.reference);
    if (flag === 'HIGH') return <StatusBadge tone="danger">▲ Cao</StatusBadge>;
    if (flag === 'LOW') return <StatusBadge tone="info">▼ Thấp</StatusBadge>;
    if (flag === 'ABNORMAL') return <StatusBadge tone="danger">Bất thường</StatusBadge>;
    if (flag === 'NORMAL') return <span className="text-[13px] font-semibold text-emerald-700">Bình thường</span>;
    return <span className="text-slate-400">—</span>;
  };

  const indicatorSection = showIndicatorSection && (
    <section aria-label="Chỉ số" className="mt-3">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 className="flex-none text-sm font-semibold text-slate-900">Chỉ số</h3>
        <span className="min-w-0 truncate text-right text-xs text-slate-500">{sheet?.enteredByName ? `Nhập từ PDF bởi ${sheet.enteredByName}${sheet.enteredAt ? ` · ${formatClockTime(sheet.enteredAt)}` : ''}` : hasIndicators ? 'Khoảng tham chiếu theo giới tính và tuổi' : ''}</span>
      </div>
      {sheetQuery.isPending ? (
        <div className="space-y-2" aria-busy="true" aria-label="Đang tải bảng chỉ số">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : sheetQuery.isError ? (
        <ErrorBanner message="Không tải được bảng chỉ số. Vẫn xem và duyệt được bằng PDF." onRetry={() => void sheetQuery.refetch()} />
      ) : !hasIndicators ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
          Dịch vụ này chưa có chỉ số nào.
          <br />
          Khai ở Danh mục Cận lâm sàng để nhập số và vẽ biểu đồ.
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border border-slate-200">
          <div role="row" className="grid items-center gap-x-1.5 border-b-2 border-blue-600 bg-slate-100 px-2 text-xs font-semibold uppercase tracking-wide text-slate-800" style={{ gridTemplateColumns: INDICATOR_GRID, minHeight: 36 }}>
            <div role="columnheader">Chỉ số</div>
            {['Kết quả', 'Đơn vị', 'Tham chiếu', 'Đánh giá'].map((h) => (
              <div key={h} role="columnheader" className="text-center">
                {h}
              </div>
            ))}
          </div>
          {indicators.map((ind) => {
            const raw = values?.[ind.indicatorId] ?? ind.valueText ?? '';
            const message = fieldErrors[ind.indicatorId];
            return (
              <div key={ind.indicatorId} role="row" className="grid items-center gap-x-1.5 border-b border-slate-100 px-2 text-sm last:border-b-0" style={{ gridTemplateColumns: INDICATOR_GRID, minHeight: 52 }}>
                <div className="min-w-0 py-1 font-semibold text-slate-900">{ind.name}</div>
                <div className="py-1">
                  {ind.valueType === 'CHOICE' ? (
                    <Combobox
                      id={`lrd-v-${ind.indicatorId}`}
                      value={raw}
                      onChange={(v) => setValue(ind.indicatorId, v)}
                      options={[{ value: '', label: '—' }, ...ind.choiceOptions.map((o) => ({ value: o, label: o }))]}
                      disabled={!canEditIndicators}
                      dense
                      floating
                    />
                  ) : (
                    <>
                      <input
                        id={`lrd-v-${ind.indicatorId}`}
                        data-result-field=""
                        aria-label={`Kết quả ${ind.name}`}
                        aria-invalid={message ? true : undefined}
                        value={raw}
                        readOnly={!canEditIndicators}
                        inputMode={ind.valueType === 'NUMBER' ? 'decimal' : 'text'}
                        onChange={(e) => setValue(ind.indicatorId, e.target.value)}
                        onKeyDown={onFieldKeyDown}
                        className={`w-full rounded-md border px-2 py-1.5 text-right text-[15px] font-normal text-slate-900 read-only:bg-slate-50 focus:outline-none focus:ring-2 ${message ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20'}`}
                      />
                      {message && <p className="mt-0.5 text-right text-xs text-rose-600">{message}</p>}
                    </>
                  )}
                </div>
                <div className="text-center font-medium text-slate-600">{ind.unit ?? ''}</div>
                <div className="whitespace-pre-line text-center text-[13px] font-medium text-slate-600">{ind.referenceText || '—'}</div>
                <div className="text-center">{flagCell(ind, raw)}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Kết quả của đối tác">
      <div className="my-4 w-full max-w-7xl rounded-lg bg-white p-5 shadow-xl">
        <ModalHeader
          icon={CheckCircle}
          title={pending && canApprove ? `Duyệt kết quả · ${row.patientName}` : `Kết quả · ${row.patientName}`}
          subtitle={row.approval === 'APPROVED' ? 'Đã duyệt' : 'Chờ duyệt'}
          onClose={requestClose}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (saveMode && canEditIndicators) void handleSave();
          }}
          className={`grid grid-cols-1 gap-4 ${splitClass}`}
        >
          <div className="min-w-0">
            {/* `#view=FitH` cho trình đọc PDF của trình duyệt vừa bề ngang khung; bỏ ngăn thumbnail để chữ lớn hơn. */}
            <iframe title="Tệp PDF kết quả của đối tác" src={`${row.fileUrl}#view=FitH&navpanes=0`} className={`${zoomed ? 'h-[72vh]' : 'h-[68vh]'} w-full rounded-md border border-slate-300 bg-slate-100`} />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <a href={row.fileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">
                <ArrowSquareOut size={15} aria-hidden="true" />
                Mở tệp {row.fileName} ở thẻ mới
              </a>
              <button type="button" onClick={() => setZoomed((v) => !v)} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline" aria-pressed={zoomed}>
                {zoomed ? <ArrowsIn size={15} aria-hidden="true" /> : <ArrowsOut size={15} aria-hidden="true" />}
                {zoomed ? 'Thu nhỏ PDF' : 'Phóng to PDF'}
              </button>
            </div>
          </div>
          <div className="min-w-0">
            {infoRow('Bệnh nhân', `${row.patientName} · ${row.patientCode}`)}
            {infoRow('Dịch vụ', row.serviceName)}
            {infoRow('Đối tác', row.supplierName)}
            {infoRow('Gửi lúc', formatDateTimeVn(row.sentAt))}
            {infoRow('Nhận kết quả lúc', `${formatDateTimeVn(row.receivedAt)} (${formatWaitDuration(row.sentAt, new Date(row.receivedAt).getTime())})${row.late ? ' · quá hạn' : ''}`)}
            {row.approval === 'APPROVED' && infoRow('Duyệt bởi', `${row.approvedByName ?? '—'}${row.approvedAt ? ` · ${formatDateTimeVn(row.approvedAt)}` : ''}`)}
            {indicatorSection}
            <div className="mt-3">
              <label htmlFor="lrd-conclusion" className="mb-1 block text-sm font-semibold text-slate-800">
                Nhận xét / Kết luận
              </label>
              <textarea
                id="lrd-conclusion"
                value={conclusion}
                onChange={(e) => setConclusion(e.target.value)}
                readOnly={!(pending && canApprove)}
                maxLength={2000}
                rows={4}
                placeholder={pending && canApprove ? 'Ví dụ: Không có bất thường' : ''}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 read-only:bg-slate-50 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
        </form>

        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} onRetry={saveIndicators.isError ? () => void handleSave() : undefined} />
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
          {pending && canReturn ? (
            <Button type="button" variant="secondary" onClick={() => setReturning(true)}>
              Trả lại kỹ thuật viên…
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="secondary" onClick={requestClose}>
              Đóng
            </Button>
            {saveMode && canEditIndicators && hasIndicators && (
              <Button type="button" variant="primary" loading={saveIndicators.isPending} disabled={approve.isPending} onClick={() => void handleSave()}>
                Lưu chỉ số
              </Button>
            )}
            {pending && canApprove && (
              <>
                {hasNext && (
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => void handleApprove(true)}>
                    Duyệt & xem kết quả kế tiếp
                  </Button>
                )}
                <Button id="lrd-approve" type="button" loading={approve.isPending} disabled={saveIndicators.isPending} onClick={() => void handleApprove(false)}>
                  Duyệt kết quả
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {confirmClose && (
        <ConfirmDialog
          icon={WarningCircle}
          title="Chỉ số chưa lưu"
          note="Số bạn vừa gõ sẽ mất nếu đóng bây giờ."
          onClose={() => setConfirmClose(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirmClose(false)}>
                Quay lại nhập
              </Button>
              <Button type="button" variant="danger" onClick={onClose}>
                Đóng, bỏ số
              </Button>
            </>
          }
        />
      )}

      {returning && (
        <ReasonConfirmDialog
          title="Trả lại kỹ thuật viên"
          rows={[
            { label: 'Bệnh nhân', value: row.patientName },
            { label: 'Dịch vụ', value: row.serviceName },
          ]}
          note="Kết quả đã nhận bị bỏ, mẫu về “Đã gửi chờ kết quả” và khoản nợ đối tác được đảo lại."
          confirmLabel="Trả lại"
          confirmVariant="danger"
          onConfirm={(reason) => giveBack.mutateAsync({ itemId: row.itemId, body: { reason } })}
          onDone={() => {
            setReturning(false);
            onReturned();
          }}
          onClose={() => setReturning(false)}
        />
      )}
    </div>
  );
}
