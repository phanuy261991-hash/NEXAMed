import { LONG_TERM_DISEASE_GROUPS, LONG_TERM_DISEASE_ROWS } from './long-term-diseases.data';

/** Một dòng của Phụ lục VII, Thông tư 26/2025/TT-BYT: bệnh được kê đơn trên 30 ngày (tối đa 90). */
export interface LongTermDisease {
  no: number;
  itemNo: string;
  name: string;
  group: string;
  /** Mã ICD-10 đúng như bản in; rỗng ở hai dòng bản gốc không in mã. */
  icd10: string;
}

export const LONG_TERM_DISEASES: readonly LongTermDisease[] = LONG_TERM_DISEASE_ROWS.map(([no, itemNo, name, icd10, group]) => ({
  no,
  itemNo,
  name,
  icd10,
  group: LONG_TERM_DISEASE_GROUPS[group]!,
}));

interface CodeRange {
  from: string;
  to: string;
}

/** "E10.3†" → "E10.3": bỏ dấu dao găm, hoa thị và khoảng trắng. */
function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9.]/g, '');
}

function parseRanges(text: string): CodeRange[] {
  return text
    .split(',')
    .map((part) => part.split('-').map(normalizeCode))
    .filter((ends) => ends[0] !== '')
    .map((ends) => ({ from: ends[0]!, to: ends[1] || ends[0]! }));
}

/** Mã nằm trong khoảng khi phần đầu của nó (dài bằng hai mút) nằm giữa hai mút: "C50" gồm mọi "C50.x", "F11.2 - F11.9" không gồm "F11" và "F11.1". */
function inRange(code: string, { from, to }: CodeRange): boolean {
  return code.length >= from.length && code.slice(0, from.length) >= from && code.slice(0, to.length) <= to;
}

const MATCHERS = LONG_TERM_DISEASES.map((disease) => {
  const except = /\(trừ ([^)]*)\)/.exec(disease.icd10)?.[1] ?? '';
  return { disease, ranges: parseRanges(disease.icd10.replace(/\(.*\)/, '')), except: parseRanges(except) };
});

/** Dòng Phụ lục VII ứng với một mã ICD-10, `null` = bệnh không được kê quá 30 ngày. */
export function findLongTermDisease(icd10Code: string): LongTermDisease | null {
  const code = normalizeCode(icd10Code);
  if (code === '') return null;
  return MATCHERS.find((m) => m.ranges.some((r) => inRange(code, r)) && !m.except.some((r) => inRange(code, r)))?.disease ?? null;
}
