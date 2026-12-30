import { useContext, type CSSProperties, type ReactNode } from 'react';
import type { ClinicPrintHeader, PrintDocumentType, PrintPaperSize, PrintTemplateConfig, ResolvedPrintTemplate } from '@nexamed/shared';
import { resolveApiUrl } from '../api/client';
import { useClinicPrintHeaderQuery } from './clinic-print-header.queries';
import { usePrintPaperChoice } from './print-paper-choice';
import { PrintPortal, PrintStackContext } from './PrintPortal';
import { PrintPreviewContext } from './print-preview.context';
import { buildPageRule, usePrintPageStyle } from './print-page-style';
import { useResolvedPrintTemplate } from './print-template.queries';

export interface PrintSignature {
  label: string;
  /** Có tên → in tên người ký dưới nhãn; không có → để trống cho người ký tay (kèm "(Ký, ghi rõ họ tên)" nếu bản mẫu bật). */
  name?: string | null;
  /** In cả "(Ký, ghi rõ họ tên)" phía trên tên người ký (mẫu đơn thuốc của Thông tư 26/2025). */
  hintWithName?: boolean;
  /** Câu hướng dẫn riêng ngay dưới nhãn, thay "(Ký, ghi rõ họ tên)"; có `name` thì tên in dưới chỗ ký. */
  hint?: string;
}

export interface PrintRenderContext {
  paperSize: PrintPaperSize;
  /** `true` với giấy cuộn K80 (72mm) — nội dung xếp 1 cột, không bảng nhiều cột. */
  compact: boolean;
  /** Cấu hình bản mẫu đang áp (đã chọn khổ giấy) — chứng từ có công tắc riêng (vd. `prescriptionInfo` của đơn thuốc) đọc ở đây. */
  config: PrintTemplateConfig;
}

export interface PrintHeadContext {
  clinicHeader: ClinicPrintHeader;
  config: PrintTemplateConfig;
  /** Tiêu đề đã áp bản mẫu. */
  title: string;
}

/**
 * Hệ số thu/phóng nội dung theo khổ giấy (CSS `zoom`) — các thân chứng từ viết bằng cỡ chữ Tailwind cố định (px), thu
 * lại để vừa A5/K80 mà không phải viết bố cục riêng từng khổ cho thân bảng.
 */
const PAPER_ZOOM: Record<PrintPaperSize, number> = { A4: 1, A5: 0.88, A5_LANDSCAPE: 0.88, K80: 0.82, LABEL_35X22: 1, LABEL_50X30: 1, LABEL_70X40: 1, LABEL_60X40: 1 };

const EMPTY_HEADER: ClinicPrintHeader = { name: '', branchName: null, address: null, phone: null, taxCode: null, printLogoUrl: null, logoUrl: null };

/** Dự phòng CHỈ trong khoảnh khắc trước khi `GET print-templates/resolved` nạp xong (app luôn nạp sớm ở `AppShell`). */
function fallbackTemplate(documentType: PrintDocumentType): ResolvedPrintTemplate {
  return {
    documentType,
    paperSize: 'A4',
    widthMm: 210,
    heightMm: 297,
    options: [],
    config: {
      margins: { topMm: 12, rightMm: 12, bottomMm: 12, leftMm: 12 },
      header: { showLogo: true, showClinicName: true, showBranchName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true },
      title: { text: '' },
      footer: { note: '', showSignature: true, showSignatureHint: true },
      copies: { count: 1, labels: [] },
    },
  };
}

/**
 * Khung in DÙNG CHUNG cho mọi chứng từ ("Quản lý mẫu in", docs/DECISIONS.md #211): đầu trang, tiêu đề, cuối trang,
 * chữ ký, số liên, khổ giấy/lề (`@page`) đều lấy từ BẢN MẪU MẶC ĐỊNH của chứng từ (`documentType`) — chứng từ chỉ
 * cung cấp phần thân (`children`), tiêu đề mặc định, dòng phụ và nhãn các ô ký.
 *
 * Mặc định ẨN trên màn hình, chỉ hiện khi in (`display="print"`); `display="screen"` cho nơi cần hiện sẵn trên màn
 * hình (hộp thoại xem phiếu). Các liên thứ 2, 3 luôn chỉ hiện khi in. Nhận dữ liệu qua props, không tự gọi API
 * nghiệp vụ (chỉ đọc bản mẫu + đầu trang phòng khám đã nạp sẵn).
 */
