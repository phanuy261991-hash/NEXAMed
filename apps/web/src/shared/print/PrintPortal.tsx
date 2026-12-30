import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PrintPreviewContext } from './print-preview.context';

/**
 * Tờ in ẩn gắn thẳng vào `body`. CSS in đặt `.print-area` theo `position: absolute`, nên dựng tờ in bên trong một khung có `relative`
 * (thẻ ở màn khám, hộp thoại) thì tờ bị bó vào khung đó, lệch trang và mất đầu trang (docs/DECISIONS.md #368).
 */
export function PrintPortal({ active, children }: { active: boolean; children: ReactNode }) {
  return active ? createPortal(children, document.body) : children;
}

export const PrintStackContext = createContext(false);

/** In nhiều chứng từ một lần, mỗi tờ một trang (docs/DECISIONS.md #242). Các `PrintDocument` bên trong đứng yên trong ngăn này. `onScreen`: ngăn đang hiện sẵn trên màn hình. */
export function PrintStack({ onScreen = false, className = '', children }: { onScreen?: boolean; className?: string; children: ReactNode }) {
  const preview = useContext(PrintPreviewContext) !== null;
  return (
    <PrintPortal active={!onScreen && !preview}>
      <PrintStackContext.Provider value>
        <div className={`print-stack ${className}`}>{children}</div>
      </PrintStackContext.Provider>
    </PrintPortal>
  );
}
