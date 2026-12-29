import type { ReactNode } from 'react';
import type { ParaclinicalResultForm, ParaclinicalResultSection } from '@nexamed/shared';
import { resolveApiUrl } from '../../shared/api/client';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GrowthChartCard, GrowthLegend, GrowthSource } from './FetalGrowthCharts';
import { PRINT_CHART_KEYS, growthChart, type GrowthScan } from './growth-chart-model';
import {
  BIOMETRY_KEYS,
  BIOMETRY_LABELS,
  SURVEY_LABELS,
  SURVEY_STATUS_LABELS,
  biometryText,
  biometryValue,
  equivalentDays,
  isObstetricKind,
  massText,
  percentileOf,
  ultrasoundRows,
  weeksText,
  type UltrasoundKind,
  type UltrasoundMeasurements,
} from './ultrasound-model';

type ResultImage = ParaclinicalResultSection['images'][number];

export const ultrasoundTitle = (kind: UltrasoundKind): string => (isObstetricKind(kind) ? 'Kết quả siêu âm thai' : kind === 'GYNECOLOGY' ? 'Kết quả siêu âm phụ khoa' : 'Kết quả siêu âm nang noãn');

const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-1 mt-4 font-semibold">{children}</h2>;

function PaperTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <table className="w-full border-collapse text-[0.93em]">
      <thead className="table-header-group">
        <tr>
          {head.map((h) => (
            <th key={h} className="border border-slate-500 px-2 py-1 text-left font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="break-inside-avoid">
            {r.map((cell, j) => (
              <td key={j} className="border border-slate-500 px-2 py-1 align-top">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PaperInfo({ rows }: { rows: readonly { label: string; value: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
      {rows.map((r) => (
        <div key={r.label} className="min-w-0">
          <dt className="inline">{r.label}: </dt>
          <dd className="inline font-semibold [overflow-wrap:anywhere]">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Phần số đo trên phiếu: bảng số đo thai kèm bách phân vị, bảng khảo sát, khối bất thường và các dòng còn lại. `on` = ngày siêu âm. */
export function MeasurementsPaper({ m, on }: { m: UltrasoundMeasurements; on: string }) {
  const biometry = m.kind === 'NUCHAL' ? [] : BIOMETRY_KEYS.filter((key) => m.fetuses.some((f) => biometryValue(f, key) !== null));
  const many = m.fetuses.length > 1;
  const cells = (key: (typeof BIOMETRY_KEYS)[number]) =>
    m.fetuses.flatMap((f) => {
      const value = biometryValue(f, key);
      const days = equivalentDays(key, value);
      return [biometryText(key, value), percentileOf(key, m.gestationalDays, value)?.text ?? '', ...(many ? [] : [weeksText(days)])];
    });
  const surveys = m.fetuses.filter((f) => f.survey.length > 0);
  return (
    <>
      {biometry.length > 0 && (
        <>
          <Heading>Số đo</Heading>
          <PaperTable head={['Số đo', ...(many ? m.fetuses.flatMap((f) => [f.name ?? '', `Bách phân vị (WHO)`]) : ['Kết quả', 'Bách phân vị (WHO)', 'Tương ứng'])]} rows={biometry.map((key) => [BIOMETRY_LABELS[key], ...cells(key)])} />
        </>
      )}
      <PaperInfo rows={ultrasoundRows(m, on)} />
      {surveys.map((f) => (
        <div key={f.name ?? ''}>
          <Heading>{f.name ? `Khảo sát hình thái, ${f.name}` : 'Khảo sát hình thái'}</Heading>
          <PaperTable head={['Khảo sát', 'Kết quả', 'Ghi chú']} rows={f.survey.map((s) => [SURVEY_LABELS[s.part], SURVEY_STATUS_LABELS[s.status], s.note])} />
        </div>
      ))}
      {m.masses.length > 0 && (
        <>
          <Heading>Khối bất thường</Heading>
          <ul className="list-disc pl-5">
            {m.masses.map((x, i) => (
              <li key={i}>{massText(x)}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** Thân phiếu một kết quả siêu âm có ô số. */
export function UltrasoundResultBody({ form, section, m, on, children }: { form: ParaclinicalResultForm; section: ParaclinicalResultSection; m: UltrasoundMeasurements; on: string; children?: ReactNode }) {
  const day = (date: string): string => date.split('-').reverse().join('/');
  const info = [
    { label: 'Họ và tên', value: form.patientName },
    { label: 'Mã bệnh nhân', value: form.patientCode },
    { label: 'Ngày sinh', value: day(form.patientDob.slice(0, 10)) },
    { label: 'Bác sĩ chỉ định', value: form.doctorName ?? '' },
    { label: 'Tuổi thai', value: weeksText(m.gestationalDays) },
    { label: 'Dự sinh', value: m.dueDate ? day(m.dueDate) : '' },
  ].filter((r) => r.value !== '');
  return (
    <>
      <PaperInfo rows={info} />
      <MeasurementsPaper m={m} on={on} />
      {section.descriptionText && (
        <>
          <Heading>Mô tả</Heading>
          <p className="whitespace-pre-line leading-relaxed">{section.descriptionText}</p>
        </>
      )}
      {section.conclusionText && (
        <div className="break-inside-avoid">
          <Heading>Kết luận</Heading>
          <p className="whitespace-pre-line font-semibold leading-relaxed">{section.conclusionText}</p>
        </div>
      )}
      {children}
    </>
  );
}

export function PaperImages({ images, compact = false }: { images: readonly ResultImage[]; compact?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {images.map((img) => (
        <div key={img.id} className="break-inside-avoid overflow-hidden rounded border border-slate-300">
          <img src={resolveApiUrl(img.url)} alt={img.fileName} className={`${compact ? 'h-32' : 'h-48'} w-full object-contain`} />
        </div>
      ))}
    </div>
  );
}

/** Trang kèm phiếu: ảnh siêu âm đã chọn và biểu đồ tăng trưởng thai. */
export function UltrasoundAttachmentsPaper({ subtitle, images, scans }: { subtitle: string; images: readonly ResultImage[]; scans: readonly GrowthScan[] }) {
  const charts = scans.length > 0 ? PRINT_CHART_KEYS.map((key) => growthChart(key, scans)) : [];
  // Chỉ có một phần thì tên giấy đã nói đủ, không lặp lại ở đầu phần.
  const both = images.length > 0 && charts.length > 0;
  const title = both ? 'Hình ảnh và biểu đồ' : images.length > 0 ? 'Ảnh siêu âm' : 'Biểu đồ tăng trưởng thai';
  return (
    <PrintDocument documentType="IMAGING_RESULT" title={title} fixedTitle fixedFooter subtitle={subtitle}>
      {images.length > 0 && (
        <>
          {both && <Heading>Ảnh siêu âm</Heading>}
          <PaperImages images={images} compact={both} />
        </>
      )}
      {charts.length > 0 && (
        <>
          {both && <Heading>Biểu đồ tăng trưởng thai</Heading>}
          <GrowthLegend series={charts[0]!.series} />
          {/* Có cả ảnh thì thu nhỏ để đủ bốn ảnh, bốn biểu đồ trong một trang A4. */}
          <div className={`mt-1 grid grid-cols-2 gap-2.5 ${both ? 'mx-auto w-[86%]' : ''}`}>
            {charts.map((chart) => (
              <GrowthChartCard key={chart.key} chart={chart} />
            ))}
          </div>
          <div className="mt-1.5">
            <GrowthSource />
          </div>
        </>
      )}
    </PrintDocument>
  );
}
