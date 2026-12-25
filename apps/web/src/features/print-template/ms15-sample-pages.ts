import type { RecordFormConfig } from '@nexamed/shared';
import { MS15_SAMPLE_PAGES } from './ms15-sample.generated';

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface Ms15SampleOptions {
  form: RecordFormConfig;
  clinicName: string;
  showInsurance: boolean;
  showDeclined: boolean;
}

/** Hai trang mẫu với dữ liệu minh hoạ và các ô đang khai ở bản mẫu (chưa vừa trang). */
export function buildMs15SamplePages({ form, clinicName, showInsurance, showDeclined }: Ms15SampleOptions): [string, string] {
  const values: Record<string, string> = { ...form, clinicName };
  const first = MS15_SAMPLE_PAGES.first[showInsurance ? 'insurance' : 'noInsurance'][showDeclined ? 'declined' : 'noDeclined'][form.leftSignerRole.trim() ? 'twoSigners' : 'oneSigner'];
  return [first.replace(/\[\[(\w+)\]\]/g, (_, key: string) => escapeHtml(values[key]?.trim() ?? '') || '&nbsp;'), MS15_SAMPLE_PAGES.second];
}
