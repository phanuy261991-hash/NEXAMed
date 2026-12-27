import type { NarcoticSettingsResponse } from '@nexamed/shared';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ToggleSwitch } from '../../shared/ui/ToggleSwitch';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { CONFIG_SECTION_BADGE, CONFIG_SECTION_BOX } from './config-pane-styles';

/** Khối "Thuốc gây nghiện, đơn N": công tắc và người được kê. Mọi thay đổi nằm ở nơi gọi, chỉ ghi khi bấm "Lưu cấu hình". */
export function NarcoticSettingsSection({
  enabled,
  prescribers,
  canManage,
  printBlocked,
  onToggle,
  onRemove,
  onAdd,
  onPrint,
}: {
  enabled: boolean;
  prescribers: NarcoticSettingsResponse['prescribers'];
  canManage: boolean;
  /** Danh sách đang sửa dở: phải lưu trước khi in. */
  printBlocked: boolean;
  onToggle: (next: boolean) => void;
  onRemove: (userId: string) => void;
  onAdd: () => void;
  onPrint: () => void;
}) {
  return (
    <section className={CONFIG_SECTION_BOX} aria-label="Thuốc gây nghiện, đơn “N”">
      <span className={CONFIG_SECTION_BADGE}>Thuốc gây nghiện, đơn “N”</span>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">Được kê đơn “N”</p>
          <p className="mt-0.5 text-[13px] text-slate-600">Đơn “N” chỉ dùng ở cơ sở có giường bệnh. Phòng khám không có giường bệnh cần hỏi Sở Y tế trước khi bật.</p>
        </div>
        <ToggleSwitch checked={enabled} onChange={onToggle} label="Được kê đơn “N”" disabled={!canManage} />
      </div>

      <div className="mt-4 border-t border-slate-200 pt-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-sm font-semibold text-slate-900">Người được kê đơn “N”</h3>
          {printBlocked && <span className="text-xs text-slate-600">Lưu cấu hình trước khi in.</span>}
          <PrintButton documentType="PRESCRIPTION" onPrint={onPrint} disabled={printBlocked || !prescribers.some((p) => p.isActive)}>
            In danh sách chữ ký mẫu
          </PrintButton>
          {canManage && (
            <Button type="button" variant="info" onClick={onAdd}>
              Thêm người
            </Button>
          )}
        </div>
        <div className={TABLE_FRAME_CLASS}>
          <table className="w-full border-collapse text-sm" aria-label="Người được kê đơn “N”">
            <thead>
              <tr className={TABLE_HEAD_ROW_CLASS}>
                <th className={headCellClass('left')}>Họ tên</th>
                <th className={headCellClass('left')}>Số giấy phép hành nghề</th>
                <th className={headCellClass('right', 'w-24')}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {prescribers.map((p) => (
                <tr key={p.userId} className={bodyRowClass({})}>
                  <td className={bodyCellClass('left', 'font-medium text-slate-900')}>
                    <span className="inline-flex items-center gap-2">
                      {p.name}
                      {!p.isActive && <StatusBadge tone="neutral">Ngừng hoạt động</StatusBadge>}
                    </span>
                  </td>
                  <td className={bodyCellClass('left', p.licenseNo ? 'text-slate-900' : 'text-slate-600')}>{p.licenseNo || 'Chưa khai'}</td>
                  <td className={bodyCellClass('right')}>
                    {canManage && (
                      <Button type="button" variant="secondary" className="px-2.5 py-0.5 text-xs" onClick={() => onRemove(p.userId)} aria-label={`Bỏ ${p.name}`}>
                        Bỏ
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {prescribers.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-5 text-center text-sm text-slate-600">
                    Chưa có ai nên chưa ai ký được đơn “N”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
