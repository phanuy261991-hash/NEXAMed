import { useState } from 'react';
import { Smiley } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import type { BirthHistory } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { Button } from '../../shared/ui/Button';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { BirthHistoryFields } from './BirthHistoryFields';
import {
  birthHistoryToFormValues,
  birthHistoryToRequest,
  hasAnyBirthHistoryInput,
  validateBirthHistory,
  type BirthHistoryFormValues,
} from './birth-history-view';
import { getBirthHistory } from './birth-history.api';
import { useSaveBirthHistoryMutation } from './birth-history.queries';

/**
 * Hộp Thêm/Sửa "Tiền sử sinh" (mockup N1-4, docs/DECISIONS.md #330). Enter để lưu (form `<form>`). Lỗi lưu hiện ngay trong hộp và GIỮ NGUYÊN dữ liệu đang nhập;
 * xung đột phiên bản (người khác vừa sửa) có nút "Tải lại dữ liệu mới" nạp bản mới vào các ô.
 */
export function BirthHistoryDialog({
  patientId,
  patientName,
  item,
  onClose,
}: {
  patientId: string;
  patientName: string;
  /** Bản đang có (sửa) hoặc `null` (thêm mới). */
  item: BirthHistory | null;
  onClose: () => void;
}) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const mutation = useSaveBirthHistoryMutation(patientId);
  const [values, setValues] = useState<BirthHistoryFormValues>(() => birthHistoryToFormValues(item));
  const [version, setVersion] = useState<number | undefined>(item?.version);
  const [showErrors, setShowErrors] = useState(false);
  const [reloading, setReloading] = useState(false);
  const { saveError, run, clear } = useSaveAttempt();

  const errors = validateBirthHistory(values);
  const hasErrors = Object.keys(errors).length > 0;
  const empty = !hasAnyBirthHistoryInput(values);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (hasErrors || empty) return;
    if (await run(() => mutation.mutateAsync(birthHistoryToRequest(values, version)))) onClose();
  }

  /** Nạp bản mới nhất từ máy chủ vào các ô (sau xung đột phiên bản). */
  async function reload() {
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: queryKey(tenantId, 'patient', 'birth-history', patientId), queryFn: () => getBirthHistory(patientId), staleTime: 0 });
      setValues(birthHistoryToFormValues(fresh.item));
      setVersion(fresh.item?.version);
      clear();
    } catch {
      // Tải lại cũng lỗi: giữ nguyên khung lỗi lưu hiện tại để người dùng thử lại.
    } finally {
      setReloading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-labelledby="birth-history-title">
      <form className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Smiley} title="Tiền sử sinh" subtitle={patientName} onClose={onClose} />

        {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} reloading={reloading} />}
        {showErrors && empty && !saveError && <SaveErrorBanner message="Nhập ít nhất một thông tin tiền sử sinh." />}

        <BoxedSection badge="Lúc sinh">
          <BirthHistoryFields
            idPrefix="birth-history"
            layout="two-column"
            values={values}
            errors={showErrors ? errors : {}}
            onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
            autoFocusFirst
          />
        </BoxedSection>

        <div className="mt-5 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
