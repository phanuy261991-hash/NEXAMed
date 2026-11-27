/**
 * Gom MỌI trang của một danh sách phân trang theo con trỏ thành một mảng — cho các chỗ cần đủ dữ liệu để
 * chọn/tra tên (không bị cắt ở trang đầu). `maxPages` chặn vòng lặp vô hạn nếu máy chủ trả con trỏ lỗi
 * (con trỏ lặp lại hoặc không bao giờ hết): quá ngưỡng thì dừng và trả những gì đã có.
 */
export async function collectAllPages<T>(
  fetchPage: (cursor: string | undefined) => Promise<{ items: T[]; nextCursor: string | null }>,
  maxPages = 100,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await fetchPage(cursor);
    items.push(...res.items);
    if (!res.nextCursor || res.nextCursor === cursor) break;
    cursor = res.nextCursor;
  }
  return items;
}
