import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { PATIENT_DOCUMENT_MAX_BYTES } from './patient-document-constants';
import { validateFileForUpload } from './patient-document-view';
import { isShrinkableImage, shrinkImageToLimit } from './shrink-image';

/** Bản giấy đã ký chụp ở bàn khám: thu nhỏ ảnh quá cỡ, đặt tên có ngày giờ để dễ tìm ở Hình ảnh & Tài liệu và không trùng tệp cũ. */
export async function prepareSignedCopy(picked: File, namePrefix: string): Promise<{ file: File } | { error: string }> {
  try {
    const small = isShrinkableImage(picked, PATIENT_DOCUMENT_MAX_BYTES) ? await shrinkImageToLimit(picked, PATIENT_DOCUMENT_MAX_BYTES) : picked;
    const invalid = validateFileForUpload(small, PATIENT_DOCUMENT_MAX_BYTES);
    if (invalid) return { error: invalid };
    const { date, time } = toVnDateAndTime();
    const extension = small.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    return { file: new File([small], `${namePrefix} ${formatDobDisplay(date).replaceAll('/', '-')} ${time.replace(':', 'h')}.${extension}`, { type: small.type }) };
  } catch {
    return { error: 'Không đọc được ảnh này, hãy chọn tệp khác' };
  }
}
export const SIGNED_COPY_ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
