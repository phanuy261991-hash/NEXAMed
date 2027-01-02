import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Warning } from '@phosphor-icons/react';
import type { ParaclinicalResultForm, ParaclinicalResultSection, ResultTemplateItem } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { PregnancyUpdateDialog } from '../care-episode/PregnancyUpdateDialog';
import { useCareEpisodesQuery } from '../care-episode/care-episode.queries';
import { compareUltrasound, datingDueDate, datingSourceText, formatDay } from '../care-episode/pregnancy-view';
import { FetalGrowthDialog } from './FetalGrowthDialog';
import { FetalSexTextarea } from './FetalSexTextarea';
import { EarlyFields, FollicleFields, GrowthFields, GynecologyFields, MorphologyMeasures, SurveyTable, focusNextField } from './UltrasoundFields';
import { ULTRASOUND_FIELDS, ULTRASOUND_KIND_LABELS, gestationalDaysFromCrl, isObstetricKind, weeksText, type UltrasoundMeasurements } from './ultrasound-model';
import { applyTemplate, fetusNamesOf, reportTexts, scanErrors, type ReportDraft, type ScanDraft } from './ultrasound-form';

/** Ô chọn mẫu ở góc phải khối kết quả: mẫu quyết định bộ ô số và câu mô tả, kết luận. */
export function TemplatePicker({ id, templates, draft, onPick }: { id: string; templates: readonly ResultTemplateItem[]; draft: ReportDraft; onPick: (t: ResultTemplateItem) => void }) {
  // Mẫu của bản đã lưu có thể đã gỡ khỏi dịch vụ: vẫn hiện tên bộ ô số đang dùng.
  const orphan = draft.scan !== null && !templates.some((t) => t.id === draft.templateId);
  const options = [{ value: '', label: orphan ? `Mẫu: ${ULTRASOUND_KIND_LABELS[draft.scan!.kind]}` : 'Chọn mẫu' }, ...templates.map((t) => ({ value: t.id, label: `Mẫu: ${t.name}` }))];
  return (
    <div className="w-full sm:w-[330px]">
      <label htmlFor={id} className="sr-only">
        Mẫu kết quả
      </label>
      <Combobox
        id={id}
        floating
        value={orphan ? '' : draft.templateId}
        options={options}
        onChange={(value) => {
          const t = templates.find((x) => x.id === value);
          if (t) onPick(t);
        }}
      />
    </div>
  );
}

