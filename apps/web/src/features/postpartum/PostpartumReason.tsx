import { useState, type ReactNode } from 'react';
import type { ContraceptiveGroup, PostpartumContext } from '@nexamed/shared';
import { Textarea } from '../../shared/ui/Textarea';
import { FieldError, ToneStrip } from '../abortion-record/step-parts';
import { postpartumDays } from './postpartum-draft';
import { postpartumContraceptionWarning } from './postpartum-model';

/** Cảnh báo tránh thai sau sinh và ô "Lý do vẫn dùng"; bác sĩ quyết, có lý do là lưu được. */
export function usePostpartumReason({ id, birth, typeCode, group, on, showError }: { id: string; birth: PostpartumContext | null; typeCode: string; group: ContraceptiveGroup | null; on: string; showError: boolean }): { reason: string; missing: boolean; field: ReactNode } {
  const [text, setText] = useState('');
  const days = birth && on !== '' ? postpartumDays(birth.deliveredOn, on) : -1;
  const warning = birth && typeCode !== '' ? postpartumContraceptionWarning({ typeCode, group, days, breastfeeding: birth.breastfeeding }) : null;
  const missing = warning !== null && text.trim() === '';
  if (warning === null) return { reason: '', missing, field: null };
  return {
    reason: text.trim(),
    missing,
    field: (
      <>
        <ToneStrip tone="warning">{warning}</ToneStrip>
        <div>
          <Textarea id={id} label="Lý do vẫn dùng" required rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          <FieldError>{showError && missing ? 'Ghi lý do vẫn dùng.' : undefined}</FieldError>
        </div>
        {typeCode === 'COMBINED_PILL' && birth?.breastfeeding !== false && (
          <p className="text-[13px] text-slate-600">Loại phù hợp hơn khi cho con bú: vòng, que cấy{days >= 42 ? ', thuốc tiêm' : ''} hoặc viên chỉ có progestin.</p>
        )}
      </>
    ),
  };
}
