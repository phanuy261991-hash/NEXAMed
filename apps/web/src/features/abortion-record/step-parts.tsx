import type { ReactNode } from 'react';
import type { AbortionStep } from '@nexamed/shared';
import { ABORTION_STEPS, ABORTION_STEP_LABELS } from './abortion-view';

/** Dải 5 bước: xanh lá là xong, xanh dương là bước đang mở hoặc đang làm. Có `onSelect` thì bấm được để chuyển bước. */
export function StepStrip({ steps, active, onSelect, isEnabled = () => true }: { steps: Record<AbortionStep, boolean>; active: AbortionStep; onSelect?: (step: AbortionStep) => void; isEnabled?: (step: AbortionStep) => boolean }) {
  return (
    <ol className="flex flex-wrap gap-1.5" aria-label="Các bước của hồ sơ">
      {ABORTION_STEPS.map((step) => {
        const tone = step === active ? 'border-blue-600 bg-blue-50 text-blue-700' : steps[step] ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-600';
        const className = `w-full whitespace-nowrap rounded-md border px-2.5 py-1.5 text-center text-[13px] font-semibold ${tone}`;
        const label = `${steps[step] && step !== active ? '✓ ' : ''}${ABORTION_STEP_LABELS[step]}`;
        return (
          <li key={step} className="flex-auto">
            {onSelect ? (
              <button type="button" aria-current={step === active ? 'step' : undefined} disabled={!isEnabled(step)} onClick={() => onSelect(step)} className={`${className} enabled:hover:border-blue-400 disabled:cursor-not-allowed disabled:text-slate-400`}>
                {label}
              </button>
            ) : (
              <span className={`block ${className}`}>{label}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Một nhóm trường trong hộp hồ sơ. */
export function StepSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 p-4">
      <h3 className="mb-3 text-[15px] font-semibold text-slate-900">{title}</h3>
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  );
}

const STRIP_TONES = { danger: 'border-rose-300 bg-rose-50 text-rose-800', success: 'border-emerald-300 bg-emerald-50 text-emerald-900', warning: 'border-amber-300 bg-amber-50 text-amber-900', neutral: 'border-slate-200 bg-slate-50 text-slate-800' } as const;

export function ToneStrip({ tone, children }: { tone: keyof typeof STRIP_TONES; children: ReactNode }) {
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm font-semibold ${STRIP_TONES[tone]}`}>
      {children}
    </p>
  );
}

export const FieldError = ({ children }: { children?: string }) =>
  children ? (
    <p role="alert" className="text-xs font-medium text-rose-600">
      {children}
    </p>
  ) : null;
