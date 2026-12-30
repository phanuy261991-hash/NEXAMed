import type { ScreeningKind } from '@nexamed/shared';
import { formatDay } from '../care-episode/pregnancy-view';
import { ScreeningFields } from './ScreeningFields';
import { lowerFirst, suggestionAfterApproval, type ScreeningDraft } from './gyn-care-view';
import { useGynCareQuery } from './gyn-care.queries';

/** Khối "Phân loại tầm soát" ở nơi nhập kết quả. `suggest` có thì hiện việc nên làm tiếp, tính cùng các lần trước; người không xem được phần phụ khoa thì không có dòng này. */
export function ScreeningResultBlock({ id, method, value, onChange, disabled, error, suggest }: { id: string; method: ScreeningKind; value: ScreeningDraft; onChange: (value: ScreeningDraft) => void; disabled: boolean; error?: string; suggest?: { patientId: string; ageYears: number; performedOn: string; itemId: string } }) {
  const care = useGynCareQuery(suggest?.patientId ?? '', undefined, suggest !== undefined).data;
  const text = suggest && care ? suggestionAfterApproval(method, value, suggest.performedOn, suggest.ageYears, suggest.itemId, care.screenings) : null;
  const sampled = method === 'HISTOLOGY' ? care?.screenings.find((e) => e.awaitingHistology) : undefined;
  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Phân loại tầm soát" className="rounded-lg border border-slate-200 p-3.5">
        <h3 className="mb-2.5 text-sm font-semibold text-slate-900">Phân loại tầm soát</h3>
        <ScreeningFields id={id} method={method} value={value} onChange={onChange} disabled={disabled} error={error} />
        {sampled && <p className="mt-2 text-[13px] text-slate-600">Mẫu lấy ngày {formatDay(sampled.performedOn)} khi soi cổ tử cung.</p>}
      </section>
      {text && <p className="rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm font-semibold text-blue-900">Gợi ý sau khi duyệt: {lowerFirst(text)}</p>}
    </div>
  );
}
