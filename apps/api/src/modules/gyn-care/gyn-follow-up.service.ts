import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { DOCTOR_DIRECTORY_PORT, ObgynInvalidError, getVietnamDateString, stripVietnameseDiacritics, type DoctorDirectoryPort } from '@nexamed/core';
import {
  CONTRACEPTIVE_GROUP_LABELS,
  GYN_FOLLOW_UP_SOON_DAYS,
  SCREENING_METHOD_LABELS,
  isScreeningAbnormal,
  screeningActionText,
  screeningResultText,
  type CreatePregnancyContactRequest,
  type ExportGynFollowUpsQuery,
  type GynFollowUpItem,
  type GynFollowUpTab,
  type ListGynFollowUpsQuery,
  type ListGynFollowUpsResponse,
  type ListPregnancyContactsResponse,
} from '@nexamed/shared';
import { addReportExcelHeader, formatReportDate } from '../../common/report-excel-header';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { addDays, dayOrNull, type GynActor } from './gyn-care-actor';
import { GynFollowUpRepository, type ContraceptionFollowUpRow, type ScreeningFollowUpRow } from './gyn-follow-up.repository';
import { GynSupportService } from './gyn-support.service';

type Tx = Prisma.TransactionClient;
/** Dòng đã dựng kèm phần chỉ dùng để lọc. */
type Entry = GynFollowUpItem & { pregnant: boolean; needsAction: boolean; searchKey: string | null };

const EXPORT_ROW_LIMIT = 5000;
const daysLate = (dueOn: string | null, today: string): number => (dueOn === null ? 0 : Math.max(0, Math.round((Date.parse(today) - Date.parse(dueOn)) / 86_400_000)));
const CONTRACEPTION_TASKS = { IUD: 'Thay vòng', IMPLANT: 'Thay que', INJECTION: 'Tiêm mũi tiếp theo' } as const;
const TAB_TITLES: Record<GynFollowUpTab, string> = { overdue: 'quá hạn', abnormal: 'cần xử trí', soon: 'sắp đến hạn', all: 'tất cả' };
const CONTACT_LABELS = { REACHED: 'Đã liên hệ', NO_ANSWER: 'Không nghe máy', CALL_BACK: 'Hẹn gọi lại' } as const;

/** Đang mang thai thì theo lịch khám thai, chỉ còn ở "Tất cả". */
function inTab(tab: GynFollowUpTab, e: Entry, today: string): boolean {
  if (tab === 'all') return true;
  if (e.pregnant) return false;
  if (tab === 'abnormal') return e.needsAction;
  if (e.dueOn === null) return false;
  return tab === 'overdue' ? e.dueOn < today : e.dueOn >= today && e.dueOn <= addDays(today, GYN_FOLLOW_UP_SOON_DAYS);
}

/**
 * Trang "Theo dõi phụ khoa" (docs/DECISIONS.md #368): người đến hạn tầm soát, tiêm, thay vòng hoặc que của chi nhánh đang làm việc, kèm nhật ký cuộc gọi. Người không có `gyn_care.read`
 * (lễ tân) nhận danh sách gộp chỉ có ngày cần hẹn: không phương pháp, kết quả, việc phải làm hay ghi chú cuộc gọi của người khác.
 */
