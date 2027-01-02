import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Syringe } from '@phosphor-icons/react';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { useHasAnyPermission } from '../auth/usePermission';
import { DRUG_MANAGE_PERMISSIONS } from '../auth/admin-permissions';
import { useDrugsQuery } from '../drug/drug.queries';

/**
 * "Thêm sản phẩm" của một vắc-xin: chọn một MẶT HÀNG KHO loại Vắc-xin chưa thuộc vắc-xin nào (hãng, nước sản xuất, giá, lô nằm ở mặt hàng). Tạo mặt hàng mới ở Danh mục Thuốc & Vật tư.
 * `takenDrugIds` = mặt hàng đã nối vào MỘT vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin) nên không đưa vào danh sách chọn.
 */
export function VaccineProductDialog({
  vaccineName,
  takenDrugIds,
  submitting,
  onCancel,
  onSubmit,
}: {
  vaccineName: string;
  takenDrugIds: ReadonlySet<string>;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (drugId: string) => Promise<void>;
}) {
  const drugsQuery = useDrugsQuery({ itemType: 'VACCINE', includeInactive: false });
  const canOpenDrugCatalog = useHasAnyPermission(DRUG_MANAGE_PERMISSIONS);
  const [drugId, setDrugId] = useState('');
  const { saveError, run } = useSaveAttempt();

  const options = useMemo(
    () => (drugsQuery.data?.items ?? []).filter((d) => !takenDrugIds.has(d.id)).map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` })),
    [drugsQuery.data, takenDrugIds],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (drugId === '') return;
    if (await run(() => onSubmit(drugId))) onCancel();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Syringe} title="Thêm sản phẩm" subtitle={vaccineName} onClose={onCancel} />
        <div className="mb-4 mt-4 flex flex-col gap-1.5">
          <label htmlFor="vaccine-product-drug" className="text-sm font-semibold text-slate-800">
            Mặt hàng trong kho <span className="text-rose-500">*</span>
          </label>
          {drugsQuery.isError ? (
            <ErrorBanner error={drugsQuery.error} message="Không tải được danh sách vắc-xin trong kho." onRetry={() => void drugsQuery.refetch()} />
          ) : (
            <SearchableCombobox id="vaccine-product-drug" value={drugId} options={options} onChange={setDrugId} placeholder={drugsQuery.isPending ? 'Đang tải…' : 'Chọn mặt hàng vắc-xin'} searchPlaceholder="Tìm theo mã hoặc tên…" />
          )}
          {!drugsQuery.isPending && !drugsQuery.isError && options.length === 0 && (
            <p className="text-sm text-slate-600">
              Chưa có mặt hàng vắc-xin nào chưa gắn.{' '}
              {canOpenDrugCatalog ? (
                <>
                  Thêm ở{' '}
                  <Link to="/admin/catalog-pharmacy" className="font-semibold text-blue-600 hover:underline">
                    Danh mục Thuốc &amp; Vật tư
                  </Link>{' '}
                  (chọn "Thêm mặt hàng" → "Thêm vắc-xin").
                </>
              ) : (
                'Nhờ người quản lý kho thêm mặt hàng loại Vắc-xin ở Danh mục Thuốc & Vật tư.'
              )}
            </p>
          )}
        </div>
        <RecordFormNotice saveError={saveError} />
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          <Button type="submit" loading={submitting} disabled={drugId === ''}>
            Thêm
          </Button>
        </div>
      </form>
    </div>
  );
}
