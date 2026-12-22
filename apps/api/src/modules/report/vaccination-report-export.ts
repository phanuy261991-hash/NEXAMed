import type { VaccinationAgeGroup, VaccinationDoseReport, VaccinationNotGivenMoney, VaccinationNotGivenReason, VaccinationNotGivenReport, VaccinationPackReport, VaccinationReaction, VaccinationRegisterRow, VaccinationReportKind } from '@nexamed/shared';
import type { ReportExcelHeader } from '../../common/report-excel-header';
import type { ReportExportContext } from '../../common/report-export-support';
import { buildTableReportExcel, type ExcelTableColumn } from '../../common/report-table-excel';

/** Bản Excel của trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344) — cùng số liệu với màn hình; ô số ghi SỐ để cộng/lọc được trong Excel. */
const KIND: Record<VaccinationReportKind, string> = { PACK: 'Trong gói', SINGLE: 'Tiêm lẻ' };
const REASON: Record<VaccinationNotGivenReason, string> = { FEVER: 'Sốt', POSTPONED: 'Hoãn', REFUSED: 'Người nhà từ chối', OTHER: 'Khác' };
const REACTION: Record<VaccinationReaction, string> = { NORMAL: 'Bình thường', MILD: 'Phản ứng nhẹ', SEVERE: 'Phản ứng cần xử lý' };
const MONEY: Record<VaccinationNotGivenMoney, string> = { PENDING: 'Chờ hoàn', REFUNDED: 'Đã hoàn', RETURNED_TO_PACK: 'Trả về gói', NOT_COLLECTED: 'Chưa thu tiền' };
const AGE: Record<VaccinationAgeGroup, string> = {
  UNDER_2M: 'Dưới 2 tháng',
  M2_TO_12M: 'Từ 2 đến dưới 12 tháng',
  M12_TO_24M: 'Từ 12 đến dưới 24 tháng',
  Y2_TO_5Y: 'Từ 2 đến 5 tuổi',
  Y6_TO_17Y: 'Từ 6 đến 17 tuổi',
  FROM_18Y: 'Từ 18 tuổi',
};
const reactionText = (r: VaccinationReaction | null) => (r === null ? 'Đang theo dõi' : REACTION[r]);
const pct = (value: number | null): string => (value === null ? '—' : `${String(value).replace('.', ',')}%`);
const date = (d: string | null): string => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const dateTime = (iso: string): string => {
  const vn = new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString();
  return `${date(vn.slice(0, 10))} ${vn.slice(11, 16)}`;
};
const dueText = (days: number): string => (days < 0 ? `Quá hạn ${-days} ngày` : days === 0 ? 'Hôm nay' : `Còn ${days} ngày`);
const text = (header: string, width: number): ExcelTableColumn => ({ header, width });
const num = (header: string, width = 12): ExcelTableColumn => ({ header, width, numeric: true });

function header(ctx: ReportExportContext, title: string, from: string, to: string): ReportExcelHeader {
  return { clinicName: ctx.clinicName, branchName: ctx.branchName, title, from, to, scopeLabel: ctx.scopeLabel, exportedByName: ctx.exportedByName, exportedAt: ctx.exportedAt };
}

export function buildVaccinationDosesExcel(report: VaccinationDoseReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = report.summary;
  const col = (pick: (v: VaccinationDoseReport['byVaccine'][number]) => number) => report.byVaccine.reduce((sum, v) => sum + pick(v), 0);
  return buildTableReportExcel([
    {
      name: 'Mũi đã tiêm',
      header: header(ctx, 'Báo cáo mũi đã tiêm', report.from, report.to),
      infoLines: [`Mũi đã tiêm: ${s.total} · Người tiêm: ${s.patients} · Trong gói: ${s.pack} · Tiêm lẻ: ${s.single} · Kỳ trước: ${s.previousTotal} mũi`],
      sections: [
        {
          title: 'Theo vắc-xin và mũi',
          columns: [text('Vắc-xin', 36), num('Mũi 1'), num('Mũi 2'), num('Mũi 3'), num('Mũi 4 trở lên', 14), num('Trong gói'), num('Tiêm lẻ'), num('Tổng')],
          rows: report.byVaccine.map((v) => [v.vaccineName, v.dose1, v.dose2, v.dose3, v.dose4Plus, v.pack, v.single, v.total]),
          totalRows: report.byVaccine.length > 0 ? [['Tổng cộng', col((v) => v.dose1), col((v) => v.dose2), col((v) => v.dose3), col((v) => v.dose4Plus), s.pack, s.single, s.total]] : undefined,
          emptyText: 'Chưa có mũi tiêm nào trong kỳ đã chọn.',
        },
        {
          title: 'Theo nhóm tuổi',
          columns: [text('Nhóm tuổi lúc tiêm', 36), num('Người tiêm'), num('Mũi'), text('Tỷ lệ', 12)],
          rows: report.byAge.map((a) => [AGE[a.group], a.patients, a.doses, pct(a.percent)]),
          totalRows: [['Tổng cộng', s.patients, s.total, s.total > 0 ? '100%' : '—']],
        },
        ...(report.branchCount > 1
          ? [
              {
                title: 'Theo chi nhánh',
                columns: [text('Chi nhánh', 36), num('Trong gói'), num('Tiêm lẻ'), num('Tổng')],
                rows: report.byBranch.map((b) => [b.branchName, b.pack, b.single, b.total]),
                totalRows: [['Tổng cộng', s.pack, s.single, s.total]],
              },
            ]
          : []),
      ],
    },
  ]);
}