@Injectable()
export class GynFollowUpService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: GynFollowUpRepository,
    private readonly support: GynSupportService,
    private readonly clinicProfile: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly directory: DoctorDirectoryPort,
  ) {}

  list(actor: GynActor, query: ListGynFollowUpsQuery): Promise<ListGynFollowUpsResponse> {
    const today = getVietnamDateString();
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const { restricted, entries } = await this.entries(tx, actor, query, today);
      const count = (tab: GynFollowUpTab) => entries.filter((e) => inTab(tab, e, today)).length;
      const inside = entries.filter((e) => inTab(query.tab, e, today));
      const end = query.offset + query.limit;
      return {
        restricted,
        items: inside.slice(query.offset, end).map(({ pregnant: _p, needsAction: _n, searchKey: _s, ...item }) => item),
        counts: { overdue: count('overdue'), abnormal: count('abnormal'), soon: count('soon'), all: entries.length },
        nextOffset: end < inside.length ? end : null,
      };
    });
  }

  async exportExcel(actor: GynActor, query: ExportGynFollowUpsQuery): Promise<Buffer> {
    const today = getVietnamDateString();
    const header = await this.clinicProfile.getPrintHeader(actor.tenantId, actor.branchId);
    const names = await this.directory.getUserFullNames(actor.tenantId, [actor.userId]);
    const { restricted, rows } = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const { restricted, entries } = await this.entries(tx, actor, query, today);
      const rows = entries.filter((e) => inTab(query.tab, e, today)).slice(0, EXPORT_ROW_LIMIT);
      await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action: 'gynecological_follow_up.exported', entityType: 'branch', entityId: actor.branchId, afterJson: { topic: restricted ? null : query.topic, tab: query.tab, rows: rows.length }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
      return { restricted, rows };
    });

    const screening = query.topic === 'SCREENING';
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Theo dõi phụ khoa');
    const topic = restricted ? '' : screening ? 'tầm soát cổ tử cung, ' : 'tránh thai, ';
    const used = addReportExcelHeader(sheet, {
      clinicName: header.name,
      branchName: header.branchName ?? null,
      title: `Theo dõi phụ khoa — ${topic}${TAB_TITLES[query.tab]}`,
      from: today,
      to: today,
      exportedByName: names.get(actor.userId) ?? 'Không rõ',
      exportedAt: new Date(),
    });
    const detail = screening ? ['Lần gần nhất', 'Ngày làm', 'Kết quả'] : ['Biện pháp', 'Ngày bắt đầu'];
    sheet.getRow(used + 1).values = ['Mã BN', 'Bệnh nhân', 'Số điện thoại', ...(restricted ? [] : detail), 'Việc tiếp theo', 'Ngày cần hẹn', 'Trễ (ngày)', 'Cuộc gọi gần nhất'];
    sheet.getRow(used + 1).font = { bold: true };
    for (const r of rows) {
      const c = r.lastContact;
      const detailCells = [r.lastText, r.lastOn && formatReportDate(r.lastOn), ...(screening ? [r.resultText] : [])];
      const contact = c ? [formatReportDate(c.contactedOn), CONTACT_LABELS[c.result], c.callBackOn && formatReportDate(c.callBackOn), c.byName, c.note].filter(Boolean).join(' · ') : '';
      sheet.addRow([r.patientCode, r.patientName, r.phone, ...(restricted ? [] : detailCells), r.taskText, r.dueOn ? formatReportDate(r.dueOn) : '', r.lateBy || '', contact]);
    }
    sheet.columns = Array.from({ length: sheet.columnCount }, (_, i) => ({ width: [14, 28, 16][i] ?? 24 }));
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  listContacts(actor: GynActor, patientId: string): Promise<ListPregnancyContactsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireListed(tx, actor, patientId);
      return this.contacts(tx, actor, patientId);
    });
  }

  addContact(actor: GynActor, patientId: string, dto: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
    if (dto.callBackOn !== null && dto.callBackOn < getVietnamDateString()) throw new ObgynInvalidError('Ngày gọi lại không được trước hôm nay.');
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireListed(tx, actor, patientId);
      const id = await this.repository.addContact(tx, actor.tenantId, actor.branchId, patientId, actor.userId, dto);
      await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action: 'gynecological_contact.created', entityType: 'gynecological_contact', entityId: id, afterJson: { patientId, result: dto.result, callBackOn: dto.callBackOn }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
      return this.contacts(tx, actor, patientId);
    });
  }

  // ---------------------------------------------------------------- phụ

  /** Người không nằm trong danh sách của chi nhánh này (hoặc của công ty khác) là 404. */
  private async requireListed(tx: Tx, actor: GynActor, patientId: string): Promise<void> {
    const rows = [...(await this.repository.listScreenings(tx, actor.tenantId, actor.branchId, patientId)), ...(await this.repository.listContraceptions(tx, actor.tenantId, actor.branchId, patientId))];
    if (rows.length === 0) throw new NotFoundException();
  }

  private async contacts(tx: Tx, actor: GynActor, patientId: string): Promise<ListPregnancyContactsResponse> {
    const seesNotes = await this.canReadCare(tx, actor);
    const rows = await this.repository.listContacts(tx, actor.tenantId, patientId);
    const names = await this.support.names(tx, actor.tenantId, rows.map((r) => r.createdBy));
    return {
      items: rows.map((r) => ({
        id: r.id,
        contactedAt: r.contactedAt.toISOString(),
        result: r.result as 'REACHED',
        callBackOn: dayOrNull(r.callBackOn),
        note: seesNotes || r.createdBy === actor.userId ? r.note : null,
        byName: names.get(r.createdBy) ?? '',
      })),
    };
  }

  private async canReadCare(tx: Tx, actor: GynActor): Promise<boolean> {
    return 'gyn_care.read' in (await findAllPermissionsForUser(tx, actor.tenantId, actor.userId));
  }

  /** Chưa ai xác nhận việc tiếp theo đứng đầu, rồi tới hẹn sớm nhất. */
  private async entries(tx: Tx, actor: GynActor, query: ExportGynFollowUpsQuery, today: string): Promise<{ restricted: boolean; entries: Entry[] }> {
    const restricted = !(await this.canReadCare(tx, actor));
    const { tenantId, branchId } = actor;
    const wantsScreening = restricted || query.topic === 'SCREENING';
    const wantsContraception = restricted || query.topic === 'CONTRACEPTION';
    const screenings = wantsScreening ? await this.repository.listScreenings(tx, tenantId, branchId) : [];
    const contraceptions = wantsContraception ? await this.repository.listContraceptions(tx, tenantId, branchId) : [];
    let entries: Entry[];
    if (restricted) {
      const byPatient = new Map<string, Entry>();
      for (const row of [...screenings, ...contraceptions]) {
        const dueOn = 'method' in row ? row.nextDueOn : row.expiresOn;
        const known = byPatient.get(row.patientId);
        if (dueOn === null || (known && known.dueOn! <= dueOn)) continue;
        byPatient.set(row.patientId, { ...this.base(row, dueOn, today, row.contactById === actor.userId), lastText: null, lastOn: null, resultText: null, abnormal: false, taskText: 'Đến hạn khám phụ khoa', tooLate: false, needsAction: false });
      }
      entries = [...byPatient.values()].filter((e) => !e.pregnant);
    } else {
      entries = [
        ...screenings.filter((r) => !query.kind || r.method === query.kind).map((r) => this.screeningEntry(r, today)),
        ...contraceptions.filter((r) => !query.kind || r.group === query.kind).map((r) => this.contraceptionEntry(r, today)),
      ];
    }
    const needle = stripVietnameseDiacritics(query.q ?? '').toLowerCase().trim();
    const phone = needle.replace(/\s+/g, '');
    return {
      restricted,
      entries: entries
        .filter((e) => needle === '' || (e.searchKey ?? '').includes(needle) || e.patientCode.toLowerCase().includes(needle) || (phone !== '' && e.phone.startsWith(phone)))
        .sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? '') || a.patientCode.localeCompare(b.patientCode)),
    };
  }

  private base(r: ScreeningFollowUpRow | ContraceptionFollowUpRow, dueOn: string | null, today: string, seesNote: boolean) {
    return {
      patientId: r.patientId,
      patientCode: r.patientCode,
      patientName: r.patientName,
      searchKey: r.searchKey,
      phone: r.phone,
      pregnant: r.pregnant,
      dueOn,
      lateBy: daysLate(dueOn, today),
      lastContact: r.contactedAt && r.contactResult ? { contactedOn: getVietnamDateString(r.contactedAt), result: r.contactResult, callBackOn: r.callBackOn, note: seesNote ? r.contactNote : null, byName: r.contactBy ?? '' } : null,
    };
  }

  private screeningEntry(r: ScreeningFollowUpRow, today: string): Entry {
    const abnormal = isScreeningAbnormal(r);
    return {
      ...this.base(r, r.nextDueOn, today, true),
      lastText: SCREENING_METHOD_LABELS[r.method],
      lastOn: r.performedOn,
      resultText: screeningResultText(r),
      abnormal,
      taskText: r.nextAction ? screeningActionText(r.nextAction, r) : 'Chưa xác nhận việc tiếp theo',
      tooLate: false,
      needsAction: abnormal && (r.nextDueOn === null || r.nextDueOn <= today),
    };
  }

  private contraceptionEntry(r: ContraceptionFollowUpRow, today: string): Entry {
    const tooLate = r.group === 'INJECTION' && daysLate(r.expiresOn, today) > (r.lateDays ?? 0);
    return {
      ...this.base(r, r.expiresOn, today, true),
      lastText: r.typeName || CONTRACEPTIVE_GROUP_LABELS[r.group],
      lastOn: r.startedOn,
      resultText: null,
      abnormal: false,
      taskText: CONTRACEPTION_TASKS[r.group],
      tooLate,
      needsAction: tooLate,
    };
  }
}
