import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { DownloadSimple, LockSimple, Notebook, Printer } from '@phosphor-icons/react';
import type { AntenatalRegisterResponse, AntenatalRegisterRow } from '@nexamed/shared';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { buildPageRule, usePrintPageStyle } from '../../shared/print/print-page-style';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useDoctorsQuery } from '../appointment/appointment.queries';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useDataScope, useHasPermission } from '../auth/usePermission';
import { Field } from '../obgyn-history/fields';
import { useAntenatalRegisterQuery, useExportAntenatalRegisterMutation } from './antenatal.queries';
import { registerRangeError, registerSheets } from './register-model';

/** Sổ khám thai của chi nhánh theo mẫu A3/CSYT (gói Sản phụ khoa S3). Máy chủ dựng và che từng ô nên trang, bản in và Excel giống nhau. */
export function AntenatalRegisterPage() {
  useBreadcrumb([{ label: 'Sản phụ khoa' }, { label: 'Sổ khám thai' }]);
  const today = getVietnamTodayDateString();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [doctorId, setDoctorId] = useState('');
  const scope = useDataScope('antenatal_register', 'read');
  const canFilterDoctor = useHasPermission('appointment', 'read') && scope === 'global';
  const rangeError = registerRangeError(from, to);
  const filter = { from, to, ...(doctorId ? { doctorId } : {}) };
  const query = useAntenatalRegisterQuery(filter, rangeError === null);
  const exportMutation = useExportAntenatalRegisterMutation();
  const { job, print } = usePrintJob<AntenatalRegisterResponse>();
  const data = rangeError === null ? query.data : undefined;
  const empty = !data || data.rows.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <h1 className="sr-only">Sổ khám thai</h1>
      <div className="flex flex-wrap items-end gap-3">
        <Field id="register-from" label="Từ ngày" className="w-[170px]">
          <DateInput id="register-from" value={from} onChange={setFrom} />
        </Field>
        <Field id="register-to" label="Đến ngày" className="w-[170px]">
          <DateInput id="register-to" value={to} onChange={setTo} />
        </Field>
        {canFilterDoctor && <DoctorFilter value={doctorId} onChange={setDoctorId} />}
        <span className="flex-grow" />
        <Button type="button" variant="secondary" disabled={empty} loading={exportMutation.isPending} onClick={() => exportMutation.mutate(filter)}>
          <DownloadSimple size={15} weight="bold" aria-hidden="true" />
          Xuất Excel
        </Button>
        <Button type="button" variant="secondary" disabled={empty || data.truncated} onClick={() => data && print(data)}>
          <Printer size={15} weight="bold" aria-hidden="true" />
          In
        </Button>
      </div>

      {rangeError ? (
        <p role="alert" className="text-sm font-medium text-rose-600">
          {rangeError}
        </p>
      ) : query.isError ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được Sổ khám thai." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : !data ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải Sổ khám thai">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState icon={Notebook} title="Không có lượt khám thai nào" description="Sổ gồm các lượt đã hoàn tất có phiếu khám thai trong khoảng ngày đang chọn." />
      ) : (
        <>
          <div tabIndex={0} role="region" aria-label="Bảng sổ khám thai, cuộn ngang" className="min-h-0 overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="w-[2700px]">
              <RegisterTable columns={data.columns} rows={data.rows} from={0} to={data.columns.length} />
            </div>
          </div>
          <p className="text-[13px] text-slate-600">{data.truncated ? `Chỉ hiện ${data.rows.length} lượt đầu. Chọn khoảng ngày ngắn hơn để xem đủ và in.` : `${data.rows.length} lượt khám thai`}</p>
        </>
      )}
      {job && createPortal(<RegisterPrint key={job.key} data={job.data} />, document.body)}
    </div>
  );
}

function DoctorFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const doctors = useDoctorsQuery();
  const options = useMemo(() => [{ value: '', label: 'Tất cả' }, ...(doctors.data?.items ?? []).map((d) => ({ value: d.id, label: d.displayName ?? d.fullName }))], [doctors.data]);
  return (
    <Field id="register-doctor" label="Bác sĩ" className="w-[240px]">
      <Combobox id="register-doctor" value={value} options={options} onChange={onChange} placeholder="Tất cả" />
    </Field>
  );
}

/** Các cột `from` đến `to` của sổ, kèm hàng số cột như mẫu giấy. Bản in giữ chiều cao dòng đều để hai nửa sổ dóng được với nhau. */
function RegisterTable({ columns, rows, from, to, printing = false }: { columns: string[]; rows: AntenatalRegisterRow[]; from: number; to: number; printing?: boolean }) {
  const border = printing ? 'border-slate-500' : 'border-slate-300';
  const shown = columns.slice(from, to);
  return (
    <table className={`w-full border-collapse leading-snug ${printing ? 'text-[11px]' : 'text-[13px] text-slate-900'}`}>
      <thead className={printing ? 'table-header-group' : 'sticky top-0 bg-slate-100 text-slate-700'}>
        <tr>
          {shown.map((c) => (
            <th key={c} scope="col" className={`border ${border} px-1.5 py-1.5 text-center align-bottom font-semibold`}>
              {c}
            </th>
          ))}
        </tr>
        <tr>
          {shown.map((c, i) => (
            <td key={c} className={`border ${border} p-0.5 text-center`}>
              {from + i + 1}
            </td>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.encounterId} className={`break-inside-avoid ${printing ? 'h-[15mm]' : ''}`}>
            {r.cells.slice(from, to).map((cell, i) => (
              <td key={i} className={`whitespace-pre-line border ${border} px-1.5 py-1.5 align-top break-words`}>
                {r.masked.includes(from + i) ? <Masked text={cell} printing={printing} /> : cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Masked({ text, printing }: { text: string; printing: boolean }) {
  if (printing) return <>{text}</>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-amber-800">
      <LockSimple size={13} weight="bold" aria-hidden="true" />
      {text}
    </span>
  );
}

const MARGIN_MM = 10;
const PAGE_RULE = buildPageRule(420, 297, { topMm: MARGIN_MM, rightMm: MARGIN_MM, bottomMm: MARGIN_MM, leftMm: MARGIN_MM });

/** Tờ in A3 ngang đúng mẫu: không dùng "Quản lý mẫu in" vì khổ giấy và đầu trang do mẫu quy định. */
function RegisterPrint({ data }: { data: AntenatalRegisterResponse }) {
  usePrintPageStyle(PAGE_RULE);
  const clinic = useClinicPrintHeaderQuery().data;
  return (
    <div className="print-area hidden print:block">
      {registerSheets(data.rows, data.firstPart, data.columns.length).map((sheet, i) => (
        <section key={i} className="print-sheet">
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">A3/CSYT</span>
            <span className="uppercase">{[clinic?.name, clinic?.branchName].filter(Boolean).join(' - ')}</span>
          </div>
          <h2 className="mb-3 mt-2 text-center text-lg font-semibold">{sheet.from === 0 ? 'SỔ KHÁM THAI' : 'SỔ KHÁM THAI (tiếp)'}</h2>
          <RegisterTable columns={data.columns} rows={sheet.rows} from={sheet.from} to={sheet.to} printing />
        </section>
      ))}
    </div>
  );
}
