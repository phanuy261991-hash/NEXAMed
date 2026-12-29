import { matchesRuleSide, type DrugInteractionSeverity, type InteractionDrugLine, type InteractionRuleSide } from './match';

/** Cảnh báo thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364). Hàm thuần, khớp hoạt chất giống Tương tác thuốc (#338). */
export type PregnancyDrugStage = 'TRIMESTER_1' | 'TRIMESTER_2' | 'TRIMESTER_3' | 'PREGNANT_UNKNOWN' | 'BREASTFEEDING';

export interface PregnancyDrugRule extends InteractionRuleSide {
  readonly id: string;
  readonly tier: 'DEFAULT' | 'CLINIC';
  /** Mức ở từng giai đoạn; `null` là chưa khai, KHÔNG có nghĩa là an toàn. */
  readonly trimester1: DrugInteractionSeverity | null;
  readonly trimester2: DrugInteractionSeverity | null;
  readonly trimester3: DrugInteractionSeverity | null;
  readonly breastfeeding: DrugInteractionSeverity | null;
  readonly reason: string | null;
  readonly alternative: string | null;
  readonly source: string;
}

export interface PregnancyDrugFinding {
  readonly rule: PregnancyDrugRule;
  readonly line: InteractionDrugLine;
  readonly severity: DrugInteractionSeverity;
}

const TRIMESTER_2_FROM_DAYS = 14 * 7;
const TRIMESTER_3_FROM_DAYS = 28 * 7;

/** 3 tháng đầu đến 13 tuần 6 ngày, 3 tháng giữa đến 27 tuần 6 ngày, từ 28 tuần là 3 tháng cuối; `null` là chưa rõ tuổi thai. */
export function pregnancyStageOf(gestationalDays: number | null): PregnancyDrugStage {
  if (gestationalDays === null) return 'PREGNANT_UNKNOWN';
  if (gestationalDays < TRIMESTER_2_FROM_DAYS) return 'TRIMESTER_1';
  return gestationalDays < TRIMESTER_3_FROM_DAYS ? 'TRIMESTER_2' : 'TRIMESTER_3';
}

/** Mức ở một giai đoạn. Chưa rõ tuổi thai thì lấy mức nặng nhất trong ba giai đoạn. */
export function pregnancyLevelAt(rule: Pick<PregnancyDrugRule, 'trimester1' | 'trimester2' | 'trimester3' | 'breastfeeding'>, stage: PregnancyDrugStage): DrugInteractionSeverity | null {
  if (stage === 'TRIMESTER_1') return rule.trimester1;
  if (stage === 'TRIMESTER_2') return rule.trimester2;
  if (stage === 'TRIMESTER_3') return rule.trimester3;
  if (stage === 'BREASTFEEDING') return rule.breastfeeding;
  const levels = [rule.trimester1, rule.trimester2, rule.trimester3];
  return levels.includes('CONTRAINDICATED') ? 'CONTRAINDICATED' : levels.includes('CAUTION') ? 'CAUTION' : null;
}

/** Có thuốc nào khớp ít nhất một quy tắc, ở bất kỳ giai đoạn nào: đủ lý do để hỏi người bệnh. */
export function hasPregnancyRuleMatch(lines: readonly InteractionDrugLine[], rules: readonly PregnancyDrugRule[]): boolean {
  return rules.some((rule) => lines.some((line) => matchesRuleSide(line, rule)));
}

/** Cảnh báo của từng thuốc ở một giai đoạn, chống chỉ định xếp trước. */
export function findPregnancyDrugFindings(lines: readonly InteractionDrugLine[], rules: readonly PregnancyDrugRule[], stage: PregnancyDrugStage): PregnancyDrugFinding[] {
  const findings = rules.flatMap((rule) => {
    const severity = pregnancyLevelAt(rule, stage);
    return severity === null ? [] : lines.filter((line) => matchesRuleSide(line, rule)).map((line) => ({ rule, line, severity }));
  });
  const order = (f: PregnancyDrugFinding): number => (f.severity === 'CONTRAINDICATED' ? 0 : 1);
  return findings.sort((x, y) => order(x) - order(y) || lines.indexOf(x.line) - lines.indexOf(y.line));
}
