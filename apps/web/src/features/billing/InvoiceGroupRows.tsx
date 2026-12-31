import { Fragment, useState, type KeyboardEvent } from 'react';
import { Tag, Warning } from '@phosphor-icons/react';
import type { ApplyInvoiceDiscountRequest, DiscountType, Invoice } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { TABLE_BODY_ROW_HOVER_CLASS, bodyCellClass } from '../../shared/ui/table-style';
import { formatVnd } from '../../shared/format/currency';
import { splitDateTimeVn } from '../../shared/format/time';
import { groupInvoiceLines, invoiceKindLabel } from './invoice-payment';
import { INVOICE_STATUS_META } from './invoice-status';
import { useApplyInvoiceDiscountMutation } from './invoice.queries';

const UNIT_OPTIONS = [
  { value: 'PERCENT', label: '%' },
  { value: 'AMOUNT', label: 'đ' },
] as const;
const MODE_OPTIONS = [
  { value: 'TOTAL', label: 'Toàn phiếu' },
  { value: 'PER_LINE', label: 'Từng dịch vụ' },
] as const;

const INPUT_CLASS = 'h-9 rounded-md border border-slate-300 px-2.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50';

interface DiscountDraft {
  mode: 'TOTAL' | 'PER_LINE';
  type: DiscountType;
  value: number | undefined;
  lines: Record<string, { type: DiscountType; value: number | undefined }>;
  /** Luôn để trống khi mở: mỗi lần sửa chiết khấu phải tự gõ lý do mới, không giữ lý do cũ. */
  reason: string;
}

function draftOf(invoice: Invoice): DiscountDraft {
  return {
    mode: invoice.discountMode === 'PER_LINE' ? 'PER_LINE' : 'TOTAL',
    type: invoice.discountType ?? 'PERCENT',
    value: invoice.discountValue ?? undefined,
    lines: Object.fromEntries(invoice.lines.map((l) => [l.id, { type: l.discountType ?? 'PERCENT', value: l.discountValue ?? undefined }])),
    reason: '',
  };
}

function overPercent(d: { type: DiscountType; value: number | undefined }): boolean {
  return d.type === 'PERCENT' && (d.value ?? 0) > 100;
}

/** Yêu cầu gửi máy chủ, hoặc câu báo thiếu. Để trống mọi mức giảm = bỏ chiết khấu. */
function buildDiscountRequest(invoice: Invoice, draft: DiscountDraft): ApplyInvoiceDiscountRequest | string {
  const reason = draft.reason.trim();
  const base = { invoiceId: invoice.id, reason, version: invoice.version };
  const lines = invoice.lines.map((l) => {
    const d = draft.lines[l.id];
    return d?.value ? { lineId: l.id, discountType: d.type, discountValue: d.value } : { lineId: l.id, discountType: null, discountValue: null };
  });
  const hasValue = draft.mode === 'TOTAL' ? !!draft.value : lines.some((l) => l.discountType !== null);
  if (!hasValue && invoice.discountMode === 'NONE') return 'Nhập mức chiết khấu.';
  if (hasValue && (draft.mode === 'TOTAL' ? overPercent(draft) : Object.values(draft.lines).some(overPercent))) return 'Chiết khấu không quá 100%.';
  if (!reason) return 'Nhập lý do chiết khấu.';
  if (!hasValue) return { mode: 'NONE', ...base };
  return draft.mode === 'TOTAL' ? { mode: 'TOTAL', ...base, discountType: draft.type, discountValue: draft.value! } : { mode: 'PER_LINE', ...base, lines };
}

/**
 * Một phiếu trong bảng của màn thanh toán (docs/DECISIONS.md #346): hàng nhóm (ô tích, tên loại, số phiếu, trạng thái, chiết khấu, tiền sau giảm) và các dòng dịch vụ.
 * Chiết khấu sửa ngay trong phiếu; "Từng dịch vụ" nhập dưới Thành tiền của từng dòng. Số tiền giảm do máy chủ tính sau khi bấm "Áp dụng".
 */
