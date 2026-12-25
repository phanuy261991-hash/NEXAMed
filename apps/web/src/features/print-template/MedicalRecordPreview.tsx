import '@fontsource/tinos/400.css';
import '@fontsource/tinos/400-italic.css';
import '@fontsource/tinos/700.css';
import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { PrintTemplateConfig } from '@nexamed/shared';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { PrintPreviewContext, PrintPreviewProvider } from '../../shared/print/print-preview.context';
import { usePrintPageStyle } from '../../shared/print/print-page-style';
import { DEFAULT_RECORD_FORM } from '../../shared/print/record-bundle';
import { MS15_SAMPLE_CSS, fitMs15Pages } from './ms15-sample.generated';
import { buildMs15SamplePages, type Ms15SampleOptions } from './ms15-sample-pages';

/** Lề của mẫu MS 15/BV-01 trên khổ A4 — khớp `@page ms15` của bản in. */
const MS15_MARGIN = '12mm 6.9mm 9mm 15.3mm';
const MS15_SHEET_STYLE = { '--sheet-width': '210mm', '--sheet-min-height': '297mm', '--sheet-pad': MS15_MARGIN } as CSSProperties;

/** Dựng ngoài màn hình ở đúng kích thước thật (khung xem trước đang thu nhỏ) rồi mới đưa vào tờ giấy. */
function fitPages(pages: [string, string]): string[] {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-10000px;top:0;width:709px;visibility:hidden';
  host.innerHTML = `<style>${MS15_SAMPLE_CSS}</style>${pages.join('')}`;
  document.body.appendChild(host);
  try {
    fitMs15Pages(host);
    return Array.from(host.querySelectorAll('.ms15'), (page) => page.outerHTML);
  } finally {
    host.remove();
  }
}

function useFittedPages(options: Ms15SampleOptions): string[] {
  const [first, second] = buildMs15SamplePages(options);
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    const run = () => {
      if (active) setPages(fitPages([first, second]));
    };
    // Font Tinos tải xong mới đo được số dòng đúng; tải lỗi thì vẫn hiện bằng font có chân sẵn có.
    void Promise.all(['400 15px Tinos', 'italic 400 15px Tinos', '700 15px Tinos'].map((font) => document.fonts.load(font, 'Bệnh án'))).then(run, run);
    return () => {
      active = false;
    };
  }, [first, second]);
  return pages;
}

const TH = 'border border-slate-300 px-2 py-1';

function SampleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="mt-2 w-full border-collapse border border-slate-300 text-[11px]">
      <thead>
        <tr className="bg-slate-50 text-left">
          {head.map((h) => (
            <th key={h} className={TH}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, r) => (
          <tr key={r}>
            {cells.map((c, i) => (
              <td key={head[i]} className={TH}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PATIENT_LINE = 'LÝ THỊ HOÀI THƯƠNG · Mã BN BN2610000123 · Số lưu trữ LT2026-000042';

const ATTACHED_SHEETS: { key: 'includeParaclinical' | 'includePrescriptions'; title: string; subtitle: ReactNode; body: ReactNode }[] = [
  {
    key: 'includeParaclinical',
    title: 'Phiếu kết quả xét nghiệm',
    subtitle: PATIENT_LINE,
    body: (
      <>
        <SampleTable
          head={['Chỉ số', 'Kết quả', 'Khoảng tham chiếu', 'Đơn vị']}
          rows={[
            ['Bạch cầu', <span key="wbc" className="font-semibold underline">11,2</span>, '4,0 – 10,0', 'G/L'],
            ['Hemoglobin', '132', '120 – 150', 'g/L'],
          ]}
        />
        <p className="mt-1 text-[12px]">
          <strong>Kết luận:</strong> Bạch cầu tăng nhẹ.
        </p>
      </>
    ),
  },
  {
    key: 'includePrescriptions',
    title: 'Đơn thuốc',
    subtitle: (
      <>
        {PATIENT_LINE}
        <br />
        Chẩn đoán: J20.9 Viêm phế quản cấp
      </>
    ),
    body: (
      <SampleTable
        head={['Tên thuốc', 'Liều dùng', 'Số lượng']}
        rows={[
          ['Amoxicillin 500 mg', 'Sáng 1 – Tối 1', '14 viên'],
          ['Acetylcysteine 200 mg', 'Sáng 1 – Chiều 1', '14 gói'],
        ]}
      />
    ),
  },
];

/**
 * Xem trước bộ bệnh án một lượt khám (docs/DECISIONS.md #348). Bệnh án do MÁY CHỦ dựng (`renderEncounterMedicalRecordHtml`), nên hai trang mẫu ở đây lấy nguyên văn từ chính hàm đó:
 * `ms15-sample.generated.ts` do test `apps/api/src/infrastructure/pdf/ms15-sample.spec.ts` sinh và kiểm khớp. Trang kèm theo dùng khung in chung.
 */
export function MedicalRecordPreview() {
  const preview = useContext(PrintPreviewContext);
  const config = preview?.template.config;
  const header = preview?.clinicHeader;
  const pages = useFittedPages({
    form: config?.recordForm ?? DEFAULT_RECORD_FORM,
    clinicName: [header?.name, header?.branchName].filter(Boolean).join(' – '),
    showInsurance: config?.insurance?.show === true,
    showDeclined: config?.recordBundle?.includeDeclined !== false,
  });
  // "In thử": vùng in của trình duyệt định vị tuyệt đối nên `@page ms15` có tên không ăn — dùng lề của mẫu cho cả lần in thử. Kèm lề đang soạn để đăng ký lại SAU các trang kèm khi lề đổi.
  usePrintPageStyle(`@page { size: A4; margin: ${MS15_MARGIN}; } /* ${JSON.stringify(config?.margins)} */`);
  if (!preview || !config) return null;

  const attached = ATTACHED_SHEETS.filter((s) => config.recordBundle?.[s.key] !== false);
  /** Ghi chú cuối chỉ in một lần, sau trang kèm cuối cùng. */
  const configFor = (index: number): PrintTemplateConfig => (index === attached.length - 1 ? config : { ...config, footer: { ...config.footer, note: '' } });
  return (
    <div className="print-stack flex flex-col gap-4 print:block">
      <style>{MS15_SAMPLE_CSS}</style>
      {pages.map((html, i) => (
        <div key={i} className="print-area">
          <div className="print-sheet print-sheet-screen" style={MS15_SHEET_STYLE} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      ))}
      {attached.map((sheet, i) => (
        <PrintPreviewProvider key={sheet.key} value={{ ...preview, template: { ...preview.template, config: configFor(i) } }}>
          <PrintDocument documentType="MEDICAL_RECORD" title={sheet.title} fixedTitle subtitle={<p className="text-[12px] text-slate-600">{sheet.subtitle}</p>}>
            {sheet.body}
          </PrintDocument>
        </PrintPreviewProvider>
      ))}
    </div>
  );
}
