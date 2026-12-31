import { describe, expect, it } from 'vitest';
import type { ClinicalOrderDetail, ClinicalOrderItemView, MaternityPackCoveredLine, MaternityPackDetail, MaternityPackSaleItem, MaternityPackTemplate, MaternityService } from '@nexamed/shared';
import { draftCoverage, fromServer, toSaveRequest, type Draft, type DraftItem } from '../clinical-order/clinical-order-draft';
import { computePackPrice, isCustomized, lateQuantity, priceOfForm, rowsFromTemplate, toSaleRequest, validateSale, type SaleForm } from './maternity-pack-sale-form';
import { hasTemplateIssues, templateForm, toTemplateRequest, validateTemplate } from './maternity-pack-template-form';
import { examRemainingText, mergeServiceRows, previewLines } from './maternity-pack-view';

/** Cùng danh sách với `packages/core/src/maternity-pack/maternity-pack.spec.ts` (mockup đã duyệt): tên, tuần, số lượt, giá lẻ, đã dùng. */
const ROWS: [string, number | null, number | null, number, number, number][] = [
  ['Khám thai', 6, 40, 8, 200_000, 2],
  ['Siêu âm thai', 6, 40, 5, 250_000, 1],
  ['Siêu âm độ mờ da gáy', 11, 13, 1, 400_000, 1],
  ['Siêu âm hình thái', 18, 20, 1, 600_000, 0],
  ['Công thức máu', 6, 7, 1, 100_000, 1],
  ['Công thức máu', 28, 32, 1, 100_000, 0],
  ['Nhóm máu', 6, 7, 1, 150_000, 1],
  ['HBsAg', 6, 7, 1, 150_000, 1],
  ['HIV', 6, 7, 1, 150_000, 1],
  ['Giang mai', 6, 7, 1, 150_000, 1],
  ['Nước tiểu', 6, 40, 6, 50_000, 2],
  ['Dung nạp glucose', 24, 27, 1, 300_000, 0],
  ['Khám hậu sản', null, null, 1, 200_000, 0],
];
const kindOf = (name: string) => (name.startsWith('Khám') ? ('EXAM_TYPE' as const) : ('TECHNICAL_SERVICE' as const));
const service = (name: string, listPrice: number | null): MaternityService => ({ kind: kindOf(name), ref: name, code: null, name, listPrice, isActive: true });
const saleItems: MaternityPackSaleItem[] = ROWS.map(([name, fromWeek, toWeek, quantity, listPrice, used], i) => ({ id: String(i), kind: kindOf(name), ref: name, code: null, name, fromWeek, toWeek, postpartum: fromWeek === null, quantity, used, listPrice, packPrice: listPrice * 0.8, lastUsedOn: null }));
const template: MaternityPackTemplate = {
  id: 't', name: 'Gói thai sản trọn kỳ', pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 20, fixedPrice: null, maxExtraDiscountPercent: 5, isActive: true, isPreset: false, useCount: 29, packPrice: 4_360_000, unpricedCount: 0, version: 1,
  items: ROWS.map(([name, fromWeek, toWeek, quantity, listPrice]) => ({ kind: kindOf(name), ref: name, label: name, fromWeek, toWeek, postpartum: fromWeek === null, quantity, service: service(name, listPrice) })),
};
const pack = { stage: 'ACTIVE', items: saleItems, episode: { gestationalDays: 93 } } as unknown as MaternityPackDetail;
const form = (over: Partial<SaleForm> = {}): SaleForm => ({ patient: { id: 'p', fullName: 'A', patientCode: 'BN1', dob: '1996-01-01', gender: 'female' }, templateId: 't', rows: rowsFromTemplate(template, null), extraDiscountPercent: '0', ...over });

describe('Bán gói thai sản: cùng bộ số với packages/core', () => {
  it('cộng giá lẻ rồi giảm, giảm thêm, giá cố định', () => {
    expect(priceOfForm(form(), template)).toMatchObject({ subtotal: 5_450_000, basePrice: 4_360_000, total: 4_360_000, unpricedCount: 0 });
    expect(priceOfForm(form({ extraDiscountPercent: '5' }), template)).toMatchObject({ extraDiscountAmount: 218_000, total: 4_142_000 });
    const fixed = { pricingMode: 'FIXED' as const, discountPercent: 0, fixedPrice: 2_600_000 };
    expect(computePackPrice(fixed, false, 0, [{ quantity: 1, listPrice: 100 }]).total).toBe(2_600_000);
    expect(computePackPrice(fixed, true, 0, [{ quantity: 1, listPrice: 100 }]).total).toBe(100);
  });
  it('mua muộn ở tuần 20 ngày 1 bớt đúng các lượt đã qua', () => {
    expect(template.items.map((i) => lateQuantity(i, 141))).toEqual([5, 3, 0, 1, 0, 1, 0, 0, 0, 0, 4, 1, 1]);
    const late = form({ rows: rowsFromTemplate(template, 141) });
    expect(isCustomized(late.rows)).toBe(true);
    expect(priceOfForm(late, template).subtotal).toBe(3_150_000);
    expect(toSaleRequest(late, true).items).toHaveLength(7);
  });
  it('chốt gói cần hồ sơ thai kỳ, giá và mức giảm trong giới hạn', () => {
    expect(validateSale(form(), template, { confirm: false, hasEpisode: false })).toEqual({ rows: {} });
    expect(validateSale(form(), template, { confirm: true, hasEpisode: false }).patient).toContain('hồ sơ thai kỳ');
    expect(validateSale(form({ extraDiscountPercent: '6' }), template, { confirm: false, hasEpisode: true }).extra).toContain('5%');
    const rows = form().rows.map((r, i) => (i === 0 ? { ...r, listPrice: null } : r));
    expect(validateSale(form({ rows }), template, { confirm: true, hasEpisode: true }).rows[rows[0]!.key]).toBe('Dịch vụ chưa có giá.');
  });
});

