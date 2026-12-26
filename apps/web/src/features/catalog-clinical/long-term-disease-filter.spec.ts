import { expect, it } from 'vitest';
import { filterLongTermDiseases } from './long-term-disease-filter';

const items = [
  { no: 1, itemNo: '1.1', name: 'Viêm gan vi rút B mạn tính', group: 'Nhiễm trùng', icd10: 'B18.1' },
  { no: 2, itemNo: '8.10', name: 'Tăng huyết áp', group: 'Tuần hoàn', icd10: 'I10' },
  { no: 3, itemNo: '9.1', name: 'Hen phế quản', group: 'Hô hấp', icd10: 'J45' },
];
it.each([
  ['', '', [1, 2, 3]], ['tang huyet', '', [2]], ['TĂNG HUYẾT', '', [2]], ['i10', '', [2]], ['b18', '', [1]], ['', 'Hô hấp', [3]], ['hen', 'Tuần hoàn', []], ['đái tháo', '', []],
])('tìm %j, chuyên khoa %j', (search, group, nos) => expect(filterLongTermDiseases(items, search, group).map((d) => d.no)).toEqual(nos));
