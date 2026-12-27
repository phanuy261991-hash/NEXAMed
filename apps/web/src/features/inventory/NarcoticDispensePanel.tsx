import { useState, type FormEvent, type ReactNode } from 'react';
import { Pill, Warning } from '@phosphor-icons/react';
import type { DispenseCourse, GetPrescriptionDispenseStatusResponse, StockIssueDetail, StockIssueLineInput } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { INPUT_BOX } from '../encounter/dose-controls';
import { pickupText } from '../encounter/narcotic-prescription';
import { InfoField } from '../encounter/PrescriptionRequiredInfoDialog';
import { FAMILY_RELATION_LABELS } from '../patient/family-relation';
import { splitFixedQuantity, type BatchOption } from './dispense-batches';
import { useCreateStockIssueMutation } from './inventory.queries';
import { StockIssueDetailDialog } from './StockIssueDetailDialog';

const SELF = 'Người bệnh';
const asOption = (name: string) => ({ value: name, label: name });
const RELATION_OPTIONS = [SELF, 'Vợ/Chồng', 'Con', ...Object.values(FAMILY_RELATION_LABELS), 'Người đại diện'].map(asOption);
/** Khớp `identityDocumentNoSchema`. */
const ID_NO = /^[0-9A-Za-z]{6,20}$/;

const batchText = (b: BatchOption) => (b.expiryDate ? `${b.batchNo} · ${formatDobDisplay(b.expiryDate)}` : b.batchNo);

function courseState(course: DispenseCourse, current: DispenseCourse | undefined): { label: string; tone: StatusBadgeTone } {
  if (course.issue) return { label: 'Đã phát', tone: 'success' };
  if (course === current) return { label: 'Đang phát', tone: 'info' };
  return { label: course.pickupTiming === 'EARLY' ? 'Chưa tới ngày' : 'Chưa phát', tone: 'dark' };
}

