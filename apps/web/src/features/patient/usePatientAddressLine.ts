import { useMemo } from 'react';
import type { PatientAddress } from '@nexamed/shared';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { formatAddressLine } from './patient-form.utils';

/** Địa chỉ một dòng để điền sẵn vào giấy in. Danh mục tỉnh, phường tải lỗi thì phần đó hiện mã, không chặn việc in. */
export function usePatientAddressLine(patient: { address: PatientAddress | null } | undefined): { line: string; isLoading: boolean } {
  const provinces = useProvincesQuery();
  const wards = useAllWardsQuery();
  const line = useMemo(() => {
    const names = (rows: { code: string; name: string }[] | undefined) => Object.fromEntries((rows ?? []).map((r) => [r.code, r.name]));
    return patient ? formatAddressLine(patient.address, names(provinces.data?.items), names(wards.data?.items)) : '';
  }, [patient, provinces.data, wards.data]);
  return { line, isLoading: provinces.isLoading || wards.isLoading };
}
