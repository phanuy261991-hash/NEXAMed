import { useMemo } from 'react';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';

/** Mã loại lịch hẹn mặc định (#339): lịch chưa chọn loại hiển thị như loại này. Khớp `DEFAULT_APPOINTMENT_TYPE_CODE` ở packages/shared (web chỉ import type nên khai báo cục bộ). */
export const DEFAULT_APPOINTMENT_TYPE_CODE = 'KHAM_BENH';

/** Màu chip theo mã loại seed (mockup N-HT đã duyệt); mã do phòng khám tự thêm dùng màu trung tính. */
const TYPE_CHIP_CLASS: Record<string, string> = {
  KHAM_BENH: 'bg-sky-100 text-sky-800',
  TAI_KHAM: 'bg-violet-100 text-violet-800',
  DINH_DUONG: 'bg-green-100 text-green-800',
  TIEM_CHUNG: 'bg-amber-100 text-amber-800',
};
const NEUTRAL_CHIP_CLASS = 'bg-slate-100 text-slate-700';

export function appointmentTypeChipClass(code: string): string {
  return TYPE_CHIP_CLASS[code] ?? NEUTRAL_CHIP_CLASS;
}

/**
 * Danh mục "Loại lịch hẹn": `options` = chỉ mục đang hoạt động (để chọn khi đặt lịch); `labelOf(code)` tra tên cả mục đã ẩn
 * (lịch cũ vẫn hiện đúng tên) và coi lịch chưa chọn loại (`null`) là loại mặc định. Danh mục chưa tải xong thì trả chính mã.
 */
export function useAppointmentTypes() {
  const activeQuery = useReferenceCatalogQuery('APPOINTMENT_TYPE');
  const allQuery = useReferenceCatalogQuery('APPOINTMENT_TYPE', true);
  return useMemo(() => {
    const names = new Map((allQuery.data?.items ?? activeQuery.data?.items ?? []).map((i) => [i.code, i.name] as const));
    return {
      options: (activeQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name })),
      /** `null` → mã mặc định. */
      codeOf: (code: string | null) => code ?? DEFAULT_APPOINTMENT_TYPE_CODE,
      labelOf: (code: string | null) => {
        const c = code ?? DEFAULT_APPOINTMENT_TYPE_CODE;
        return names.get(c) ?? (c === DEFAULT_APPOINTMENT_TYPE_CODE ? 'Khám bệnh' : c);
      },
    };
  }, [activeQuery.data, allQuery.data]);
}
