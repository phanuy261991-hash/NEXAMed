import type { FormEvent, ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';
import { ModalHeader } from '../../shared/ui/ModalHeader';

const WIDTHS = { md: 'max-w-[720px]', lg: 'max-w-4xl', xl: 'max-w-5xl' } as const;

/** Khung hộp của phần phụ khoa: đầu và hàng nút đứng yên, phần giữa cuộn. Có `onSubmit` thì Enter để lưu. `nested`: mở trên một hộp khác. */
export function GynDialog({ icon, title, subtitle, width = 'md', nested = false, pending = false, footer, onSubmit, onClose, children }: { icon: Icon; title: string; subtitle?: string; width?: keyof typeof WIDTHS; nested?: boolean; pending?: boolean; footer: ReactNode; onSubmit?: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <div className={`fixed inset-0 flex items-center justify-center bg-slate-900/45 p-4 ${nested ? 'z-60' : 'z-50'}`} role="dialog" aria-modal="true" aria-label={title}>
      <form
        noValidate
        className={`flex max-h-[94vh] w-full flex-col rounded-lg bg-white shadow-xl ${WIDTHS[width]}`}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          e.stopPropagation();
          if (!pending) onSubmit?.();
        }}
      >
        <div className="px-6 pt-6">
          <ModalHeader icon={icon} title={title} subtitle={subtitle} onClose={onClose} />
        </div>
        <div className="scroll-hover flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-4 [&>*]:flex-shrink-0">{children}</div>
        <div className="flex flex-wrap justify-end gap-2.5 border-t border-slate-200 px-6 py-4">{footer}</div>
      </form>
    </div>
  );
}

/** Tên · mã · tuổi ở đầu mọi hộp. */
export const patientLine = (p: { fullName: string; patientCode: string; ageYears: number }): string => `${p.fullName} · ${p.patientCode} · ${p.ageYears} tuổi`;
export interface GynPatient {
  id: string;
  fullName: string;
  patientCode: string;
  ageYears: number;
}
