import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  addDaysToDateString,
  ConcurrentModificationError,
  findPregnancyDrugFindings,
  getVietnamDateString,
  hasPregnancyRuleMatch,
  maxDataScope,
  PregnancyStatusInvalidError,
  pregnancyStageOf,
  PrescriptionPregnancyBlockedError,
  type InteractionDrugLine,
  type PregnancyDrugStage,
} from '@nexamed/core';
import { calculateAgeMonths, gestationalDaysOn, OVERDUE_DAYS, type PrescriptionPregnancyCheck, type PrescriptionWarning, type SavePregnancyStatusRequest } from '@nexamed/shared';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { PregnancyDrugRepository } from '../pregnancy-drug/pregnancy-drug.repository';
import { CurrentMedicationService } from './current-medication.service';
import { PregnancyStatusRepository } from './pregnancy-status.repository';

/** Công tắc kiểm thuốc cho thai phụ: `blockEnabled` chặn ký khi còn thuốc chống chỉ định chưa bỏ qua; `currentMedsEnabled` kiểm cả thuốc đang dùng. */
export interface PregnancyControlConfig {
  enabled: boolean;
  blockEnabled: boolean;
  currentMedsEnabled: boolean;
}

export interface PregnancyCheckResult {
  warnings: PrescriptionWarning[];
  check: PrescriptionPregnancyCheck | null;
}

export const NO_PREGNANCY_CHECK: PregnancyCheckResult = { warnings: [], check: null };

/** Tuổi được hỏi "đang mang thai hoặc cho con bú": 15 đến hết 49 tuổi. Người có hồ sơ thai kỳ đang mở thì kiểm ở mọi tuổi. */
const ASK_FROM_MONTHS = 15 * 12;
const ASK_UNTIL_MONTHS = 50 * 12;
/** Câu trả lời cũ hơn hai năm không còn đáng nhắc lại. */
const PREVIOUS_LOOKBACK_DAYS = 730;
const DAY_MS = 86_400_000;
const FULL_TERM_DAYS = 280;

const toDateString = (value: Date): string => value.toISOString().slice(0, 10);

/** Tuổi thai (ngày) ở hôm nay; `null` khi chưa rõ ngày dự sinh. */
const daysToday = (dueDate: Date | null): number | null => (dueDate === null ? null : gestationalDaysOn(toDateString(dueDate), getVietnamDateString()));

interface CheckInput {
  tenantId: string;
  actorId: string;
  encounterId: string;
  patientId: string;
  lines: readonly InteractionDrugLine[];
  acknowledged: readonly { key: string; at: string; byName: string; reason: string | null }[];
  config: PregnancyControlConfig;
}

/**
 * Kiểm thuốc cho thai phụ và người cho con bú khi kê đơn (docs/DECISIONS.md #364). `check` và `saveStatus` chạy TRONG transaction của đơn thuốc, chỉ dùng repository, không gọi port.
 * Tuổi thai lấy từ hồ sơ thai kỳ đang mở của người bệnh (chung công ty); chưa có hồ sơ thì theo câu trả lời của bác sĩ ở lượt khám.
 */
@Injectable()
export class PregnancyDrugCheckService {
  constructor(
    private readonly statusRepository: PregnancyStatusRepository,
    private readonly ruleRepository: PregnancyDrugRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly currentMedicationService: CurrentMedicationService,
  ) {}

