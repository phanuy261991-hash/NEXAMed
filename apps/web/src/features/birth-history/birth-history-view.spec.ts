import { describe, expect, it } from 'vitest';
import type { BirthHistory } from '@nexamed/shared';
import {
  EMPTY_BIRTH_HISTORY_FORM,
  birthHistoryRows,
  birthHistoryToFormValues,
  birthHistoryToRequest,
  hasAnyBirthHistoryInput,
  validateBirthHistory,
} from './birth-history-view';

const ITEM: BirthHistory = {
  id: '3f6c1f9a-0000-4000-8000-000000000001',
  patientId: '3f6c1f9a-0000-4000-8000-000000000002',
  gestationalAgeWeeks: 39,
  deliveryMethod: 'NORMAL',
  deliveryMethodName: 'Sinh thường',
  birthWeightGram: 3200,
  birthLengthMm: 500,
  birthHeadCircumferenceMm: 340,
  apgar1: 8,
  apgar5: 9,
  note: 'Vàng da sơ sinh, chiếu đèn 2 ngày.',
  updatedAt: '2026-12-08T00:00:00.000Z',
  version: 3,
};

describe('birth-history-view (gói Nhi N1)', () => {
  it('hiển thị đúng 7 dòng như mockup N1-3', () => {
    const rows = birthHistoryRows(ITEM);
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['Tuổi thai', '39 tuần'],
      ['Cách sinh', 'Sinh thường'],
      ['Cân nặng lúc sinh', '3,2 kg'],
      ['Chiều dài lúc sinh', '50 cm'],
      ['Vòng đầu lúc sinh', '34 cm'],
      ['Apgar 1 / 5 phút', '8 / 9'],
      ['Ghi chú', 'Vàng da sơ sinh, chiếu đèn 2 ngày.'],
    ]);
  });

  it('ô chưa nhập hiện "—", Apgar thiếu một phút hiện "8 / —"', () => {
    const rows = birthHistoryRows({ ...ITEM, gestationalAgeWeeks: null, birthWeightGram: 3250, apgar5: null, note: null });
    expect(rows[0]!.value).toBe('—');
    expect(rows[2]!.value).toBe('3,25 kg');
    expect(rows[5]!.value).toBe('8 / —');
    expect(rows[6]!.value).toBe('—');
  });

  it('quy đổi qua lại giữa ô nhập (kg/cm) và dữ liệu máy chủ (gram/mm)', () => {
    const values = birthHistoryToFormValues(ITEM);
    expect(values).toMatchObject({ birthWeightKg: '3,2', birthLengthCm: '50', birthHeadCm: '34', apgar1: '8', deliveryMethod: 'NORMAL' });
    // Mục "Cách sinh" do phòng khám thêm (mã tự sinh) vẫn đi qua nguyên vẹn, tên lấy từ danh mục.
    expect(birthHistoryRows({ ...ITEM, deliveryMethod: 'CB00001', deliveryMethodName: 'Sinh thụ tinh ống nghiệm' })[1]!.value).toBe('Sinh thụ tinh ống nghiệm');
    expect(birthHistoryToRequest(values, 3)).toEqual({
      gestationalAgeWeeks: 39,
      deliveryMethod: 'NORMAL',
      birthWeightGram: 3200,
      birthLengthMm: 500,
      birthHeadCircumferenceMm: 340,
      apgar1: 8,
      apgar5: 9,
      note: 'Vàng da sơ sinh, chiếu đèn 2 ngày.',
      version: 3,
    });
  });

  it('nhận dấu phẩy hoặc dấu chấm; ô trống gửi null để xoá giá trị cũ; không có version khi tạo mới', () => {
    const req = birthHistoryToRequest({ ...EMPTY_BIRTH_HISTORY_FORM, birthWeightKg: '3.25', birthHeadCm: '34,5' });
    expect(req).toMatchObject({ birthWeightGram: 3250, birthHeadCircumferenceMm: 345, gestationalAgeWeeks: null, deliveryMethod: null, note: null });
    expect('version' in req).toBe(false);
  });

  it('kiểm khoảng từng ô và chặn số không hợp lệ', () => {
    expect(validateBirthHistory(EMPTY_BIRTH_HISTORY_FORM)).toEqual({});
    const errors = validateBirthHistory({
      ...EMPTY_BIRTH_HISTORY_FORM,
      gestationalAgeWeeks: '10',
      birthWeightKg: '12',
      birthLengthCm: 'abc',
      birthHeadCm: '60',
      apgar1: '11',
      apgar5: '7,5',
      note: 'x'.repeat(501),
    });
    expect(Object.keys(errors).sort()).toEqual(['apgar1', 'apgar5', 'birthHeadCm', 'birthLengthCm', 'birthWeightKg', 'gestationalAgeWeeks', 'note']);
    expect(errors.gestationalAgeWeeks).toBe('Tuổi thai từ 20 đến 45 tuần.');
    expect(errors.birthWeightKg).toBe('Cân nặng từ 0,3 đến 8 kg.');
    expect(validateBirthHistory({ ...EMPTY_BIRTH_HISTORY_FORM, apgar1: '0', apgar5: '10', gestationalAgeWeeks: '39' })).toEqual({});
  });

  it('biết khi nào có ít nhất một ô nhập', () => {
    expect(hasAnyBirthHistoryInput(EMPTY_BIRTH_HISTORY_FORM)).toBe(false);
    expect(hasAnyBirthHistoryInput({ ...EMPTY_BIRTH_HISTORY_FORM, note: '  ' })).toBe(false);
    expect(hasAnyBirthHistoryInput({ ...EMPTY_BIRTH_HISTORY_FORM, apgar1: '0' })).toBe(true);
  });
});
