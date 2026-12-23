import { useState } from 'react';
import { Plus, Trash } from '@phosphor-icons/react';
import type { VaccineItem } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { ENTRY_TABLE_FRAME_CLASS, ENTRY_TABLE_HEAD_ROW_CLASS, TABLE_BODY_ROW_CLASS, entryCellClass } from '../../shared/ui/table-style';
import { VACCINE_NOTE_MAX, vaccineInputClassName } from './vaccine-form';
import {
  AGE_UNIT_OPTIONS,
  INTERVAL_UNIT_OPTIONS,
  buildDosesRequest,
  emptyDoseRow,
  isScheduleDirty,
  rowsFromDoses,
  validateDoseRows,
  type AgeUnit,
  type DoseRow,
} from './vaccine-schedule';
import type { VaccineIntervalUnit } from '@nexamed/shared';

const AGE_UNIT_COMBO: ComboboxOption[] = [...AGE_UNIT_OPTIONS];
const INTERVAL_UNIT_COMBO: ComboboxOption[] = [...INTERVAL_UNIT_OPTIONS];

const numberInput = `${vaccineInputClassName} !w-[72px] flex-none text-center tabular-nums`;

/**
 * Khối "Lịch tiêm" của một vắc-xin (mockup N4 màn "Danh mục vắc-xin"): bảng mũi + "Thêm mũi" + "Lưu" (thay CẢ lịch trong một lần). Bảng khai báo ở đây giữ trạng thái nhập; khi lịch đã lưu đổi
 * (lưu xong, hoặc tải lại sau xung đột) nơi gọi đổi `key` để bảng nạp lại từ máy chủ. Số mũi tự đánh theo thứ tự hàng.
 */
