import { useMemo } from 'react';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';

/** Tra tên từ mã danh mục dùng chung; chưa tải xong hoặc mã lạ thì hiện chính mã. */
export interface ProductNameLookup {
  manufacturerName: (code: string) => string;
  countryName: (code: string) => string;
}

/**
 * Sản phẩm vắc-xin lưu MÃ hãng sản xuất (danh mục MANUFACTURER) và MÃ nước sản xuất (COUNTRY_OF_ORIGIN) — hook này đổi mã sang tên để hiển thị/in.
 * Dùng ở "Vắc-xin & lịch tiêm", "Gói tiêm mẫu" và "Bán gói tiêm".
 */
export function useProductNameLookup(): ProductNameLookup {
  const manufacturers = useReferenceCatalogQuery('MANUFACTURER');
  const countries = useReferenceCatalogQuery('COUNTRY_OF_ORIGIN');
  return useMemo(() => {
    const byCode = (items: ReadonlyArray<{ code: string; name: string }> | undefined) => {
      const map = new Map((items ?? []).map((m) => [m.code, m.name]));
      return (code: string) => map.get(code) ?? code;
    };
    return { manufacturerName: byCode(manufacturers.data?.items), countryName: byCode(countries.data?.items) };
  }, [manufacturers.data, countries.data]);
}
