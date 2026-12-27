/** Chữ để so khi tìm không dấu: "Phạm Đức" thành "pham duc". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}
