import { useMemo, useState } from 'react';
import { ListMagnifyingGlass } from '@phosphor-icons/react';
import type { LongTermDiseaseListResponse } from '@nexamed/shared';
import { EMPTY_LIST } from '../../shared/empty-list';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useLongTermDiseasesQuery } from './icd10.queries';
import { filterLongTermDiseases } from './long-term-disease-filter';

type LongTermDisease = LongTermDiseaseListResponse['items'][number];

const COLUMNS: DataTableColumn<LongTermDisease>[] = [
  { key: 'item', header: 'Mục', widthClassName: 'w-24', nowrap: true, cell: (d) => d.itemNo },
  { key: 'name', header: 'Bệnh', cell: (d) => <span className="font-semibold">{d.name.replace(/^-\s*/, '')}</span> },
  { key: 'group', header: 'Nhóm', widthClassName: 'w-[28%]', cell: (d) => d.group },
  { key: 'icd10', header: 'Mã ICD-10', widthClassName: 'w-[22%]', cell: (d) => d.icd10 || '—' },
];

/** "Bệnh được kê trên 30 ngày" (Phụ lục VII, Thông tư 26/2025): chỉ xem, bác sĩ đối chiếu chẩn đoán nào được kê tới 90 ngày. */
export function LongTermDiseasePane() {
  const query = useLongTermDiseasesQuery();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const items = query.data?.items ?? EMPTY_LIST;
  const groupOptions = useMemo(() => [{ value: '', label: 'Tất cả' }, ...[...new Set(items.map((d) => d.group))].map((g) => ({ value: g, label: g }))], [items]);
  const rows = useMemo(() => filterLongTermDiseases(items, search, group), [items, search, group]);

  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được danh mục bệnh được kê trên 30 ngày." onRetry={() => void query.refetch()} />;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-80">
          <label htmlFor="long-term-search" className="mb-1 block text-sm font-semibold text-slate-800">
            Tìm bệnh hoặc mã ICD-10
          </label>
          <input
            id="long-term-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ví dụ: tăng huyết áp, I10"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <div className="w-80">
          <label htmlFor="long-term-group" className="mb-1 block text-sm font-semibold text-slate-800">
            Chuyên khoa
          </label>
          <Combobox id="long-term-group" value={group} options={groupOptions} onChange={setGroup} />
        </div>
      </div>
      {query.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <DataTable
            ariaLabel="Bệnh được kê trên 30 ngày"
            columns={COLUMNS}
            rows={rows}
            getRowKey={(d) => String(d.no)}
            fill
            minWidth={760}
            empty={<EmptyState icon={ListMagnifyingGlass} title="Không tìm thấy bệnh nào" description="Thử từ khoá khác hoặc bỏ lọc chuyên khoa." />}
          />
          <p className="text-[13px] text-slate-500">
            Đang hiện {rows.length} trong {items.length} dòng.
          </p>
        </>
      )}
    </div>
  );
}