  async check(tx: Prisma.TransactionClient, input: CheckInput): Promise<PregnancyCheckResult> {
    const { tenantId, encounterId, patientId, lines, config } = input;
    if (!config.enabled || lines.length === 0) return NO_PREGNANCY_CHECK;
    const [subject, askable] = await this.findSubject(tx, input);
    if (!subject && !askable) return NO_PREGNANCY_CHECK;

    const notes = new Map<InteractionDrugLine, string>();
    if (config.currentMedsEnabled) {
      const drugIds = new Set(lines.map((l) => l.drugId));
      for (const { line, note } of await this.currentMedicationService.linesForInteractionCheck(tx, tenantId, patientId, encounterId)) {
        // Thuốc đang dùng cũng có trong đơn này thì chỉ báo một lần.
        if (line.drugId === null || !drugIds.has(line.drugId)) notes.set(line, note);
      }
    }
    const checkable = [...lines, ...notes.keys()].filter((l) => l.names.length > 0);
    const rules = await this.ruleRepository.listActiveRules(tx, tenantId);
    const base = { blockEnabled: config.blockEnabled, defaultRulesPending: false, noRuleDrugNames: [], unverifiedDrugNames: [] };

    if (!subject || subject.status === 'NONE') {
      if (!hasPregnancyRuleMatch(checkable, rules)) return NO_PREGNANCY_CHECK;
      const question = subject ? null : { previous: await this.findPrevious(tx, tenantId, patientId, encounterId) };
      return { warnings: [], check: { ...base, subject, question } };
    }

    const stage: PregnancyDrugStage = subject.status === 'BREASTFEEDING' ? 'BREASTFEEDING' : pregnancyStageOf(subject.gestationalDays);
    const findings = findPregnancyDrugFindings(checkable, rules, stage);
    const warned = new Set(findings.map((f) => f.line));
    const defaultRulesPending = !rules.some((r) => r.tier === 'DEFAULT') && (await this.ruleRepository.hasPendingDefault(tx, tenantId));
    const seen = new Set<string>();
    const warnings = findings.flatMap(({ rule, line, severity }): PrescriptionWarning[] => {
      const key = `pregnancy:${rule.id}:${stage}:${line.drugId ?? line.drugName}`.slice(0, 200);
      if (seen.has(key)) return [];
      seen.add(key);
      const ack = input.acknowledged.find((a) => a.key === key);
      return [
        {
          kind: 'pregnancy',
          label: rule.label,
          drugNames: [line.drugName],
          key,
          acknowledged: ack ? { at: ack.at, byName: ack.byName, reason: ack.reason } : null,
          severity,
          pregnancy: { stage, reason: rule.reason, alternative: rule.alternative, source: rule.source, note: notes.get(line) ?? null },
        },
      ];
    });
    const uniqueNames = (list: readonly InteractionDrugLine[]): string[] => [...new Set(list.map((l) => l.drugName))];
    return {
      warnings,
      check: {
        ...base,
        subject,
        question: null,
        defaultRulesPending,
        // Chưa duyệt bộ mặc định thì câu nhắc duyệt đã nói thay cho mọi thuốc.
        noRuleDrugNames: defaultRulesPending ? [] : uniqueNames(lines.filter((l) => l.names.length > 0 && !warned.has(l))),
        unverifiedDrugNames: uniqueNames(lines.filter((l) => l.names.length === 0)),
      },
    };
  }

  assertNotBlocked({ warnings, check }: PregnancyCheckResult): void {
    if (!check?.blockEnabled) return;
    const blocking = warnings.filter((w) => w.severity === 'CONTRAINDICATED' && w.acknowledged === null);
    if (blocking.length > 0) throw new PrescriptionPregnancyBlockedError([...new Set(blocking.flatMap((w) => w.drugNames))], check.subject?.status === 'BREASTFEEDING');
  }

  /** Ghi câu trả lời của bác sĩ ở lượt khám. Trả giá trị đã ghi để viết nhật ký. */
  async saveStatus(tx: Prisma.TransactionClient, tenantId: string, actorId: string, encounter: { id: string; patientId: string }, dto: SavePregnancyStatusRequest): Promise<{ status: string; dueDate: string | null }> {
    const person = await this.statusRepository.findPerson(tx, tenantId, encounter.patientId);
    if (person?.gender !== 'female') throw new PregnancyStatusInvalidError('Chỉ ghi tình trạng mang thai, cho con bú cho người bệnh nữ.');
    const dueDate = dto.status === 'PREGNANT' ? await this.resolveDueDate(tx, tenantId, encounter, dto) : null;
    const count = await this.statusRepository.save(tx, tenantId, encounter.id, actorId, { status: dto.status, dueDate: dueDate === null ? null : new Date(`${dueDate}T00:00:00.000Z`) });
    if (count === 0) throw new ConcurrentModificationError();
    return { status: dto.status, dueDate };
  }

