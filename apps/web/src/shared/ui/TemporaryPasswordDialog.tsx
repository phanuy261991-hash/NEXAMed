import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle, Check, Copy, Warning } from '@phosphor-icons/react';
import { copyText } from '../format/clipboard';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { ModalHeader } from './ModalHeader';

/**
 * Hộp thoại hiện MẬT KHẨU TẠM một lần sau khi tạo tài khoản / cấp lại mật khẩu (docs/DECISIONS.md #305, mockup "Mật khẩu tạm NEXAMed"). Dùng chung mọi nơi cần
 * giao một mã bí mật một lần (mật khẩu tạm tài khoản nhân viên, sau này tài khoản đầu của công ty mới...): nơi gọi chỉ truyền tiêu đề, các dòng thông tin, giá trị bí mật
 * và nút phụ.
 *
 * Đóng mà CHƯA bấm "Sao chép" lần nào (nút Xong, nút X hoặc Esc) → hỏi lại một lần ("Chưa sao chép mật khẩu"), vì giá trị này không xem lại được. Sao chép dùng
 * `copyText` (có dự phòng khi trình duyệt không có Clipboard API — máy trạm LAN mở bằng `http://<IP>`).
 */
export function TemporaryPasswordDialog({
  title,
  rows,
  secret,
  secretLabel = 'Mật khẩu tạm',
  oneTimeNote,
  footnote,
  secondaryAction,
  doneLabel = 'Xong',
  closeWarningTarget,
  onClose,
}: {
  title: string;
  /** Thông tin ngắn dạng `nhãn | giá trị` phía trên ô mật khẩu (tên nhân viên, tên đăng nhập...). */
  rows: Array<{ label: string; value: ReactNode; sub?: string }>;
  secret: string;
  secretLabel?: string;
  /** Dòng giải thích dưới tiêu đề "Chỉ hiện một lần". */
  oneTimeNote: string;
  /** Chú thích ngắn bên trái hàng nút. */
  footnote?: string;
  /** Nút phụ cạnh "Xong" (ví dụ "Thêm tài khoản khác"); nơi gọi tự xử lý việc đóng hộp. */
  secondaryAction?: { label: string; onClick: () => void };
  doneLabel?: string;
  /** Tên hiện trong câu hỏi lại khi đóng chưa sao chép (ví dụ tên đăng nhập). */
  closeWarningTarget?: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [everCopied, setEverCopied] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function handleCopy() {
    const ok = await copyText(secret);
    setCopyFailed(!ok);
    if (!ok) return;
    setCopied(true);
    setEverCopied(true);
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopied(false), 2500);
  }

  function requestClose() {
    if (everCopied) onClose();
    else setConfirmingClose(true);
  }

  // Esc đóng hộp (có hỏi lại nếu chưa sao chép). Khi hộp hỏi lại đang mở, Esc do hộp đó xử lý.
  useEffect(() => {
    if (confirmingClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
        <div className="w-full max-w-[440px] rounded-xl bg-white p-5 shadow-xl">
          <ModalHeader icon={CheckCircle} tone="success" title={title} onClose={requestClose} />

          <dl className="divide-y divide-slate-100 border-b border-slate-100 text-sm">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="flex-none text-slate-500">{row.label}</dt>
                <dd className="min-w-0 text-right">
                  <span className="block wrap-break-word font-semibold text-slate-900">{row.value}</span>
                  {row.sub && <span className="block truncate text-xs text-slate-500">{row.sub}</span>}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-dashed border-slate-400 bg-slate-50 py-2.5 pl-4 pr-2.5">
            <span className="basis-full text-xs font-semibold text-slate-500">{secretLabel}</span>
            <code className="select-all font-mono text-[22px] font-semibold tracking-wider text-slate-900" data-testid="temporary-password">
              {secret}
            </code>
            <Button type="button" variant={copied ? 'success' : 'secondary'} className="px-3 py-1.5 text-[13px]" onClick={() => void handleCopy()}>
              {copied ? <Check size={15} weight="bold" aria-hidden="true" /> : <Copy size={15} weight="bold" aria-hidden="true" />}
              {copied ? 'Đã sao chép' : 'Sao chép'}
            </Button>
          </div>
          {copyFailed && (
            <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">
              Không sao chép được. Hãy bôi đen mật khẩu rồi bấm Ctrl+C.
            </p>
          )}

          <div className="mt-3 flex gap-2.5 border-l-4 border-l-amber-500 bg-amber-50 px-3 py-2.5 text-[13px]">
            <Warning size={18} weight="fill" className="mt-0.5 flex-none text-amber-600" aria-hidden="true" />
            <div>
              <p className="font-semibold text-amber-800">Chỉ hiện một lần</p>
              <p className="text-slate-700">{oneTimeNote}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {footnote && <span className="mr-auto text-xs text-slate-500">{footnote}</span>}
            {secondaryAction && (
              <Button type="button" variant="secondary" onClick={secondaryAction.onClick}>
                {secondaryAction.label}
              </Button>
            )}
            <Button type="button" onClick={requestClose}>
              {doneLabel}
            </Button>
          </div>
        </div>
      </div>

      {confirmingClose && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Chưa sao chép mật khẩu"
          note={`Đóng bây giờ sẽ không xem lại được mật khẩu tạm${closeWarningTarget ? ` của ${closeWarningTarget}` : ''}. Lúc đó phải cấp lại.`}
          onClose={() => setConfirmingClose(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirmingClose(false)}>
                Quay lại
              </Button>
              <Button type="button" variant="danger" onClick={onClose}>
                Vẫn đóng
              </Button>
            </>
          }
        />
      )}
    </>
  );
}
