import { describe, expect, it } from 'vitest';
import type { GetVaccinationOrderResponse, VaccinationOrder, VaccinationPackDoseOption } from '@nexamed/shared';
import { buildDraftRequest, orderBarcodeValue, draftSignature, dueDoses, initialDraft, packAlternativeOf, rowFromPackDose, signedVaccineIds, singleRow, singleTotal, validateDraft } from './vaccination-order-form';

const product = (drugId: string, unitPrice: number | null = 300_000) => ({ drugId, name: `SP ${drugId.slice(0, 4)}`, manufacturerCode: null, countryOfOrigin: null, isActive: true, unitPrice });
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const VAX_HB = uuid(1);
const VAX_FLU = uuid(2);

function dose(id: number, patch: Partial<VaccinationPackDoseOption> = {}): VaccinationPackDoseOption {
  return {
    packItemId: uuid(100 + id),
    vaccineId: VAX_HB,
    vaccineName: 'Viêm gan B',
    doseNo: 2,
    doseCount: 3,
    product: product(uuid(200)),
    pack: { packId: uuid(300), packNo: 'GT-1', name: 'Gói dưới 12 tháng', status: 'PAID', position: 1, itemCount: 5 },
    plannedDate: '2026-12-17',
    scheduleTag: 'DUE',
    eligibleToday: true,
    eligibleFrom: null,
    ...patch,
  };
}

function data(patch: Partial<GetVaccinationOrderResponse> = {}): GetVaccinationOrderResponse {
  return {
    orders: [],
    packDoses: [dose(1), dose(2, { vaccineId: VAX_FLU, vaccineName: 'Cúm', scheduleTag: 'EARLY', plannedDate: '2027-01-09' })],
    catalog: [
      { vaccineId: VAX_FLU, name: 'Cúm', disease: null, doseCount: 1, suggestedDoseNo: 1, products: [product(uuid(201), 320_000)] },
      { vaccineId: VAX_HB, name: 'Viêm gan B', disease: null, doseCount: 3, suggestedDoseNo: 2, products: [product(uuid(200), 280_000)] },
    ],
    ...patch,
  };
}

const signedOrder: VaccinationOrder = { id: uuid(400), orderNo: 'CĐT-1', status: 'SIGNED', signedAt: '2026-12-17T02:00:00.000Z', signedByName: 'BS A', items: [], version: 2 };

describe('vaccination-order-form', () => {
  it('lần đầu mở (chưa có phiếu): tự điền mũi gói đến hạn/quá hạn hôm nay — mockup J', () => {
    const d = data();
    expect(dueDoses(d).map((x) => x.packItemId)).toEqual([uuid(101)]);
    expect(initialDraft(d).rows.map((r) => r.packItemId)).toEqual([uuid(101)]);
  });

  it('đã có phiếu ký → phiếu bổ sung trống, không tự điền lại', () => {
    expect(initialDraft(data({ orders: [signedOrder] })).rows).toEqual([]);
  });

  it('mũi tiêm lẻ trùng vắc-xin với mũi gói ĐÃ THU còn tiêm được → bắt buộc lý do', () => {
    const d = data({ packDoses: [dose(1)] });
    const row = singleRow(d.catalog[1]!);
    const draft = { rows: [row], skipped: {} };
    expect(packAlternativeOf(row, draft, d)?.packItemId).toBe(uuid(101));
    expect(validateDraft(draft, d).map((i) => i.message)).toEqual(['Viêm gan B: còn mũi trong gói đã mua — ghi lý do tiêm lẻ.']);
    const withReason = { rows: [{ ...row, singleReason: 'Phụ huynh muốn sản phẩm khác' }], skipped: {} };
    expect(validateDraft(withReason, d)).toEqual([]);
    expect(buildDraftRequest(withReason, d).items[0]).toMatchObject({ kind: 'SINGLE', vaccineId: VAX_HB, doseNo: 2, singleReason: 'Phụ huynh muốn sản phẩm khác' });
  });

  it('phiếu bổ sung không chỉ định lại vắc-xin đã có mũi (chưa huỷ) trong phiếu đã ký — tránh tiêm trùng trong ngày', () => {
    const item = (vaccineId: string, status: 'ORDERED' | 'CANCELLED') => ({ vaccineId, status }) as VaccinationOrder['items'][number];
    const d = data({ orders: [{ ...signedOrder, items: [item(VAX_FLU, 'ORDERED'), item(VAX_HB, 'CANCELLED')] }] });
    expect([...signedVaccineIds(d).entries()]).toEqual([[VAX_FLU, 'CĐT-1']]);
    const rows = [singleRow(d.catalog[0]!), { ...singleRow(d.catalog[1]!), singleReason: 'x' }];
    expect(validateDraft({ rows, skipped: {} }, d).map((i) => i.message)).toEqual(['Cúm: đã chỉ định ở phiếu CĐT-1 hôm nay.']);
  });

  it('mũi gói chỉ "chờ thanh toán" thì tiêm lẻ không cần lý do', () => {
    const d = data({ packDoses: [dose(1, { pack: { ...dose(1).pack, status: 'PENDING_PAYMENT' } })] });
    const row = singleRow(d.catalog[1]!);
    expect(packAlternativeOf(row, { rows: [row], skipped: {} }, d)).toBeNull();
  });

  it('mỗi vắc-xin một mũi; bỏ tick mũi đến hạn phải có lý do', () => {
    const d = data();
    const pack = rowFromPackDose(d.packDoses[0]!);
    const dup = { ...singleRow(d.catalog[1]!), singleReason: 'x' };
    const issues = validateDraft({ rows: [pack, dup], skipped: { [uuid(102)]: ' ' } }, d).map((i) => i.message);
    expect(issues).toContain('Viêm gan B: mỗi vắc-xin chỉ một mũi trong một lần chỉ định.');
    expect(issues).toContain('Cúm: nhập lý do không tiêm hôm nay.');
  });

  it('dựng yêu cầu: mũi gói chỉ gửi packItemId; mũi bỏ ghi lý do; mũi vừa thêm lại không nằm trong skipped', () => {
    const d = data();
    const pack = { ...rowFromPackDose(d.packDoses[0]!), note: ' tiêm đùi trái ' };
    const req = buildDraftRequest({ rows: [pack], skipped: { [uuid(101)]: 'cũ', [uuid(102)]: ' sốt ' } }, d);
    expect(req).toEqual({ version: null, items: [{ kind: 'PACK', packItemId: uuid(101), note: 'tiêm đùi trái' }], skipped: [{ packItemId: uuid(102), reason: 'sốt' }] });
  });

  it('tiền tiêm lẻ = tổng giá hôm nay của mũi lẻ; mũi gói 0 đ', () => {
    const d = data();
    const draft = { rows: [rowFromPackDose(d.packDoses[0]!), singleRow(d.catalog[0]!)], skipped: {} };
    expect(singleTotal(draft, d)).toBe(320_000);
  });

  it('chữ ký nội dung không phụ thuộc key dòng', () => {
    const d = data();
    expect(draftSignature(initialDraft(d))).toBe(draftSignature(initialDraft(d)));
  });

  it('mã vạch số phiếu: bỏ dấu (Code 128 chỉ ASCII); khuôn lạ không mã hoá được thì bỏ mã vạch', () => {
    expect(orderBarcodeValue('CĐT-000087')).toBe('CDT-000087');
    expect(orderBarcodeValue('PHIẾU·12')).toBeNull();
  });
});
