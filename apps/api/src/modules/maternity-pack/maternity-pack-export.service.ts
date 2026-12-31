import { Inject, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { DOCTOR_DIRECTORY_PORT, getVietnamDateString, type DoctorDirectoryPort } from '@nexamed/core';
import { formatGestationalAge, MATERNITY_PACK_STAGE_LABELS, type ListMaternityPacksQuery, type MaternityPackListItem, type MaternityPackTab } from '@nexamed/shared';
import { addReportExcelHeader, formatReportDate } from '../../common/report-excel-header';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { MaternityPackSaleService, type MaternityActor } from './maternity-pack-sale.service';

const TAB_TITLES: Record<MaternityPackTab, string> = { PENDING: 'chờ thanh toán', ACTIVE: 'đang dùng', ENDED: 'đã kết thúc' };
const dateOf = (iso: string | null): string => (iso ? formatReportDate(iso.length > 10 ? getVietnamDateString(new Date(iso)) : iso) : '');
const remaining = (r: MaternityPackListItem): string => `${r.useCount - r.usedCount} trên ${r.useCount}`;

type Column = [title: string, width: number, value: (r: MaternityPackListItem) => string | number];
const BUYER: Column[] = [
  ['Số phiếu', 14, (r) => r.packNo],
  ['Mã BN', 14, (r) => r.buyer.patientCode],
  ['Người mua', 28, (r) => r.buyer.fullName],
  ['Số điện thoại', 16, (r) => r.buyer.phone ?? ''],
  ['Gói', 28, (r) => r.name],
];
const COLUMNS: Record<MaternityPackTab, Column[]> = {
  PENDING: [...BUYER, ['Trạng thái', 14, (r) => MATERNITY_PACK_STAGE_LABELS[r.stage]], ['Giá gói (đ)', 16, (r) => r.totalAmount ?? ''], ['Người bán', 24, (r) => r.sellerName], ['Tự huỷ ngày', 14, (r) => dateOf(r.autoCancelOn)]],
  ACTIVE: [...BUYER, ['Tuổi thai', 18, (r) => (r.episode?.gestationalDays != null ? formatGestationalAge(r.episode.gestationalDays) : r.episode?.delivered ? 'Đã sinh' : '')], ['Còn lượt', 14, remaining], ['Việc sắp tới', 34, (r) => r.upcoming?.name ?? ''], ['Dùng đến', 14, (r) => dateOf(r.usableUntil)], ['Giá gói (đ)', 16, (r) => r.totalAmount ?? '']],
  ENDED: [...BUYER, ['Trạng thái', 16, (r) => MATERNITY_PACK_STAGE_LABELS[r.stage]], ['Chưa dùng', 14, remaining], ['Tiền hoàn (đ)', 16, (r) => r.refundAmount ?? ''], ['Ngày hoàn', 14, (r) => dateOf(r.refundedOn)]],
};

/** Bản Excel của danh sách gói thai sản: cùng số liệu và bộ lọc với màn hình. */
@Injectable()
export class MaternityPackExportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly sales: MaternityPackSaleService,
    private readonly clinicProfile: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly directory: DoctorDirectoryPort,
  ) {}

  async export(actor: MaternityActor, query: ListMaternityPacksQuery): Promise<Buffer> {
    const { tenantId, branchId, userId, meta } = actor;
    const header = await this.clinicProfile.getPrintHeader(tenantId, branchId);
    const names = await this.directory.getUserFullNames(tenantId, [userId]);
    const settings = await this.sales.settings(tenantId);
    const { items } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const result = await this.sales.listWithin(tx, actor, query, settings);
      await writeAuditLog(tx, tenantId, { actorId: userId, action: 'maternity_pack.exported', entityType: 'branch', entityId: branchId, afterJson: { tab: query.tab, ended: query.ended, rows: result.items.length }, ip: meta.ip, userAgent: meta.userAgent });
      return result;
    });
    const today = getVietnamDateString();
    const columns = COLUMNS[query.tab];
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Gói thai sản');
    const used = addReportExcelHeader(sheet, { clinicName: header.name, branchName: header.branchName ?? null, title: `Gói thai sản ${TAB_TITLES[query.tab]}`, from: today, to: today, exportedByName: names.get(userId) ?? 'Không rõ', exportedAt: new Date() });
    sheet.getRow(used + 1).values = columns.map(([title]) => title);
    sheet.getRow(used + 1).font = { bold: true };
    for (const item of items) sheet.addRow(columns.map(([, , value]) => value(item)));
    columns.forEach(([title, width], i) => {
      sheet.getColumn(i + 1).width = width;
      if (title.endsWith('(đ)')) sheet.getColumn(i + 1).numFmt = '#,##0';
    });
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }
}
