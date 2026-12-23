import { Keyboard } from '@phosphor-icons/react';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { Kbd } from './Kbd';

export interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string; label: string }>;
}

/** Bảng phím tắt của một màn hình — mở bằng F1. */
export function ShortcutHelpDialog({ title, groups, onClose }: { title: string; groups: ShortcutGroup[]; onClose: () => void }) {
  return (
    <ConfirmDialog
      icon={Keyboard}
      title={title}
      onClose={onClose}
      actions={
        <Button type="button" variant="secondary" autoFocus onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <div className="flex flex-col gap-3.5 text-sm">
        {groups.map((group) => (
          <section key={group.title}>
            <h3 className="mb-1.5 font-semibold text-slate-800">{group.title}</h3>
            <dl className="flex flex-col gap-1.5">
              {group.items.map((item) => (
                <div key={item.keys} className="flex items-baseline gap-3 text-slate-700">
                  <dt className="w-16 flex-none">
                    <Kbd>{item.keys}</Kbd>
                  </dt>
                  <dd>{item.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </ConfirmDialog>
  );
}
