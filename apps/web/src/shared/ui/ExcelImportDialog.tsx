import { useRef, useState, type ReactNode } from 'react';
import { CheckCircle, DownloadSimple, FileXls, UploadSimple, Warning, X, Check } from '@phosphor-icons/react';
import type { ImportColumnInfo, ImportDecisions, ImportInspectResponse, ImportMappings, ImportMappingView, ImportSuspectGroup } from '@nexamed/shared';
import { ApiError } from '../api/client';
import { downloadCsv } from '../format/csv';
import type { ImportInput, ImportParams } from '../api/import-file';
import { Button } from './Button';
import { ImportMappingStep } from './ImportMappingStep';
import { countPending, initialChoices } from './import-mapping';
import { ModalHeader } from './ModalHeader';
import { TabBar } from './TabBar';
import { TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass, type CellAlign } from './table-style';

type Step = 1 | 2 | 3 | 4;
export type ImportTabId = 'existing' | 'suspect' | 'errors' | 'valid' | 'newCatalog';
type TabId = ImportTabId;

const STEPS = ['File và cột', 'Ghép tên', 'Xem trước', 'Kết quả'];

const DEFAULT_TABS: Record<TabId, string> = { existing: 'Đã có sẵn', suspect: 'Nghi trùng', errors: 'Lỗi', valid: 'Hợp lệ', newCatalog: 'Danh mục mới' };
/** Số nhóm nghi trùng hiện sẵn trước khi bấm "Xem tất cả" (đúng mockup). */
const SUSPECT_PREVIEW_GROUPS = 2;
const DEFAULT_TILES: [string, string, string] = ['Dòng hợp lệ', 'Đã có sẵn, bỏ qua', 'Dòng lỗi, không nhập'];
/** Ô dữ liệu canh trái của các bảng trong hộp. */
const TD = bodyCellClass('left', 'font-medium text-slate-900');

/** `className` của cột xem trước ("w-28 text-center") tách thành canh lề và phần còn lại, để tiêu đề và ô dùng cùng một canh lề. */
function splitColumnClass(className = ''): { align: CellAlign; extra: string } {
  const align = className.includes('text-center') ? 'center' : className.includes('text-right') ? 'right' : 'left';
  return { align, extra: className.replace(/\btext-(left|center|right)\b/g, '').trim() };
}
const CHIP = 'inline-block rounded-full px-2 py-px text-[11.5px] font-semibold';

const FILE_TOO_LARGE_MESSAGE = 'File quá lớn — tối đa 5 MB. Hãy chia nhỏ file (xoá bớt dòng, xoá ảnh/định dạng thừa) rồi chọn lại.';

function describeUploadError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.code === 'PAYLOAD_TOO_LARGE' ? FILE_TOO_LARGE_MESSAGE : err.message;
  return fallback;
}

function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Một dòng lỗi từ máy chủ: sheet, số dòng thật trong Excel, cột lỗi, giá trị gốc ở ô đó, lý do kèm cách sửa. */
export interface ImportErrorRowLike {
  sheet: string;
  rowNumber: number;
  reason: string;
  column?: string;
  value?: string;
}

export interface ImportPreviewLike<Row, ErrorRow> {
  validRows: Row[];
  /** Đã có sẵn trong hệ thống — luôn bị bỏ qua (không ghi đè). */
  duplicateRows: Row[];
  errorRows: ErrorRow[];
  newCatalogItems: { category: string; name: string }[];
  exampleRowCount: number;
  /** Bước "Ghép tên": tên trong file chưa khớp danh mục (vắng = chức năng không có bước này). */
  mapping?: ImportMappingView;
  /** Nhóm "nghi trùng" người nhập tự chọn cách xử lý (vắng = chức năng không có tab này). Có mặt thì ô số "đã có sẵn" đếm số nhóm. */
  suspectGroups?: ImportSuspectGroup[];
  /** Chức năng tự quyết định: có cho nhập không (mặc định: có dòng hợp lệ) và ghi chú ngắn ở chân hộp thoại. */
  meta?: { confirmable?: boolean; note?: string; /** Số dòng bị bỏ theo lựa chọn của người dùng — để file toàn dòng bị bỏ không bị coi là "không có dữ liệu". */ skippedCount?: number };
}

export interface ImportCommitLike {
  createdCount: number;
  duplicateCount: number;
  errorCount: number;
  newCatalogItemCount: number;
}

/** Nội dung bước Kết quả: tiêu đề và các dòng tóm tắt (nhãn, số, đỏ khi > 0). */
export interface ImportResultView {
  title: string;
  rows: [string, number, boolean?][];
  /** Ghi chú dưới bảng tóm tắt (ví dụ khoảng mã vừa cấp). */
  note?: string;
  /** Nút tải thêm ở chân hộp thoại (ví dụ bảng đối chiếu mã cũ → mã mới). */
  actions?: { label: string; onClick: () => void; /** `true` = nút thường (không phải nút tải về), không hiện biểu tượng tải. */ plain?: boolean }[];
}

