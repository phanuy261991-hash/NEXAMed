import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUUpLeft, Warning } from '@phosphor-icons/react';
import type { ControlledDrugReturnDetail, ControlledDrugReturnReason, ReturnablePrescriptionDetail } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime, vnDateAndTimeToIso } from '../../shared/format/time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TABLE_BODY_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS } from '../../shared/ui/table-style';
import { TimeInput } from '../../shared/ui/TimeInput';
import { INPUT_BOX } from '../encounter/dose-controls';
import { InfoField } from '../encounter/PrescriptionRequiredInfoDialog';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { formatAddressLine } from '../patient/patient-form.utils';
import { usePatientQuery } from '../patient/patient.queries';
import { RETURN_REASON_OPTIONS, returnLineErrors, returnQuantityText, type ReturnLineInput } from './controlled-drug-return-meta';
import { useCreateControlledDrugReturnMutation, useReturnablePrescriptionQuery, useReturnablePrescriptionsQuery } from './controlled-drug-return.queries';

type ReturnerType = ControlledDrugReturnDetail['returnerType'];
interface ReturnerFields {
  name: string;
  idNo: string;
  address: string;
}

const RETURNERS: { type: ReturnerType; label: string }[] = [
  { type: 'PATIENT', label: 'Người bệnh' },
  { type: 'REPRESENTATIVE', label: 'Người đại diện' },
];
/** Khớp `identityDocumentNoSchema`. */
const ID_NO = /^[0-9A-Za-z]{6,20}$/;
const EMPTY_LINE: ReturnLineInput = { quantity: '', conditionNote: '' };

interface DialogProps {
  onSaved: (detail: ControlledDrugReturnDetail) => void;
  onClose: () => void;
}

/** Nhận lại thuốc gây nghiện, hướng thần, tiền chất và lập biên bản (Phụ lục VI, Thông tư 26/2025). */
export function ControlledDrugReturnDialog({ onSaved, onClose }: DialogProps) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState({ value: '', label: '' });
  const [reason, setReason] = useState<ControlledDrugReturnReason>('UNUSED');
  const optionsQuery = useReturnablePrescriptionsQuery(useDebouncedValue(search.trim(), 300));
  const options = (optionsQuery.data?.items ?? []).map((p) => ({ value: p.prescriptionId, label: [p.prescriptionCode, p.patientName].filter(Boolean).join(' · ') }));

  const detailQuery = useReturnablePrescriptionQuery(selected.value);
  const patientQuery = usePatientQuery(detailQuery.data?.patientId ?? '');
  const provincesQuery = useProvincesQuery();
  const wardsQuery = useAllWardsQuery();
  const clinicQuery = useClinicPrintHeaderQuery();
  const patient = patientQuery.data;
  // Hồ sơ, danh mục địa chỉ và địa chỉ phòng khám chỉ để điền sẵn: tải lỗi thì vẫn nhập tay được.
  const loading = detailQuery.isLoading || patientQuery.isLoading || provincesQuery.isLoading || wardsQuery.isLoading || clinicQuery.isLoading;
  const prefill = useMemo((): Record<ReturnerType, ReturnerFields> => {
    const names = (rows: { code: string; name: string }[] | undefined) => Object.fromEntries((rows ?? []).map((r) => [r.code, r.name]));
    return {
      PATIENT: { name: detailQuery.data?.patientName ?? '', idNo: patient?.nationalId ?? '', address: patient ? formatAddressLine(patient.address, names(provincesQuery.data?.items), names(wardsQuery.data?.items)) : '' },
      REPRESENTATIVE: { name: patient?.relativeFullName ?? '', idNo: '', address: patient?.relativeAddress ?? '' },
    };
  }, [detailQuery.data, patient, provincesQuery.data, wardsQuery.data]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Nhận lại thuốc">
      <div className="scroll-hover max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={ArrowUUpLeft} title="Nhận lại thuốc gây nghiện, hướng thần, tiền chất" description="Chỉ nhận thuốc do phòng khám đã cấp" onClose={onClose} />
        <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <InfoField id="return-prescription" label="Đơn thuốc đã cấp" required>
              <SearchableCombobox
                id="return-prescription"
                value={selected.value}
                selectedLabel={selected.label}
                options={options}
                onChange={(value) => setSelected({ value, label: options.find((o) => o.value === value)?.label ?? '' })}
                onSearch={setSearch}
                searchStatus={optionsQuery.isError ? 'Không tải được danh sách đơn, thử tìm lại.' : optionsQuery.isFetching && options.length === 0 ? 'Đang tìm...' : undefined}
                placeholder="Chọn đơn thuốc"
                searchPlaceholder="Tên, mã bệnh nhân hoặc mã đơn"
              />
            </InfoField>
          </div>
          <InfoField id="return-reason" label="Lý do" required>
            <Combobox id="return-reason" value={reason} options={RETURN_REASON_OPTIONS} onChange={(v) => setReason(v as ControlledDrugReturnReason)} floating />
          </InfoField>
        </div>
        {selected.value === '' ? (
          <div className="flex justify-end border-t border-slate-200 pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Huỷ
            </Button>
          </div>
        ) : loading ? (
          <Skeleton className="h-64 w-full" />
        ) : detailQuery.data ? (
          <ReturnForm
            key={selected.value}
            prescription={detailQuery.data}
            prefill={prefill}
            defaultPlace={clinicQuery.data?.address ?? ''}
            reason={reason}
            onSaved={onSaved}
            onClose={onClose}
          />
        ) : (
          <ErrorBanner message={describeSaveError(detailQuery.error)} onRetry={() => void detailQuery.refetch()} />
        )}
      </div>
    </div>
  );
}

