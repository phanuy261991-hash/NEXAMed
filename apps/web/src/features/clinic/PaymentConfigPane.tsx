import type { PackageDeclineMode } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from './clinic.queries';

/** Boxed Section Form Pattern — .claude/docs/ui-guidelines.md mục 9b. */
const sectionBoxClassName = 'relative rounded-lg border border-slate-200 p-4 pt-6';
const sectionBadgeClassName =
  'absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white';

/**
 * Chế độ xử lý khi khách bỏ MỘT dịch vụ nằm trong gói (docs/DECISIONS.md #280). Web không import giá trị lúc chạy từ `@nexamed/shared` (#073) nên nhãn/mô tả
 * lặp lại ở đây — nguồn sự thật là `PACKAGE_DECLINE_MODE_LABELS/HINTS` trong `packages/shared/src/service-decline.ts`.
 */
const PACKAGE_DECLINE_OPTIONS: { value: PackageDeclineMode; label: string; hint: string }[] = [
  { value: 'BLOCK', label: 'Không cho bỏ lẻ', hint: 'Chỉ bỏ được cả gói.' },
  { value: 'REPRICE_SINGLE', label: 'Bỏ lẻ, tính lại theo giá lẻ', hint: 'Các dịch vụ còn lại tính theo giá lẻ; khách có thể phải trả thêm.' },
  { value: 'KEEP_PACKAGE_PRICE', label: 'Bỏ lẻ, giữ nguyên giá gói', hint: 'Số tiền không đổi, khách vẫn trả đủ giá gói.' },
];

/**
 * "Cấu hình thanh toán" (Thu ngân cơ bản, Sprint 5/6) — pill riêng trong `/admin/system-config`
 * (yêu cầu chủ dự án trực tiếp, mockup Artifact đã duyệt). Bật/tắt tính năng "Thanh toán sau" CẤP
 * PHÒNG KHÁM (`tenant_setting.deferred_payment_enabled`, đọc/ghi qua `GET/PATCH /clinic-settings`
 * có sẵn từ S2-07 — không endpoint/permission mới). Tắt = mọi lượt khám bắt buộc thu tiền trước
 * khi vào Hàng đợi khám, checkbox "Thanh toán sau" tự ẩn khỏi form Tiếp nhận.
 */