describe('Gói mẫu', () => {
  const services = template.items.map((i) => i.service!);
  const preset: MaternityPackTemplate = { ...template, isActive: false, items: template.items.map((i, n) => (n === 0 ? { ...i, ref: null, service: null } : i)) };
  it('dòng chưa chọn dịch vụ lưu được khi chưa bật, giữ tên gợi ý', () => {
    const f = templateForm(preset);
    expect(hasTemplateIssues(validateTemplate(f, services))).toBe(false);
    expect(toTemplateRequest(f).items[0]).toMatchObject({ ref: null, label: 'Khám thai', fromWeek: 6, toWeek: 40, quantity: 8 });
    expect(validateTemplate({ ...f, isActive: true }, services).rows[f.rows[0]!.key]).toBe('Chọn dịch vụ.');
  });
  it('giá cố định bắt buộc có giá, không gửi mức giảm', () => {
    const f = { ...templateForm(template), pricingMode: 'FIXED' as const };
    expect(validateTemplate(f, services).fixedPrice).toBe('Nhập giá gói.');
    expect(toTemplateRequest({ ...f, fixedPrice: 2_600_000 })).toMatchObject({ fixedPrice: 2_600_000, discountPercent: 0 });
  });
  it('dịch vụ đã ngừng dùng thì không bật bán được', () => {
    const f = templateForm(template);
    expect(validateTemplate(f, services.map((s) => ({ ...s, isActive: s.name !== 'HIV' }))).rows[f.rows[8]!.key]).toContain('ngừng dùng');
  });
});

describe('Trừ lượt', () => {
  const blood = (over = {}) => ({ kind: 'TECHNICAL_SERVICE' as const, ref: 'Công thức máu', quantity: 1, ...over });
  it('gộp hai khoảng tuần của một dịch vụ khi hiển thị', () => {
    expect(mergeServiceRows(saleItems)).toHaveLength(12);
    expect(mergeServiceRows(saleItems).find((r) => r.name === 'Công thức máu')).toMatchObject({ weeks: '6 đến 7, 28 đến 32', quantity: 2, used: 1 });
    expect(examRemainingText(pack)).toBe('còn 6 lượt khám thai, 1 lượt khám hậu sản');
  });
  it('các dòng cùng dịch vụ trừ lần lượt, hết lượt thì thu lẻ', () => {
    expect(previewLines(pack, [blood(), blood()]).map((c) => c.state)).toEqual(['covered', 'exhausted']);
    expect(previewLines(pack, [blood({ quantity: 2 })])[0]!.state).toBe('exhausted');
    expect(previewLines(pack, [blood({ optOutReason: 'x' }), blood()]).map((c) => c.state)).toEqual(['opted-out', 'covered']);
    expect(previewLines(pack, [blood({ ref: 'X-quang' })])[0]!.state).toBe('none');
    expect(previewLines(null, [blood()])[0]!.state).toBe('none');
  });

  const covered = { usageId: 'u', ordinal: 2, total: 2, fromWeek: 6, toWeek: 40, postpartum: false } as unknown as MaternityPackCoveredLine;
  const saved = { id: 'i1', itemKind: 'TECHNICAL_SERVICE', technicalServiceId: 'Công thức máu', name: 'Công thức máu', performance: 'IN_HOUSE', quantity: 1, unitPrice: 100_000, status: 'ORDERED', editable: true, packageId: null, declinedAt: null, maternityPack: covered } as unknown as ClinicalOrderItemView;
  const order = { items: [saved], packages: [] } as unknown as ClinicalOrderDetail;
  const usedUp = { ...pack, items: saleItems.map((i) => (i.ref === 'Công thức máu' ? { ...i, used: 1 } : i)) } as MaternityPackDetail;
  const add = (over: Partial<DraftItem>): DraftItem => ({ ...fromServer(order).items[0]!, id: undefined, key: 'new', maternityPack: null, ...over });

  it('dòng chỉ định đã lưu theo máy chủ; đổi số lượng hoặc gỡ thì lượt cũ được tính lại', () => {
    const draft: Draft = fromServer(order);
    const key = draft.items[0]!.key;
    expect(draftCoverage(draft, order, usedUp).get(key)).toEqual({ state: 'covered', note: 'Lượt 2 trên 2' });
    expect(draftCoverage({ ...draft, items: [{ ...draft.items[0]!, quantity: 2 }] }, order, usedUp).get(key)!.state).toBe('exhausted');
    expect(draftCoverage({ ...draft, items: [add({})] }, order, usedUp).get('new')!.state).toBe('covered');
    expect(draftCoverage({ ...draft, items: [...draft.items, add({})] }, order, usedUp).get('new')!.state).toBe('exhausted');
  });
  it('lý do thu lẻ chỉ gửi khi có', () => {
    const draft = { ...fromServer(null), items: [add({ packOptOutReason: 'Người bệnh yêu cầu' }), add({ key: 'b' })] };
    const items = toSaveRequest(draft).items as { packOptOutReason?: string }[];
    expect(items.map((i) => i.packOptOutReason)).toEqual(['Người bệnh yêu cầu', undefined]);
  });
});
