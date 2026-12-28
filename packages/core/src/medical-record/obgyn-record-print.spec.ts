import { describe, expect, it } from 'vitest';
import { renderGynecologicalExamSheet } from './gynecological-exam-sheet';

describe('trang hình vẽ khám phụ khoa', () => {
  it('không có vị trí nào thì không in; có thì đủ hai sơ đồ, số thứ tự chung, thoát ký tự HTML', () => {
    expect(renderGynecologicalExamSheet([])).toBe('');
    const html = renderGynecologicalExamSheet([
      { diagram: 'CERVIX', x: 182, y: 120, kind: 'POLYP', note: '<b>0,5 cm</b>' },
      { diagram: 'UTERUS', x: 260, y: 96, kind: 'TENDER', note: '' },
    ]);
    expect(html.match(/<svg/g)).toHaveLength(2);
    expect(html).toContain('<td>1</td><td>Cổ tử cung, 3 giờ</td><td>Polyp</td><td>&lt;b&gt;0,5 cm&lt;/b&gt;</td>');
    expect(html).toContain('<td>2</td><td>Phần phụ trái</td><td>Điểm đau</td>');
    const [cervix, uterus] = html.split('</svg>');
    expect(cervix).toMatch(/>1<\/text>/);
    expect(uterus).toMatch(/>2<\/text>/);
  });
});
