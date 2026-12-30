import { useState } from 'react';
import type { ContraceptiveSupply } from '@nexamed/shared';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { Field, InputField } from '../obgyn-history/fields';
import { CONTRACEPTION_LIMITS } from './contraception-model';
import { useGynSuppliesQuery } from './gyn-care.queries';

export const EMPTY_SUPPLY: ContraceptiveSupply = { drugId: null, drugName: '', lotNumber: '', lotExpiresOn: null };

/** Mặt hàng và lô lấy từ kho của chi nhánh. Chỉ ghi lại đã dùng lô nào, không trừ kho. */
function useSupply(value: ContraceptiveSupply, enabled: boolean) {
  const [q, setQ] = useState('');
  const query = useGynSuppliesQuery(useDebouncedValue(q, 300).trim(), enabled);
  const items = query.data?.items ?? [];
  return { setQ, items, lots: items.find((i) => i.drugId === value.drugId)?.lots.filter((l) => !l.expired) ?? [], isError: query.isError };
}

/** Hai ô "Mặt hàng trong kho" và "Số lô"; `showExpiry` thêm ô "Hạn dùng của lô". Trả từng ô để nơi gọi tự xếp lưới. */
export function useSupplyFields({ id, value, onChange, disabled = false }: { id: string; value: ContraceptiveSupply; onChange: (value: ContraceptiveSupply) => void; disabled?: boolean }) {
  const { setQ, items, lots, isError } = useSupply(value, !disabled);
  const pickDrug = (drugId: string) => {
    const item = items.find((i) => i.drugId === drugId);
    onChange(item ? { drugId, drugName: item.name, lotNumber: '', lotExpiresOn: null } : EMPTY_SUPPLY);
  };
  const pickLot = (lotNumber: string) => onChange({ ...value, lotNumber, lotExpiresOn: lots.find((l) => l.lotNumber === lotNumber)?.expiresOn ?? value.lotExpiresOn });
  const drug = (
    <Field key="drug" id={`${id}-drug`} label="Mặt hàng trong kho">
      <SearchableCombobox
        id={`${id}-drug`}
        value={value.drugId ?? ''}
        options={[{ value: '', label: 'Không lấy từ kho' }, ...items.map((i) => ({ value: i.drugId, label: i.name }))]}
        selectedLabel={value.drugName}
        onChange={pickDrug}
        onSearch={setQ}
        searchStatus={isError ? 'Không tải được danh sách kho. Vẫn gõ được số lô.' : undefined}
        placeholder="Chọn mặt hàng"
        searchPlaceholder="Tên hoặc mã"
        disabled={disabled}
      />
    </Field>
  );
  const lot =
    value.drugId !== null && lots.length > 0 ? (
      <Field key="lot" id={`${id}-lot`} label="Số lô">
        <Combobox id={`${id}-lot`} value={value.lotNumber} options={withLegacyValueOption(lots.map((l) => ({ value: l.lotNumber, label: l.lotNumber })), value.lotNumber)} onChange={pickLot} placeholder="Chọn lô" disabled={disabled} />
      </Field>
    ) : (
      <InputField key="lot" id={`${id}-lot`} label="Số lô" value={value.lotNumber} onChange={(lotNumber) => onChange({ ...value, lotNumber })} maxLength={CONTRACEPTION_LIMITS.lot} disabled={disabled} />
    );
  const expiry = (
    <Field key="expiry" id={`${id}-expiry`} label="Hạn dùng của lô">
      <DateInput id={`${id}-expiry`} value={value.lotExpiresOn ?? ''} onChange={(v) => onChange({ ...value, lotExpiresOn: v || null })} disabled={disabled} />
    </Field>
  );
  return { drug, lot, expiry };
}
