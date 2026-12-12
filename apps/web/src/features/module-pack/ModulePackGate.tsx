import type { ReactNode } from 'react';
import type { ModulePackId } from '@nexamed/shared';
import { PageFallback } from '../../shared/ui/PageFallback';
import { AccessDeniedState } from '../../shared/ui/AccessDeniedState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ApiError } from '../../shared/api/client';
import { MODULE_PACK_CHOICES } from './module-pack-choices';
import { useModulePackEnabled } from './module-pack.queries';

/**
 * Bọc MỘT route/màn hình thuộc "gói chức năng bổ sung" (docs/DECISIONS.md #341, mockup N4 màn 7). Gói tắt: máy chủ vẫn từ chối (409) nếu gọi API trực tiếp, còn người mở thẳng đường dẫn
 * thì thấy màn thông báo cụ thể có lối về trang chủ — không trang trắng, không mã lỗi. Tải trạng thái gói lỗi: banner kèm "Thử lại".
 */
export function ModulePackGate({ packId, children }: { packId: ModulePackId; children: ReactNode }) {
  const { enabled, isPending, isError, error, refetch } = useModulePackEnabled(packId);
  if (isPending) return <PageFallback />;
  if (isError) {
    return (
      <div className="mx-auto max-w-[1400px] p-8">
        <ErrorBanner message={error instanceof ApiError ? error.message : 'Không tải được trạng thái các gói chức năng. Thử lại sau ít phút.'} onRetry={refetch} />
      </div>
    );
  }
  if (!enabled) {
    return (
      <div className="mx-auto max-w-[1400px] p-8">
        <AccessDeniedState
          title="Chức năng này chưa được cấp cho phòng khám"
          description={`Phòng khám chưa bật gói "${MODULE_PACK_CHOICES[packId].label}". Liên hệ nhà cung cấp phần mềm để bật gói này.`}
        />
      </div>
    );
  }
  return <>{children}</>;
}
