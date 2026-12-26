import type { LongTermDiseaseListResponse } from '@nexamed/shared';
import { stripDiacritics } from '../../shared/format/strip-diacritics';

const fold = (text: string): string => stripDiacritics(text).toLowerCase();

/** Lọc Phụ lục VII theo tên bệnh hoặc mã ICD-10 (bỏ dấu, không phân biệt hoa thường) và chuyên khoa (`''` = tất cả). */
export function filterLongTermDiseases<T extends LongTermDiseaseListResponse['items'][number]>(items: readonly T[], search: string, group: string): T[] {
  const q = fold(search.trim());
  return items.filter((d) => (group === '' || d.group === group) && (q === '' || fold(d.name).includes(q) || d.icd10.toLowerCase().includes(q)));
}