/** Nội dung nhập của một dịch vụ siêu âm có ô số: số đo, mô tả, kết luận, ảnh. */
export function UltrasoundSection({
  form,
  section,
  draft,
  scan,
  m,
  on,
  editable,
  showErrors,
  isFetal,
  onChange,
  images,
}: {
  form: ParaclinicalResultForm;
  section: ParaclinicalResultSection;
  draft: ReportDraft;
  scan: ScanDraft;
  m: UltrasoundMeasurements;
  on: string;
  editable: boolean;
  showErrors: boolean;
  isFetal: boolean;
  onChange: (patch: Partial<ReportDraft>) => void;
  /** Khối ảnh, tệp và ô xác nhận; `wide` = xếp ngang. */
  images: (wide: boolean) => ReactNode;
}) {
  const [chart, setChart] = useState(false);
  const pregnancy = section.ultrasound?.pregnancy ?? null;
  const obstetric = isObstetricKind(m.kind);
  const texts = reportTexts(draft, m);
  const fields = {
    id: `us-${section.itemId}`,
    draft: scan,
    m,
    errors: scanErrors(scan),
    showErrors,
    disabled: !editable,
    context: section.ultrasound ?? null,
    on,
    onChange: (patch: Partial<ScanDraft>) => onChange({ scan: { ...scan, ...patch } }),
  };
  const growth = { ...fields, onOpenChart: pregnancy ? () => setChart(true) : undefined };
  const description = ULTRASOUND_FIELDS[m.kind].description && (
    <FetalSexTextarea id={`pr-desc-${section.itemId}`} label="Mô tả" rows={4} checked={isFetal} disabled={!editable} value={texts.description} onChange={(v) => onChange({ description: v, descriptionSource: null })} />
  );
  const conclusion = <FetalSexTextarea id={`pr-concl-${section.itemId}`} label="Kết luận" rows={m.kind === 'FOLLICLE' ? 3 : 4} checked={isFetal} disabled={!editable} value={texts.conclusion} onChange={(v) => onChange({ conclusion: v, conclusionSource: null })} />;
  const dialog = chart && pregnancy && (
    <FetalGrowthDialog
      patient={{ id: form.patientId, fullName: form.patientName, patientCode: form.patientCode }}
      careEpisodeId={pregnancy.careEpisodeId}
      gestationalDays={m.gestationalDays}
      current={{ itemId: section.itemId, on, gestationalDays: m.gestationalDays, measurements: m }}
      onClose={() => setChart(false)}
    />
  );
  const early = m.kind === 'EARLY_PREGNANCY' || m.kind === 'NUCHAL';
  const strip = obstetric && <GestationStrip m={m} pregnancy={pregnancy} signed={!editable && section.measurements !== null} withSource={early} />;

  if (m.kind === 'MORPHOLOGY') {
    return (
      <div onKeyDown={focusNextField} className="flex flex-col gap-4">
        {strip}
        <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex min-w-0 flex-col gap-4">
            <SurveyTable {...fields} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <MorphologyMeasures {...growth} />
            {conclusion}
            {images(true)}
          </div>
        </div>
        {dialog}
      </div>
    );
  }

  // Đa thai cần hết bề ngang cho bảng số đo nên ảnh xuống dưới.
  const wide = scan.fetuses.length > 1 && obstetric;
  return (
    <div className={`flex flex-col gap-5 ${wide ? '' : 'lg:flex-row'}`}>
      <div onKeyDown={focusNextField} className="flex min-w-0 flex-1 flex-col gap-3.5">
        {strip}
        {m.kind === 'FETAL_GROWTH' && <GrowthFields {...growth} />}
        {early && <EarlyFields {...fields} />}
        {early && <CrlDating form={form} m={m} on={on} pregnancy={pregnancy} editable={editable} itemId={section.itemId} />}
        {m.kind === 'GYNECOLOGY' && <GynecologyFields {...fields} />}
        {m.kind === 'FOLLICLE' && <FollicleFields {...fields} />}
        <div className={`grid gap-4 ${description ? 'lg:grid-cols-2' : ''}`}>
          {description}
          {conclusion}
        </div>
      </div>
      {images(wide)}
      {dialog}
    </div>
  );
}

type Pregnancy = NonNullable<ParaclinicalResultSection['ultrasound']>['pregnancy'];

function GestationStrip({ m, pregnancy, signed, withSource }: { m: UltrasoundMeasurements; pregnancy: Pregnancy; signed: boolean; withSource: boolean }) {
  if (m.gestationalDays === null) {
    if (signed) return null;
    return (
      <p className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
        {pregnancy === null ? 'Lượt khám chưa gắn hồ sơ thai kỳ nên chưa tính được tuổi thai và bách phân vị.' : 'Hồ sơ thai kỳ chưa có ngày dự sinh nên chưa tính được tuổi thai và bách phân vị.'}
      </p>
    );
  }
  const source = withSource && pregnancy && !signed ? datingSourceText(pregnancy.datingMethod, null).toLocaleLowerCase('vi-VN') : '';
  return (
    <dl className="flex flex-wrap gap-x-7 gap-y-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
      <Fact label="Tuổi thai" value={weeksText(m.gestationalDays)} />
      {m.dueDate && <Fact label="Ngày dự sinh" value={[formatDay(m.dueDate), source].filter(Boolean).join(', ')} />}
    </dl>
  );
}
const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-[13px] text-slate-600">{label}</dt>
    <dd className="text-[17px] font-semibold tabular-nums text-slate-900">{value}</dd>
  </div>
);

