import { useState } from 'react';
import { Baby, Package } from '@phosphor-icons/react';
import type { MaternityPackContext } from '@nexamed/shared';
import { formatAgeLabel } from '../../shared/format/age';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { datingDueDate, formatDay } from '../care-episode/pregnancy-view';
import { GynDialog } from '../gyn-care/GynDialog';
import { Field, InputField } from '../obgyn-history/fields';
import { openMaternityEpisode } from './maternity-pack.api';
import { useMaternityPackAction } from './maternity-pack.queries';
import { episodeSuffix } from './maternity-pack-view';

/** Người mua chưa có hồ sơ thai kỳ: mở ngay theo ngày đầu kỳ kinh cuối. */
export function OpenEpisodeForPackDialog({ buyer, onClose }: { buyer: MaternityPackContext['buyer']; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const [lastPeriodOn, setLastPeriodOn] = useState('');
  const [touched, setTouched] = useState(false);
  const action = useMaternityPackAction();
  const { saveError, run } = useSaveAttempt();
  const error = lastPeriodOn === '' ? 'Nhập ngày đầu kỳ kinh cuối.' : lastPeriodOn > today ? 'Không được sau hôm nay.' : undefined;
  const dueDate = error ? null : datingDueDate({ method: 'LMP', referenceOn: lastPeriodOn, referenceDays: null, embryoDay: null });

  async function submit() {
    setTouched(true);
    if (error) return;
    if (await run(() => action.mutateAsync(() => openMaternityEpisode(buyer.patientId, lastPeriodOn)))) onClose();
  }

  return (
    <GynDialog
      icon={Baby}
      title="Người mua gói"
      subtitle={`${buyer.fullName} · ${buyer.patientCode} · ${formatAgeLabel(buyer.dob)}`}
      pending={action.isPending}
      onSubmit={() => void submit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={action.isPending}>
            Mở hồ sơ thai kỳ
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      <AmberNote>Người bệnh chưa có hồ sơ thai kỳ đang mở. Gói phải gắn với một thai kỳ.</AmberNote>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="pack-lmp" label="Ngày đầu kỳ kinh cuối" required error={touched ? error : undefined}>
          <DateInput id="pack-lmp" value={lastPeriodOn} onChange={setLastPeriodOn} />
        </Field>
        <InputField id="pack-due" label="Ngày dự sinh" disabled value={dueDate ? formatDay(dueDate) : ''} onChange={() => undefined} />
      </div>
      <p className="text-[13px] text-slate-600">Bác sĩ xác nhận lại ngày dự sinh ở lần khám đầu.</p>
    </GynDialog>
  );
}

/** Mỗi thai kỳ một gói: đang có gói thì mời xem hoặc đổi, không bán gói thứ hai. */
export function ExistingPackDialog({ context, onView, onChangePack, onEdit, onClose }: { context: MaternityPackContext; onView: () => void; onChangePack: () => void; onEdit: () => void; onClose: () => void }) {
  const pack = context.currentPack!;
  const pending = pack.stage === 'PENDING_PAYMENT';
  return (
    <GynDialog
      icon={Package}
      title="Người mua gói"
      subtitle={[context.buyer.fullName, context.buyer.patientCode, formatAgeLabel(context.buyer.dob), episodeSuffix(context.episode)].join(' · ')}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {pack.atSellingBranch && (
            <Button type="button" onClick={pending ? onEdit : onChangePack}>
              {pending ? 'Sửa gói' : 'Đổi gói'}
            </Button>
          )}
        </>
      }
    >
      <div role="status" className="flex items-center gap-3 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">
        <span className="min-w-0 flex-1">
          Thai kỳ này đang có {pack.name}, {pending ? 'đang chờ thu tiền' : `còn ${pack.remaining} lượt`}.
        </span>
        {!pending && (
          <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={onView}>
            Xem gói
          </Button>
        )}
      </div>
      <p className="text-[13px] text-slate-600">{pack.atSellingBranch ? 'Cần thêm dịch vụ thì đổi sang gói lớn hơn, hoặc thu lẻ theo bảng giá.' : 'Gói bán ở chi nhánh khác. Đổi gói làm tại chi nhánh bán.'}</p>
    </GynDialog>
  );
}
