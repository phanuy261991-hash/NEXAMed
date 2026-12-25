import { Prisma } from '@prisma/client';
import { REPORT_AGE_BANDS, REPORT_AGE_GROUPS, type ReportAgeGroup } from '@nexamed/shared';

/** Mảnh SQL dùng chung của các báo cáo. Tham số `column` là tên cột viết trong mã nguồn, KHÔNG BAO GIỜ là giá trị người dùng gửi. */

/** Giờ địa phương Việt Nam của một cột `timestamptz` (không phụ thuộc múi giờ của máy chủ CSDL). */
export const vnLocal = (column: string): Prisma.Sql => Prisma.raw(`((${column} AT TIME ZONE 'UTC') + interval '7 hours')`);

function ageCondition(group: ReportAgeGroup, dob: string, onDate: string): string {
  const { minMonths, maxMonths } = REPORT_AGE_GROUPS[group];
  const parts = [
    ...(minMonths === null ? [] : [`${dob} + interval '${minMonths} months' <= ${onDate}`]),
    ...(maxMonths === null ? [] : [`${dob} + interval '${maxMonths} months' > ${onDate}`]),
  ];
  return parts.length > 0 ? `(${parts.join(' AND ')})` : 'TRUE';
}

/** Điều kiện "tuổi tròn tháng tại ngày `onDate` thuộc nhóm": đúng ngày tròn tháng/tròn tuổi là đã sang nhóm trên. */
export const ageGroupCondition = (group: ReportAgeGroup, dob: string, onDate: string): Prisma.Sql => Prisma.raw(ageCondition(group, dob, onDate));

/** Biểu thức `CASE` cho mã nhóm tuổi không chồng nhau (`REPORT_AGE_BANDS`). */
export const ageBandCase = (dob: string, onDate: string): Prisma.Sql => Prisma.raw(`CASE ${REPORT_AGE_BANDS.map((b) => `WHEN ${ageCondition(b, dob, onDate)} THEN '${b}'`).join(' ')} END`);