export interface ImportRowColumn<Row> {
  header: string;
  /** Lớp chỉnh độ rộng/căn lề của cột (ví dụ `w-24 text-center`); mặc định căn trái. */
  className?: string;
  render: (row: Row) => ReactNode;
}

/**
 * Hộp thoại "Nhập Excel" nhiều bước dùng chung (docs/DECISIONS.md #306, mockup đã duyệt 26/11/2026): 1 File và cột (chọn file, sheet, nhận diện cột) → 2 Ghép tên (chỉ hiện khi có tên chưa khớp danh mục;
 * lựa chọn được nhớ cho lần nhập sau) → 3 Xem trước (chưa ghi gì: ba ô số, tab Đã có sẵn/Lỗi/Hợp lệ/Danh mục mới, tải danh sách dòng lỗi) → 4 Kết quả. Dòng lỗi và dòng đã có sẵn luôn bị bỏ qua, không ghi đè.
 * Mọi chữ và cột riêng của từng chức năng truyền qua props; hộp thoại không biết gì về nghiệp vụ.
 */
export function ExcelImportDialog<Row extends { rowNumber: number }, ErrorRow extends ImportErrorRowLike, Commit extends ImportCommitLike>({
  onClose,
  title,
  itemNoun,
  templateHint,
  fileHint,
  exampleHint,
  emptyFileHint,
  downloadTemplate,
  inspectFile,
  previewFile,
  commit,
  rowColumns,
  existingColumns,
  categoryLabels,
  rejectsFileName,
  tabOrder = ['existing', 'errors', 'valid', 'newCatalog'],
  tabLabels,
  tileLabels: tileLabelsProp = DEFAULT_TILES,
  columnsNote,
  suspectHint,
  confirmLabel,
  errorNote = 'Dòng lỗi không được nhập. Tải danh sách này, sửa ngay trong Excel rồi nhập lại đúng các dòng đó.',
  describeResult,
  initialParams,
  paramsSection,
}: {
  onClose: () => void;
  title: string;
  /** Danh từ đếm được: "mặt hàng", "dịch vụ". */
  itemNoun: string;
  templateHint: ReactNode;
  /** Mô tả file hợp lệ dưới ô chọn file (số sheet, giới hạn dòng/dung lượng). */
  fileHint: string;
  /** Cách nhận ra dòng ví dụ, ví dụ "mã bắt đầu bằng VD-". */
  exampleHint: string;
  /** Gợi ý khi file không có dòng dữ liệu nào (tên sheet cần điền). */
  emptyFileHint: string;
  downloadTemplate: () => Promise<void>;
  inspectFile: (input: ImportInput) => Promise<ImportInspectResponse>;
  previewFile: (input: ImportInput) => Promise<ImportPreviewLike<Row, ErrorRow>>;
  commit: { mutateAsync: (input: ImportInput) => Promise<Commit>; isPending: boolean };
  /** Cột của bảng "Hợp lệ" và "Đã có sẵn" (sau cột "Dòng"). */
  rowColumns: ImportRowColumn<Row>[];
  /** Cột riêng của tab "Đã có sẵn" (mặc định dùng `rowColumns`); truyền hàm để đổi theo kết quả xem trước (ví dụ chỉ thêm cột khi file có dòng cập nhật). */
  existingColumns?: ImportRowColumn<Row>[] | ((preview: ImportPreviewLike<Row, ErrorRow>) => ImportRowColumn<Row>[]);
  categoryLabels: Record<string, string>;
  /** Tên file CSV khi tải danh sách dòng lỗi. */
  rejectsFileName: string;
  /** Thứ tự và tập tab ở bước xem trước (mặc định đủ bốn tab). */
  tabOrder?: TabId[];
  tabLabels?: Partial<Record<TabId, string>>;
  /** Nhãn ba ô số: hợp lệ / đã có sẵn / lỗi; truyền hàm để đổi theo kết quả xem trước. */
  tileLabels?: [string, string, string] | ((preview: ImportPreviewLike<Row, ErrorRow>) => [string, string, string]);
  /** Ghi chú cạnh tiêu đề bảng nhận diện cột (mặc định: tên sheet). */
  columnsNote?: string;
  /** Câu mặc định ở chân hộp thoại khi đang xem tab "Nghi trùng". */
  suspectHint?: string;
  /** Chữ nút xác nhận (mặc định "Nhập N <danh từ>"). */
  confirmLabel?: string;
  errorNote?: string;
  describeResult?: (result: Commit) => ImportResultView;
  /** Tham số riêng của chức năng (ví dụ tháng của lịch): giá trị ban đầu, và phần giao diện đặt giữa danh sách sheet và bảng cột ở bước 1. Máy chủ trả `hints` ở `import/inspect` thì điền sẵn. Đổi tham số → đọc lại file. */
  initialParams?: ImportParams;
  paramsSection?: (context: { params: ImportParams; setParam: (key: string, value: string) => void; busy: boolean }) => ReactNode;
}) {
  const [step, setStep] = useState<Step>(1);
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<ImportInspectResponse | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewLike<Row, ErrorRow> | null>(null);
  const [result, setResult] = useState<Commit | null>(null);
  const [tab, setTab] = useState<TabId>('valid');
  const [choices, setChoices] = useState<ImportMappings>({});
  /** Cách xử lý từng nhóm nghi trùng (khoá nhóm → mã phương án); chưa chọn = phương án mặc định của nhóm. */
  const [decisions, setDecisions] = useState<ImportDecisions>({});
  /** Đã từng hiện bước Ghép tên cho file này — để "← Quay lại" từ bước 3 về đúng bước 2. */
  const [mappingShown, setMappingShown] = useState(false);
  const [params, setParams] = useState<ImportParams>(initialParams ?? {});
  const picker = useRef<HTMLInputElement>(null);
  const titleId = 'excel-import-title';

  const sheetInfo = inspection?.sheets.find((s) => s.name === inspection.sheet) ?? null;
  const canContinue = !!file && !!inspection && inspection.sheet !== null && inspection.missing.length === 0 && (sheetInfo?.usable ?? false);

  /** Đọc bước 1: `given` là tham số người dùng đã chọn (đổi tham số → gửi lại); chưa có thì để máy chủ đoán và điền sẵn bằng `hints`. */
  async function runInspect(chosen: File, wantedSheet: string | null, given: ImportParams = {}) {
    setBusy(true);
    setError(null);
    try {
      const data = await inspectFile({ file: chosen, sheet: wantedSheet, params: given });
      setInspection(data);
      setSheet(data.sheet);
      setParams({ ...given, ...(data.hints ?? {}) });
    } catch (err) {
      setInspection(null);
      setSheet(null);
      setError(describeUploadError(err, 'Không đọc được file, kiểm tra lại đúng file mẫu.'));
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(input: HTMLInputElement) {
    const selected = input.files?.[0];
    // Xoá giá trị ô chọn file: sửa file xong rồi chọn lại ĐÚNG tên file cũ vẫn kích hoạt sự kiện (trình duyệt bỏ qua nếu giá trị không đổi).
    input.value = '';
    setPreview(null);
    setResult(null);
    setChoices({});
    setDecisions({});
    setMappingShown(false);
    setParams(initialParams ?? {});
    setFile(selected ?? null);
    setInspection(null);
    setError(null);
    if (selected) void runInspect(selected, null);
  }

  /** Đọc + đối chiếu file với các lựa chọn hiện có: còn tên chưa ghép thì dừng ở bước 2, hết thì sang bước 3. */
  async function loadPreview() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const data = await previewFile({ file, sheet, mappings: choices, decisions, params });
      setPreview(data);
      if (data.mapping && data.mapping.pendingCount > 0) {
        setChoices(initialChoices(data.mapping.items));
        setMappingShown(true);
        setStep(2);
        return;
      }
      const first =
        data.errorRows.length > 0
          ? 'errors'
          : (data.suspectGroups?.length ?? 0) > 0
            ? 'suspect'
            : data.validRows.length > 0
              ? 'valid'
              : data.duplicateRows.length > 0
                ? 'existing'
                : 'valid';
      setTab(tabOrder.includes(first) ? first : tabOrder[0]!);
      setStep(3);
    } catch (err) {
      setError(describeUploadError(err, 'Không đọc được file, kiểm tra lại đúng file mẫu.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!file) return;
    setError(null);
    try {
      setResult(await commit.mutateAsync({ file, sheet, mappings: choices, decisions, params }));
      setStep(4);
    } catch (err) {
      setError(describeUploadError(err, 'Nhập thất bại, vui lòng thử lại. Chưa có dữ liệu nào được ghi.'));
    }
  }

  function downloadRejects() {
    if (!preview) return;
    downloadCsv(
      rejectsFileName,
      ['Sheet', 'Dòng', 'Cột', 'Giá trị', 'Lý do'],
      preview.errorRows.map((r) => [r.sheet, String(r.rowNumber), r.column ?? '', r.value ?? '', r.reason]),
    );
  }

  const mappingItems = preview?.mapping?.items ?? [];
  const pendingNames = countPending(mappingItems, choices);
  const validCount = preview?.validRows.length ?? 0;
  const errorCount = preview?.errorRows.length ?? 0;
  const suspectGroups = preview?.suspectGroups ?? [];
  const hasSuspectTab = preview?.suspectGroups !== undefined;
  // Số dòng của file SẼ được nhập thêm theo lựa chọn hiện tại ở từng nhóm nghi trùng, và số dòng bị bỏ qua.
  const chosenOption = (g: ImportSuspectGroup) => g.options.find((o) => o.id === (decisions[g.key] ?? g.defaultOptionId)) ?? g.options[0]!;
  const suspectFileRows = (g: ImportSuspectGroup) => g.items.filter((i) => !i.existing).length;
  const suspectCreateCount = suspectGroups.reduce((n, g) => n + chosenOption(g).createRows.length, 0);
  const suspectSkippedCount = suspectGroups.reduce((n, g) => n + suspectFileRows(g) - chosenOption(g).createRows.length, 0);
  const existingCount = hasSuspectTab ? suspectGroups.length : (preview?.duplicateRows.length ?? 0);
  const toCreateCount = validCount + suspectCreateCount;
  const fileIsEmpty = preview !== null && validCount + existingCount + errorCount + preview.exampleRowCount + (preview.meta?.skippedCount ?? 0) === 0;
  const manySheets = new Set(preview?.errorRows.map((r) => r.sheet)).size > 1;
  const confirmable = preview?.meta?.confirmable ?? toCreateCount > 0;
  const resultView = step === 4 && result ? (describeResult ? describeResult(result) : defaultResultView(result, itemNoun)) : null;
  const label = (id: TabId) => tabLabels?.[id] ?? DEFAULT_TABS[id];
  const tileLabels = typeof tileLabelsProp === 'function' ? (preview ? tileLabelsProp(preview) : DEFAULT_TILES) : tileLabelsProp;
  const existingColumnList = typeof existingColumns === 'function' ? (preview ? existingColumns(preview) : rowColumns) : (existingColumns ?? rowColumns);
  const tabCount: Record<TabId, number> = { existing: existingCount, suspect: suspectGroups.length, errors: errorCount, valid: validCount, newCatalog: preview?.newCatalogItems.length ?? 0 };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-xl">
        <div className="shrink-0 px-6 pt-5">
          <ModalHeader
            icon={step === 4 ? CheckCircle : FileXls}
            tone={step === 4 ? 'success' : 'primary'}
            title={step === 4 ? 'Đã nhập xong' : title}
            subtitle={step === 4 ? undefined : (step === 2 || step === 3) && sheet ? `Sheet ${sheet} · ${(sheetInfo?.rowCount ?? 0).toLocaleString('vi-VN')} dòng` : 'Chưa ghi gì vào hệ thống'}
            onClose={onClose}
          />
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
          {step !== 4 && <Stepper current={step} />}
        </div>

        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-3.5">
          {step === 1 && (
            <>
              <div className="flex flex-wrap items-center gap-3 border-l-4 border-l-blue-600 bg-blue-50/70 px-4 py-3">
                <p className="min-w-[200px] flex-1 text-[13px] text-slate-700">{templateHint}</p>
                <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => void downloadTemplate()}>
                  <DownloadSimple size={15} weight="bold" aria-hidden="true" />
                  Tải file mẫu
                </Button>
              </div>

              <input ref={picker} type="file" accept=".xlsx" className="hidden" aria-label="Chọn file Excel" onChange={(e) => handleFileChange(e.target)} />
              {file ? (
                <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 px-3.5 py-3">
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <FileXls size={22} weight="fill" aria-hidden="true" />
                  </span>
                  <div className="min-w-40 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{file.name}</p>
                    <p className="text-xs text-slate-500">
                      {formatFileSize(file.size)}
                      {inspection ? ` · ${inspection.sheets.length} sheet` : ''}
                    </p>
                  </div>
                  <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => picker.current?.click()}>
                    Chọn file khác
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => picker.current?.click()}
                  className="mt-3.5 flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-6 py-5 text-center transition-colors hover:border-blue-300 hover:bg-slate-50"
                >
                  <UploadSimple size={26} weight="bold" className="text-slate-400" aria-hidden="true" />
                  <span className="text-[13.5px] font-semibold text-slate-700">Bấm để chọn file .xlsx</span>
                  <span className="text-[11.5px] text-slate-500">{fileHint}</span>
                </button>
              )}

              {busy && !preview && <p className="mt-4 text-center text-[13px] text-slate-500">Đang đọc file...</p>}
              {error && <ImportAlert title={error} />}
              {inspection && inspection.missing.length > 0 && inspection.sheet !== null && (
                <ImportAlert
                  title={`Sheet "${inspection.sheet}" thiếu cột bắt buộc: ${inspection.missing.join(', ')}`}
                  detail={`Thêm cột còn thiếu vào file (hoặc đổi tên cột đang có), rồi chọn lại file. Cột bắt buộc: ${inspection.required.join(', ')}.`}
                />
              )}
              {inspection && inspection.sheet === null && <ImportAlert title="File không có sheet nào đọc được" detail={`Cần có dòng tiêu đề với các cột bắt buộc: ${inspection.required.join(', ')}.`} />}

              {inspection && (inspection.selectable || inspection.sheets.length > 1) && (
                <SheetList inspection={inspection} sheet={sheet} busy={busy} onPick={(name) => file && void runInspect(file, name)} />
              )}
              {inspection && inspection.sheet !== null && paramsSection?.({ params, setParam: (key, value) => file && void runInspect(file, sheet, { ...params, [key]: value }), busy })}
              {inspection && inspection.columns.length > 0 && <ColumnTable columns={inspection.columns} note={columnsNote ?? (inspection.sheet ? `sheet ${inspection.sheet}` : undefined)} />}
            </>
          )}

          {step === 2 && preview?.mapping && (
            <>
              {error && <ImportAlert title={error} />}
              <ImportMappingStep view={preview.mapping} choices={choices} onChange={(key, choice) => setChoices((prev) => withChoice(prev, key, choice))} />
            </>
          )}

          {step === 3 && preview && (
            <>
              {error && <ImportAlert title={error} />}
              {fileIsEmpty ? (
                <div role="alert" className="flex items-start gap-2.5 border-l-4 border-l-amber-500 bg-amber-50 px-4 py-3 text-[13px] font-semibold text-amber-800">
                  <Warning size={18} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>File không có dòng dữ liệu nào để nhập. {emptyFileHint}</span>
                </div>
              ) : (
                <>
                  <div className="mb-3.5 grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(190px,1fr))]">
                    <StatTile tone="ok" value={validCount} label={tileLabels[0]} />
                    <StatTile tone="warn" value={existingCount} label={tileLabels[1]} />
                    <StatTile tone="bad" value={errorCount} label={tileLabels[2]} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TabBar
                      tabs={tabOrder.map((id) => ({ id, label: `${label(id)} (${tabCount[id]})` }))}
                      active={tab}
                      onChange={setTab}
                    />
                    {preview.exampleRowCount > 0 && <span className="text-xs text-slate-500">Đã bỏ qua {preview.exampleRowCount} dòng ví dụ ({exampleHint})</span>}
                  </div>

                  <div className="scroll-hover mt-2 max-h-[38vh] overflow-auto rounded-lg border border-slate-300 bg-white">
                    {tab === 'valid' && <RowTable rows={preview.validRows} columns={rowColumns} accent="border-l-emerald-500" empty={`Không có ${itemNoun} hợp lệ nào để nhập.`} />}
                    {tab === 'existing' && <RowTable rows={preview.duplicateRows} columns={existingColumnList} accent="border-l-slate-300" empty={`Không có ${itemNoun} nào đã tồn tại.`} />}
                    {tab === 'suspect' && <SuspectList groups={suspectGroups} decisions={decisions} onChange={(key, id) => setDecisions((prev) => ({ ...prev, [key]: id }))} />}
                    {tab === 'errors' && <ErrorTable rows={preview.errorRows} showSheet={manySheets} />}
                    {tab === 'newCatalog' && <NewCatalogTable items={preview.newCatalogItems} labels={categoryLabels} />}
                  </div>
                  {errorCount > 0 && (
                    <p className="mt-2.5 flex items-start gap-2 border-l-4 border-l-blue-600 bg-blue-50/70 px-3.5 py-2 text-[13px] text-slate-700">
                      <Warning size={16} weight="fill" className="mt-0.5 shrink-0 text-blue-600" aria-hidden="true" />
                      {errorNote}
                    </p>
                  )}
                </>
              )}
            </>
          )}

          {step === 4 && resultView && <ResultView view={resultView} sheet={sheet} fileName={file?.name ?? ''} />}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          {step === 1 && <span className="mr-auto text-[12.5px] text-slate-500">Bước 1 / 3</span>}
          {step === 3 && preview && !fileIsEmpty && (
            <span className="mr-auto text-[12.5px] text-slate-500">
              {preview.meta?.note ??
                (tab === 'suspect' && suspectHint
                  ? suspectHint
                  : `${toCreateCount > 0 ? `Sẽ nhập ${toCreateCount.toLocaleString('vi-VN')} ${itemNoun}` : `Không có ${itemNoun} nào để nhập`}${errorCount > 0 ? `, bỏ ${errorCount} dòng lỗi` : ''}${hasSuspectTab ? (suspectSkippedCount > 0 ? `, bỏ ${suspectSkippedCount} nghi trùng` : '') : existingCount > 0 ? `, bỏ ${existingCount} đã có sẵn` : ''}`)}
            </span>
          )}
          {step === 1 && (
            <>
              <Button type="button" variant="secondary" onClick={onClose}>
                Huỷ
              </Button>
              <Button type="button" loading={busy && !!inspection} disabled={!canContinue || busy} onClick={() => void loadPreview()}>
                Tiếp tục →
              </Button>
            </>
          )}
          {step === 2 && (
            <>
              <span className={`mr-auto text-[12.5px] ${pendingNames > 0 ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>
                {pendingNames > 0 ? `Còn ${pendingNames} tên chưa ghép` : `Đã ghép đủ ${mappingItems.length} tên`}
              </span>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setStep(1)}>
                ← Quay lại
              </Button>
              <Button type="button" loading={busy} disabled={pendingNames > 0 || busy} onClick={() => void loadPreview()}>
                Tiếp tục →
              </Button>
            </>
          )}
          {step === 3 && (
            <>
              <Button type="button" variant="secondary" disabled={commit.isPending} onClick={() => setStep(mappingShown ? 2 : 1)}>
                ← Quay lại
              </Button>
              {errorCount > 0 && (
                <Button type="button" variant="secondary" onClick={downloadRejects}>
                  <DownloadSimple size={15} weight="bold" aria-hidden="true" />
                  Tải danh sách dòng lỗi
                </Button>
              )}
              <Button type="button" loading={commit.isPending} disabled={!confirmable} onClick={() => void handleConfirm()}>
                <Check size={15} weight="bold" aria-hidden="true" />
                {confirmLabel ?? `Nhập${toCreateCount > 0 ? ` ${toCreateCount.toLocaleString('vi-VN')} ${itemNoun}` : ''}`}
              </Button>
            </>
          )}
          {step === 4 && (
            <>
              {errorCount > 0 && (
                <Button type="button" variant="secondary" onClick={downloadRejects}>
                  <DownloadSimple size={15} weight="bold" aria-hidden="true" />
                  Tải danh sách chưa nhập
                </Button>
              )}
              {resultView?.actions?.map((action) => (
                <Button key={action.label} type="button" variant="secondary" onClick={action.onClick}>
                  {!action.plain && <DownloadSimple size={15} weight="bold" aria-hidden="true" />}
                  {action.label}
                </Button>
              ))}
              <Button type="button" onClick={onClose}>
                Đóng
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Bốn bước theo mockup; bước 2 (Ghép tên) chỉ hiện khi có tên chưa khớp, còn không thì bỏ qua (hiện đã xong). */
function Stepper({ current }: { current: Step }) {
  return (
    <ol className="mt-3.5 flex flex-wrap items-center gap-y-1" aria-label="Các bước nhập">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const on = n === current;
        return (
          <li key={label} className={`mr-2 flex items-center gap-2 text-[13px] font-semibold ${on ? 'text-blue-600' : done ? 'text-emerald-600' : 'text-slate-500'}`} aria-current={on ? 'step' : undefined}>
            <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] text-xs ${on ? 'border-blue-600 bg-blue-600 text-white' : done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-current'}`}>
              {done ? <Check size={12} weight="bold" aria-hidden="true" /> : n}
            </span>
            {label}
            {n < STEPS.length && <span className="ml-1 h-px w-7 bg-slate-200" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

/** Cập nhật một lựa chọn; `null` = bỏ chọn (xoá khoá). */
function withChoice(prev: ImportMappings, key: string, choice: ImportMappings[string] | null): ImportMappings {
  const next = { ...prev };
  if (choice) next[key] = choice;
  else delete next[key];
  return next;
}

function ImportAlert({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="alert" className="mt-3.5 flex items-start gap-2.5 border-l-4 border-l-rose-500 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-800">
      <Warning size={18} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-semibold">{title}</p>
        {detail && <p className="mt-0.5 text-slate-700">{detail}</p>}
      </div>
    </div>
  );
}

function SheetList({ inspection, sheet, busy, onPick }: { inspection: ImportInspectResponse; sheet: string | null; busy: boolean; onPick: (name: string) => void }) {
  return (
    <section>
      <h3 className="mb-1.5 mt-4 text-[13px] font-semibold text-slate-900">
        {inspection.selectable ? 'Sheet cần nhập ' : 'Sheet đã nhận diện '}
        <span className="font-normal text-slate-500">{inspection.selectable ? '— mỗi lần nhập một sheet' : '— đọc cùng nhau'}</span>
      </h3>
      <div role={inspection.selectable ? 'radiogroup' : undefined} aria-label="Sheet">
        {inspection.sheets.map((s) => {
          const selected = s.name === sheet;
          return (
            <label
              key={s.name}
              className={`mb-2 flex items-center gap-3 rounded-md border px-3.5 py-2.5 ${
                selected && inspection.selectable ? 'border-blue-600 bg-blue-50 ring-1 ring-inset ring-blue-600' : 'border-slate-300'
              } ${!s.usable ? 'cursor-not-allowed bg-slate-50 opacity-70' : inspection.selectable ? 'cursor-pointer' : ''}`}
            >
              {inspection.selectable ? (
                <input type="radio" name="import-sheet" className="h-[18px] w-[18px] accent-blue-600" checked={selected} disabled={!s.usable || busy} onChange={() => onPick(s.name)} />
              ) : (
                <Check size={16} weight="bold" className={s.usable ? 'text-emerald-600' : 'text-slate-400'} aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{s.name}</span>
                {s.note && <span className="block text-xs text-slate-500">{s.note}</span>}
              </span>
              <span className="text-sm tabular-nums text-slate-500">{s.rowCount.toLocaleString('vi-VN')} dòng</span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

function ColumnTable({ columns, note }: { columns: ImportColumnInfo[]; note?: string }) {
  return (
    <section>
      <h3 className="mb-1.5 mt-4 text-[13px] font-semibold text-slate-900">
        Cột đã nhận diện {note && <span className="font-normal text-slate-500">— {note}</span>}
      </h3>
      <div className="scroll-hover max-h-[30vh] overflow-auto rounded-lg border border-slate-300 bg-white">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className={TABLE_HEAD_ROW_CLASS}>
              <th className={headCellClass('left')}>Cột trong file</th>
              <th className={headCellClass('left')}>Nhập vào</th>
              <th className={headCellClass('center', 'w-32')}>Tình trạng</th>
            </tr>
          </thead>
          <tbody>
            {columns.map((c, i) => (
              <tr key={`${c.header}-${i}`} className={bodyRowClass({})}>
                <td className={TD}>{c.header}</td>
                <td className={bodyCellClass('left', `font-medium ${c.target ? 'text-slate-900' : 'text-slate-500'}`)}>{c.target ?? c.note ?? 'Không có cột tương ứng'}</td>
                <td className={bodyCellClass('center', 'whitespace-nowrap')}>{c.target ? <span className={`${CHIP} bg-emerald-50 text-emerald-700`}>Nhận diện</span> : <span className={`${CHIP} bg-slate-100 text-slate-500`}>Bỏ qua</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StatTile({ tone, value, label }: { tone: 'ok' | 'warn' | 'bad'; value: number; label: string }) {
  const style = { ok: 'bg-emerald-50 text-emerald-600', warn: 'bg-amber-50 text-amber-600', bad: 'bg-rose-50 text-rose-600' }[tone];
  const Icon = tone === 'ok' ? Check : tone === 'warn' ? Warning : X;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5">
      <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${style}`}>
        <Icon size={18} weight="bold" aria-hidden="true" />
      </span>
      <div>
        <b className="block text-[22px] font-semibold leading-none tabular-nums text-slate-900">{value.toLocaleString('vi-VN')}</b>
        <span className="text-[12.5px] text-slate-500">{label}</span>
      </div>
    </div>
  );
}

function RowTable<Row extends { rowNumber: number }>({ rows, columns, accent, empty }: { rows: Row[]; columns: ImportRowColumn<Row>[]; accent: string; empty: string }) {
  if (rows.length === 0) return <p className="px-4 py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="sticky top-0 z-10">
        <tr className={TABLE_HEAD_ROW_CLASS}>
          <th className={headCellClass('right', 'w-20')}>Dòng</th>
          {columns.map((c) => (
            <th key={c.header} className={headCellClass(splitColumnClass(c.className).align, splitColumnClass(c.className).extra)}>
              {c.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.rowNumber}-${i}`} className={bodyRowClass({})}>
            <td className={bodyCellClass('right', `border-l-4 font-medium text-slate-900 ${accent}`)}>{r.rowNumber}</td>
            {columns.map((c) => (
              <td key={c.header} className={bodyCellClass(splitColumnClass(c.className).align, 'font-medium text-slate-900')}>
                {c.render(r)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ErrorTable({ rows, showSheet }: { rows: ImportErrorRowLike[]; showSheet: boolean }) {
  if (rows.length === 0) return <p className="px-4 py-6 text-center text-sm text-slate-500">Không có lỗi.</p>;
  return (
    <table className="w-full min-w-[560px] border-collapse text-sm">
      <thead className="sticky top-0 z-10">
        <tr className={TABLE_HEAD_ROW_CLASS}>
          <th className={headCellClass('right', 'w-24')}>Dòng</th>
          <th className={headCellClass('left')}>Cột</th>
          <th className={headCellClass('left')}>Giá trị</th>
          <th className={headCellClass('left')}>Lý do và cách sửa</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.sheet}-${r.rowNumber}-${i}`} className={bodyRowClass({})}>
            <td className={bodyCellClass('right', 'border-l-4 border-l-rose-500 align-top font-medium text-slate-900')}>
              {r.rowNumber}
              {showSheet && <span className="block text-xs text-slate-500">{r.sheet}</span>}
            </td>
            <td className={`${TD} align-top`}>{r.column ?? '—'}</td>
            <td className={bodyCellClass('left', 'align-top font-medium tabular-nums text-rose-700')}>{r.value === undefined ? '—' : r.value === '' ? '(trống)' : r.value}</td>
            <td className={`${TD} align-top`}>{r.reason}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NewCatalogTable({ items, labels }: { items: { category: string; name: string }[]; labels: Record<string, string> }) {
  if (items.length === 0) return <p className="px-4 py-6 text-center text-sm text-slate-500">Mọi tên trong file đều đã có trong danh mục.</p>;
  return (
    <>
      <p className="border-b border-slate-200 bg-amber-50 px-4 py-2 text-[12.5px] font-semibold text-amber-800">Các mục dưới đây chưa có trong danh mục dùng chung — sẽ được TẠO MỚI khi bạn xác nhận nhập.</p>
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10">
          <tr className={TABLE_HEAD_ROW_CLASS}>
            <th className={headCellClass('left')}>Danh mục</th>
            <th className={headCellClass('left')}>Tên sẽ tạo</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c, i) => (
            <tr key={i} className={bodyRowClass({})}>
              <td className={`${TD} border-l-4 border-l-amber-500`}>{labels[c.category] ?? c.category}</td>
              <td className={bodyCellClass('left', 'font-semibold text-slate-900')}>{c.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Tab "Nghi trùng": mỗi nhóm cho xem các bên giống nhau cạnh nhau và chọn cách xử lý. Mặc định chỉ hiện vài nhóm đầu, "Xem tất cả" mở hết. */
function SuspectList({ groups, decisions, onChange }: { groups: ImportSuspectGroup[]; decisions: ImportDecisions; onChange: (key: string, optionId: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  if (groups.length === 0) return <p className="px-4 py-6 text-center text-sm text-slate-500">Không có dòng nào nghi trùng.</p>;
  const shown = showAll ? groups : groups.slice(0, SUSPECT_PREVIEW_GROUPS);
  return (
    <div className="p-3">
      {shown.map((g, index) => (
        <section key={g.key} className="mb-3 rounded-lg border border-amber-300 px-3.5 py-3">
          <h4 className="mb-2.5 flex items-start gap-2 text-[13px] font-semibold text-amber-700">
            <Warning size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Nghi trùng {index + 1} / {groups.length} · {g.title}
            </span>
          </h4>
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
            {g.items.map((item, i) => (
              <div key={i} className={`rounded-md px-3 py-2.5 text-[13px] ${item.existing ? 'border border-blue-600 bg-blue-50' : 'bg-slate-100'}`}>
                <small className="block text-xs text-slate-500">{item.label}</small>
                <b className="block font-semibold text-slate-900">{item.title}</b>
                {item.lines.map((line, k) => (
                  <small key={k} className="block text-xs text-slate-500">
                    {line}
                  </small>
                ))}
              </div>
            ))}
          </div>
          <div role="radiogroup" aria-label={`Cách xử lý nhóm nghi trùng ${index + 1}`} className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-slate-700">
            {g.options.map((option) => (
              <label key={option.id} className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name={`suspect-${g.key}`}
                  className="h-4 w-4 accent-blue-600"
                  checked={(decisions[g.key] ?? g.defaultOptionId) === option.id}
                  onChange={() => onChange(g.key, option.id)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </section>
      ))}
      {groups.length > SUSPECT_PREVIEW_GROUPS && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          Hiển thị {shown.length} trong {groups.length} nhóm.
          <Button type="button" variant="info" className="px-2.5 py-1 text-xs" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Thu gọn' : 'Xem tất cả'}
          </Button>
        </p>
      )}
    </div>
  );
}

function defaultResultView(result: ImportCommitLike, itemNoun: string): ImportResultView {
  return {
    title: `Đã nhập ${result.createdCount.toLocaleString('vi-VN')} ${itemNoun}`,
    rows: [
      ['Nhập thành công', result.createdCount],
      ['Bỏ qua, đã có sẵn', result.duplicateCount],
      ['Dòng lỗi, không nhập', result.errorCount, true],
      ['Mục danh mục tạo mới', result.newCatalogItemCount],
    ],
  };
}

function ResultView({ view, sheet, fileName }: { view: ImportResultView; sheet: string | null; fileName: string }) {
  return (
    <div className="mx-auto mt-2 max-w-[520px] text-center">
      <span className="mx-auto mb-3 flex h-[60px] w-[60px] items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <Check size={30} weight="bold" aria-hidden="true" />
      </span>
      <h3 className="text-xl font-semibold text-slate-900">{view.title}</h3>
      <p className="mb-3.5 mt-0.5 text-sm text-slate-500">{[sheet && `Sheet ${sheet}`, fileName].filter(Boolean).join(' · ')}</p>
      <div className="overflow-hidden rounded-md border border-slate-200">
        <table className="w-full border-collapse text-sm" aria-label="Kết quả nhập">
          <tbody>
            {view.rows.map(([label, value, bad]) => (
              <tr key={label} className={bodyRowClass({})}>
                <td className={TD}>{label}</td>
                <td className={bodyCellClass('right', `font-semibold ${bad && value > 0 ? 'text-rose-700' : 'text-slate-900'}`)}>{value.toLocaleString('vi-VN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view.note && <p className="mt-3 border-l-4 border-l-blue-600 bg-blue-50/70 px-3.5 py-2 text-left text-[13px] text-slate-700">{view.note}</p>}
    </div>
  );
}
