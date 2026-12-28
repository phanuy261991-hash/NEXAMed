import { useState, type FormEvent } from 'react';
import { Trash } from '@phosphor-icons/react';
import type { ControlledDrugReturnSummary } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { INPUT_BOX } from '../encounter/dose-controls';
import { InfoField } from '../encounter/PrescriptionRequiredInfoDialog';
import { returnQuantityText } from './controlled-drug-return-meta';
import { useDestroyControlledDrugReturnMutation } from './controlled-drug-return.queries';

const FORM_ID = 'destroy-return-form';

/** Ghi biên bản nhận lại đã huỷ thuốc xong; không hoàn tác được. */
export function DestroyControlledReturnDialog({ target, onClose }: { target: ControlledDrugReturnSummary; onClose: () => void }) {
  const mutation = useDestroyControlledDrugReturnMutation();
  const [note, setNote] = useState('');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mutation.isPending) return;
    mutation.mutate({ id: target.id, body: { version: target.version, note: note.trim() || undefined } }, { onSuccess: onClose });
  }

  return (
    <ConfirmDialog
      icon={Trash}
      size="md"
      title="Ghi đã huỷ thuốc nhận lại"
      rows={[{ label: 'Biên bản', value: target.returnNo }, ...target.lines.map((l) => ({ label: l.batchNo ? `Lô ${l.batchNo}` : 'Thuốc', value: `${l.drugName} · ${returnQuantityText(l.quantity, l.unitName)}` }))]}
      note="Ghi rồi thì không sửa lại được."
      error={mutation.isError ? describeSaveError(mutation.error) : null}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" form={FORM_ID} loading={mutation.isPending}>
            Ghi đã huỷ
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit}>
        <InfoField id="destroy-return-note" label="Ghi chú">
          <input id="destroy-return-note" type="text" autoComplete="off" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT_BOX} />
        </InfoField>
      </form>
    </ConfirmDialog>
  );
}
