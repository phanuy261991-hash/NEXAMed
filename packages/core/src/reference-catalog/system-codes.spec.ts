import { describe, expect, it } from 'vitest';
import { isSystemReferenceCatalogItem, SYSTEM_INCOME_EXPENSE_TYPE_CODES } from './system-codes';

describe('isSystemReferenceCatalogItem', () => {
  it('nhận đúng 3 mã Loại thu chi hệ thống', () => {
    expect([...SYSTEM_INCOME_EXPENSE_TYPE_CODES].sort()).toEqual(['PATIENT_ADVANCE', 'SUPPLIER_DEBT_PAYMENT', 'SUPPLIER_REFUND']);
    for (const code of SYSTEM_INCOME_EXPENSE_TYPE_CODES) expect(isSystemReferenceCatalogItem('INCOME_EXPENSE_TYPE', code)).toBe(true);
  });

  it('không nhận mã mẫu (TC…) hay cùng mã ở danh mục khác', () => {
    expect(isSystemReferenceCatalogItem('INCOME_EXPENSE_TYPE', 'TC00001')).toBe(false);
    expect(isSystemReferenceCatalogItem('PAYMENT_METHOD', 'PATIENT_ADVANCE')).toBe(false);
    expect(isSystemReferenceCatalogItem('INCOME_EXPENSE_TYPE', 'patient_advance')).toBe(false);
  });
});
