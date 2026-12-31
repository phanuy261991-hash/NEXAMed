import { useState } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import type { PatientSummary } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { usePatientSearchQuery } from './patient.queries';

const INPUT = 'w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** Ô tìm và chọn một hồ sơ bệnh nhân (tên, mã, số điện thoại); chọn xong hiện tên và mã, bấm X để chọn lại. */
export function PatientSearchField({ value, onPick, onClear, labelledBy, emptyText }: { value: { fullName: string; patientCode: string } | null; onPick: (patient: PatientSummary) => void; onClear: () => void; labelledBy: string; emptyText: string }) {
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const search = usePatientSearchQuery(debouncedQ);

  if (value) {
    return (
      <div className="flex min-h-[42px] items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3">
        <span className="text-[15px] text-slate-900">
          <span className="font-semibold">{value.fullName}</span> · {value.patientCode}
        </span>
        <button type="button" onClick={onClear} aria-label="Chọn bệnh nhân khác" className="text-slate-500 hover:text-slate-700">
          <X size={15} weight="bold" />
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-labelledby={labelledBy} placeholder="Tên, mã bệnh nhân hoặc số điện thoại" className={INPUT} />
      {debouncedQ !== '' && (search.isSuccess || search.isError) && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {search.isError && <p className="px-3 py-2 text-sm text-rose-600">Không tìm được bệnh nhân. Thử lại sau ít phút.</p>}
          {search.isSuccess && search.data.items.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">{emptyText}</p>}
          {search.isSuccess &&
            search.data.items.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onPick(p);
                  setQ('');
                }}
                className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="font-medium text-slate-900">{p.fullName}</span>{' '}
                <span className="text-slate-500">
                  · {p.patientCode} · {formatDobDisplay(p.dob)} · {p.phone}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