export function VaccineScheduleEditor({
  vaccine,
  canManage,
  saving,
  onSave,
  onReload,
}: {
  vaccine: VaccineItem;
  canManage: boolean;
  saving: boolean;
  onSave: (request: ReturnType<typeof buildDosesRequest>) => Promise<unknown>;
  onReload: () => void;
}) {
  const [rows, setRows] = useState<DoseRow[]>(() => rowsFromDoses(vaccine.doses));
  const [showIssues, setShowIssues] = useState(false);
  const { saveError, run } = useSaveAttempt();
  const issues = validateDoseRows(rows);
  const dirty = isScheduleDirty(rows, vaccine.doses);

  const setRow = (key: string, patch: Partial<DoseRow>) => setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const removeRow = (key: string) => setRows((current) => current.filter((r) => r.key !== key));
  const addRow = () => setRows((current) => [...current, emptyDoseRow(current[current.length - 1])]);

  async function handleSave() {
    setShowIssues(true);
    if (issues.length > 0) return;
    await run(() => onSave(buildDosesRequest(rows, vaccine.version)));
  }

  return (
    <BoxedSection badge="Lịch tiêm">
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">Vắc-xin này chưa có lịch mũi.{canManage && ' Bấm "Thêm mũi" để khai.'}</p>
      ) : (
        <div className={ENTRY_TABLE_FRAME_CLASS}>
          <div className="scroll-hover overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm" aria-label="Lịch tiêm">
            <thead>
              <tr className={ENTRY_TABLE_HEAD_ROW_CLASS}>
                <th scope="col" className={entryCellClass('center', 'w-16')}>Mũi</th>
                <th scope="col" className={entryCellClass('center', 'w-24')}>Nhắc lại</th>
                <th scope="col" className={entryCellClass('left')}>Từ tuổi (tối thiểu)</th>
                <th scope="col" className={entryCellClass('left')}>Tuổi khuyến nghị</th>
                <th scope="col" className={entryCellClass('left')}>Cách mũi trước tối thiểu</th>
                <th scope="col" className={entryCellClass('left')}>Ghi chú</th>
                {canManage && <th scope="col" className={entryCellClass('right', 'w-14')}><span className="sr-only">Xoá</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const doseNo = index + 1;
                return (
                  <tr key={row.key} className={TABLE_BODY_ROW_CLASS}>
                    <td className={entryCellClass('center', 'font-semibold tabular-nums text-slate-900')}>{doseNo}</td>
                    <td className={entryCellClass('center')}>
                      <input type="checkbox" aria-label={`Mũi ${doseNo} là mũi nhắc lại`} checked={row.isBooster} disabled={!canManage} onChange={(e) => setRow(row.key, { isBooster: e.target.checked })} />
                    </td>
                    <td className={entryCellClass('left')}>
                      <div className="flex items-center gap-2">
                        <input aria-label={`Mũi ${doseNo}: từ tuổi`} inputMode="numeric" value={row.minAgeValue} disabled={!canManage} onChange={(e) => setRow(row.key, { minAgeValue: e.target.value })} className={numberInput} />
                        <Combobox id={`dose-${row.key}-min-unit`} value={row.minAgeUnit} options={AGE_UNIT_COMBO} disabled={!canManage} onChange={(v) => setRow(row.key, { minAgeUnit: v as AgeUnit })} className="w-[104px] flex-none" />
                      </div>
                    </td>
                    <td className={entryCellClass('left')}>
                      <div className="flex items-center gap-2">
                        <input aria-label={`Mũi ${doseNo}: tuổi khuyến nghị`} inputMode="numeric" value={row.recommendedAgeValue} disabled={!canManage} onChange={(e) => setRow(row.key, { recommendedAgeValue: e.target.value })} className={numberInput} />
                        <Combobox id={`dose-${row.key}-rec-unit`} value={row.recommendedAgeUnit} options={AGE_UNIT_COMBO} disabled={!canManage} onChange={(v) => setRow(row.key, { recommendedAgeUnit: v as AgeUnit })} className="w-[104px] flex-none" />
                      </div>
                    </td>
                    <td className={entryCellClass('left')}>
                      {doseNo === 1 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input aria-label={`Mũi ${doseNo}: cách mũi trước`} inputMode="numeric" value={row.intervalValue} disabled={!canManage} onChange={(e) => setRow(row.key, { intervalValue: e.target.value })} className={numberInput} />
                          <Combobox id={`dose-${row.key}-interval-unit`} value={row.intervalUnit} options={INTERVAL_UNIT_COMBO} disabled={!canManage} onChange={(v) => setRow(row.key, { intervalUnit: v as VaccineIntervalUnit })} className="w-[104px] flex-none" />
                        </div>
                      )}
                    </td>
                    <td className={entryCellClass('left')}>
                      <input aria-label={`Mũi ${doseNo}: ghi chú`} maxLength={VACCINE_NOTE_MAX} value={row.note} disabled={!canManage} onChange={(e) => setRow(row.key, { note: e.target.value })} className={vaccineInputClassName} />
                    </td>
                    {canManage && (
                      <td className={entryCellClass('right')}>
                        <RowActionButton icon={Trash} label={`Xoá mũi ${doseNo}`} tone="danger" onClick={() => removeRow(row.key)} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {showIssues && issues.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm text-rose-600">
          {issues.map((issue, i) => (
            <li key={i}>{issue.doseNo === null ? issue.message : `Mũi ${issue.doseNo}: ${issue.message}`}</li>
          ))}
        </ul>
      )}
      <RecordFormNotice saveError={saveError} onReload={onReload} />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-slate-500">Lưu thay cả lịch. Số mũi tự đánh theo thứ tự hàng.</span>
        {canManage && (
          <span className="flex gap-2">
            <Button type="button" variant="secondary" onClick={addRow} disabled={rows.length >= 20}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              Thêm mũi
            </Button>
            <Button type="button" loading={saving} disabled={!dirty} onClick={() => void handleSave()}>
              Lưu
            </Button>
          </span>
        )}
      </div>
    </BoxedSection>
  );
}
