import { describe, expect, it } from 'vitest';
import {
  STARTER_ACADEMIC_TITLE_NAMES,
  STARTER_COUNTRY_OF_ORIGIN_NAMES,
  STARTER_EXAM_FORM_ITEMS,
  STARTER_INCOME_EXPENSE_TYPE_ITEMS,
  STARTER_MANUFACTURER_NAMES,
  STARTER_PATIENT_SOURCE_ITEMS,
  STARTER_PRIORITY_REASON_ITEMS,
  STARTER_RECEPTION_TYPE_ITEMS,
  STARTER_SPECIMEN_TYPE_ITEMS,
  STARTER_STAFF_POSITION_NAMES,
  STARTER_STORAGE_LOCATION_NAMES,
} from './starter-seed-data';
import { RECEPTION_TYPE_NEW_CODE, RECEPTION_TYPE_RETURN_CODE } from './system-codes';

const unique = (values: readonly string[]) => new Set(values).size === values.length;

describe('dữ liệu mẫu ban đầu của danh mục nhỏ', () => {
  it('đúng số dòng của 4 danh sách chủ dự án cung cấp', () => {
    expect(STARTER_PRIORITY_REASON_ITEMS).toHaveLength(12);
    expect(STARTER_EXAM_FORM_ITEMS).toHaveLength(15);
    expect(STARTER_PATIENT_SOURCE_ITEMS).toHaveLength(13);
    expect(STARTER_MANUFACTURER_NAMES).toHaveLength(120);
  });

  it('nhóm mã cố định: mã duy nhất, đúng khuôn chữ hoa/số/gạch dưới, tên duy nhất', () => {
    for (const list of [STARTER_PATIENT_SOURCE_ITEMS, STARTER_RECEPTION_TYPE_ITEMS, STARTER_EXAM_FORM_ITEMS, STARTER_PRIORITY_REASON_ITEMS]) {
      expect(unique(list.map((i) => i.code))).toBe(true);
      expect(unique(list.map((i) => i.name))).toBe(true);
      for (const item of list) expect(item.code).toMatch(/^[A-Z0-9_]+$/);
    }
  });

  it('hai mã Loại tiếp nhận mà báo cáo đếm có trong danh mục khởi tạo, đúng tên', () => {
    const nameOf = (code: string) => STARTER_RECEPTION_TYPE_ITEMS.find((i) => i.code === code)?.name;
    expect(RECEPTION_TYPE_NEW_CODE).toBe('KHAM_MOI');
    expect(RECEPTION_TYPE_RETURN_CODE).toBe('TAI_KHAM');
    expect(nameOf(RECEPTION_TYPE_NEW_CODE)).toBe('Khám mới');
    expect(nameOf(RECEPTION_TYPE_RETURN_CODE)).toBe('Tái khám');
  });

  it('nhóm nạp theo tên: tên duy nhất, không rỗng, không thừa khoảng trắng', () => {
    for (const names of [STARTER_ACADEMIC_TITLE_NAMES, STARTER_STAFF_POSITION_NAMES, STARTER_STORAGE_LOCATION_NAMES, STARTER_COUNTRY_OF_ORIGIN_NAMES, STARTER_MANUFACTURER_NAMES]) {
      expect(unique(names)).toBe(true);
      for (const name of names) expect(name).toBe(name.trim());
      for (const name of names) expect(name.length).toBeGreaterThan(0);
    }
    expect(unique(STARTER_INCOME_EXPENSE_TYPE_ITEMS.map((i) => i.name))).toBe(true);
    expect(unique(STARTER_SPECIMEN_TYPE_ITEMS.map((i) => i.name))).toBe(true);
  });

  it('loại thu chi có đủ chiều thu và chi; mẫu bệnh phẩm đều có màu nắp', () => {
    expect(new Set(STARTER_INCOME_EXPENSE_TYPE_ITEMS.map((i) => i.direction))).toEqual(new Set(['EXPENSE', 'INCOME']));
    for (const item of STARTER_SPECIMEN_TYPE_ITEMS) expect(item.capColor).toBeTruthy();
  });
});