function ReturnForm({
  prescription,
  prefill,
  defaultPlace,
  reason,
  onSaved,
  onClose,
}: DialogProps & { prescription: ReturnablePrescriptionDetail; prefill: Record<ReturnerType, ReturnerFields>; defaultPlace: string; reason: ControlledDrugReturnReason }) {
  const mutation = useCreateControlledDrugReturnMutation();
  const [returnerType, setReturnerType] = useState<ReturnerType>('PATIENT');
  // Người đã mất thì chỉ người đại diện nộp lại được.
  const type: ReturnerType = reason === 'DECEASED' ? 'REPRESENTATIVE' : returnerType;
  // Mỗi loại người nộp giữ ô riêng nên đổi qua lại không mất chữ đã nhập.
  const [returners, setReturners] = useState(prefill);
  const [inputs, setInputs] = useState<Record<string, ReturnLineInput>>({});
  const [received, setReceived] = useState(() => toVnDateAndTime());
  const [place, setPlace] = useState(defaultPlace);
  const [checked, setChecked] = useState(false);

  const returner = returners[type];
  const patchReturner = (next: Partial<ReturnerFields>) => setReturners((prev) => ({ ...prev, [type]: { ...prev[type], ...next } }));
  const idNo = returner.idNo.replace(/\s/g, '');
  const receivedAt = vnDateAndTimeToIso(received.date, received.time);
  const now = toVnDateAndTime();
  const first = toVnDateAndTime(prescription.firstIssuedAt);
  const stamp = (v: { date: string; time: string }) => `${v.date} ${v.time}`;

  const rows = prescription.lines.map((line) => {
    const key = `${line.drugId}:${line.batchId}`;
    const input = inputs[key] ?? EMPTY_LINE;
    return { key, line, input, errors: returnLineErrors(input, line.returnableQuantity) };
  });
  const patchLine = (key: string, next: Partial<ReturnLineInput>) => setInputs((prev) => ({ ...prev, [key]: { ...(prev[key] ?? EMPTY_LINE), ...next } }));
  const chosen = rows.filter((r) => r.input.quantity !== '');
  const errors = {
    name: returner.name.trim() === '' ? 'Nhập họ và tên' : undefined,
    idNo: idNo === '' ? 'Nhập số CCCD hoặc hộ chiếu' : ID_NO.test(idNo) ? undefined : 'Số này gồm 6 đến 20 chữ, số',
    receivedAt:
      receivedAt === null
        ? 'Nhập giờ, ngày giao nhận'
        : stamp(received) > stamp(now)
          ? 'Không được sau thời điểm hiện tại'
          : stamp(received) < stamp(first)
            ? `Thuốc cấp lần đầu lúc ${first.time} ${formatDobDisplay(first.date)}`
            : undefined,
    lines: chosen.length === 0 && rows.every((r) => !r.errors.quantity) ? 'Nhập số lượng nộp lại của ít nhất một thuốc' : undefined,
  };
  const hasError = Object.values(errors).some(Boolean) || rows.some((r) => r.errors.quantity || r.errors.conditionNote);
  const show = (message: string | undefined) => (checked ? message : undefined);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (mutation.isPending || hasError || receivedAt === null) return;
    mutation.mutate(
      {
        prescriptionId: prescription.prescriptionId,
        reason,
        returnerType: type,
        returnerName: returner.name.trim(),
        returnerIdNo: idNo,
        returnerAddress: returner.address.trim() || undefined,
        receivedAt,
        receivedPlace: place.trim() || undefined,
        lines: chosen.map(({ line, input }) => ({ drugId: line.drugId, batchId: line.batchId, quantity: Number(input.quantity), conditionNote: input.conditionNote.trim() })),
      },
      { onSuccess: onSaved },
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
      {mutation.isError && <SaveErrorBanner message={describeSaveError(mutation.error)} />}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-slate-800">Người nộp lại</span>
        <div role="group" aria-label="Người nộp lại" className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {RETURNERS.map((option) => (
            <button
              key={option.type}
              type="button"
              aria-pressed={type === option.type}
              disabled={option.type === 'PATIENT' && reason === 'DECEASED'}
              onClick={() => setReturnerType(option.type)}
              className={`px-4 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 [&+&]:border-l [&+&]:border-slate-300 ${type === option.type ? 'bg-brand-teal text-white' : 'bg-white text-slate-700 hover:bg-brand-teal-tint'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <InfoField id="return-name" label="Họ và tên" required error={show(errors.name)}>
          <input id="return-name" type="text" autoComplete="off" maxLength={200} value={returner.name} onChange={(e) => patchReturner({ name: e.target.value })} className={INPUT_BOX} />
        </InfoField>
        <InfoField id="return-id-no" label="Số CCCD hoặc hộ chiếu" required error={show(errors.idNo)}>
          <input id="return-id-no" type="text" autoComplete="off" maxLength={24} value={returner.idNo} onChange={(e) => patchReturner({ idNo: e.target.value })} className={INPUT_BOX} />
        </InfoField>
        <InfoField id="return-address" label="Địa chỉ thường trú">
          <input id="return-address" type="text" autoComplete="off" maxLength={500} value={returner.address} onChange={(e) => patchReturner({ address: e.target.value })} className={INPUT_BOX} />
        </InfoField>
      </div>

      <div>
        <div className={TABLE_FRAME_CLASS}>
          <div className="scroll-hover overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-sm" aria-label="Thuốc nộp lại">
              <thead>
                <tr className={TABLE_HEAD_ROW_CLASS}>
                  <th scope="col" className="px-3 py-2.5 text-left">Thuốc</th>
                  <th scope="col" className="px-3 py-2.5 text-left">Lô, hạn dùng</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Đã cấp</th>
                  <th scope="col" className="w-28 px-3 py-2.5 text-left">Nộp lại</th>
                  <th scope="col" className="w-[34%] px-3 py-2.5 text-left">Tình trạng thuốc</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ key, line, input, errors: lineErrors }) => {
                  const handedBack = line.dispensedQuantity - line.returnableQuantity;
                  const locked = line.returnableQuantity === 0;
                  return (
                    <tr key={key} className={`${TABLE_BODY_ROW_CLASS} align-top`}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">{line.drugName}</p>
                        {line.packagingSpec && <p className="text-[13px] text-slate-600">{line.packagingSpec}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-slate-900">{[line.batchNo, line.expiryDate && formatDobDisplay(line.expiryDate)].filter(Boolean).join(' · ')}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-900">
                        <p className="whitespace-nowrap">{returnQuantityText(line.dispensedQuantity, line.unitName)}</p>
                        {handedBack > 0 && <p className="whitespace-nowrap text-[13px] text-slate-600">Đã nộp {handedBack}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={6}
                          disabled={locked}
                          aria-label={`Số lượng nộp lại ${line.drugName}`}
                          value={input.quantity}
                          onChange={(e) => patchLine(key, { quantity: e.target.value.replace(/\D/g, '') })}
                          className={INPUT_BOX}
                        />
                        {show(lineErrors.quantity) && <p className="mt-1 text-xs font-semibold text-rose-700">{lineErrors.quantity}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          autoComplete="off"
                          maxLength={500}
                          disabled={locked}
                          aria-label={`Tình trạng ${line.drugName}`}
                          value={input.conditionNote}
                          onChange={(e) => patchLine(key, { conditionNote: e.target.value })}
                          className={INPUT_BOX}
                        />
                        {show(lineErrors.conditionNote) && <p className="mt-1 text-xs font-semibold text-rose-700">{lineErrors.conditionNote}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {show(errors.lines) && <p className="mt-1 text-xs font-semibold text-rose-700">{errors.lines}</p>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <InfoField id="return-time" label="Giờ, ngày giao nhận" required error={show(errors.receivedAt)}>
          <div className="flex gap-2">
            <TimeInput id="return-time" value={received.time} onChange={(time) => setReceived((prev) => ({ ...prev, time }))} className={`${INPUT_BOX} h-10! w-20! shrink-0`} />
            <DateInput id="return-date" value={received.date} onChange={(date) => setReceived((prev) => ({ ...prev, date }))} className="min-w-0 flex-1" />
          </div>
        </InfoField>
        <div className="sm:col-span-2">
          <InfoField id="return-place" label="Địa điểm giao nhận">
            <input id="return-place" type="text" autoComplete="off" maxLength={500} value={place} onChange={(e) => setPlace(e.target.value)} className={`${INPUT_BOX} h-10!`} />
          </InfoField>
        </div>
      </div>

      <p className="flex items-center gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2 text-[13px] font-semibold text-amber-900">
        <Warning size={16} weight="fill" className="shrink-0 text-amber-600" aria-hidden="true" />
        Thuốc nhận lại để riêng chờ huỷ, không cộng vào tồn kho để bán.
      </p>

      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button type="button" variant="secondary" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Lưu và in 2 bản
        </Button>
      </div>
    </form>
  );
}