export function InvoiceGroupRows({
  invoice,
  tickable,
  active,
  canDiscount,
  originalInvoiceNo,
  onToggle,
  onOpen,
}: {
  invoice: Invoice;
  /** Có ô tích: chỉ khi lượt khám có từ 2 phiếu chờ thu. */
  tickable: boolean;
  /** Phiếu đang được chọn thu/đang xem — phiếu khác hiện mờ. */
  active: boolean;
  canDiscount: boolean;
  /** Phiếu gốc của phiếu "thu thêm đổi sản phẩm" trong gói tiêm. */
  originalInvoiceNo: string | null;
  onToggle: () => void;
  /** Bấm số phiếu để xem phiếu đó ở khung bên phải; bỏ trống khi đang xem chính nó. */
  onOpen?: () => void;
}) {
  const [draft, setDraft] = useState<DiscountDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mutation = useApplyInvoiceDiscountMutation(invoice.encounterId ?? '');

  const kind = invoiceKindLabel(invoice);
  const status = INVOICE_STATUS_META[invoice.status];
  const groups = groupInvoiceLines(invoice.lines);
  const dim = active ? '' : 'opacity-60';
  const editing = canDiscount ? draft : null;

  function patchDraft(patch: Partial<DiscountDraft>) {
    setError(null);
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }
  function patchLine(lineId: string, patch: Partial<DiscountDraft['lines'][string]>) {
    setError(null);
    setDraft((prev) => (prev ? { ...prev, lines: { ...prev.lines, [lineId]: { ...(prev.lines[lineId] ?? { type: 'PERCENT', value: undefined }), ...patch } } } : prev));
  }
  function toggleEditor() {
    setError(null);
    setDraft(draft ? null : draftOf(invoice));
  }

  async function apply() {
    if (!draft || mutation.isPending) return;
    const request = buildDiscountRequest(invoice, draft);
    if (typeof request === 'string') return setError(request);
    setError(null);
    try {
      await mutation.mutateAsync(request);
      setDraft(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa lưu được chiết khấu, vui lòng thử lại.');
    }
  }
  function applyOnEnter(e: KeyboardEvent) {
    if (e.key !== 'Enter' || (e.target as HTMLElement).tagName !== 'INPUT') return;
    e.preventDefault();
    void apply();
  }

  const title = <span className="text-sm font-semibold text-slate-900">{kind}</span>;
  return (
    <tbody aria-label={`${kind} ${invoice.invoiceNo}`}>
      <tr className="border-b border-slate-200 bg-slate-50">
        <td colSpan={4} className="px-4 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {tickable ? (
              <label className="inline-flex min-h-8 cursor-pointer items-center gap-2.5">
                <SelectionCheckbox checked={active} onChange={onToggle} ariaLabel={`Chọn thu ${kind} ${invoice.invoiceNo}`} />
                {title}
              </label>
            ) : (
              <span className="inline-flex min-h-8 items-center">{title}</span>
            )}
            {onOpen ? (
              <button type="button" onClick={onOpen} className="text-[13px] font-medium text-blue-600 hover:underline">
                {invoice.invoiceNo}
              </button>
            ) : (
              <span className="text-[13px] text-slate-600">{invoice.invoiceNo}</span>
            )}
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            {invoice.needsRefund && (
              <StatusBadge tone="danger">
                <Warning size={12} weight="fill" aria-hidden="true" /> Cần hoàn tiền
              </StatusBadge>
            )}
            {invoice.status === 'PAID' && invoice.refundedAmount > 0 && <span className="text-[13px] text-violet-700">Đã hoàn {formatVnd(invoice.refundedAmount)}</span>}
            {invoice.packTopUp && (
              <span className="text-[13px] text-slate-600">
                {invoice.maternityPack ? 'Đổi gói' : 'Đổi sản phẩm'} ngày {splitDateTimeVn(invoice.createdAt).date}
                {originalInvoiceNo ? ` · phiếu gốc ${originalInvoiceNo}` : ''}
              </span>
            )}
            <span className="ml-auto flex items-center gap-3">
              {canDiscount ? (
                <button type="button" onClick={toggleEditor} aria-expanded={editing !== null} className="inline-flex min-h-8 items-center gap-1.5 text-[13px] font-medium text-blue-600 hover:underline">
                  <Tag size={15} aria-hidden="true" />
                  {invoice.discountAmount > 0 ? `Đã giảm ${formatVnd(invoice.discountAmount)}` : 'Chiết khấu'}
                </button>
              ) : (
                invoice.discountAmount > 0 && <span className="text-[13px] text-emerald-700">Đã giảm {formatVnd(invoice.discountAmount)}</span>
              )}
              <span className="min-w-24 text-right text-sm font-semibold tabular-nums text-slate-900">{formatVnd(invoice.dueAmount)}</span>
            </span>
          </div>

          {editing && (
            <div className="flex flex-wrap items-center gap-2.5 pb-1.5 pt-2.5" onKeyDown={applyOnEnter}>
              <TwoOptionToggle options={MODE_OPTIONS} value={editing.mode} disabled={mutation.isPending} onChange={(mode) => mode && patchDraft({ mode })} />
              {editing.mode === 'TOTAL' && (
                <>
                  <MoneyInput id={`discount-${invoice.id}`} ariaLabel="Mức chiết khấu" value={editing.value} onChange={(value) => patchDraft({ value })} disabled={mutation.isPending} className={`${INPUT_CLASS} w-24 text-right`} />
                  <TwoOptionToggle options={UNIT_OPTIONS} value={editing.type} disabled={mutation.isPending} onChange={(type) => type && patchDraft({ type })} />
                </>
              )}
              <input
                type="text"
                aria-label="Lý do chiết khấu"
                placeholder="Lý do chiết khấu *"
                value={editing.reason}
                onChange={(e) => patchDraft({ reason: e.target.value })}
                disabled={mutation.isPending}
                className={`${INPUT_CLASS} min-w-44 flex-1`}
              />
              <Button type="button" onClick={() => void apply()} loading={mutation.isPending}>
                Áp dụng
              </Button>
              {error && (
                <p role="alert" className="w-full text-[13px] text-rose-700">
                  {error}
                </p>
              )}
            </div>
          )}
        </td>
      </tr>

      {groups.map((group) => (
        <Fragment key={group.key}>
          {groups.length > 1 && (
            <tr className={`border-b border-slate-200 ${dim}`}>
              <td colSpan={3} className="px-4 py-1.5 text-[13px] text-slate-600">
                {group.label}
              </td>
              <td className="whitespace-nowrap px-4 py-1.5 text-right text-[13px] tabular-nums text-slate-600">{formatVnd(group.subtotal)}</td>
            </tr>
          )}
          {group.lines.map((line) => {
            const lineDraft = editing?.lines[line.id];
            return (
              <tr key={line.id} className={`border-b border-slate-200 ${TABLE_BODY_ROW_HOVER_CLASS} ${dim}`}>
                <td className={bodyCellClass('left')}>
                  <div className="font-semibold text-slate-900">{line.examTypeName}</div>
                  {/* Mũi tiêm lẻ điều dưỡng ghi "Không tiêm được" (#341 lát 4d): chờ hoàn, hoặc đã hoàn hết phần tiền của dòng. */}
                  {line.lineSource === 'VACCINATION' && line.vaccinationItemStatus === 'NOT_GIVEN' && (
                    <div className="mt-1">
                      {line.netAmount <= 0 ? (
                        <StatusBadge tone="dark">Không tiêm</StatusBadge>
                      ) : line.refundedAmount >= line.netAmount ? (
                        <StatusBadge tone="accent">Không tiêm · đã hoàn</StatusBadge>
                      ) : (
                        <StatusBadge tone="warning">Không tiêm · chờ hoàn tiền</StatusBadge>
                      )}
                    </div>
                  )}
                  {invoice.coveredLines.length > 0 && (
                    <div className="mt-1">
                      <StatusBadge tone="neutral">Ngoài gói</StatusBadge>
                    </div>
                  )}
                  <div className="text-[13px] text-slate-600">
                    {invoice.maternityPack
                      ? invoice.maternityPack.summary
                      : line.vaccinePackChange
                      ? `Giá lúc bán ${formatVnd(line.vaccinePackChange.fromUnitPrice)} · giá hiện tại ${formatVnd(line.vaccinePackChange.toUnitPrice)}`
                      : line.examTypeCode}
                  </div>
                </td>
                <td className={bodyCellClass('right', 'text-slate-900')}>{line.quantity}</td>
                <td className={bodyCellClass('right', 'whitespace-nowrap text-slate-900')}>{formatVnd(line.unitPrice)}</td>
                <td className={bodyCellClass('right', 'whitespace-nowrap font-semibold text-slate-900')}>
                  {formatVnd(line.lineTotal)}
                  {!editing && line.discountAmount > 0 && <div className="text-[13px] font-normal text-emerald-700">-{formatVnd(line.discountAmount)}</div>}
                  {editing?.mode === 'PER_LINE' && lineDraft && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5" onKeyDown={applyOnEnter}>
                      <MoneyInput
                        id={`discount-${line.id}`}
                        ariaLabel={`Chiết khấu ${line.examTypeName}`}
                        placeholder="Giảm"
                        value={lineDraft.value}
                        onChange={(value) => patchLine(line.id, { value })}
                        disabled={mutation.isPending}
                        className={`${INPUT_CLASS} w-20 text-right`}
                      />
                      <TwoOptionToggle options={UNIT_OPTIONS} value={lineDraft.type} disabled={mutation.isPending} onChange={(type) => type && patchLine(line.id, { type })} />
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </Fragment>
      ))}
      {invoice.coveredLines.map((line) => (
        <tr key={line.sourceId} className={`border-b border-slate-200 ${TABLE_BODY_ROW_HOVER_CLASS} ${dim}`}>
          <td className={bodyCellClass('left')}>
            <div className="font-semibold text-slate-900">{line.name}</div>
            <div className="mt-1">
              <StatusBadge tone="success">Trong gói</StatusBadge>
            </div>
            <div className="text-[13px] text-slate-600">Gói {line.packNo}, không thu</div>
          </td>
          <td className={bodyCellClass('right', 'text-slate-900')}>{line.quantity}</td>
          <td className={bodyCellClass('right', 'whitespace-nowrap text-slate-900')}>{line.listAmount !== null && formatVnd(Math.round(line.listAmount / line.quantity))}</td>
          <td className={bodyCellClass('right', 'whitespace-nowrap font-semibold text-slate-900')}>{formatVnd(0)}</td>
        </tr>
      ))}
    </tbody>
  );
}
