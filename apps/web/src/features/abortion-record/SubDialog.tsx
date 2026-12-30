import type { FormEvent, ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';

/** Hộp nhỏ mở trên hộp hồ sơ: một lần dùng thuốc, một lần theo dõi. */
export function SubDialog({ icon, title, subtitle, pending, onSubmit, onClose, extra, children }: { icon: Icon; title: string; subtitle?: string; pending: boolean; onSubmit: () => void; onClose: () => void; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form
        noValidate
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!pending) onSubmit();
        }}
      >
        <ModalHeader icon={icon} title={title} subtitle={subtitle} onClose={onClose} />
        <div className="flex flex-col gap-4">{children}</div>
        <div className="mt-6 flex justify-end gap-2.5">
          {extra}
          {extra && <span className="flex-1" />}
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={pending}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
