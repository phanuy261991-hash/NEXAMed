import { useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import type { ScreeningAction, ScreeningEntry } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { radioOptions } from '../abortion-record/abortion-view';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { RadioField } from '../care-episode/EpisodeDialog';
import { withAddedService } from '../clinical-order/clinical-order-draft';
import { getClinicalOrder } from '../clinical-order/clinical-order.api';
import { useSaveClinicalOrderMutation } from '../clinical-order/clinical-order.queries';
import { withDoctorTitle } from '../dashboard/reception-dashboard-model';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { useTechnicalServicesQuery } from '../paraclinical/paraclinical.queries';
import { GynDialog, patientLine, type GynPatient } from './GynDialog';
import { lowerFirst } from './gyn-care-view';
import { useGynCareMutation } from './gyn-care.queries';
import { SCREENING_ACTION_LABELS, SCREENING_LIMITS, screeningDueOn, screeningNeedsReason } from './screening-model';

const ACTIONS = radioOptions(SCREENING_ACTION_LABELS);

/** Bác sĩ xác nhận việc tiếp theo sau một lần tầm soát: chọn sẵn theo gợi ý, đổi khác thì ghi lý do. `encounterId` có khi lượt khám còn chỉ định được. */
export function NextStepDialog({ patient, entry, encounterId, onReload, onClose }: { patient: GynPatient; entry: ScreeningEntry; encounterId: string | null; onReload: () => Promise<unknown>; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const doctorName = useAuthStore((s) => s.user?.fullName ?? '');
  const canOrder = useHasPermission('clinical_order', 'create') && encounterId !== null;
  const { suggestion } = entry;
  const monthsOf = (a: ScreeningAction): number => (suggestion?.action === a ? suggestion.months : suggestion?.alternative?.action === a ? suggestion.alternative.months : 0);
  const [action, setAction] = useState<ScreeningAction | ''>(entry.next?.action ?? suggestion?.action ?? '');
  const [dueOn, setDueOn] = useState(entry.next?.dueOn ?? (suggestion?.action && suggestion.action !== 'STOP' ? screeningDueOn(entry.performedOn, suggestion.months, today) : ''));
  const [reason, setReason] = useState(entry.next?.reason ?? '');
  const [checked, setChecked] = useState(false);
  const [addOrder, setAddOrder] = useState(entry.next === null);
  const [pickedService, setPickedService] = useState('');
  const mutation = useGynCareMutation(patient.id);
  const orderMutation = useSaveClinicalOrderMutation(encounterId ?? '');
  const { saveError, run } = useSaveAttempt();
  const [confirmed, setConfirmed] = useState(false);

  const wantsColposcopy = action === 'COLPOSCOPY' && canOrder && !confirmed;
  const servicesQuery = useTechnicalServicesQuery({ kind: 'PROCEDURE' });
  const services = servicesQuery.data?.items.filter((s) => s.isActive && s.procedureForm === 'COLPOSCOPY') ?? [];
  const service = services.find((s) => s.id === pickedService) ?? services[0];

  const stop = action === 'STOP';
  const needsReason = suggestion !== null && action !== '' && screeningNeedsReason(suggestion, entry.performedOn, today, action, stop ? null : dueOn || null);
  const found = {
    action: action === '' ? 'Chọn việc tiếp theo.' : undefined,
    dueOn: !stop && dueOn === '' ? 'Nhập ngày hẹn.' : !stop && dueOn < today && dueOn !== entry.next?.dueOn ? 'Không được trước hôm nay.' : undefined,
    reason: needsReason && reason.trim() === '' ? 'Khác gợi ý, ghi lý do.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};

  function pick(next: ScreeningAction) {
    setAction(next);
    setDueOn(next === 'STOP' ? '' : screeningDueOn(entry.performedOn, monthsOf(next), today));
  }

  async function handleSubmit() {
    setChecked(true);
    if (action === '' || waiting || Object.values(found).some(Boolean)) return;
    const ok = await run(async () => {
      // Xác nhận xong mà thêm chỉ định lỗi thì lần bấm sau chỉ làm nốt phần chỉ định.
      if (!confirmed) {
        await mutation.mutateAsync({ type: 'next-step', id: entry.id, body: { version: entry.version, action, dueOn: stop ? null : dueOn, reason: reason.trim() } });
        setConfirmed(true);
      }
      if (action === 'COLPOSCOPY' && canOrder && addOrder && service && encounterId) {
        await orderMutation.mutateAsync(withAddedService((await getClinicalOrder(encounterId)).order, { technicalServiceId: service.id, isPerformedInHouse: service.isPerformedInHouse }));
      }
    });
    if (ok) onClose();
  }

  const pending = mutation.isPending || orderMutation.isPending;
  // Chưa biết có dịch vụ soi hay không mà cho xác nhận thì chỉ định bị bỏ qua không ai hay.
  const waiting = action === 'COLPOSCOPY' && canOrder && servicesQuery.isPending;
  return (
    <GynDialog
      nested
      icon={ArrowRight}
      title="Việc tiếp theo"
      subtitle={patientLine(patient)}
      pending={pending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={pending || waiting}>
            {confirmed ? 'Thêm chỉ định' : 'Xác nhận'}
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={confirmed ? `Đã xác nhận việc tiếp theo nhưng chưa thêm được chỉ định. ${saveError.message}` : saveError.message} onReload={saveError.conflict && !confirmed ? () => void onReload().then(onClose) : undefined} />}
      {suggestion && (
        <p role="status" className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900">
          {suggestion.text}
        </p>
      )}
      <fieldset disabled={confirmed} className="flex min-w-0 flex-col gap-4 border-0 p-0">
        <RadioField name="next-action" label="Việc tiếp theo" required options={ACTIONS} value={action} onChange={(v) => pick(v as ScreeningAction)} error={errors.action} />
        <div className="grid gap-3 sm:grid-cols-2">
          {!stop && (
            <Field id="next-due" label="Ngày hẹn" required error={errors.dueOn}>
              <DateInput id="next-due" value={dueOn} onChange={setDueOn} />
            </Field>
          )}
          <InputField id="next-doctor" label="Bác sĩ" value={withDoctorTitle(doctorName)} onChange={() => undefined} disabled />
        </div>
        <div>
          <Textarea id="next-reason" label="Lý do nếu khác gợi ý" required={needsReason} rows={2} maxLength={SCREENING_LIMITS.text} value={reason} onChange={(e) => setReason(e.target.value)} />
          {errors.reason && (
            <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
              {errors.reason}
            </p>
          )}
        </div>
      </fieldset>
      {wantsColposcopy && servicesQuery.isError && !servicesQuery.data && <p className="text-[13px] text-slate-600">Không tải được danh sách dịch vụ. Xác nhận xong, chỉ định soi ở nút Chỉ định thủ thuật.</p>}
      {wantsColposcopy && service && (
        <>
          <CheckField id="next-order" label={`Thêm chỉ định ${lowerFirst(service.name)} vào lượt khám này`} checked={addOrder} onChange={setAddOrder} />
          {addOrder && services.length > 1 && (
            <Field id="next-service" label="Dịch vụ" className="sm:w-1/2">
              <Combobox id="next-service" value={service.id} options={services.map((s) => ({ value: s.id, label: s.name }))} onChange={setPickedService} />
            </Field>
          )}
        </>
      )}
    </GynDialog>
  );
}