export function PrintDocument({
  documentType,
  title,
  fixedTitle = false,
  subtitle,
  signatures,
  signatureDateText,
  display = 'print',
  branchId,
  headerAside,
  afterSignature,
  landscape = false,
  renderHead,
  zoomByPaper,
  fillPage = false,
  copyLabels,
  fixedFooter = false,
  noticeInBody = false,
  children,
}: {
  documentType: PrintDocumentType;
  /** Tiêu đề mặc định — bị `config.title.text` của bản mẫu ghi đè nếu có (trừ khi `fixedTitle`). */
  title: string;
  /** Tiêu đề do quy định bắt buộc (vd. "ĐƠN THUỐC “N”" của Thông tư 26/2025) — KHÔNG cho `config.title.text` của bản mẫu ghi đè. */
  fixedTitle?: boolean;
  /** Dòng phụ dưới tiêu đề (số chứng từ, ngày giờ...). */
  subtitle?: ReactNode;
  signatures?: PrintSignature[];
  /** Dòng ngày tháng phía trên cụm chữ ký ("Ngày 01 tháng 10 năm 2026"). */
  signatureDateText?: string;
  display?: 'print' | 'screen';
  /**
   * Chi nhánh CỦA CHỨNG TỪ — quyết định tên/địa chỉ/SĐT chi nhánh ở đầu phiếu (docs/DECISIONS.md #233). Bỏ trống = chi nhánh đang làm việc,
   * đúng với mọi chứng từ chỉ mở được trong chi nhánh hiện hành; chỉ phiếu điều chuyển truyền chi nhánh GỬI.
   */
  branchId?: string | null;
  /** Góc phải đầu trang (vd. "Mã đơn thuốc"); giấy cuộn K80 thì xuống dưới thông tin phòng khám. Luôn in, không phụ thuộc công tắc đầu trang của bản mẫu. */
  headerAside?: ReactNode;
  /** Phần in SAU cụm chữ ký (các dòng cuối đơn thuốc, mã vạch). */
  afterSignature?: (context: PrintRenderContext) => ReactNode;
  /** Xoay ngang khổ A4 cho bảng nhiều cột (báo cáo); khổ khác giữ nguyên. */
  landscape?: boolean;
  /** Đầu trang + tiêu đề riêng của chứng từ (vd. phiếu hướng dẫn dùng thuốc) thay cho khối dùng chung; vẫn phải theo các công tắc ở `config.header`. */
  renderHead?: (context: PrintHeadContext) => ReactNode;
  /** Hệ số cỡ chữ riêng theo khổ giấy, thay cho mức chung `PAPER_ZOOM`. */
  zoomByPaper?: Partial<Record<PrintPaperSize, number>>;
  /** Kéo nội dung cao hết trang (cột dọc) để thân chứng từ đẩy được dòng cuối xuống chân trang. */
  fillPage?: boolean;
  /** Số liên do quy định (thay `config.copies`): mỗi phần tử một liên, chữ không rỗng thì in "Liên n: …" ở góc phải đầu trang. */
  copyLabels?: readonly string[];
  /** Chứng từ mượn bản mẫu của loại khác: bỏ ghi chú cuối trang và luôn có ô ký, không theo `config.footer`. */
  fixedFooter?: boolean;
  /** Thân chứng từ tự in `config.notice` (giấy cam kết đánh số từng điều) nên khung không in lại ở cuối. */
  noticeInBody?: boolean;
  children: ReactNode | ((context: PrintRenderContext) => ReactNode);
}) {
  const preview = useContext(PrintPreviewContext);
  const inStack = useContext(PrintStackContext);
  const resolved = useResolvedPrintTemplate(documentType);
  const headerQuery = useClinicPrintHeaderQuery(branchId);

  // Khổ giấy người dùng chọn CHO LẦN IN NÀY (nút "In ▾") — bỏ qua ở xem trước của Quản lý mẫu in; không chọn thì dùng bản mặc định.
  const paperChoice = usePrintPaperChoice((s) => s.choice[documentType]);
  const chosen = paperChoice ? resolved?.options.find((o) => o.paperSize === paperChoice) : undefined;
  const template: ResolvedPrintTemplate =
    preview?.template ??
    (resolved && chosen ? { ...resolved, paperSize: chosen.paperSize, widthMm: chosen.widthMm, heightMm: chosen.heightMm, config: chosen.config } : resolved) ??
    fallbackTemplate(documentType);
  const clinicHeader = preview?.clinicHeader ?? headerQuery.data ?? EMPTY_HEADER;
  const { config, paperSize } = template;
  const compact = paperSize === 'K80';
  const visibleOnScreen = preview !== null || display === 'screen';

  const rotated = landscape && paperSize === 'A4' && template.heightMm !== null;
  const widthMm = rotated ? template.heightMm! : template.widthMm;
  const heightMm = rotated ? template.widthMm : template.heightMm;
  usePrintPageStyle(buildPageRule(widthMm, heightMm, config.margins));

  const copyCount = copyLabels?.length ?? config.copies.count;
  const sheetStyle = {
    '--sheet-width': `${widthMm}mm`,
    '--sheet-min-height': heightMm ? `${heightMm}mm` : 'auto',
    '--sheet-pad': `${config.margins.topMm}mm ${config.margins.rightMm}mm ${config.margins.bottomMm}mm ${config.margins.leftMm}mm`,
  } as CSSProperties;

  const resolvedTitle = (!fixedTitle && config.title.text.trim()) || title;
  const body = typeof children === 'function' ? children({ paperSize, compact, config }) : children;
  const { header, footer } = config;
  const zoom = zoomByPaper?.[paperSize] ?? PAPER_ZOOM[paperSize];
  // Trừ 1 mm để làm tròn số không đẩy sang trang trắng.
  const fillStyle: CSSProperties =
    fillPage && heightMm ? { display: 'flex', flexDirection: 'column', minHeight: `${(heightMm - config.margins.topMm - config.margins.bottomMm - 1) / zoom}mm` } : {};
  const showSignatures = (fixedFooter || footer.showSignature) && signatures !== undefined && signatures.length > 0;

  const sheet = (
    <div className={`print-area ${visibleOnScreen ? '' : 'hidden print:block'}`}>
      {Array.from({ length: copyCount }, (_, copyIndex) => (
        <section
          key={copyIndex}
          className={`print-sheet text-sm ${visibleOnScreen ? 'print-sheet-screen' : ''} ${copyIndex > 0 ? 'hidden print:block' : ''}`}
          style={sheetStyle}
        >
          <div style={{ zoom, ...fillStyle }}>
            {!copyLabels && copyCount > 1 && <p className="mb-1 text-right text-xs font-semibold uppercase text-slate-500">{config.copies.labels[copyIndex]?.trim() || `Liên ${copyIndex + 1}`}</p>}

            {renderHead ? (
              renderHead({ clinicHeader, config, title: resolvedTitle })
            ) : (
              <>
            {/* Đầu trang */}
            <div className={compact ? 'text-center' : 'flex items-center gap-4'}>
              {header.showLogo && clinicHeader.printLogoUrl && (
                <img src={resolveApiUrl(clinicHeader.printLogoUrl)} alt="" className={compact ? 'mx-auto mb-1 h-12 w-auto max-w-full object-contain' : 'h-16 w-auto max-w-[45%] flex-shrink-0 object-contain'} />
              )}
              <div className="min-w-0 flex-1">
                {header.showClinicName && clinicHeader.name && <p className={`break-words font-bold uppercase ${compact ? 'text-sm' : 'text-lg'}`}>{clinicHeader.name}</p>}
                {/* Dòng tên chi nhánh chỉ có khi công ty ≥ 2 chi nhánh (server trả null khi 1 chi nhánh → bản in không đổi). In được nhiều dòng, không cắt chữ. */}
                {header.showBranchName && clinicHeader.branchName && <p className={`break-words font-bold ${compact ? 'text-xs' : 'text-base'}`}>{clinicHeader.branchName}</p>}
                {header.showAddress && clinicHeader.address && <p className={compact ? 'text-xs' : 'text-sm'}>Địa chỉ: {clinicHeader.address}</p>}
                {header.showPhone && clinicHeader.phone && <p className={compact ? 'text-xs' : 'text-sm'}>Điện thoại: {clinicHeader.phone}</p>}
                {header.showTaxCode && clinicHeader.taxCode && <p className={compact ? 'text-xs' : 'text-sm'}>Mã số thuế: {clinicHeader.taxCode}</p>}
              </div>
              {(headerAside || copyLabels?.[copyIndex]) && (
                <div className={compact ? 'mt-1 text-xs' : 'flex-shrink-0 self-start text-right text-sm'}>
                  {headerAside}
                  {copyLabels?.[copyIndex] && (
                    <p className="text-xs">
                      Liên {copyIndex + 1}: {copyLabels[copyIndex]}
                    </p>
                  )}
                </div>
              )}
            </div>
            {header.showDivider && <div className={`mt-3 ${compact ? 'border-t border-dashed border-slate-500' : 'border-t-2 border-slate-800'}`} />}

            {/* Tiêu đề + dòng phụ */}
            <h1 className={`text-center font-bold uppercase tracking-wide ${compact ? 'mt-3 text-base' : paperSize === 'A4' ? 'mt-6 text-2xl' : 'mt-4 text-xl'}`}>{resolvedTitle}</h1>
            {subtitle && <div className="text-center text-sm">{subtitle}</div>}
              </>
            )}

            {/* Thân chứng từ */}
            {body}

            {/* Khuyến cáo / lưu ý (tuỳ chọn, sửa được ở Quản lý mẫu in) — chỉ chứng từ có khối này (vd. Kết quả xét nghiệm) */}
            {!noticeInBody && config.notice?.show && config.notice.text.trim() !== '' && (
              <div className="mt-3 break-inside-avoid text-[0.82em] leading-relaxed text-slate-600">
                {config.notice.title.trim() !== '' && <p className="font-bold text-slate-800">{config.notice.title.trim()}:</p>}
                {config.notice.text
                  .split('\n')
                  .filter((line) => line.trim() !== '')
                  .map((line, index) => (
                    <p key={index}>{line.trim()}</p>
                  ))}
              </div>
            )}

            {/* Cuối trang */}
            {!renderHead && !fixedFooter && footer.note.trim() && <p className="mt-4 border-l-2 border-slate-400 pl-2 text-sm italic">{footer.note.trim()}</p>}
            {showSignatures && (
              <div className={`${compact ? 'mt-4' : 'mt-10'} break-inside-avoid`}>
                {/* Dòng ngày tháng nằm CÙNG lưới với các ô ký, căn giữa trên ô ký cuối (ô bên phải) — trước đây căn sát lề phải nên lệch so với tên người ký. */}
                <div
                  className={`grid text-center text-sm ${signatures.length === 1 && !compact ? 'ml-auto w-56' : ''}`}
                  style={{ gridTemplateColumns: `repeat(${compact ? 1 : signatures.length}, minmax(0, 1fr))`, gap: compact ? '1rem' : '0.5rem' }}
                >
                  {signatureDateText && (
                    <p className="mb-1 italic" style={{ gridColumn: compact ? 1 : signatures.length, gridRow: 1 }}>
                      {signatureDateText}
                    </p>
                  )}
                  {signatures.map((s, index) => (
                    <div key={s.label} style={compact ? undefined : { gridColumn: index + 1, gridRow: 2 }}>
                      <p className="font-semibold">{s.label}</p>
                      {s.hint ? (
                        <>
                          <p className="mb-14 text-xs">{s.hint}</p>
                          {s.name && <p className="font-semibold">{s.name}</p>}
                        </>
                      ) : s.name ? (
                        <>
                          {s.hintWithName && footer.showSignatureHint && <p className="text-xs">(Ký, ghi rõ họ tên)</p>}
                          <p className={`font-semibold ${compact ? 'mt-8' : 'mt-14'}`}>{s.name}</p>
                        </>
                      ) : (
                        <p className={`${compact ? 'mt-8' : 'mt-14'} text-xs text-slate-500`}>{fixedFooter || footer.showSignatureHint ? '(Ký, ghi rõ họ tên)' : ''}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {afterSignature?.({ paperSize, compact, config })}
          </div>
        </section>
      ))}
    </div>
  );
  return <PrintPortal active={!visibleOnScreen && !inStack}>{sheet}</PrintPortal>;
}
