import { useState } from 'react';
import { ArrowClockwise, CheckCircle, Lightbulb, Scales, Warning } from '@phosphor-icons/react';
import type { PrescriptionDoseCheck } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { describeSaveError } from '../../shared/api/save-error';
import { useHasPermission } from '../auth/usePermission';
import { useIngredientDoseRulesQuery } from '../ingredient-dose/ingredient-dose.queries';
import { IngredientDoseViewDialog } from '../ingredient-dose/IngredientDoseViewDialog';
import { doseFindingState, formatDoseValue, type DoseFinding } from './dose-check-ui';

type Suggestion = PrescriptionDoseCheck['suggestions'][number];
type IngredientRule = PrescriptionDoseCheck['ingredientRules'][number];

const NOTE = 'mt-2 flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-[13px] font-semibold';

/** "Theo quy tắc mặc định của hoạt chất X." kèm nút xem quy tắc (#366). Chỉ tải danh mục khi bấm xem. */
function IngredientRuleNote({ rule }: { rule: IngredientRule }) {
  const canView = useHasPermission('drug_interaction', 'read');
  const [open, setOpen] = useState(false);
  const query = useIngredientDoseRulesQuery(open);
  const item = query.data?.items.find((r) => r.id === rule.ruleId);
  const failed = open && !query.isFetching && !item;
  return (
    <div className={`${NOTE} border-slate-200 bg-slate-50 text-slate-700`}>
      <span className="min-w-0 flex-1">{rule.message}</span>
      {canView && (
        <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" loading={open && query.isLoading} onClick={() => (failed ? void query.refetch() : setOpen(true))}>
          Xem quy tắc
        </Button>
      )}
      {failed && (
        <p role="alert" className="basis-full text-rose-700">
          {query.isError ? `Không tải được quy tắc. ${describeSaveError(query.error)}` : 'Quy tắc này vừa được thay đổi. Lưu lại đơn để kiểm theo quy tắc mới.'}
        </p>
      )}
      {open && item && <IngredientDoseViewDialog rules={[item]} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * Kết quả kiểm liều NGAY DƯỚI dòng thuốc (docs/DECISIONS.md #334, mockup đã duyệt 10/12/2026): cảnh báo vàng "Bỏ qua cảnh báo này", khung đỏ khi phòng khám bật chặn ký
 * (không bỏ qua được), xám "Đã bỏ qua… Hiện lại", dòng xanh "trong khoảng quy tắc" và gợi ý liều kèm nút "Áp dụng". Chỉ vẽ, mọi thao tác đi qua callback của PrescriptionPanel.
 */
export function DoseLineCheck({
  findings,
  inRule,
  suggestion,
  ingredientRule,
  unchecked,
  blockEnabled,
  canEdit,
  pending,
  onAcknowledge,
  onRestore,
  onApply,
}: {
  findings: DoseFinding[];
  inRule: string[];
  suggestion: Suggestion | null;
  /** Quy tắc theo hoạt chất đang áp cho thuốc này; chỉ hiện kèm cảnh báo hoặc gợi ý. */
  ingredientRule: IngredientRule | null;
  /** Vì sao chưa kiểm được liều của thuốc này. */
  unchecked: string[];
  blockEnabled: boolean;
  canEdit: boolean;
  pending: boolean;
  onAcknowledge: (key: string) => void;
  onRestore: (key: string) => void;
  onApply: (value: number) => void;
}) {
  return (
    <>
      {findings.map((f) => {
        const state = doseFindingState(f, blockEnabled);
        if (state === 'ack') {
          return (
            <div key={f.key} className={`${NOTE} border-slate-200 bg-slate-50 text-slate-600`}>
              Đã bỏ qua cảnh báo liều cho thuốc này.
              {canEdit && (
                <Button type="button" variant="secondary" className="px-2 py-0 text-[11px]" loading={pending} onClick={() => onRestore(f.key)}>
                  Hiện lại
                </Button>
              )}
            </div>
          );
        }
        const block = state === 'block';
        return (
          <div key={f.key} role="alert" className={`${NOTE} ${block ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {f.message}
              {block && ' Phòng khám đang chặn ký khi liều vi phạm quy tắc, hãy sửa liều.'}
            </span>
            {!block && canEdit && (
              <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" loading={pending} onClick={() => onAcknowledge(f.key)}>
                Bỏ qua cảnh báo này
              </Button>
            )}
          </div>
        );
      })}
      {findings.length === 0 &&
        inRule.map((message) => (
          <p key={message} className={`${NOTE} border-emerald-200 bg-emerald-50 text-emerald-800`}>
            <CheckCircle size={16} weight="fill" className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{message}</span>
          </p>
        ))}
      {suggestion && (
        <div className={`${NOTE} border-blue-200 bg-blue-50 text-blue-900`}>
          <Lightbulb size={16} weight="fill" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{suggestion.text}</span>
          {canEdit && (
            <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" onClick={() => onApply(suggestion.applyValue)}>
              Áp dụng {formatDoseValue(suggestion.applyValue)} {suggestion.unit}
            </Button>
          )}
        </div>
      )}
      {ingredientRule && (findings.length > 0 || suggestion) && <IngredientRuleNote rule={ingredientRule} />}
      {unchecked.map((message) => (
        <p key={message} className={`${NOTE} border-slate-200 bg-slate-50 text-slate-700`}>
          {message}
        </p>
      ))}
    </>
  );
}

/**
 * Đầu đơn: báo chưa kiểm được liều (kèm Thử lại, KHÔNG chặn ký), nhắc bộ quy tắc liều trẻ em chưa duyệt (#366) và nhắc cân nặng thiếu/cũ (kèm nút mở "Sinh hiệu"). Không có gì để báo thì không vẽ gì.
 */
export function DoseCheckBanner({
  doseCheck,
  canEdit,
  retrying,
  onRetry,
  onOpenVitals,
}: {
  doseCheck: PrescriptionDoseCheck | null | undefined;
  canEdit: boolean;
  retrying: boolean;
  onRetry: () => void;
  onOpenVitals?: () => void;
}) {
  const canViewRules = useHasPermission('drug_interaction', 'read');
  if (!doseCheck) return null;
  if (doseCheck.unavailable) {
    return (
      <div role="alert" className={`${NOTE} border-amber-200 bg-amber-50 text-amber-900`}>
        <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">Chưa kiểm được liều, thử lại sau. Vẫn ký đơn được.</span>
        <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" loading={retrying} onClick={onRetry}>
          <ArrowClockwise size={14} weight="bold" aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }
  const notice = doseCheck.weightNotice;
  if (!notice && !doseCheck.defaultRulesPending) return null;
  return (
    <>
      {doseCheck.defaultRulesPending && (
        <div className={`${NOTE} border-amber-200 bg-amber-50 text-amber-900`}>
          <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">Phòng khám chưa duyệt bộ quy tắc liều trẻ em, nên đơn này chưa được kiểm theo hoạt chất. Nhờ quản trị duyệt.</span>
          {canViewRules && (
            <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" onClick={() => window.open('/admin/catalog-clinical?pill=ingredient-dose', '_blank', 'noopener')}>
              Xem danh mục
            </Button>
          )}
        </div>
      )}
      {notice && (
        <div className={`${NOTE} border-amber-200 bg-amber-50 text-amber-900`}>
          <Scales size={16} weight="fill" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{notice.message}</span>
          {canEdit && onOpenVitals && (
            <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" onClick={onOpenVitals}>
              {notice.code === 'WEIGHT_MISSING' ? 'Nhập cân nặng' : 'Cập nhật sinh hiệu'}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
