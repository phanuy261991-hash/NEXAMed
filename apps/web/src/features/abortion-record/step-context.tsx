import { useState, type ReactNode } from 'react';
import type { AbortionEncounterResponse, AbortionRecordView, AbortionStep, AmendAbortionRecordRequest, SaveAbortionRecordRequest, SaveAbortionSupportRequest } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Textarea } from '../../shared/ui/Textarea';
import type { AbortionAction } from './abortion-record.queries';
import { ABORTION_LIMITS } from './abortion-view';

export type SectionBody =
  | Pick<Extract<SaveAbortionRecordRequest, { section: 'assessment' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionRecordRequest, { section: 'consent' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionRecordRequest, { section: 'procedure' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionRecordRequest, { section: 'medication' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionRecordRequest, { section: 'review' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionSupportRequest, { section: 'counseling' }>, 'section' | 'data'>
  | Pick<Extract<SaveAbortionSupportRequest, { section: 'observation' }>, 'section' | 'data'>;

/** Phần dùng chung của năm bước: dữ liệu đang có, quyền, và cách lưu. `submit` trả `null` khi lỗi, lỗi đã hiện ở `errorBanner`. */
export interface StepContext {
  data: AbortionEncounterResponse;
  record: AbortionRecordView | null;
  today: string;
  /** Bước này chỉ xem. */
  readOnly: boolean;
  /** Đang đính chính hồ sơ đã ký: lưu ra bản mới kèm lý do. */
  amending: boolean;
  pending: boolean;
  errorBanner: ReactNode;
  clearError: () => void;
  reason: string;
  reasonMissing: boolean;
  setReason: (reason: string) => void;
  startAmend: (() => void) | null;
  cancelAmend: () => void;
  submit: (action: (version: number) => AbortionAction) => Promise<AbortionEncounterResponse | null>;
  goTo: (step: AbortionStep) => void;
  close: () => void;
  drafts: Partial<Record<AbortionStep, unknown>>;
}

const SUPPORT_SECTIONS = ['counseling', 'observation'];

/** Lưu một phần: đính chính nếu đang ở bản đã ký, phần điều dưỡng đi đường riêng, còn lại là phần của bác sĩ. */
export function saveSection(ctx: StepContext, body: SectionBody): Promise<AbortionEncounterResponse | null> {
  return ctx.submit((version) => {
    if (ctx.amending) return { type: 'amend', body: { ...body, version, amendmentReason: ctx.reason.trim() } as AmendAbortionRecordRequest };
    if (SUPPORT_SECTIONS.includes(body.section)) return { type: 'support', body: { ...body, version } as SaveAbortionSupportRequest };
    return { type: 'save', body: { ...body, ...(ctx.record ? { version } : {}) } as SaveAbortionRecordRequest };
  });
}

/** Chữ đang nhập dở của từng bước giữ ở hộp ngoài nên qua lại giữa các bước không mất. */
export function useStepDraft<T>(ctx: StepContext, step: AbortionStep, initial: () => T): [T, (patch: Partial<T>) => void, () => void] {
  const [draft, setDraft] = useState<T>(() => (ctx.drafts[step] as T | undefined) ?? initial());
  const patch = (p: Partial<T>) => {
    const next = { ...draft, ...p };
    ctx.drafts[step] = next;
    setDraft(next);
  };
  return [draft, patch, () => delete ctx.drafts[step]];
}

/** Khoá các ô nhập khi chỉ xem; nút In và Xem đặt ngoài khung này vẫn bấm được. */
export const Lock = ({ ctx, children, className = 'gap-4' }: { ctx: StepContext; children: ReactNode; className?: string }) => (
  <fieldset disabled={ctx.readOnly} className={`flex min-w-0 flex-col border-0 p-0 ${className}`}>
    {children}
  </fieldset>
);

/** Khung của một bước: phần thân cuộn được, hàng nút ở đáy, Enter để lưu. */
export function StepForm({ ctx, onSubmit, actions, extra, children }: { ctx: StepContext; onSubmit: () => void; /** Các nút lưu, đứng sau nút Đóng. */ actions?: ReactNode; /** Nút phụ ở bên trái. */ extra?: ReactNode; children: ReactNode }) {
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ctx.pending && !ctx.readOnly) onSubmit();
      }}
    >
      <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {ctx.errorBanner}
        <div className="flex flex-col gap-4">
          {ctx.amending && (
            <div>
              <Textarea id="abortion-amend-reason" label="Lý do đính chính" required rows={2} maxLength={ABORTION_LIMITS.text} value={ctx.reason} onChange={(e) => ctx.setReason(e.target.value)} />
              {ctx.reasonMissing && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  Nhập lý do đính chính.
                </p>
              )}
            </div>
          )}
          {children}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2.5 border-t border-slate-200 px-6 py-4">
        {extra}
        {extra && <span className="flex-1" />}
        <Button type="button" variant="secondary" onClick={ctx.amending ? ctx.cancelAmend : ctx.close}>
          {ctx.amending ? 'Bỏ đính chính' : 'Đóng'}
        </Button>
        {ctx.startAmend && (
          <Button type="button" variant="info" onClick={ctx.startAmend}>
            Đính chính
          </Button>
        )}
        {ctx.amending ? (
          <Button type="submit" loading={ctx.pending}>
            Lưu đính chính
          </Button>
        ) : (
          !ctx.readOnly && actions
        )}
      </div>
    </form>
  );
}
