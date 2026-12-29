import { Pill } from '@phosphor-icons/react';
import type { PregnancyDrugRuleItem } from '@nexamed/shared';
import { splitDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { DialogShell, InfoRow } from '../../shared/ui/InfoDialog';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { LevelBadge } from './LevelBadge';
import { RULE_STAGES } from './pregnancy-drug-view';

/** Xem một quy tắc: quy tắc mặc định chỉ xem; người không có quyền quản lý cũng xem quy tắc phòng khám ở đây. */
export function PregnancyDrugViewDialog({ rule, onClose }: { rule: PregnancyDrugRuleItem; onClose: () => void }) {
  const isDefault = rule.tier === 'DEFAULT';
  return (
    <DialogShell label={rule.label}>
      <ModalHeader icon={Pill} title={rule.label} subtitle={isDefault ? 'Quy tắc mặc định, chỉ xem' : 'Quy tắc của phòng khám'} onClose={onClose} />
      <DataTable
        ariaLabel="Mức theo giai đoạn"
        rows={RULE_STAGES}
        getRowKey={(s) => s.key}
        columns={[
          { key: 'stage', header: 'Giai đoạn', cell: (s) => <span className="font-semibold text-slate-900">{s.label}</span> },
          { key: 'level', header: 'Mức', cell: (s) => <LevelBadge level={rule[s.key]} /> },
        ]}
      />
      <dl className="mt-3">
        {rule.reason && <InfoRow label="Lý do">{rule.reason}</InfoRow>}
        {rule.alternative && <InfoRow label="Thay bằng">{rule.alternative}</InfoRow>}
        <InfoRow label="Nguồn">{rule.source}</InfoRow>
        {rule.sourceVersion && <InfoRow label="Bản quy tắc">{rule.sourceVersion}</InfoRow>}
        {isDefault && <InfoRow label="Kích hoạt">{rule.approval ? `${rule.approval.reviewerName}, ${splitDateTimeVn(rule.approval.at).date}` : 'Chờ duyệt'}</InfoRow>}
        {rule.approval?.note && <InfoRow label="Ghi chú">{rule.approval.note}</InfoRow>}
      </dl>
      <div className="mt-5 flex justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </DialogShell>
  );
}
