import { useRef, useState, type ReactNode } from 'react';
import { describeSaveError } from '../../shared/api/save-error';
import { resolveApiUrl } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { useHasPermission } from '../auth/usePermission';
import { usePatientDocumentsEnabledQuery } from '../clinic/clinic.queries';
import { makeThumbnail } from './make-thumbnail';
import { SIGNED_COPY_ACCEPT, prepareSignedCopy } from './prepare-upload-file';
import { useUploadPatientDocumentMutation } from './patient-document.queries';

interface AttachedDocument {
  id: string;
  name: string;
}

/**
 * Ảnh bản giấy đính vào một phiếu: chọn tệp, tải lên lúc lưu, xem lại. Tệp nằm ở "Hình ảnh & Tài liệu"; phiếu chỉ giữ id. `refetch` lấy lại danh sách tài liệu vì đường dẫn ảnh
 * chỉ sống ít phút.
 */
export function useAttachedCopies({ patientId, encounterId, namePrefix, category, buttonLabel, initialIds, documents, refetch }: { patientId: string; encounterId?: string; namePrefix: string; category: 'PARACLINICAL' | 'OTHER'; buttonLabel: string; initialIds: readonly string[]; documents: readonly AttachedDocument[]; refetch: () => Promise<readonly (AttachedDocument & { url: string })[] | null> }) {
  const upload = useUploadPatientDocumentMutation(patientId);
  const enabled = usePatientDocumentsEnabledQuery().data?.enabled === true;
  const canAttach = useHasPermission('patient_document', 'upload') && enabled;
  const [ids, setIds] = useState<string[]>([...initialIds]);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function pick(picked: File | undefined) {
    if (!picked) return;
    setError(null);
    const prepared = await prepareSignedCopy(picked, namePrefix);
    if ('error' in prepared) setError(prepared.error);
    else setFiles((cur) => [...cur, prepared.file]);
  }

  /** Tải các tệp mới rồi trả đủ id; `null` = lỗi, lời báo ở `rows`. Tải được tệp nào giữ tệp đó nên bấm lưu lại không tải lần hai. */
  async function uploadAll(): Promise<string[] | null> {
    let done = ids;
    setError(null);
    setUploading(true);
    try {
      for (const file of files) {
        const saved = await upload.mutateAsync({ file, fields: { category, ...(encounterId ? { encounterId } : {}) }, thumbnail: await makeThumbnail(file) });
        done = [...done, saved.id];
        setIds(done);
        setFiles((cur) => cur.filter((f) => f !== file));
      }
      return done;
    } catch (err) {
      setError(describeSaveError(err));
      return null;
    } finally {
      setUploading(false);
    }
  }

  async function view(id: string) {
    // Mở thẻ ngay trong cú bấm để trình duyệt không chặn, có đường dẫn mới rồi mới chuyển tới ảnh.
    const tab = window.open('', '_blank');
    const url = (await refetch())?.find((d) => d.id === id)?.url;
    if (tab && url) tab.location.href = resolveApiUrl(url);
    else {
      tab?.close();
      setError(url ? 'Trình duyệt đang chặn cửa sổ mới. Cho phép rồi bấm Xem lại.' : 'Không mở được ảnh, hãy thử lại.');
    }
  }

  const button: ReactNode = canAttach && (
    <>
      <input
        ref={input}
        type="file"
        accept={SIGNED_COPY_ACCEPT}
        className="hidden"
        aria-label={buttonLabel}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Button type="button" variant="secondary" onClick={() => input.current?.click()}>
        {buttonLabel}
      </Button>
    </>
  );
  const rows: ReactNode = (
    <>
      {documents
        .filter((d) => ids.includes(d.id))
        .map((d) => (
          <AttachedFileRow key={d.id} name={d.name} note="Lưu ở Hình ảnh & Tài liệu" action="Xem" onAction={() => void view(d.id)} />
        ))}
      {files.map((f, i) => (
        <AttachedFileRow key={f.name + i} name={f.name} note="Bấm Lưu để tải lên" action="Bỏ" onAction={() => setFiles((cur) => cur.filter((x) => x !== f))} />
      ))}
      {error && (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </>
  );
  return { button, rows, uploadAll, uploading, changed: files.length > 0 };
}

export function AttachedFileRow({ name, note, action, onAction }: { name: string; note: string; action: string; onAction: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
        <p className="text-[13px] text-slate-600">{note}</p>
      </div>
      <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
