import { CheckCircle, Warning } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { PrescriptionComplianceIssueDto, PrescriptionTreatmentTermValue } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { useHasPermission } from '../auth/usePermission';
import { PrescriptionKindChip } from '../../shared/ui/PrescriptionKindChip';
import { ACTION_LABEL, TERM_MAX_DAYS, TREATMENT_TERM_LABEL, blockingRows, complianceVerb, durationExceededText, type ComplianceRow } from './prescription-compliance-ui';

const SMALL_BUTTON = 'shrink-0 px-2.5 py-0.5 text-xs';

/** "Chưa ký được, còn N mục cần bổ sung" — ngay trên nút Ký, mỗi mục có nút tới chỗ sửa (mockup màn 1). */
export function ComplianceBlockList({ title = 'Chưa ký được', issues, onFix }: { title?: string; issues: readonly PrescriptionComplianceIssueDto[]; onFix: (row: ComplianceRow) => void }) {
  const rows = blockingRows(issues);
  if (rows.length === 0) return null;
  return (
    <div role="alert" className="overflow-hidden rounded-lg border border-rose-300 bg-white">
      <p className="flex items-center gap-2 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-800">
        <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
        {title}, còn {rows.length} mục cần {complianceVerb(rows)}
      </p>
      <ul className="px-4">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 border-t border-rose-100 py-2 text-sm first:border-t-0">
            <span className="min-w-0 flex-1 text-slate-600">
              <span className="font-semibold text-slate-900">{row.title}</span> · {row.reason}
            </span>
            <Button type="button" variant="secondary" className={SMALL_BUTTON} onClick={() => onFix(row)}>
              {ACTION_LABEL[row.target]}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Nhắc bác sĩ chưa khai số giấy phép hành nghề: bản này chỉ nhắc. Trường này do Quản trị sửa nên chỉ người có quyền sửa tài khoản mới thấy nút. */
export function LicenseNotice({ issues }: { issues: readonly PrescriptionComplianceIssueDto[] }) {
  const navigate = useNavigate();
  const canEditAccounts = useHasPermission('user_account', 'manage');
  if (!issues.some((i) => i.code === 'LICENSE_MISSING')) return null;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-[13px] font-semibold text-amber-900">
      <Warning size={15} weight="fill" className="shrink-0 text-amber-600" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        Tài khoản của bạn chưa có số giấy phép hành nghề. Lần này vẫn ký được.{canEditAccounts ? '' : ' Nhờ quản trị khai giúp.'}
      </span>
      {canEditAccounts && (
        <Button type="button" variant="secondary" className={SMALL_BUTTON} onClick={() => navigate('/admin/catalog-organization', { state: { pillKey: 'accounts' } })}>
          Khai số giấy phép
        </Button>
      )}
    </div>
  );
}

/** Người đưa trẻ đã ghi trên đơn, kèm nút sửa. */
export function EscortLine({ name, relation, onEdit }: { name: string; relation: string | null; onEdit: () => void }) {
  return (
    <p className="flex items-center gap-2 text-sm text-slate-600">
      <span className="min-w-0">
        Người đưa trẻ: <span className="font-semibold text-slate-900">{relation ? `${name} (${relation})` : name}</span>
      </span>
      <Button type="button" variant="secondary" className={SMALL_BUTTON} onClick={onEdit}>
        Sửa
      </Button>
    </p>
  );
}

/** Dòng thuốc vượt số ngày: câu lỗi và nút đặt về mức tối đa. */
export function DurationExceededAlert({ issue, disabled, onApply }: { issue: PrescriptionComplianceIssueDto; disabled?: boolean; onApply: (days: number) => void }) {
  return (
    <div role="alert" className="mt-2 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[13px] font-semibold text-rose-800">
      <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{durationExceededText(issue)}</span>
      {!disabled && issue.maxDays !== null && (
        <Button type="button" variant="secondary" className={SMALL_BUTTON} onClick={() => onApply(issue.maxDays!)}>
          Đặt {String(issue.maxDays).padStart(2, '0')} ngày
        </Button>
      )}
    </div>
  );
}

const TERMS = ['ACUTE', 'LONG_TERM'] as const;

/** Đơn "N"/"H": bác sĩ chọn cấp tính hoặc dài ngày, không chọn sẵn. `action` nằm cuối dòng, `children` là phần dưới (bảng đợt của đơn “N”). `exceeded` = lựa chọn đang sai hoặc còn dòng vượt mức của loại này. */
export function TreatmentTermPicker({
  id,
  kind,
  value,
  exceeded,
  disabled,
  onChange,
  action,
  children,
}: {
  id: string;
  kind: 'N' | 'H';
  value: PrescriptionTreatmentTermValue | null;
  exceeded: boolean;
  disabled?: boolean;
  onChange: (value: PrescriptionTreatmentTermValue) => void;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div id={id} tabIndex={-1} className="scroll-mt-24 overflow-hidden rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30">
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
        <PrescriptionKindChip kind={kind} />
        <span className="text-sm font-semibold text-slate-800">Điều trị bệnh</span>
        <div role="group" aria-label={`Điều trị bệnh, đơn ${kind}`} className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {TERMS.map((term) => (
            <button
              key={term}
              type="button"
              disabled={disabled}
              aria-pressed={value === term}
              onClick={() => value !== term && onChange(term)}
              className={`px-4 py-1.5 text-sm font-semibold [&+&]:border-l [&+&]:border-slate-300 ${value === term ? 'bg-brand-teal text-white' : 'bg-white text-slate-700 hover:bg-brand-teal-tint'}`}
            >
              {TREATMENT_TERM_LABEL[term]}
            </button>
          ))}
        </div>
        {value !== null && !exceeded && !children && (
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-800">
            <CheckCircle size={15} weight="fill" className="text-emerald-600" aria-hidden="true" />
            Đúng giới hạn: {TREATMENT_TERM_LABEL[value].toLocaleLowerCase('vi-VN')} tối đa {String(TERM_MAX_DAYS[kind][value]).padStart(2, '0')} ngày.
          </span>
        )}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </div>
  );
}

/** Ô xác nhận bệnh ổn định khi kê trên 30 ngày (mockup màn 3). `diseaseName` = tên bệnh trong Phụ lục VII; hộp đính chính không biết tên thì để trống. */
export function StableConfirmBox({ id, checked, diseaseName, disabled, onChange }: { id: string; checked: boolean; diseaseName: string | null; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label htmlFor={id} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-4 py-2.5 ${checked ? 'border-emerald-200 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" />
      <span className={checked ? 'text-emerald-800' : 'text-amber-900'}>
        <span className="block text-sm font-semibold">Bệnh đang ổn định, kê trên 30 ngày</span>
        <span className="block text-[13px]">{diseaseName ?? 'Bệnh này'} nằm trong danh mục được kê tối đa 90 ngày.</span>
      </span>
    </label>
  );
}
