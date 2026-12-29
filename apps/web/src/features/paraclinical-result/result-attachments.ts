import type { ParaclinicalResultSection } from '@nexamed/shared';
import { resolveApiUrl } from '../../shared/api/client';

type ResultAttachment = ParaclinicalResultSection['images'][number];

/** Tệp đính kèm là PDF (kết quả đối tác gửi về, #291) — không vẽ bằng thẻ ảnh được. */
export function isPdfAttachment(item: Pick<ResultAttachment, 'contentType'>): boolean {
  return item.contentType.toLowerCase() === 'application/pdf';
}

/** Chờ ảnh tải xong rồi mới mở hộp in, nếu không tờ in ra khung trống. Ảnh lỗi thì bỏ qua, không chặn in. */
export async function preloadImages(items: readonly ResultAttachment[]): Promise<void> {
  await Promise.all(
    items.map(async (i) => {
      const img = new Image();
      img.src = resolveApiUrl(i.url) ?? '';
      await img.decode().catch(() => undefined);
    }),
  );
}

/** Tách tệp đính kèm của một mục thành ảnh (vẽ được) và PDF (chỉ mở bằng liên kết). */
export function splitAttachments(items: readonly ResultAttachment[]): { images: ResultAttachment[]; pdfs: ResultAttachment[] } {
  return { images: items.filter((i) => !isPdfAttachment(i)), pdfs: items.filter(isPdfAttachment) };
}
