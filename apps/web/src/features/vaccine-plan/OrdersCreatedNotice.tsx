import { CheckCircle } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { useHasPermission } from '../auth/usePermission';
import type { CreatedOrders } from './CreateOrdersDialog';

/** Dòng báo đã tạo đơn, kèm đường tới từng đơn (chỉ khi người dùng xem được Đơn đặt hàng NCC). */
export function OrdersCreatedNotice({ result }: { result: CreatedOrders }) {
  const canRead = useHasPermission('purchase_order', 'read');
  return (
    <p role="status" className="flex flex-shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
      <CheckCircle size={16} weight="fill" aria-hidden="true" />
      <span className="font-semibold">{result.submitted ? `Đã gửi duyệt ${result.orders.length} đơn đặt hàng:` : `Đã lưu nháp ${result.orders.length} đơn đặt hàng:`}</span>
      {result.orders.map((o) =>
        canRead ? (
          <Link key={o.id} to={`/inventory/purchase-orders/${o.id}`} className="font-semibold text-blue-700 hover:underline">
            {o.orderNo}
          </Link>
        ) : (
          <span key={o.id}>{o.orderNo}</span>
        ),
      )}
    </p>
  );
}
