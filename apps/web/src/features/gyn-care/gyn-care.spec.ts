import { describe, expect, it } from 'vitest';
import type { ContraceptiveTypeView, ContraceptiveUse, GynFollowUpItem, ProcedureForm, ProcedureView, ScreeningEntry } from '@nexamed/shared';
import { contraceptiveBadge, contraceptiveDueLine, dueCell, externalTypeOptions, followUpColumns, injectionStrip, lateText, lowerFirst, needsConfirmation, screeningLine, screeningSubLine, suggestionAfterApproval, tabsOf, spanText } from './gyn-care-view';
import { inflammationText, numberErrors, parseCm, plannedDates, pregnancyText, toProcedureDraft, toProcedureInput } from './procedure-draft';
import { PROCEDURE_FORMS, emptyProcedureInput } from './procedure-model';
import { procedureRows, procedureTimeText, procedureTitle } from './procedure-print';
import { sampleProcedureRecord } from '../print-template/procedure-print-samples';

const TODAY = '2026-12-30';
const entry = (extra: Partial<ScreeningEntry> = {}) => ({ id: 's1', method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'], performedOn: TODAY, awaitingHistology: false, next: null, suggestion: { text: 'Soi cổ tử cung.', action: 'COLPOSCOPY', months: 0, alternative: null }, serviceName: null, orderItemId: null, ...extra }) as ScreeningEntry;
const iudUse = (extra: Partial<ContraceptiveUse> = {}) => ({ id: 'u1', group: 'IUD', typeName: 'Vòng TCu-380A', startedOn: '2017-01-18', expiresOn: '2027-01-18', lateDays: null, ...extra }) as ContraceptiveUse;
const types = [
  { code: 'TCU380A', name: 'Vòng TCu-380A', group: 'IUD', months: 120, lateDays: null, isDefault: true, isActive: true, version: null },
  { code: 'old', name: 'Vòng cũ', group: 'IUD', months: 60, lateDays: null, isDefault: false, isActive: false, version: 2 },
] as ContraceptiveTypeView[];

describe('tầm soát và tránh thai', () => {
  it('dòng ở màn khám và dòng việc tiếp theo', () => {
    expect(screeningLine(entry())).toBe('HPV, 30/12/2026: dương tính týp 16');
    expect(screeningSubLine(entry())).toBe('Việc tiếp theo: soi cổ tử cung');
    expect(screeningSubLine(entry({ awaitingHistology: true }))).toBe('Chờ kết quả giải phẫu bệnh');
    expect(needsConfirmation(entry())).toBe(true);
    expect(needsConfirmation(entry({ awaitingHistology: true }))).toBe(false);
    expect(needsConfirmation(undefined)).toBe(false);
  });
  it('chữ viết tắt giữ hoa', () => {
    expect([lowerFirst('CIN 2'), lowerFirst('Âm tính'), lowerFirst('ASC-US')]).toEqual(['CIN 2', 'âm tính', 'ASC-US']);
  });
  it('gợi ý ở màn nhập: chưa chọn thì không có, bỏ chính lần đang nhập', () => {
    expect(suggestionAfterApproval('HPV', { outcome: '', hpvTypes: [] }, TODAY, 38, 'i1', [])).toBeNull();
    expect(suggestionAfterApproval('HPV', { outcome: 'POSITIVE', hpvTypes: ['16'] }, TODAY, 38, 'i1', [entry({ orderItemId: 'i1' })])).toMatch(/soi cổ tử cung/i);
  });
  it('hạn thay: đúng hôm nay, 30 ngày, quá hạn', () => {
    expect(contraceptiveDueLine(iudUse(), TODAY)).toBe('Hạn thay 18/01/2027, còn 19 ngày');
    expect([59, 60, 365, 3653].map(spanText)).toEqual(['59 ngày', '2 tháng', '12 tháng', '10 năm']);
    expect(contraceptiveDueLine(iudUse({ expiresOn: TODAY }), TODAY)).toBe('Hạn thay 30/12/2026, hôm nay');
    const label = (expiresOn: string | null) => contraceptiveBadge(iudUse({ expiresOn }), TODAY).label;
    expect([label('2027-01-29'), label('2027-01-30'), label('2026-12-29'), label(null)]).toEqual(['Sắp tới hạn', 'Đang dùng', 'Quá hạn', 'Đang dùng']);
  });
  it('tiêm trễ: 28 ngày còn được, 29 ngày quá mức', () => {
    expect(injectionStrip({ status: 'LATE', days: 28 }, '2026-09-01', '2026-12-01', 'DMPA 150 mg', 28)?.tone).toBe('success');
    expect(injectionStrip({ status: 'TOO_LATE', days: 29 }, '2026-09-01', '2026-12-01', 'DMPA 150 mg', 28)).toEqual({ tone: 'danger', text: 'Mũi hẹn 01/12/2026, trễ 29 ngày. DMPA 150 mg chỉ được trễ 28 ngày.' });
    expect([lateText(28), lateText(10), lateText(null)]).toEqual(['4 tuần', '10 ngày', '']);
  });
  it('loại đã ngừng dùng không chọn mới được', () => {
    expect(externalTypeOptions(types).map((o) => o.label)).not.toContain('Vòng cũ');
  });
  it('danh sách theo dõi: người chỉ hẹn lịch không có cột kết quả và nhóm bất thường', () => {
    const item = { patientName: 'A', patientCode: 'BN1', phone: '0900000000', lastText: null, lastOn: null, resultText: null, taskText: 'Đến hạn khám phụ khoa', dueOn: '2026-12-01', lateBy: 29, tooLate: true, lastContact: null } as GynFollowUpItem;
    expect(followUpColumns('SCREENING', true).map((c) => c.header)).toEqual(['Bệnh nhân', 'Việc cần làm', 'Ngày cần hẹn', 'Đã gọi']);
    expect(tabsOf('SCREENING', true)).not.toContain('abnormal');
    expect(followUpColumns('CONTRACEPTION', true)[2]!.text(item)).toBe('01/12/2026\nQuá 29 ngày');
    expect(dueCell(item, 'CONTRACEPTION').sub).toBe('Trễ 29 ngày, quá mức cho phép');
    expect(dueCell({ ...item, dueOn: null }, 'SCREENING').main).toBe('Chưa xác nhận');
  });
});

const view = (form: ProcedureForm): Pick<ProcedureView, 'form' | 'record' | 'doctors'> => ({ form, record: null, doctors: [{ id: 'd1', name: 'Phạm Minh Đức', doctor: true }] });
describe('nháp phiếu thủ thuật', () => {
  it('phiếu mới: ngày hôm nay, giờ trống, bác sĩ là người đang mở nếu làm được', () => {
    const d = toProcedureDraft(view('IUD'), TODAY, 'd1');
    expect(d.startedAt).toEqual({ date: TODAY, time: '' });
    expect(d.doctorId).toBe('d1');
    expect(toProcedureDraft(view('IUD'), TODAY, 'khac').doctorId).toBe('');
    expect(toProcedureInput('IUD', d, [], types)).toEqual({ ...emptyProcedureInput('IUD'), doctorId: 'd1' });
  });
  it.each(PROCEDURE_FORMS)('mở lại phiếu %s đã lưu thì gửi lên y như cũ', (form) => {
    const sample = sampleProcedureRecord(form);
    if (sample.kind !== 'RECORD') throw new Error('sai mẫu');
    const data = { ...sample.data, doctorId: 'd1' };
    const draft = toProcedureDraft({ ...view(form), record: { data } as ProcedureView['record'] }, TODAY, 'khac');
    expect(toProcedureInput(form, draft, [], types)).toEqual(data);
  });
  it('hạn thay và ngày khám lại tự tính, sửa tay thì giữ', () => {
    const d = { ...toProcedureDraft(view('IUD'), TODAY, 'd1'), action: 'NEW', typeCode: 'TCU380A' };
    expect(plannedDates('IUD', d, types)).toEqual({ expiresOn: '2036-12-30', followUpOn: '2027-01-27', hpvOn: '' });
    expect(plannedDates('IUD', { ...d, expiresOn: '2030-01-01', followUpOn: '' }, types)).toMatchObject({ expiresOn: '2030-01-01', followUpOn: '' });
    expect(plannedDates('CERVICAL_TREATMENT', toProcedureDraft(view('CERVICAL_TREATMENT'), TODAY, 'd1'), types).hpvOn).toBe('2027-12-30');
  });
  it('chỉ tháo thì bỏ dụng cụ mới đã nhập', () => {
    const d = { ...toProcedureDraft(view('IUD'), TODAY, 'd1'), action: 'REMOVE', typeCode: 'TCU380A', cavityCm: '7', expiresOn: '2036-12-30', removeReason: 'Muốn có thai' };
    expect(toProcedureInput('IUD', d, [], types).device).toMatchObject({ action: 'REMOVE', typeCode: '', cavityMm: null, expiresOn: null, removeReason: 'Muốn có thai' });
  });
  it('số cm: dấu phẩy hay chấm đều được, gõ sai thì báo', () => {
    expect([parseCm('2,5'), parseCm('7'), parseCm('6.5'), parseCm(''), parseCm('abc')]).toEqual([25, 70, 65, null, NaN]);
    const d = toProcedureDraft(view('IUD'), TODAY, 'd1');
    expect(numberErrors(d)).toEqual({});
    expect(Object.keys(numberErrors({ ...d, cavityCm: '70', stringCm: '11', specimenSent: true, specimenCount: '0' }))).toEqual(['cavityCm', 'stringCm', 'specimenCount']);
  });
  it('câu cảnh báo', () => {
    expect(inflammationText('Chẩn đoán N76.0')).toBe('Chẩn đoán N76.0 là viêm cấp, nên điều trị viêm trước.');
    expect(pregnancyText('6 tuần 2 ngày', 'IUD', true)).toBe('Người bệnh đang có hồ sơ thai kỳ mở, 6 tuần 2 ngày. Không đặt vòng được.');
    expect(pregnancyText('', 'OTHER', false)).toBe('Người bệnh đang có hồ sơ thai kỳ mở.');
  });
});

describe('phiếu thủ thuật in ra', () => {
  const labels = (form: ProcedureForm) => {
    const s = sampleProcedureRecord(form);
    if (s.kind !== 'RECORD') throw new Error('sai mẫu');
    return { title: procedureTitle(form, s.serviceName, s.data), rows: procedureRows(form, s.data, s.typeName), data: s.data };
  };
  it('mỗi mẫu có đúng các dòng của mình', () => {
    const of = (form: ProcedureForm) => labels(form).rows.map((r) => r.label);
    expect(of('IUD')).toEqual(['Dụng cụ', 'Số lô', 'Tư thế tử cung', 'Buồng tử cung', 'Dây để lại', 'Tai biến', 'Hạn thay']);
    expect(of('IMPLANT')).toEqual(['Dụng cụ', 'Số lô', 'Vị trí cấy', 'Giảm đau', 'Tai biến', 'Hạn thay']);
    expect(of('COLPOSCOPY')).toEqual(['Vùng chuyển tiếp', 'Nhận định', '', 'Sinh thiết', 'Tai biến']);
    expect(of('CERVICAL_TREATMENT')).toEqual(['Chỉ định', 'Giảm đau', 'Tai biến', 'Mẫu gửi giải phẫu bệnh', 'Làm lại HPV', 'Diễn biến']);
    expect(of('OTHER')).toEqual(['Chỉ định', 'Tai biến', 'Mẫu gửi giải phẫu bệnh', 'Diễn biến']);
  });
  it('tên thủ thuật, số đo và thời gian', () => {
    expect(labels('COLPOSCOPY').title).toBe('Soi cổ tử cung, sinh thiết');
    expect(labels('COLPOSCOPY').rows[0]!.value).toBe('Loại 1, thấy hết ranh giới lát trụ');
    expect(labels('IUD').rows.find((r) => r.label === 'Dây để lại')!.value).toBe('2,5 cm');
    expect(procedureTimeText(labels('IUD').data)).toBe('09:10 đến 09:25 ngày 30/12/2026');
    expect(procedureTimeText({ startedAt: null, endedAt: null })).toBeNull();
  });
  it('chỉ tháo: ghi ngày tháo và lý do, không có dụng cụ mới và hạn thay', () => {
    const { data } = labels('IUD');
    const removed = { ...data, device: { ...data.device!, action: 'REMOVE' as const, removeReason: 'Muốn có thai' } };
    expect(procedureTitle('IUD', 'Đặt, tháo vòng', removed)).toBe('Tháo vòng tránh thai');
    expect(procedureRows('IUD', removed, '').map((r) => r.label)).toEqual(['Ngày tháo', 'Lý do tháo', 'Tai biến']);
  });
});
