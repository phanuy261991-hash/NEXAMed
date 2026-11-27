/**
 * Thoát các ký tự đại diện của LIKE/ILIKE (`%`, `_`) và ký tự thoát (`\`) trong chuỗi người dùng nhập
 * trước khi đưa vào bộ lọc `contains` của Prisma. Prisma KHÔNG tự thoát chúng: gõ "%" sẽ khớp mọi dòng.
 * Postgres dùng `\` làm ký tự thoát mặc định nên không cần mệnh đề ESCAPE.
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
