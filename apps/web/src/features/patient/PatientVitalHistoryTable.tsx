import type { ReactNode } from 'react';
import { Heartbeat } from '@phosphor-icons/react';
import type { PatientVitalSignHistoryItem } from '@nexamed/shared';
import { classifyBmi } from '../encounter/clinical-display';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';

const TEMPERATURE_WARNING_C = 38.5;

/**
 * `measuredAt` (ISO UTC) → `DD/MM/YYYY` giờ Việt Nam (UTC+7) — cùng kỹ thuật cộng offset cố định đã
 * dùng ở `EncounterHistoryDetailDialog.tsx`/`DoctorEndShiftDialog.tsx` (không import được
 * `packages/core` từ `apps/web`, mỗi nơi tự viết bản nhỏ ổn định — chấp nhận trùng thay vì đổi kiến
 * trúc, cùng lý do `calculateAgeYears` ở `patient-form.utils.ts`).
 */
function formatVisitDate(iso: string): string {
  const vn = new Date(new Date(iso).getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}/${vn.getUTCFullYear()}`;
}

function computeBmi(weightGram: number | null, heightMm: number | null): number | null {
  if (weightGram === null || heightMm === null || heightMm === 0) return null;
  return weightGram / 1000 / (heightMm / 1000) ** 2;
}

/** Bảy cột số để so sánh qua các lượt khám nên dùng bảng kẻ ô (ui-guidelines 9i). */
const COLUMNS: DataTableColumn<PatientVitalSignHistoryItem>[] = [
  { key: 'date', header: 'Ngày khám', align: 'center', nowrap: true, cell: (v) => formatVisitDate(v.measuredAt) },
  { key: 'weight', header: 'Cân nặng', align: 'right', nowrap: true, cell: (v) => (v.weightGram !== null ? `${(v.weightGram / 1000).toFixed(1)} kg` : '—') },
  { key: 'height', header: 'Chiều cao', align: 'right', nowrap: true, cell: (v) => (v.heightMm !== null ? `${Math.round(v.heightMm / 10)} cm` : '—') },
  {
    key: 'bmi',
    header: 'BMI',
    align: 'center',
    nowrap: true,
    cell: (v) => {
      const bmi = computeBmi(v.weightGram, v.heightMm);
      if (bmi === null) return '—';
      const bmiClass = classifyBmi(bmi);
      return <StatusBadge tone={bmiClass.tier === 'danger' ? 'danger' : bmiClass.tier === 'caution' ? 'warning' : 'success'}>{`${bmi.toFixed(1)} · ${bmiClass.label}`}</StatusBadge>;
    },
  },
  { key: 'bp', header: 'Huyết áp', align: 'right', nowrap: true, cell: (v) => (v.bpSystolic !== null && v.bpDiastolic !== null ? `${v.bpSystolic}/${v.bpDiastolic}` : '—') },
  {
    key: 'temperature',
    header: 'Nhiệt độ',
    align: 'right',
    nowrap: true,
    cell: (v) => (v.temperatureC === null ? '—' : v.temperatureC >= TEMPERATURE_WARNING_C ? <StatusBadge tone="warning">{`${v.temperatureC}°C`}</StatusBadge> : `${v.temperatureC}°C`),
  },
  { key: 'pulse', header: 'Mạch', align: 'right', nowrap: true, cell: (v) => (v.pulse !== null ? `${v.pulse} lần/p` : '—') },
  { key: 'spo2', header: 'SpO2', align: 'right', nowrap: true, cell: (v) => (v.spo2 !== null ? `${v.spo2}%` : '—') },
];

/**
 * Bảng "Sinh hiệu theo lượt khám" (trang "Hồ sơ bệnh nhân") — CHỈ XEM, dùng lại đúng
 * `recentVitalSigns` đã fetch một lần (không gọi API riêng). Sinh hiệu luôn ghi tại lượt khám, sửa
 * ở đây không có ý nghĩa (đúng thiết kế đã duyệt).
 */
export function PatientVitalHistoryTable({
  vitalSigns,
  tools,
  chartView,
}: {
  vitalSigns: PatientVitalSignHistoryItem[];
  /** Thay dòng "Chỉ xem…" ở đầu thẻ bằng công cụ (nút chuyển Bảng / Biểu đồ…) — chỉ truyền khi người xem có quyền xem biểu đồ (`PatientVitalSection`). */
  tools?: ReactNode;
  /** Có thì hiện thay cho bảng (chế độ Biểu đồ). */
  chartView?: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Heartbeat size={16} weight="fill" className="text-blue-600" aria-hidden="true" />
          Sinh hiệu theo lượt khám
        </h2>
        {tools ?? <span className="text-[11px] font-medium text-slate-400">Chỉ xem — ghi nhận tại từng lượt khám</span>}
      </div>

      {chartView ? (
        chartView
      ) : vitalSigns.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-400">Chưa có sinh hiệu nào được ghi nhận.</p>
      ) : (
        <DataTable ariaLabel="Sinh hiệu theo lượt khám" entry bare columns={COLUMNS} rows={vitalSigns} getRowKey={(v) => v.id} />
      )}
    </section>
  );
}