export function buildVaccinationRegisterExcel(rows: readonly VaccinationRegisterRow[], total: number, multiBranch: boolean, from: string, to: string, ctx: ReportExportContext): Promise<Buffer> {
  return buildTableReportExcel([
    {
      name: 'Sổ tiêm chủng',
      header: header(ctx, 'Sổ tiêm chủng', from, to),
      infoLines: [`Tổng ${total} mũi`],
      sections: [
        {
          columns: [
            num('STT', 7), text('Ngày giờ', 18), text('Mã bệnh nhân', 16), text('Bệnh nhân', 28), text('Ngày sinh', 12), text('Vắc-xin', 30), num('Mũi', 7), text('Sản phẩm', 26), text('Số lô', 16), text('Hạn dùng', 12), text('Hình thức', 12), text('Điều dưỡng', 24),
            ...(multiBranch ? [text('Chi nhánh', 22)] : []),
            text('Sau tiêm', 20),
          ],
          rows: rows.map((r, i) => [i + 1, dateTime(r.administeredAt), r.patientCode, r.patientName, date(r.patientDob), r.vaccineName, r.doseNo, r.productName ?? '', r.batchNo ?? '', date(r.expiryDate), KIND[r.kind], r.nurseName ?? '', ...(multiBranch ? [r.branchName] : []), reactionText(r.reaction)]),
          emptyText: 'Không có mũi tiêm nào khớp bộ lọc.',
        },
      ],
      ...(total > rows.length ? { note: `Chỉ xuất ${rows.length} mũi mới nhất trong ${total} mũi khớp bộ lọc; thu hẹp bộ lọc để xuất phần còn lại.` } : {}),
    },
  ]);
}

