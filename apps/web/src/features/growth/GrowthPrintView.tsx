import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQueries } from '@tanstack/react-query';
import type { GrowthBand, GrowthIndicator, PatientGrowthResponse } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { formatPrintDateTime } from '../../shared/format/print-date';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GrowthChart } from '../../shared/ui/GrowthChart';
import { growthReferenceCurveOptions } from './growth.queries';
import { formatAgeBetween, formatDayMonthYear } from './growth-format';
import { BAND_INDICATORS, BAND_LABELS, GROWTH_FOOTER_NOTE, GROWTH_PRINT_INDICATORS, SEX_LABEL, buildChartPlan, buildTableRows, indicatorNames, itemsInBand, indicatorUnit } from './growth-model';

const MAX_TABLE_ROWS = 4;

/** Chỉ số in theo dải: 0–5 tuổi in 4 biểu đồ (không in BMI), 5–19 tuổi in cả 3. */
export function printIndicators(band: GrowthBand): readonly GrowthIndicator[] {
  return band === '0-5' ? GROWTH_PRINT_INDICATORS : BAND_INDICATORS['5-19'];
}

/**
 * Tờ in "Biểu đồ tăng trưởng" (A4, loại chứng từ REPORT như "Diễn biến"): người bệnh, các biểu đồ WHO của dải đang xem, 4 lần đo gần nhất, chỗ ký bác sĩ. Chỉ được dựng SAU khi người dùng bấm In —
 * mới nạp các đường chuẩn (lưu đệm cả ngày); nạp xong (kể cả lỗi) gọi `onReady` đúng một lần để mở hộp in, và vẽ ra `document.body` để trình duyệt lấy đủ trang.
 */
export function GrowthPrintView({
  data,
  band,
  corrected,
  patientName,
  patientCode,
  printedBy,
  printedAt,
  onReady,
}: {
  data: PatientGrowthResponse;
  band: GrowthBand;
  corrected: boolean;
  patientName: string;
  patientCode: string;
  printedBy: string;
  printedAt: string;
  onReady: () => void;
}) {
  const { tenantId } = useAppConfig();
  const sex = data.sex;
  const items = itemsInBand(data.items, band);
  const plans = sex === null ? [] : printIndicators(band).map((indicator) => buildChartPlan({ indicator, band, sex, items, corrected, dob: data.dob }));
  const curves = useQueries({ queries: plans.map((plan) => growthReferenceCurveOptions(tenantId, plan.referenceQuery)) });
  const settled = curves.every((c) => !c.isPending);
  const fired = useRef(false);
  // Giữ `onReady` mới nhất trong ref để effect chỉ phụ thuộc `settled`.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => {
    if (!settled) return;
    // Chờ React vẽ xong các biểu đồ rồi mới mở hộp in. Cờ `fired` đặt TRONG hàm hẹn giờ (không phải lúc đăng ký): effect bị huỷ rồi chạy lại
    // (StrictMode ở dev) thì hẹn giờ cũ bị xoá và hẹn giờ mới vẫn chạy, không để lọt mất lần in.
    const timer = setTimeout(() => {
      if (fired.current) return;
      fired.current = true;
      onReadyRef.current();
    }, 150);
    return () => clearTimeout(timer);
  }, [settled]);

  if (sex === null) return null;
  const rows = buildTableRows(items.slice(0, MAX_TABLE_ROWS), band, data.dob);
  const latestDate = items[0]?.measuredOn;
  const patientLine = [patientName, SEX_LABEL[sex], `Ngày sinh ${formatDayMonthYear(data.dob)}`, `Mã BN: ${patientCode}`].join(' · ');

  return createPortal(
    <PrintDocument
      documentType="REPORT"
      title="BIỂU ĐỒ TĂNG TRƯỞNG"
      fixedTitle
      subtitle={
        <p className="text-xs text-slate-700">
          Chuẩn WHO {band === '0-5' ? '2006' : '2007'} · {BAND_LABELS[band]}
          {latestDate ? ` · lần đo gần nhất ${formatDayMonthYear(latestDate)} (${formatAgeBetween(data.dob, latestDate)})` : ''}
        </p>
      }
      signatures={[{ label: 'Bác sĩ khám bệnh' }]}
    >
      <p className="mt-3 rounded border border-slate-400 px-2.5 py-1.5 text-[13px] font-semibold">{patientLine}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {plans.map((plan, i) => (
          <section key={plan.indicator} className="break-inside-avoid rounded border border-slate-400 p-2">
            <h3 className="text-[12.5px] font-bold text-slate-900">
              {plan.title} <span className="font-medium text-slate-600">({indicatorUnit(plan.indicator)})</span>
            </h3>
            <p className="text-[10.5px] text-slate-600">{plan.subtitle}</p>
            <GrowthChart curve={curves[i]?.data?.points ?? null} points={plan.points} xMin={plan.xMin} xMax={plan.xMax} ticks={plan.ticks} xLabel={plan.xLabel} ariaLabel={`${plan.title}, ${plan.subtitle}`} size="compact" />
          </section>
        ))}
      </div>
      <table className="mt-3 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-slate-400 text-left">
            <th className="px-1 py-0.5 font-bold">Ngày đo</th>
            <th className="px-1 py-0.5 font-bold">Tuổi</th>
            <th className="px-1 py-0.5 text-right font-bold">Cân nặng (kg)</th>
            <th className="px-1 py-0.5 text-right font-bold">{band === '0-5' ? 'Chiều dài (cm)' : 'Chiều cao (cm)'}</th>
            {band === '0-5' && <th className="px-1 py-0.5 text-right font-bold">Vòng đầu (cm)</th>}
            {BAND_INDICATORS[band].map((id) => (
              <th key={id} className="px-1 py-0.5 text-right font-bold">
                Z {indicatorNames(id, band).short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-slate-200">
              <td className="px-1 py-0.5">{row.date}</td>
              <td className="px-1 py-0.5">{row.age}</td>
              <td className="px-1 py-0.5 text-right">{row.weight}</td>
              <td className="px-1 py-0.5 text-right">{row.length}</td>
              {band === '0-5' && <td className="px-1 py-0.5 text-right">{row.head}</td>}
              {row.zs.map((z) => (
                <td key={z.indicator} className={`px-1 py-0.5 text-right ${z.tone && z.tone !== 'normal' ? 'font-bold' : ''}`}>
                  {z.text}
                  {z.tone && z.tone !== 'normal' ? (z.text.startsWith('+') ? ' ▲' : ' ▼') : ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[10.5px] italic text-slate-600">{GROWTH_FOOTER_NOTE}</p>
      <p className="mt-1 text-[11px] text-slate-600">
        In lúc {formatPrintDateTime(printedAt)} bởi {printedBy}
      </p>
    </PrintDocument>,
    document.body,
  );
}
