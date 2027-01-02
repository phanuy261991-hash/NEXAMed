import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from '@phosphor-icons/react';
import type { ParaclinicalResultForm } from '@nexamed/shared';
import { resolveApiUrl } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { getVietnamTodayDateString, isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { CheckField } from '../obgyn-history/fields';
import { splitAttachments } from '../paraclinical-result/result-attachments';
import { growthScans, type GrowthScan } from './growth-chart-model';
import { isObstetricKind } from './ultrasound-model';
import { usePregnancyUltrasoundsQuery } from './ultrasound.queries';

export const MAX_PRINT_IMAGES = 4;
export interface PrintAttachments {
  imageIds: string[];
  scans: GrowthScan[];
}

/** Ngày siêu âm của phiếu; bản nháp chưa có giờ thì hôm nay. */
export const scanDay = (form: ParaclinicalResultForm): string => (form.resultedAt ? isoToVietnamDateString(form.resultedAt) : getVietnamTodayDateString());

/** Phiếu siêu âm có ô số: các ảnh và biểu đồ có thể in kèm; `null` = phiếu khác, in như thường. */
export function printableAttachments(form: ParaclinicalResultForm) {
  const section = form.sections.length === 1 ? form.sections[0]! : null;
  if (!section?.measurements) return null;
  const images = splitAttachments(section.images).images;
  const pregnancy = section.ultrasound?.pregnancy ?? null;
  const current = { itemId: section.itemId, on: scanDay(form), gestationalDays: section.measurements.gestationalDays, measurements: section.measurements };
  const hasChart = pregnancy !== null && isObstetricKind(section.measurements.kind) && growthScans(undefined, current).length > 0;
  return images.length === 0 && !hasChart ? null : { images, careEpisodeId: hasChart ? pregnancy.careEpisodeId : null, current };
}

/** Chọn ảnh và biểu đồ in kèm phiếu siêu âm. */
export function UltrasoundPrintDialog({ form, options, onPrint, onClose }: { form: ParaclinicalResultForm; options: NonNullable<ReturnType<typeof printableAttachments>>; onPrint: (attachments: PrintAttachments) => void; onClose: () => void }) {
  const { images, careEpisodeId, current } = options;
  const [picked, setPicked] = useState<string[]>(() => images.slice(0, MAX_PRINT_IMAGES).map((i) => i.id));
  const [chart, setChart] = useState(careEpisodeId !== null);
  const query = usePregnancyUltrasoundsQuery(form.patientId, careEpisodeId);
  const waiting = chart && query.isPending;
  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < MAX_PRINT_IMAGES ? [...list, id] : list));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (waiting || (chart && query.isError)) return;
    // Phiếu của lần siêu âm cũ không vẽ các lần sau nó.
    const scans = chart ? growthScans(query.data, form.signedAt ? undefined : current).filter((s) => s.on <= current.on) : [];
    onPrint({ imageIds: images.filter((i) => picked.includes(i.id)).map((i) => i.id), scans });
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="In phiếu kết quả">
      <form className="flex max-h-[92vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Printer} title="In phiếu kết quả" subtitle={`${form.patientName} · ${form.patientCode}`} onClose={onClose} />
        {images.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-800">{`Ảnh in kèm, tối đa ${MAX_PRINT_IMAGES}`}</legend>
            <div className="grid grid-cols-3 gap-2.5">
              {images.map((img, i) => {
                const on = picked.includes(img.id);
                return (
                  <label key={img.id} className={`relative cursor-pointer overflow-hidden rounded-md border-2 ${on ? 'border-blue-600' : 'border-slate-200'}`}>
                    <input type="checkbox" checked={on} disabled={!on && picked.length >= MAX_PRINT_IMAGES} onChange={() => toggle(img.id)} aria-label={`Ảnh ${i + 1}`} className="absolute left-2 top-2 h-4 w-4 accent-blue-600" />
                    <img src={resolveApiUrl(img.url)} alt={img.fileName} className="aspect-[4/3] w-full bg-slate-900 object-contain" />
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {careEpisodeId !== null && <CheckField id="us-print-chart" label="In kèm biểu đồ tăng trưởng thai" checked={chart} onChange={setChart} />}
        {chart && query.isError && <ErrorBanner error={query.error} message="Không tải được các lần siêu âm trước." onRetry={() => void query.refetch()} />}
        <div className="flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={waiting}>
            In
          </Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