export function PaymentConfigPane() {
  const settingsQuery = useClinicSettingsQuery();
  const labEnabled = useModulePackEnabled('lab').enabled;
  const updateMutation = useUpdateClinicSettingsMutation();

  const enabled = settingsQuery.data?.deferredPaymentEnabled ?? false;

  if (settingsQuery.isPending) {
    return <Skeleton className="h-28 w-full" />;
  }
  if (settingsQuery.isError) {
    return (
      <ErrorBanner
        message={settingsQuery.error instanceof ApiError ? settingsQuery.error.message : 'Không tải được cấu hình thanh toán.'}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  const blindCloseEnabled = settingsQuery.data?.cashierShiftBlindCloseEnabled ?? true;
  const shiftRequiredEnabled = settingsQuery.data?.cashierShiftRequiredEnabled ?? true;
  const multiCashierEnabled = settingsQuery.data?.cashierShiftMultiCashierEnabled ?? false;
  const cashVoucherApprovalEnabled = settingsQuery.data?.cashVoucherApprovalEnabled ?? false;
  const drawerSeparateEnabled = settingsQuery.data?.cashierDrawerSeparateEnabled ?? false;
  const walletMixedPaymentEnabled = settingsQuery.data?.walletMixedPaymentEnabled ?? false;
  const soloClinicWorkflowEnabled = settingsQuery.data?.soloClinicWorkflowEnabled ?? false;
  const pharmacySeparateInvoiceEnabled = settingsQuery.data?.pharmacySeparateInvoiceEnabled ?? false;
  const pharmacyStockTrackingEnabled = settingsQuery.data?.pharmacyStockTrackingEnabled ?? true;
  const prescriptionStockBlockEnabled = settingsQuery.data?.prescriptionStockBlockEnabled ?? false;
  const prescriptionSplitBlockEnabled = settingsQuery.data?.prescriptionSplitBlockEnabled ?? false;
  const medicationGuideEnabled = settingsQuery.data?.medicationGuideEnabled ?? true;
  const prescriptionDoseControlEnabled = settingsQuery.data?.prescriptionDoseControlEnabled ?? true;
  const prescriptionDoseBlockEnabled = settingsQuery.data?.prescriptionDoseBlockEnabled ?? false;
  const allowFreeTextPrescriptionEnabled = settingsQuery.data?.allowFreeTextPrescriptionEnabled ?? false;
  const paraclinicalBeforePaymentEnabled = settingsQuery.data?.paraclinicalBeforePaymentEnabled ?? false;
  const specimenScanRequired = settingsQuery.data?.specimenScanRequired ?? false;
  const packageDeclineMode: PackageDeclineMode = settingsQuery.data?.packageDeclineMode ?? 'BLOCK';

  return (
    <div className="space-y-8">
      {updateMutation.isError && (
        <ErrorBanner
          message="Chưa lưu được cấu hình. Công tắc vẫn giữ như cũ."
          onRetry={() => updateMutation.variables && updateMutation.mutate(updateMutation.variables)}
        />
      )}
      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Thanh toán sau</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Bật cho phép &quot;Thanh toán sau&quot;</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật để cho phép thực hiện dịch vụ trước khi thanh toán. Lễ tân có thể bỏ chọn để thu tiền ngay. Tắt để
              bắt buộc thanh toán trước khi thực hiện dịch vụ.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={enabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ deferredPaymentEnabled: e.target.checked })}
              aria-label='Bật cho phép "Thanh toán sau"'
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Chốt ca</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Yêu cầu mở ca trước khi thu tiền</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật (mặc định): Phải mở ca trước khi thu tiền, phù hợp phòng khám có nhiều người thay ca và cần đối
              soát.
              <br />
              Tắt: Thu tiền ngay, không cần mở/chốt ca. Phù hợp phòng khám nhỏ, không cần đối soát theo ca. Vẫn dùng
              được Mở ca/Chốt ca nếu muốn, chỉ là không bắt buộc.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={shiftRequiredEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ cashierShiftRequiredEnabled: e.target.checked })}
              aria-label="Yêu cầu mở ca trước khi thu tiền"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-4 flex items-start justify-between gap-5 border-t border-dashed border-slate-200 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Đối soát độc lập</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật (mặc định): Ẩn số tiền dự kiến cho đến khi nhập số tiền thực tế, giúp đối soát khách quan và hạn
              chế sai lệch.
              <br />
              Tắt: Hiển thị số tiền dự kiến trước khi nhập số tiền thực tế.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={blindCloseEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ cashierShiftBlindCloseEnabled: e.target.checked })}
              aria-label='Chế độ đối soát "Mù" khi Chốt ca'
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-4 flex items-start justify-between gap-5 border-t border-dashed border-slate-200 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Nhiều thu ngân cùng lúc</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Cả phòng khám dùng chung 1 két, chỉ mở được 1 ca tại một thời điểm.
              <br />
              Bật: Mỗi thu ngân mở ca riêng, làm việc song song — phiếu thu/hoàn tiền tự gắn đúng vào ca của người xử
              lý, chốt ca chỉ tính đúng giao dịch của người đó.
              {soloClinicWorkflowEnabled && (
                <span className="mt-1 block font-semibold text-amber-600">Phải tắt &quot;Chế độ xử lý nhanh&quot; ở dưới trước.</span>
              )}
            </p>
          </div>
          <label
            className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 items-center ${soloClinicWorkflowEnabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            title={soloClinicWorkflowEnabled ? 'Phải tắt "Chế độ xử lý nhanh" trước' : undefined}
          >
            <input
              type="checkbox"
              className="peer sr-only"
              checked={multiCashierEnabled}
              disabled={updateMutation.isPending || soloClinicWorkflowEnabled}
              onChange={(e) => updateMutation.mutate({ cashierShiftMultiCashierEnabled: e.target.checked })}
              aria-label="Nhiều thu ngân cùng lúc"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        {/* "Chế độ phòng khám 1 người" (mockup Artifact đã duyệt, 2026-09-14) — BẮT BUỘC tắt "Nhiều
            thu ngân cùng lúc" ở trên trước (loại trừ lẫn nhau, không có ý nghĩa cùng lúc — phòng
            khám 1 người không thể có nhiều thu ngân song song), cùng khuôn khoá chéo "Thủ quỹ riêng"
            ở dưới. Bật: "Đóng ca hôm nay" (TopBar) mở màn hình gộp "Kết thúc ngày làm việc" thay vì
            dialog nhỏ hiện tại — xem `EndOfDayDialog.tsx`. */}
        <div className="mt-4 flex items-start justify-between gap-5 rounded-lg border border-brand-teal/20 bg-brand-teal-tint p-3.5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Chế độ xử lý nhanh</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Đóng ca, Chốt ca thu ngân và Duyệt phiếu được thực hiện riêng biệt.
              <br />
              Bật: Gộp các bước Tổng kết ngày → Chốt ca thu ngân → Duyệt phiếu vào một quy trình khi thực hiện Đóng
              ca. Phù hợp với phòng khám có quy mô nhỏ hoặc mô hình vận hành kiêm nhiệm.
              {multiCashierEnabled && (
                <span className="mt-1 block font-semibold text-amber-600">Phải tắt &quot;Nhiều thu ngân cùng lúc&quot; ở trên trước.</span>
              )}
            </p>
          </div>
          <label
            className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 items-center ${multiCashierEnabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            title={multiCashierEnabled ? 'Phải tắt "Nhiều thu ngân cùng lúc" trước' : undefined}
          >
            <input
              type="checkbox"
              className="peer sr-only"
              checked={soloClinicWorkflowEnabled}
              disabled={updateMutation.isPending || multiCashierEnabled}
              onChange={(e) => updateMutation.mutate({ soloClinicWorkflowEnabled: e.target.checked })}
              aria-label="Chế độ xử lý nhanh"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Sổ quỹ & Thu chi</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Phiếu chi phải được duyệt</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Thu ngân tự lập phiếu chi, có hiệu lực ngay.
              <br />
              Bật: Phiếu chi mới lập ở trạng thái &quot;Chờ duyệt&quot;, chỉ tính vào tiền mặt dự kiến sau khi Quản lý
              duyệt. Phiếu thu không bị ảnh hưởng, luôn có hiệu lực ngay.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={cashVoucherApprovalEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ cashVoucherApprovalEnabled: e.target.checked })}
              aria-label="Phiếu chi phải được duyệt"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        {/* "Thủ quỹ riêng" (GĐ2) — BẮT BUỘC bật kèm "Nhiều thu ngân cùng lúc" ở trên (mô hình 1 két
            dùng chung/1 ca duy nhất không có khái niệm "két CỦA TỪNG người" để tách) — khoá toggle
            + tooltip khi chưa bật, backend cũng chặn cứng lại (CASHIER_DRAWER_SEPARATE_REQUIRES_
            MULTI_CASHIER) nếu lỡ bật sai thứ tự. */}
        <div className="mt-4 flex items-start justify-between gap-5 border-t border-dashed border-slate-200 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Thủ quỹ riêng</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Tiền thu khám bằng tiền mặt vào chung Quỹ tiền mặt của phòng khám.
              <br />
              Bật: Mỗi thu ngân có 1 két riêng, tự cấp lúc mở ca — tiền thu khám đi thẳng vào két riêng đó; lúc Chốt
              ca, hệ thống tự chuyển số tiền đã nộp về Quỹ tiền mặt chung.
              {!multiCashierEnabled && <span className="mt-1 block font-semibold text-amber-600">Phải bật &quot;Nhiều thu ngân cùng lúc&quot; ở trên trước.</span>}
            </p>
          </div>
          <label
            className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 items-center ${multiCashierEnabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            title={multiCashierEnabled ? undefined : 'Phải bật "Nhiều thu ngân cùng lúc" trước'}
          >
            <input
              type="checkbox"
              className="peer sr-only"
              checked={drawerSeparateEnabled}
              disabled={updateMutation.isPending || !multiCashierEnabled}
              onChange={(e) => updateMutation.mutate({ cashierDrawerSeparateEnabled: e.target.checked })}
              aria-label="Thủ quỹ riêng"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Ví tạm ứng</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Cho phép thanh toán hỗn hợp</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Ví tạm ứng chỉ trừ được khi đủ 100% số tiền cần thu, thiếu thì phải nạp thêm trước.
              <br />
              Bật: Cho phép trừ hết số dư ví rồi thu phần còn thiếu bằng tiền mặt/chuyển khoản trên cùng 1 phiếu thu.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={walletMixedPaymentEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ walletMixedPaymentEnabled: e.target.checked })}
              aria-label="Cho phép thanh toán hỗn hợp (ví tạm ứng)"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Khách không làm dịch vụ</span>

        <p className="text-[14.5px] font-semibold text-slate-900">Khi khách bỏ một dịch vụ trong gói</p>
        <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
          Dịch vụ lẻ ngoài gói luôn bỏ được. Phiếu đã thu không dùng được chế độ &quot;tính lại theo giá lẻ&quot;.
        </p>
        <div role="radiogroup" aria-label="Chế độ bỏ lẻ dịch vụ trong gói" className="mt-3 grid gap-2.5 md:grid-cols-3">
          {PACKAGE_DECLINE_OPTIONS.map((o) => {
            const checked = packageDeclineMode === o.value;
            return (
              <label
                key={o.value}
                className={`relative flex cursor-pointer flex-col rounded-lg border px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-blue-500/30 ${
                  checked ? 'border-brand-teal bg-brand-teal-tint' : 'border-slate-300 hover:border-blue-400'
                } ${updateMutation.isPending ? 'opacity-60' : ''}`}
              >
                <input
                  type="radio"
                  name="package-decline-mode"
                  value={o.value}
                  checked={checked}
                  disabled={updateMutation.isPending}
                  onChange={() => updateMutation.mutate({ packageDeclineMode: o.value })}
                  className="sr-only"
                />
                <span className="text-sm font-semibold text-slate-900">{o.label}</span>
                <span className="mt-1 text-[12.5px] leading-snug text-slate-500">{o.hint}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Kho Thuốc</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Tách hoá đơn tiền thuốc riêng</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): Phát thuốc cộng thẳng tiền vào hoá đơn dịch vụ khám đang mở của lượt khám.
              <br />
              Bật: Phát thuốc luôn tạo/cộng vào một hoá đơn tiền thuốc RIÊNG — phù hợp phòng khám có quầy thuốc/dược
              sĩ thu tiền riêng.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={pharmacySeparateInvoiceEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ pharmacySeparateInvoiceEnabled: e.target.checked })}
              aria-label="Tách hoá đơn tiền thuốc riêng"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Có kho thuốc</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật (mặc định): màn Kê đơn hiện tồn kho, cảnh báo/chặn kê vượt tồn, nút &quot;Phát thuốc&quot;.
              <br />
              Tắt: phòng khám KHÔNG có kho thuốc riêng — bệnh nhân cầm đơn ra ngoài mua, ẩn sạch các phần trên (trang
              &quot;Quản lý kho&quot; vẫn hoạt động bình thường nếu có nhu cầu khác).
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={pharmacyStockTrackingEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ pharmacyStockTrackingEnabled: e.target.checked })}
              aria-label="Có kho thuốc"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className={`text-[14.5px] font-semibold ${pharmacyStockTrackingEnabled ? 'text-slate-900' : 'text-slate-400'}`}>Chặn kê vượt tồn</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): kê vượt tổng tồn kho toàn phòng khám chỉ cảnh báo mềm, bác sĩ vẫn ký được.
              <br />
              Bật: chặn cứng, không cho ký đơn khi có dòng thuốc vượt tồn. Chỉ có ý nghĩa khi &quot;Có kho
              thuốc&quot; đang bật.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={prescriptionStockBlockEnabled}
              disabled={updateMutation.isPending || !pharmacyStockTrackingEnabled}
              onChange={(e) => updateMutation.mutate({ prescriptionStockBlockEnabled: e.target.checked })}
              aria-label="Chặn kê vượt tồn"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Chặn kê liều lẻ cho thuốc không chia được</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): kê liều lẻ (¼, ½ viên) cho thuốc đã tắt &quot;Cho phép chia nhỏ&quot; (viên nang, bao tan trong ruột,
              giải phóng kéo dài) chỉ cảnh báo, bác sĩ vẫn ký được và có thể &quot;Bỏ qua cảnh báo&quot;.
              <br />
              Bật: chặn cứng, không cho ký đơn khi còn thuốc không chia được đang kê liều lẻ.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={prescriptionSplitBlockEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ prescriptionSplitBlockEnabled: e.target.checked })}
              aria-label="Chặn kê liều lẻ cho thuốc không chia được"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Phiếu hướng dẫn dùng thuốc</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật (mặc định): có nút &quot;In hướng dẫn&quot; ở màn khám sau khi ký đơn và ở màn phát thuốc xong. Nội dung phiếu chỉnh ở Quản lý mẫu in.
              <br />
              Tắt: ẩn các nút này.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={medicationGuideEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ medicationGuideEnabled: e.target.checked })}
              aria-label="Phiếu hướng dẫn dùng thuốc"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Kiểm soát liều khi kê đơn</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật (mặc định): đơn có thuốc đã khai quy tắc liều sẽ được đối chiếu với tuổi và cân nặng bệnh nhân, bác sĩ thấy cảnh báo và gợi ý liều.
              <br />
              Tắt: không kiểm liều, quy tắc đã nhập vẫn được giữ.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={prescriptionDoseControlEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ prescriptionDoseControlEnabled: e.target.checked })}
              aria-label="Kiểm soát liều khi kê đơn"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Chặn ký khi liều vi phạm quy tắc</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): vượt liều chỉ cảnh báo, bác sĩ vẫn ký được và có thể &quot;Bỏ qua cảnh báo này&quot;.
              <br />
              Bật: không cho ký khi liều vượt trần mỗi lần, mỗi ngày hoặc thuốc chống chỉ định theo tuổi. Cần bật &quot;Kiểm soát liều khi kê đơn&quot;.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={prescriptionDoseBlockEnabled}
              disabled={updateMutation.isPending || !prescriptionDoseControlEnabled}
              onChange={(e) => updateMutation.mutate({ prescriptionDoseBlockEnabled: e.target.checked })}
              aria-label="Chặn ký khi liều vi phạm quy tắc"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Cho phép kê thuốc ngoài danh mục</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): bác sĩ chỉ kê được thuốc có sẵn trong danh mục.
              <br />
              Bật: bác sĩ thêm được dòng thuốc chỉ có tên tự do (thuốc phòng khám không có/không bán) để lưu đúng
              hồ sơ bệnh án — không tính tiền, không tính vào tồn kho, không phát được qua &quot;Phát thuốc&quot;.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={allowFreeTextPrescriptionEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ allowFreeTextPrescriptionEnabled: e.target.checked })}
              aria-label="Cho phép kê thuốc ngoài danh mục"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Cho thực hiện cận lâm sàng trước khi thu tiền</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): dịch vụ cận lâm sàng phải thu tiền xong mới lấy mẫu / gọi vào phòng được; chưa thu nằm ở tab &quot;Chờ thu tiền&quot;.
              <br />
              Bật: chưa thu tiền vẫn lấy mẫu và thực hiện được, hàng đợi hiện nhãn &quot;Nợ phí&quot; để thu ngân nhắc thu sau.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={paraclinicalBeforePaymentEnabled}
              disabled={updateMutation.isPending}
              onChange={(e) => updateMutation.mutate({ paraclinicalBeforePaymentEnabled: e.target.checked })}
              aria-label="Cho thực hiện cận lâm sàng trước khi thu tiền"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        {labEnabled && (
          <div className="mt-6 flex items-start justify-between gap-5 border-t border-slate-100 pt-6">
            <div>
              <p className="text-[14.5px] font-semibold text-slate-900">Bắt buộc quét đủ ống trước khi xác nhận lấy mẫu</p>
              <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
                Tắt (mặc định): ô &quot;Đã lấy&quot; của từng ống tích tay hoặc quét tem đều được.
                <br />
                Bật (khi phòng khám đã có máy quét mã vạch USB): chỉ quét tem mới tích được, không tích tay.
              </p>
            </div>
            <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={specimenScanRequired}
                disabled={updateMutation.isPending}
                onChange={(e) => updateMutation.mutate({ specimenScanRequired: e.target.checked })}
                aria-label="Bắt buộc quét đủ ống trước khi xác nhận lấy mẫu"
              />
              <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
              <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