/** Tuổi thai theo chiều dài đầu mông. Lệch quá mức cho phép thì gợi ý, ngày dự sinh chỉ đổi khi bác sĩ lưu ở hộp Cập nhật thai kỳ. */
function CrlDating({ form, m, on, pregnancy, editable, itemId }: { form: ParaclinicalResultForm; m: UltrasoundMeasurements; on: string; pregnancy: Pregnancy; editable: boolean; itemId: string }) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const canManage = useHasPermission('care_episode', 'manage');
  const patient = { id: form.patientId, gender: form.patientGender ?? '' };
  const [open, setOpen] = useState(false);
  const episodes = useCareEpisodesQuery(patient);
  const days = gestationalDaysFromCrl(Math.max(0, ...m.fetuses.map((f) => f.crl ?? 0)) || null);
  if (days === null) return null;
  const dueDate = datingDueDate({ method: 'ULTRASOUND', referenceOn: on, referenceDays: days, embryoDay: null })!;
  const compare = pregnancy?.dueDate ? compareUltrasound({ method: pregnancy.datingMethod, dueDate: pregnancy.dueDate }, { referenceOn: on, dueDate }) : null;
  const suggest = editable && pregnancy !== null && !pregnancy.isClosed && (pregnancy.dueDate === null || compare?.suggestChange === true);
  const text = compare?.suggestChange
    ? `Lệch ${compare.differenceDays} ngày, quá mức ${compare.toleranceDays} ngày ở tuần thai này.`
    : compare && compare.differenceDays > 0 && compare.toleranceDays !== null
      ? `Lệch ${compare.differenceDays} ngày, trong mức cho phép ${compare.toleranceDays} ngày.`
      : null;
  const episode = episodes.data?.items.find((e) => e.id === pregnancy?.careEpisodeId);
  const weeks = String(Math.floor(days / 7));

  return (
    <div className={`flex flex-wrap items-center gap-x-7 gap-y-2 rounded-md border px-3.5 py-2.5 ${suggest ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
      <dl className="flex flex-wrap gap-x-7 gap-y-2">
        <Fact label="Tuổi thai theo CRL" value={weeksText(days)} />
        <Fact label="Ngày dự sinh theo siêu âm" value={formatDay(dueDate)} />
      </dl>
      {text && (
        <p role="status" className={`flex min-w-0 flex-1 items-center gap-2 text-[13px] ${suggest ? 'font-semibold text-amber-900' : 'text-slate-700'}`}>
          {suggest && <Warning size={16} weight="fill" className="flex-none text-amber-600" aria-hidden="true" />}
          {text}
        </p>
      )}
      {suggest && canManage && episode && (
        <Button type="button" variant="secondary" className="flex-none px-3.5 py-1.5" onClick={() => setOpen(true)}>
          Cập nhật ngày dự sinh
        </Button>
      )}
      {suggest && canManage && episodes.isError && <ErrorBanner error={episodes.error} message="Không tải được hồ sơ thai kỳ." onRetry={() => void episodes.refetch()} />}
      {/* Hộp này là một form riêng: đưa ra ngoài và chặn sự kiện nổi lên form nhập kết quả, nếu không bấm Lưu ở đây sẽ ký luôn kết quả. */}
      {open && episode && createPortal(
        <div onSubmit={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <PregnancyUpdateDialog
          patient={{ id: form.patientId, fullName: form.patientName, patientCode: form.patientCode, phone: form.patientPhone ?? '' }}
          episode={episode}
          initialDating={{ method: 'ULTRASOUND', referenceOn: on, weeks, days: String(days % 7), embryoDay: '5' }}
          onClose={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'paraclinical', 'result', itemId) });
          }}
        />
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Chạy `apply` đúng một lần khi danh sách mẫu của dịch vụ về. */
export function useTemplatesOnce(templates: readonly ResultTemplateItem[] | undefined, apply: (templates: readonly ResultTemplateItem[]) => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!templates || done.current) return;
    done.current = true;
    apply(templates);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi mẫu vừa về.
  }, [templates]);
}

export const pickTemplate = (draft: ReportDraft, t: ResultTemplateItem, section: ParaclinicalResultSection): ReportDraft => applyTemplate(draft, t, fetusNamesOf(section.ultrasound?.pregnancy));
