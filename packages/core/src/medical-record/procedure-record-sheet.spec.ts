import { describe, expect, it } from 'vitest';
import { emptyProcedureInput, procedureSummaryLine, proceduresTreatmentLine, type ProcedureForm, type ProcedureInput, type SignedProcedure } from '@nexamed/shared';
import { renderProcedureSheet } from './procedure-record-sheet';

const procedure = (form: ProcedureForm, serviceName: string, data: Partial<ProcedureInput>, typeName = ''): SignedProcedure => ({
  form,
  serviceName,
  typeName,
  doctorName: 'BS. Phạm Minh Đức',
  data: { ...emptyProcedureInput(form), startedAt: '2026-12-30T02:10:00.000Z', endedAt: '2026-12-30T02:25:00.000Z', complication: 'NONE', ...data },
});
const colposcopy = procedure('COLPOSCOPY', 'Soi cổ tử cung', {
  description: 'Biểu mô <trắng> mỏng.',
  colposcopy: { adequacy: 'ADEQUATE', junction: 'FULL', zone: 'TYPE1', impression: 'GRADE1', marks: [{ x: 150, y: 72 }, { x: 180, y: 124 }], biopsy: true, biopsyCount: 2, biopsySites: '1 giờ và 3 giờ', curettage: false },
});
const device = emptyProcedureInput('IUD').device!;

describe('phiếu thủ thuật trong bệnh án in', () => {
  it('dòng tóm tắt của soi cổ tử cung', () => {
    expect(procedureSummaryLine(colposcopy)).toBe('30/12/2026: Soi cổ tử cung, sinh thiết. BS. Phạm Minh Đức. Nhận định độ 1 (nhẹ); sinh thiết 2 mẫu ở vị trí 1 giờ và 3 giờ; không tai biến.');
  });

  it('các mẫu phiếu khác', () => {
    expect(procedureSummaryLine(procedure('IUD', 'Đặt, tháo vòng', { device: { ...device, action: 'NEW', expiresOn: '2036-12-30' } }, 'Vòng TCu-380A'))).toBe('30/12/2026: Đặt vòng tránh thai. BS. Phạm Minh Đức. Vòng TCu-380A; hạn thay 30/12/2036; không tai biến.');
    expect(procedureSummaryLine(procedure('IUD', 'Đặt, tháo vòng', { complication: 'BLEEDING', device: { ...device, action: 'REMOVE', removeReason: 'Muốn có thai' } }))).toBe('30/12/2026: Tháo vòng tránh thai. BS. Phạm Minh Đức. Lý do tháo: Muốn có thai; tai biến: chảy máu nhiều.');
    expect(procedureSummaryLine(procedure('OTHER', 'Xoắn polyp cổ tử cung', { description: 'Cầm máu tốt.' }))).toBe('30/12/2026: Xoắn polyp cổ tử cung. BS. Phạm Minh Đức. Cầm máu tốt; không tai biến.');
  });

  it('dòng ở phần tổng kết: gộp nhiều phiếu, không có phiếu thì không ghi', () => {
    expect(proceduresTreatmentLine([])).toBe('');
    expect(proceduresTreatmentLine([colposcopy, procedure('OTHER', 'Xoắn polyp cổ tử cung', {})])).toBe('Thủ thuật: soi cổ tử cung, sinh thiết (30/12/2026); xoắn polyp cổ tử cung (30/12/2026).');
    expect(proceduresTreatmentLine([procedure('OTHER', 'LEEP cổ tử cung', {})])).toBe('Thủ thuật: LEEP cổ tử cung (30/12/2026).');
  });

  it('trang kèm: hình soi có đánh số, thoát ký tự HTML, theo giờ Việt Nam', () => {
    const html = renderProcedureSheet(colposcopy, 'Có thông tin hạn chế');
    expect(html).toContain('09:10 đến 09:25 ngày 30/12/2026');
    expect(html).toContain('<b>Chẩn đoán:</b> Có thông tin hạn chế');
    expect(html).toContain('Biểu mô &lt;trắng&gt; mỏng.');
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).toMatch(/>2<\/text>/);
    expect(renderProcedureSheet(procedure('OTHER', 'Xoắn polyp', {}), '')).not.toContain('<svg');
  });
});
