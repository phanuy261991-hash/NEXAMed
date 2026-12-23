import type { ImportMappingChoice, ImportMappingView, ImportMappings } from '@nexamed/shared';
import { Combobox, type ComboboxOption } from './Combobox';
import { CREATE_VALUE, decodeChoice, encodeChoice, groupByCategory, mappingChip, SKIP_VALUE, type MappingChipTone } from './import-mapping';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from './table-style';

const CHIP_CLASS: Record<MappingChipTone, string> = { ok: 'bg-emerald-50 text-emerald-700', new: 'bg-amber-50 text-amber-700', bad: 'bg-rose-50 text-rose-700' };

/**
 * Bước 2 "Ghép tên" của hộp Nhập Excel (docs/DECISIONS.md #306 GĐ3, mockup đã duyệt): mỗi tên trong file chưa khớp danh mục được ghép với một mục có sẵn hoặc tạo mới;
 * lựa chọn "mục có sẵn" được nhớ cho lần nhập sau. Không biết gì về nghiệp vụ — mọi dữ liệu đến từ `view` của máy chủ.
 */
export function ImportMappingStep({ view, choices, onChange }: { view: ImportMappingView; choices: ImportMappings; onChange: (key: string, choice: ImportMappingChoice | null) => void }) {
  return (
    <>
      <p className="mb-2.5 text-[13.5px] text-slate-700">Một số tên trong file chưa khớp danh mục của phòng khám. Chọn mục tương ứng{view.canCreate ? ', hoặc tạo mới' : ''}{view.canSkip ? ', hoặc bỏ dòng đó' : ''}.</p>
      {groupByCategory(view.items).map((group) => {
        const options: ComboboxOption[] = (view.options[group.category] ?? []).map((o) => ({ value: encodeChoice({ action: 'MAP', code: o.code }), label: o.name }));
        return (
          <section key={group.category}>
            <h4 className="mb-1.5 mt-4 text-[13px] font-semibold text-slate-900">
              {group.label} <span className="font-normal text-slate-500">— {group.items.length} tên</span>
            </h4>
            <div className={TABLE_FRAME_CLASS}>
              <div className="scroll-hover overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm" aria-label={`Ghép tên: ${group.label}`}>
                <thead>
                  <tr className={TABLE_HEAD_ROW_CLASS}>
                    <th className={headCellClass('left')}>Tên trong file</th>
                    <th className={headCellClass('right', 'w-24')}>{view.rowLabel ?? 'Số dòng'}</th>
                    <th className={headCellClass('left', 'w-[260px]')}>Ghép với</th>
                    <th className={headCellClass('center', 'w-28')} />
                  </tr>
                </thead>
                <tbody>
                  {group.items.map((item) => {
                    const choice = choices[item.key];
                    const chip = mappingChip(item, choice);
                    const extra: ComboboxOption[] = [
                      ...(view.canCreate ? [{ value: CREATE_VALUE, label: `Tạo mới "${item.name}"` }] : []),
                      ...(view.canSkip ? [{ value: SKIP_VALUE, label: 'Bỏ các dòng này' }] : []),
                    ];
                    const base = [...extra, ...options];
                    // Chưa chọn thì ô đóng ghi "Chưa chọn" (viền đỏ); chọn xong thì dòng này biến mất khỏi danh sách.
                    const rowOptions = choice ? base : [...base, { value: '', label: 'Chưa chọn' }];
                    return (
                      <tr key={item.key} className={bodyRowClass({})}>
                        <td className={bodyCellClass('left', 'font-semibold text-slate-900')}>{item.name}</td>
                        <td className={bodyCellClass('right', 'font-medium text-slate-900')}>{item.rowCount.toLocaleString('vi-VN')}</td>
                        <td className={bodyCellClass('left')}>
                          <Combobox
                            id={`import-map-${item.key.replace(/[^a-zA-Z0-9]+/g, '-')}`}
                            dense
                            floating
                            className={choice ? '' : '[&_input]:border-rose-400'}
                            value={encodeChoice(choice)}
                            options={rowOptions}
                            placeholder="Gõ để tìm"
                            onChange={(value) => onChange(item.key, decodeChoice(value))}
                          />
                        </td>
                        <td className={bodyCellClass('center')}>
                          <span className={`inline-block whitespace-nowrap rounded-full px-2 py-px text-[11.5px] font-semibold ${CHIP_CLASS[chip.tone]}`}>{chip.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          </section>
        );
      })}
      <p className="mt-2.5 text-[12.5px] text-slate-500">Tên đã khớp đúng danh mục tự ghép, không hiện ở đây. Lựa chọn của bạn được nhớ, lần nhập sau gặp lại đúng tên đó thì tự ghép.</p>
    </>
  );
}