export function buildVaccinationNotGivenExcel(report: VaccinationNotGivenReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = report.summary;
  const multi = report.branchCount > 1;
  const branchCol = multi ? [text('Chi nhánh', 22)] : [];
  const reactionTotal = s.mild + s.severe;
  const cut = s.notGiven > report.notGivenItems.length || reactionTotal > report.reactionItems.length;
  return buildTableReportExcel([
    {
      name: 'Tổng hợp',
      header: header(ctx, 'Báo cáo không tiêm và phản ứng', report.from, report.to),
      infoLines: [`Không tiêm: ${s.notGiven} · Chờ hoàn tiền: ${s.pendingRefundCount} mũi · Phản ứng nhẹ: ${s.mild} · Phản ứng cần xử lý: ${s.severe} · Về sớm hơn giờ theo dõi: ${s.earlyLeave} người`],
      sections: [
        {
          title: 'Lý do không tiêm',
          columns: [text('Lý do', 30), num('Trong gói'), num('Tiêm lẻ'), num('Tổng')],
          rows: report.reasons.map((r) => [REASON[r.reason], r.pack, r.single, r.total]),
          totalRows: [['Tổng cộng', report.reasons.reduce((n, r) => n + r.pack, 0), report.reasons.reduce((n, r) => n + r.single, 0), s.notGiven]],
        },
        {
          title: 'Tình trạng sau tiêm',
          columns: [text('Tình trạng', 30), num('Mũi'), text('Tỷ lệ', 12)],
          rows: report.reactions.map((r) => [reactionText(r.reaction), r.doses, pct(r.percent)]),
          totalRows: [['Tổng cộng', s.administered, s.administered > 0 ? '100%' : '—']],
        },
      ],
    },
    {
      name: 'Danh sách không tiêm',
      header: header(ctx, 'Danh sách không tiêm', report.from, report.to),
      sections: [
        {
          columns: [text('Ngày', 12), text('Mã bệnh nhân', 16), text('Bệnh nhân', 28), text('Vắc-xin', 30), num('Mũi', 7), text('Hình thức', 12), text('Lý do', 20), text('Ghi chú', 34), text('Tiền', 14), num('Số tiền', 14), ...branchCol],
          rows: report.notGivenItems.map((i) => [date(i.date), i.patientCode, i.patientName, i.vaccineName, i.doseNo, KIND[i.kind], REASON[i.reason], i.note ?? '', MONEY[i.money], i.amount, ...(multi ? [i.branchName] : [])]),
          emptyText: 'Không có mũi nào không tiêm trong kỳ đã chọn.',
        },
      ],
    },
    {
      name: 'Phản ứng sau tiêm',
      header: header(ctx, 'Danh sách phản ứng sau tiêm', report.from, report.to),
      sections: [
        {
          columns: [text('Ngày', 12), text('Mã bệnh nhân', 16), text('Bệnh nhân', 28), text('Vắc-xin', 30), num('Mũi', 7), text('Số lô', 16), text('Mức độ', 20), text('Mô tả', 44), ...branchCol],
          rows: report.reactionItems.map((r) => [date(r.date), r.patientCode, r.patientName, r.vaccineName, r.doseNo, r.batchNo ?? '', REACTION[r.reaction], r.note ?? '', ...(multi ? [r.branchName] : [])]),
          emptyText: 'Không có phản ứng nào trong kỳ đã chọn.',
        },
      ],
      ...(cut ? { note: 'Danh sách dài đã được cắt bớt, thu hẹp kỳ báo cáo để xuất đủ.' } : {}),
    },
  ]);
}

export function buildVaccinationPacksExcel(report: VaccinationPackReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = report.summary;
  const multi = report.branchCount > 1;
  return buildTableReportExcel([
    {
      name: 'Gói bán trong kỳ',
      header: header(ctx, 'Gói tiêm bán trong kỳ', report.from, report.to),
      infoLines: ['Theo ngày thu tiền, không tính gói đã hoàn.'],
      sections: [
        {
          columns: [text('Gói', 40), num('Số gói'), num('Tiền gói', 18), num('Tổng mũi'), num('Đã tiêm'), num('Còn lại')],
          rows: report.packs.map((p) => [p.name, p.packs, p.amount, p.doses, p.given, p.remaining]),
          totalRows: report.packs.length > 0 ? [['Tổng cộng', s.packs, s.amount, s.doses, s.given, s.remaining]] : undefined,
          emptyText: 'Không có gói nào thu tiền trong kỳ đã chọn.',
        },
      ],
    },
    {
      name: 'Mũi cần gọi nhắc',
      header: header(ctx, 'Mũi cần gọi nhắc', report.from, report.to),
      infoLines: [`Tính đến ${date(report.today)}: ${s.overdue} mũi quá hạn, ${s.upcoming} mũi đến hạn tới ${date(report.dueUntil)}.`],
      sections: [
        {
          columns: [text('Mã bệnh nhân', 16), text('Bệnh nhân', 28), text('Ngày sinh', 12), text('Người nhà', 24), text('Điện thoại', 14), text('Vắc-xin', 30), num('Mũi', 7), text('Gói', 26), text('Ngày dự kiến', 14), text('Tình trạng', 18), text('Lịch hẹn', 12), ...(multi ? [text('Chi nhánh', 22)] : [])],
          rows: report.dueItems.map((d) => [d.patientCode, d.patientName, date(d.patientDob), d.guardianName ?? '', d.phone, d.vaccineName, d.doseNo, d.packName, date(d.plannedDate), dueText(d.daysLeft), d.appointmentDate ? date(d.appointmentDate) : 'Chưa có', ...(multi ? [d.branchName] : [])]),
          emptyText: 'Không có mũi nào cần gọi nhắc.',
        },
      ],
      ...(report.dueTotal > report.dueItems.length ? { note: `Chỉ xuất ${report.dueItems.length} trong ${report.dueTotal} mũi (quá hạn lâu nhất trước).` } : {}),
    },
  ]);
}