  private async resolveDueDate(tx: Prisma.TransactionClient, tenantId: string, encounter: { id: string; patientId: string }, dto: Extract<SavePregnancyStatusRequest, { status: 'PREGNANT' }>): Promise<string | null> {
    const today = getVietnamDateString();
    if (dto.keepPrevious) {
      const previous = await this.statusRepository.findPrevious(tx, tenantId, encounter.patientId, encounter.id, this.previousSince());
      if (previous?.status !== 'PREGNANT') throw new PregnancyStatusInvalidError('Không còn thông tin mang thai ở lần khám trước. Vui lòng nhập lại tuổi thai.');
      return previous.dueDate && toDateString(previous.dueDate);
    }
    if (dto.lmp !== undefined) {
      const dueDate = addDaysToDateString(dto.lmp, FULL_TERM_DAYS)!;
      const days = gestationalDaysOn(dueDate, today);
      if (days < 0) throw new PregnancyStatusInvalidError('Ngày đầu kinh cuối không được sau hôm nay.');
      if (days >= OVERDUE_DAYS) throw new PregnancyStatusInvalidError('Ngày đầu kinh cuối cho tuổi thai từ 42 tuần. Vui lòng kiểm tra lại.');
      return dueDate;
    }
    return dto.gestationalDays === undefined ? null : addDaysToDateString(today, FULL_TERM_DAYS - dto.gestationalDays);
  }

  /** Đang áp cho ai, và có thuộc diện hỏi không. Hồ sơ thai kỳ quá 42 tuần mà chưa cập nhật kết quả thì không dùng nữa, hỏi lại bác sĩ. */
  private async findSubject(tx: Prisma.TransactionClient, { tenantId, actorId, encounterId, patientId }: CheckInput): Promise<[PrescriptionPregnancyCheck['subject'], boolean]> {
    const episode = (await this.careEpisodeRepository.listOpenPregnancies(tx, tenantId, [patientId]))[0];
    if (episode) {
      const gestationalDays = daysToday(episode.dueDate);
      if (gestationalDays === null || gestationalDays < OVERDUE_DAYS) {
        const canSeeDueDate = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'care_episode', 'read')) !== 'none';
        return [{ status: 'PREGNANT', source: 'EPISODE', gestationalDays, dueDate: canSeeDueDate && episode.dueDate ? toDateString(episode.dueDate) : null, answeredByName: null, answeredAt: null }, false];
      }
    }
    const person = await this.statusRepository.findPerson(tx, tenantId, patientId);
    if (person?.gender !== 'female') return [null, false];
    const answer = await this.statusRepository.findForEncounter(tx, tenantId, encounterId);
    const answeredDays = answer ? daysToday(answer.dueDate) : null;
    if (answer && (answeredDays === null || answeredDays < OVERDUE_DAYS)) {
      return [
        {
          status: answer.status as 'NONE' | 'PREGNANT' | 'BREASTFEEDING',
          source: 'ANSWER',
          gestationalDays: answeredDays,
          dueDate: answer.dueDate && toDateString(answer.dueDate),
          answeredByName: answer.answeredByUser.displayName ?? answer.answeredByUser.fullName,
          answeredAt: answer.answeredAt.toISOString(),
        },
        false,
      ];
    }
    const ageMonths = calculateAgeMonths(toDateString(person.dob));
    return [null, ageMonths >= ASK_FROM_MONTHS && ageMonths < ASK_UNTIL_MONTHS];
  }

  private previousSince(): Date {
    return new Date(Date.now() - PREVIOUS_LOOKBACK_DAYS * DAY_MS);
  }

  private async findPrevious(tx: Prisma.TransactionClient, tenantId: string, patientId: string, encounterId: string): Promise<NonNullable<PrescriptionPregnancyCheck['question']>['previous']> {
    const previous = await this.statusRepository.findPrevious(tx, tenantId, patientId, encounterId, this.previousSince());
    if (!previous || previous.status === 'NONE') return null;
    const days = daysToday(previous.dueDate);
    if (days !== null && days >= OVERDUE_DAYS) return null;
    return { status: previous.status as 'PREGNANT' | 'BREASTFEEDING', encounterDate: getVietnamDateString(previous.answeredAt) };
  }
}