/** Phát thuốc của đơn “N” (Thông tư 26/2025): lần lượt từng đợt, đúng số lượng đã chia, ghi người nhận. */
export function NarcoticDispensePanel({
  status,
  warehouseId,
  switchingWarehouse,
  toolbar,
  onDispensed,
  onReload,
  onClose,
}: {
  status: GetPrescriptionDispenseStatusResponse;
  warehouseId: string;
  /** Đang tải tồn của kho vừa chọn, `status` còn là của kho trước. */
  switchingWarehouse: boolean;
  /** Chọn phần đơn, chọn kho. */
  toolbar: ReactNode;
  onDispensed: (issue: StockIssueDetail, courseNo: number) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const unitNameByCode = useUnitNameByCode();
  const canDispense = useHasPermission('stock_issue', 'create');
  const createMutation = useCreateStockIssueMutation();
  const [viewingIssueId, setViewingIssueId] = useState<string | null>(null);
  const [chosenBatch, setChosenBatch] = useState<Record<string, string>>({});
  const [relation, setRelation] = useState(SELF);
  const [name, setName] = useState(status.patientFullName);
  const [idNo, setIdNo] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const courses = status.narcoticCourses;
  const current = courses.find((c) => c.issue === null);
  const document = status.documents.find((d) => d.kind === 'N');
  const amount = (quantity: number, unitCode: string | null) => `${quantity}${unitCode ? ` ${unitLabel(unitNameByCode, unitCode).toLocaleLowerCase('vi-VN')}` : ''}`;
  const severalDrugs = new Set(courses.flatMap((c) => c.lines.map((l) => l.drugName))).size > 1;
  const offSchedule = current !== undefined && current.pickupTiming !== 'ON_TIME';

  const plan = (current?.lines ?? []).map((line) => {
    const stock = status.lines.find((l) => l.prescriptionItemId === line.prescriptionItemId);
    if (stock?.isBatchManaged) return { ...line, stock, ...splitFixedQuantity(stock.suggestedBatches, line.quantity, chosenBatch[line.prescriptionItemId]) };
    return { ...line, stock, rows: [], missing: Math.max(0, line.quantity - (stock?.warehouseStockOnHand ?? 0)) };
  });
  const short = plan.filter((p) => p.missing > 0);

  const compactIdNo = idNo.replace(/\s/g, '');
  const errors = {
    name: name.trim() === '' ? 'Nhập họ và tên' : undefined,
    idNo: compactIdNo === '' ? 'Nhập số CCCD hoặc hộ chiếu' : ID_NO.test(compactIdNo) ? undefined : 'Số này gồm 6 đến 20 chữ, số',
    reason: offSchedule && reason.trim() === '' ? 'Nhập lý do' : undefined,
  };
  const show = (message: string | undefined) => (checked ? message : undefined);

  // Đổi giữa người bệnh và người khác là đổi người nhận, nên không giữ tên và số giấy tờ của người trước.
  function changeRelation(next: string) {
    if ((next === SELF) !== (relation === SELF)) {
      setName(next === SELF ? status.patientFullName : '');
      setIdNo('');
    }
    setRelation(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (!current || switchingWarehouse || createMutation.isPending || short.length > 0) return;
    // Màn hình thấp có thể che ô còn thiếu: đưa con trỏ tới đó để ô tự cuộn vào tầm nhìn.
    const invalidId = errors.name ? 'narcotic-recipient-name' : errors.idNo ? 'narcotic-recipient-id' : errors.reason ? 'narcotic-off-reason' : null;
    if (invalidId) {
      window.document.getElementById(invalidId)?.focus();
      return;
    }
    setError(null);
    const lines = plan.flatMap(({ prescriptionItemId, quantity, stock, rows }): StockIssueLineInput[] => {
      const base = { prescriptionItemId, drugId: stock!.drugId };
      return stock!.isBatchManaged ? rows.map((r) => ({ ...base, batchId: r.batch.batchId, quantity: r.quantity })) : [{ ...base, quantity }];
    });
    try {
      const issue = await createMutation.mutateAsync({
        prescriptionId: status.prescriptionId,
        warehouseId,
        lines,
        narcotic: { courseNo: current.no, recipientName: name.trim(), recipientIdNo: compactIdNo, recipientRelation: relation, ...(offSchedule ? { offScheduleReason: reason.trim() } : {}) },
      });
      onDispensed(issue, current.no);
    } catch (err) {
      setError(describeSaveError(err));
      // Quầy khác vừa phát hoặc tồn vừa đổi: lấy lại trạng thái đợt và tồn kho.
      if (err instanceof ApiError && (err.status === 409 || err.status === 422)) onReload();
    }
  }

  return (
    <>
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="px-5 pt-5">
        <ModalHeader
          icon={Pill}
          title="Phát thuốc"
          description={[document?.nationalCode, status.patientFullName, status.signedByName].filter(Boolean).join(' · ')}
          onClose={onClose}
          right={toolbar}
        />
      </div>

      <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        {error && <SaveErrorBanner message={error} />}

        <div className="overflow-x-auto">
          <table aria-label="Các đợt của đơn “N”" className="w-full min-w-[680px] text-sm">
            <thead className="bg-slate-100 text-left text-[13px] text-slate-700">
              <tr>
                <th className="px-3 py-2 font-semibold">Đợt</th>
                <th className="px-3 py-2 font-semibold">Dùng từ, đến hết</th>
                <th className="px-3 py-2 font-semibold">Được lĩnh</th>
                <th className="px-3 py-2 text-right font-semibold">Số lượng</th>
                <th className="px-3 py-2 font-semibold">Trạng thái</th>
                <th className="px-3 py-2">
                  <span className="sr-only">Phiếu</span>
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-900">
              {courses.map((course) => {
                const state = courseState(course, current);
                return (
                  <tr key={course.no} className="border-t border-slate-200">
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">Đợt {course.no}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {formatDobDisplay(course.from)} – {formatDobDisplay(course.to)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{pickupText(course, ' – ')}</td>
                    <td className="px-3 py-2 text-right">
                      {course.lines.map((l) => (
                        <div key={l.prescriptionItemId}>{severalDrugs ? `${l.drugName}: ${amount(l.quantity, l.unitCode)}` : amount(l.quantity, l.unitCode)}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {course.issue && (
                        <Button type="button" variant="secondary" className="px-2.5 py-0.5 text-xs" onClick={() => setViewingIssueId(course.issue!.id)}>
                          Xem phiếu
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {current && (
          <>
            <section aria-label={`Phát đợt ${current.no}`} className="mt-4 rounded-lg border border-slate-200 p-4">
              <h3 className="mb-2.5 text-[15px] font-semibold text-slate-900">Phát đợt {current.no}</h3>
              <div className="overflow-x-auto">
                <table aria-label={`Thuốc phát đợt ${current.no}`} className="w-full min-w-[600px] text-sm">
                  <thead className="bg-slate-100 text-left text-[13px] text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Thuốc</th>
                      <th className="w-64 px-3 py-2 font-semibold">Lô, hạn dùng</th>
                      <th className="px-3 py-2 text-right font-semibold">Tồn</th>
                      <th className="px-3 py-2 text-right font-semibold">Số lượng phát</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums text-slate-900">
                    {plan.map((p) => {
                      const options = (p.stock?.suggestedBatches ?? []).filter((b) => b.quantityOnHand > 0);
                      const rows = p.rows.length > 0 ? p.rows : [null];
                      return rows.map((row, index) => (
                        <tr key={`${p.prescriptionItemId}-${index}`} className={index === 0 ? 'border-t border-slate-200' : ''}>
                          <td className="px-3 py-2 font-semibold">{index === 0 ? p.drugName : ''}</td>
                          <td className="px-3 py-1.5">
                            {row === null ? (
                              p.stock?.isBatchManaged ? (p.stock.expiredStockOnHand > 0 ? 'Các lô còn lại đã hết hạn' : 'Hết hàng') : 'Không theo lô'
                            ) : index === 0 && options.length > 1 ? (
                              <Combobox
                                id={`narcotic-batch-${p.prescriptionItemId}`}
                                value={row.batch.batchId}
                                options={options.map((b) => ({ value: b.batchId, label: batchText(b) }))}
                                floating
                                onChange={(batchId) => setChosenBatch((prev) => ({ ...prev, [p.prescriptionItemId]: batchId }))}
                              />
                            ) : (
                              batchText(row.batch)
                            )}
                          </td>
                          <td className={`px-3 py-2 text-right ${p.missing > 0 ? 'font-semibold text-rose-700' : ''}`}>{amount(row?.batch.quantityOnHand ?? p.stock?.warehouseStockOnHand ?? 0, p.unitCode)}</td>
                          <td className="px-3 py-2 text-right">{amount(row?.quantity ?? p.quantity, p.unitCode)}</td>
                        </tr>
                      ));
                    })}
                  </tbody>
                </table>
              </div>
              {short.map((p) => (
                <p key={p.prescriptionItemId} role="alert" className="mt-2 text-[13px] font-semibold text-rose-700">
                  Kho này thiếu {amount(p.missing, p.unitCode)} {p.drugName}, chưa phát được đợt {current.no}.
                </p>
              ))}

              <div className="mt-3.5 grid grid-cols-1 items-start gap-3 sm:grid-cols-3">
                <InfoField id="narcotic-recipient-name" label="Người nhận thuốc" required error={show(errors.name)}>
                  <input id="narcotic-recipient-name" type="text" autoComplete="off" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className={INPUT_BOX} />
                </InfoField>
                <InfoField id="narcotic-recipient-id" label="Số CCCD hoặc hộ chiếu" required error={show(errors.idNo)}>
                  <input id="narcotic-recipient-id" type="text" autoComplete="off" maxLength={24} value={idNo} onChange={(e) => setIdNo(e.target.value)} className={INPUT_BOX} />
                </InfoField>
                <InfoField id="narcotic-recipient-relation" label="Quan hệ">
                  <Combobox
                    id="narcotic-recipient-relation"
                    value={relation}
                    options={RELATION_OPTIONS.some((o) => o.value === relation) ? RELATION_OPTIONS : [...RELATION_OPTIONS, asOption(relation)]}
                    allowCreate
                    onCreateOption={(value) => Promise.resolve(asOption(value))}
                    floating
                    onChange={changeRelation}
                  />
                </InfoField>
              </div>
            </section>

            {offSchedule && (
              <>
                <p role="status" className="mt-3.5 flex items-center gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2 text-[13px] font-semibold text-amber-900">
                  <Warning size={16} weight="fill" className="shrink-0 text-amber-600" aria-hidden="true" />
                  Hôm nay {formatDobDisplay(toVnDateAndTime().date)}, {current.pickupTiming === 'EARLY' ? 'sớm' : 'muộn'} hơn ngày được lĩnh của đợt {current.no}.
                </p>
                <div className="mt-3">
                  <InfoField id="narcotic-off-reason" label="Lý do phát ngoài ngày" required error={show(errors.reason)}>
                    <input id="narcotic-off-reason" type="text" autoComplete="off" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT_BOX} />
                  </InfoField>
                </div>
              </>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 px-5 py-4">
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
        {current && canDispense && (
          <Button type="submit" loading={createMutation.isPending} disabled={switchingWarehouse || short.length > 0}>
            Phát đợt {current.no}
          </Button>
        )}
      </div>

    </form>
    {viewingIssueId && <StockIssueDetailDialog issueId={viewingIssueId} onClose={() => setViewingIssueId(null)} />}
    </>
  );
}
