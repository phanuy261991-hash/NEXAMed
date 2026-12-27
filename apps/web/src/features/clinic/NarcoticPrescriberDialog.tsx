import { useState } from 'react';
import { UserPlus } from '@phosphor-icons/react';
import type { NarcoticSettingsResponse } from '@nexamed/shared';
import { foldText } from '../../shared/format/fold-text';
import { Button } from '../../shared/ui/Button';
import { DialogShell } from '../../shared/ui/InfoDialog';
import { ModalHeader } from '../../shared/ui/ModalHeader';

/** Chọn người được kê đơn “N”. Chỉ đưa vào danh sách trên màn hình, "Lưu cấu hình" mới ghi. */
export function NarcoticPrescriberDialog({ candidates, onAdd, onClose }: { candidates: NarcoticSettingsResponse['candidates']; onAdd: (userIds: string[]) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const words = foldText(query);
  const shown = candidates.filter((c) => foldText(`${c.name} ${c.licenseNo ?? ''}`).includes(words));

  return (
    <DialogShell label="Thêm người được kê đơn “N”">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (selected.length > 0) onAdd(selected);
        }}
      >
        <ModalHeader icon={UserPlus} title="Thêm người được kê đơn “N”" onClose={onClose} />
        {candidates.length === 0 ? (
          <p className="text-sm text-slate-600">Không còn ai để thêm. Chỉ người đang hoạt động và có quyền ký đơn thuốc mới thêm được.</p>
        ) : (
          <>
            <input
              id="narcotic-prescriber-search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo tên hoặc số giấy phép"
              aria-label="Tìm người"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <ul className="scroll-hover mt-3 max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-300">
              {shown.map((c) => (
                <li key={c.userId}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      className="h-4 w-4 flex-none accent-blue-600"
                      checked={selected.includes(c.userId)}
                      onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, c.userId] : prev.filter((id) => id !== c.userId)))}
                    />
                    <span className="min-w-0 flex-1 font-medium text-slate-900">{c.name}</span>
                    <span className="flex-none text-slate-600">{c.licenseNo || 'Chưa khai số giấy phép'}</span>
                  </label>
                </li>
              ))}
              {shown.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-600">Không tìm thấy ai.</li>}
            </ul>
          </>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {candidates.length === 0 ? 'Đóng' : 'Huỷ'}
          </Button>
          {candidates.length > 0 && (
            <Button type="submit" disabled={selected.length === 0}>
              {selected.length > 0 ? `Thêm ${selected.length} người` : 'Thêm'}
            </Button>
          )}
        </div>
      </form>
    </DialogShell>
  );
}
