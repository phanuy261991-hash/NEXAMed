import { describe, expect, it } from 'vitest';
import { findDrugInteractions, type InteractionDrugLine, type InteractionRule } from './match';

const rule = (over: Partial<InteractionRule> & Pick<InteractionRule, 'a' | 'b'>): InteractionRule => ({
  id: 'r1',
  tier: 'BYT',
  severity: 'CONTRAINDICATED',
  conditional: false,
  ...over,
});
const side = (label: string, names: string[], groupCodes: string[] = []) => ({ label, names, groupCodes });
const line = (drugId: string, drugName: string, names: string[], groupCodes: string[] = []): InteractionDrugLine => ({ drugId, drugName, names, groupCodes });

const NSAID_KETOROLAC = rule({ a: side('Aceclofenac', ['Aceclofenac']), b: side('Ketorolac', ['Ketorolac']) });

describe('findDrugInteractions (#338)', () => {
  it('thuốc đã dùng từ trước (đơn đã ký / ngoài phòng khám): chỉ báo cặp có ít nhất một thuốc của đơn đang kê', () => {
    const drafted = line('a', 'Aclonac', ['Aceclofenac']);
    const signed: InteractionDrugLine = { ...line('k', 'Toradol', ['Ketorolac']), origin: 'signed' };
    const external: InteractionDrugLine = { ...line('k2', 'Ketorolac', ['Ketorolac']), origin: 'external' };
    expect(findDrugInteractions([drafted, signed], [NSAID_KETOROLAC])).toHaveLength(1);
    expect(findDrugInteractions([drafted, external], [NSAID_KETOROLAC])).toHaveLength(1);
    const earlierA: InteractionDrugLine = { ...drafted, origin: 'signed' };
    expect(findDrugInteractions([earlierA, external], [NSAID_KETOROLAC])).toEqual([]);
  });

  it('báo cặp khớp theo tên hoạt chất, bất kể thứ tự dòng trong đơn', () => {
    const lines = [line('k', 'Toradol', ['Ketorolac tromethamin']), line('a', 'Aclonac', ['Aceclofenac'])];
    const found = findDrugInteractions(lines, [NSAID_KETOROLAC]);
    expect(found).toHaveLength(1);
    expect(found[0]!.first.drugName).toBe('Aclonac');
    expect(found[0]!.second.drugName).toBe('Toradol');
  });

  it('khớp theo tên khác, không phân biệt dấu/hoa thường/khoảng trắng', () => {
    const r = rule({ a: side('Ethinyl estradiol', ['Ethinyl estradiol']), b: side('Acid tranexamic', ['Acid tranexamic']) });
    const lines = [line('1', 'Thuốc tránh thai', ['ETHINYLESTRADIOL']), line('2', 'Cyklokapron', ['Tranexamic acid', 'Acid TRANEXAMIC'])];
    expect(findDrugInteractions(lines, [r])).toHaveLength(1);
  });

  it('bỏ hậu tố muối cuối khi so khớp', () => {
    const r = rule({ a: side('Paroxetin', ['Paroxetin']), b: side('Thioridazin', ['Thioridazin']) });
    const lines = [line('1', 'Seroxat', ['Paroxetin hydroclorid']), line('2', 'Melleril', ['Thioridazin hydroclorid'])];
    expect(findDrugInteractions(lines, [r])).toHaveLength(1);
  });

  it('không báo khi chỉ có một bên, hoặc khi hai bên nằm trong CÙNG một thuốc phối hợp', () => {
    expect(findDrugInteractions([line('1', 'A', ['Aceclofenac'])], [NSAID_KETOROLAC])).toEqual([]);
    expect(findDrugInteractions([line('1', 'Phối hợp', ['Aceclofenac', 'Ketorolac'])], [NSAID_KETOROLAC])).toEqual([]);
    expect(findDrugInteractions([line('1', 'A', ['Aceclofenac']), line('2', 'B', ['Paracetamol'])], [NSAID_KETOROLAC])).toEqual([]);
  });

  it('tên ngắn/giống một phần không khớp nhầm', () => {
    const r = rule({ a: side('Calci', ['Calci']), b: side('Ceftriaxon', ['Ceftriaxon']) });
    // "Calci" (5 ký tự) khớp tiền tố cụm từ "calci clorid" là chủ ý; nhưng "Calcitriol" là chất KHÁC.
    const lines = [line('1', 'Rocaltrol', ['Calcitriol']), line('2', 'Rocephin', ['Ceftriaxon natri'])];
    expect(findDrugInteractions(lines, [r])).toEqual([]);
  });

  it('khớp theo nhóm dị ứng chéo cho cặp phòng khám tự thêm', () => {
    const r = rule({ id: 'c1', tier: 'CLINIC', severity: 'CAUTION', a: side('Nhóm Penicillin', [], ['BETA_LACTAM_PENICILLIN']), b: side('Methotrexat', ['Methotrexat']) });
    const lines = [line('1', 'Amoxil', ['Amoxicillin'], ['BETA_LACTAM_PENICILLIN']), line('2', 'MTX', ['Methotrexat'])];
    const found = findDrugInteractions(lines, [r]);
    expect(found).toHaveLength(1);
    expect(found[0]!.rule.severity).toBe('CAUTION');
  });

  it('dòng không có hoạt chất có cấu trúc (thuốc kê tự do) không bị khớp', () => {
    expect(findDrugInteractions([line('1', 'Tự do', []), line('2', 'Toradol', ['Ketorolac'])], [NSAID_KETOROLAC])).toEqual([]);
  });

  it('mỗi cặp thuốc mỗi quy tắc chỉ báo một lần dù hai thuốc khớp cả hai bên', () => {
    const r = rule({ a: side('NSAID', ['Aceclofenac', 'Ketorolac']), b: side('NSAID', ['Aceclofenac', 'Ketorolac']) });
    const lines = [line('1', 'A', ['Aceclofenac']), line('2', 'B', ['Ketorolac'])];
    expect(findDrugInteractions(lines, [r])).toHaveLength(1);
  });
});
