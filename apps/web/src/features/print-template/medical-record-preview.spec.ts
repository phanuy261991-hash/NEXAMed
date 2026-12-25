import { describe, expect, it } from 'vitest';
import { DEFAULT_RECORD_FORM } from '../../shared/print/record-bundle';
import { buildMs15SamplePages, type Ms15SampleOptions } from './ms15-sample-pages';

const build = (over: Partial<Ms15SampleOptions> = {}) => buildMs15SamplePages({ form: DEFAULT_RECORD_FORM, clinicName: 'Phòng khám A & B', showInsurance: false, showDeclined: true, ...over });

describe('xem trước bệnh án theo mẫu MS 15 (#348)', () => {
  it('điền ô đang khai, thoát ký tự, không sót chỗ giữ', () => {
    const [first, second] = build({ form: { healthDepartment: 'TP. Hồ Chí Minh', leftSignerRole: 'Bác sỹ <phụ trách>', leftSignerName: 'BS. Minh', rightSignerRole: 'Bác sỹ khám' } });
    for (const text of ['Phòng khám A &amp; B', 'TP. Hồ Chí Minh', 'Bác sỹ &lt;phụ trách&gt;', 'BS. Minh', 'Bác sỹ khám']) expect(first).toContain(text);
    expect(first + second).not.toContain('[[');
  });

  it('công tắc thẻ BHYT, dịch vụ không thực hiện và ô ký trái đổi đúng phần của trang', () => {
    expect(build()[0]).not.toContain('23456789');
    expect(build({ showInsurance: true })[0]).toContain('23456789');
    expect(build()[0]).toContain('Không thực hiện: Siêu âm ổ bụng');
    expect(build({ showDeclined: false })[0]).not.toContain('Không thực hiện');
    expect(build()[0].match(/Họ và tên<\/span>/g)).toHaveLength(2);
    expect(build({ form: { ...DEFAULT_RECORD_FORM, leftSignerRole: ' ' } })[0].match(/Họ và tên<\/span>/g)).toHaveLength(1);
  });
});
