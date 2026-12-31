import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import * as shared from '@nexamed/shared';

/**
 * `apps/web` chỉ import KIỂU từ `@nexamed/shared` nên khai lại nhãn, khoảng, phép tính và nét vẽ của gói Sản phụ khoa (#360). Test này nạp thẳng ba tệp thuần của web và so
 * GIÁ TRỊ lẫn KẾT QUẢ hàm, nên sửa một bên mà quên bên kia thì đỏ.
 */
const webFeature = (file: string) => import(/* @vite-ignore */ pathToFileURL(resolve(__dirname, '../../../../web/src/features', file)).href) as Promise<Record<string, unknown>>;

describe('gói Sản phụ khoa: web khớp shared', () => {
  let history: Record<string, unknown>;
  let exam: Record<string, unknown>;
  let pregnancy: Record<string, unknown>;
  let antenatal: Record<string, unknown>;
  let abortion: Record<string, unknown>;
  let gynCare: Record<string, unknown>;
  beforeAll(async () => {
    history = await webFeature('obgyn-history/obgyn-history-view.ts');
    exam = await webFeature('gynecological-exam/exam-view.ts');
    pregnancy = await webFeature('care-episode/pregnancy-view.ts');
    antenatal = await webFeature('antenatal/antenatal-view.ts');
    abortion = await webFeature('abortion-record/abortion-view.ts');
    gynCare = Object.assign({}, ...(await Promise.all(['screening', 'contraception', 'procedure'].map((name) => webFeature(`gyn-care/${name}-model.ts`)))));
  });

  it('nhãn, khoảng, danh sách và nét vẽ', () => {
    for (const key of ['RESTRICTED_INFO_NOTICE', 'RESTRICTED_INFO_ENTITY', 'MENSTRUAL_FLOW_LABELS', 'DYSMENORRHEA_LABELS', 'CONTRACEPTION_LABELS', 'PREGNANCY_OUTCOME_LABELS', 'ABORTION_METHOD_LABELS', 'OBGYN_HISTORY_LIMITS'] as const) {
      expect(history[key], key).toEqual(shared[key]);
    }
    for (const key of ['EXAM_ORGANS', 'EXAM_ORGAN_LABELS', 'EXAM_FINDING_STATUSES', 'EXAM_FINDING_STATUS_LABELS', 'DISCHARGE_OPTIONS', 'DISCHARGE_LABELS', 'EXAM_MARK_KINDS', 'EXAM_MARK_KIND_LABELS', 'EXAM_LIMITS', 'DIAGRAM_SHAPES'] as const) {
      expect(exam[key], key).toEqual(shared[key]);
    }
  });

  it('hồ sơ phá thai: mọi nhãn, hằng trùng tên và cách tính tuổi thai', () => {
    const same = Object.keys(abortion).filter((key) => key in shared && typeof abortion[key] !== 'function');
    expect(same.length).toBeGreaterThan(20);
    for (const key of same) expect(abortion[key], key).toEqual((shared as unknown as Record<string, unknown>)[key]);
    const web = abortion as unknown as Pick<typeof shared, 'abortionGestationalDays'>;
    for (const datingBasis of ['LMP', 'ULTRASOUND'] as const)
      for (const lmpOn of [null, '2026-11-10'])
        for (const ultrasoundOn of [null, '2026-12-20'])
          for (const ultrasoundDays of [null, 45]) {
            const a = { datingBasis, lmpOn, ultrasoundOn, ultrasoundDays };
            expect(web.abortionGestationalDays(a, '2026-12-30')).toBe(shared.abortionGestationalDays(a, '2026-12-30'));
          }
  });

  it('tầm soát, tránh thai, thủ thuật: mọi nhãn, hằng trùng tên và kết quả hàm', () => {
    const all = shared as unknown as Record<string, unknown>;
    const same = Object.keys(gynCare).filter((key) => key in shared);
    expect(Object.keys(gynCare).filter((key) => !same.includes(key))).toEqual([]);
    expect(same.length).toBeGreaterThan(45);
    for (const key of same.filter((k) => typeof gynCare[k] !== 'function')) expect(gynCare[key], key).toEqual(all[key]);

    const web = gynCare as unknown as typeof shared;
    const results = shared.SCREENING_METHODS.flatMap((method) => shared.SCREENING_OUTCOMES[method].flatMap((outcome) => (method === 'HPV' && outcome === 'POSITIVE' ? ([['16'], ['18'], ['OTHER'], []] as const) : ([[]] as const)).map((hpvTypes) => ({ method, outcome, hpvTypes: [...hpvTypes] }))));
    const points = results.flatMap((r) => ['2024-02-29', '2026-10-01'].map((performedOn) => ({ ...r, performedOn, awaitingHistology: false })));
    for (const r of results) {
      expect(web.screeningResultText(r)).toBe(shared.screeningResultText(r));
      expect(web.isScreeningAbnormal(r)).toBe(shared.isScreeningAbnormal(r));
      for (const action of shared.SCREENING_ACTIONS) expect(web.screeningActionText(action, r)).toBe(shared.screeningActionText(action, r));
      for (const earlier of [[], ...points.map((p) => [p])])
        for (const ageYears of [24, 29, 30, 66]) {
          const target = { ...r, performedOn: '2026-12-30', awaitingHistology: false };
          const step = shared.suggestScreeningStep(target, earlier, ageYears);
          expect(web.suggestScreeningStep(target, earlier, ageYears)).toEqual(step);
          for (const dueOn of [null, '2027-03-30']) expect(web.screeningNeedsReason(step, '2026-12-30', '2026-12-31', 'HPV', dueOn)).toBe(shared.screeningNeedsReason(step, '2026-12-30', '2026-12-31', 'HPV', dueOn));
        }
    }
    for (const months of [0, 2, 3, 12, 120]) {
      expect(web.contraceptiveDurationText(months)).toBe(shared.contraceptiveDurationText(months));
      for (const on of ['2024-02-29', '2026-11-30']) expect(web.addMonths(on, months)).toBe(shared.addMonths(on, months));
      expect(web.screeningDueOn('2026-11-30', months, '2026-12-30')).toBe(shared.screeningDueOn('2026-11-30', months, '2026-12-30'));
    }
    for (const due of [null, '2026-12-30']) for (const on of ['2026-12-01', '2026-12-20', '2026-12-30', '2027-01-27', '2027-02-01']) expect(web.injectionTiming(due, 28, on)).toEqual(shared.injectionTiming(due, 28, on));
    const now = '2026-12-30T05:00:00.000Z';
    for (const form of shared.PROCEDURE_FORMS) {
      const empty = shared.emptyProcedureInput(form);
      expect(web.emptyProcedureInput(form)).toEqual(empty);
      expect(web.complicationLabels(form)).toEqual(shared.complicationLabels(form));
      const filled = { ...empty, consent: { signed: true, signedAt: null, documentIds: [] }, startedAt: '2026-12-30T04:00:00.000Z', endedAt: '2026-12-30T03:00:00.000Z', complication: 'PERFORATION' as const, followUpOn: '2026-12-30', specimen: { sent: true, count: null } };
      for (const v of [empty, filled, ...(empty.device ? shared.DEVICE_ACTIONS.map((action) => ({ ...filled, device: { ...empty.device!, action, expiresOn: '2026-12-30' } })) : [])])
        for (const pregnant of [false, true])
          for (const inflamed of [false, true]) {
            const ctx = { now, performedOn: '2026-12-30', pregnant, inflamed };
            expect(web.procedureIssues(form, v, ctx)).toEqual(shared.procedureIssues(form, v, ctx));
            expect(web.isDeviceBlockedByPregnancy(v, pregnant)).toBe(shared.isDeviceBlockedByPregnancy(v, pregnant));
          }
    }
  });

  it('chữ phiếu thủ thuật: tờ in riêng ở web và trang kèm trong bệnh án giống nhau', async () => {
    const web = (await webFeature('gyn-care/procedure-print.ts')) as unknown as Pick<typeof shared, 'procedureTimeText' | 'procedureTitle' | 'procedureRows'>;
    const { sampleProcedureRecord } = (await webFeature('print-template/procedure-print-samples.ts')) as unknown as { sampleProcedureRecord: (form: shared.ProcedureForm) => { data: shared.ProcedureInput; typeName: string; serviceName: string } };
    for (const form of shared.PROCEDURE_FORMS) {
      const { data, typeName, serviceName } = sampleProcedureRecord(form);
      const variants: shared.ProcedureInput[] = [
        data,
        shared.emptyProcedureInput(form),
        { ...data, endedAt: '2026-12-30T18:05:00.000Z', complication: 'OTHER', complicationNote: 'Ngất', specimen: { sent: true, count: null } },
        ...(data.device ? shared.DEVICE_ACTIONS.map((action) => ({ ...data, description: 'Ghi thêm', device: { ...data.device!, action, removeReason: 'Muốn có thai' } })) : []),
        ...(data.colposcopy ? [{ ...data, colposcopy: { ...data.colposcopy, adequacy: 'INADEQUATE' as const, curettage: true, biopsy: false } }] : []),
      ];
      for (const v of variants) {
        expect(web.procedureTitle(form, serviceName, v)).toBe(shared.procedureTitle(form, serviceName, v));
        expect(web.procedureRows(form, v, typeName)).toEqual(shared.procedureRows(form, v, typeName));
        expect(web.procedureTimeText(v)).toBe(shared.procedureTimeText(v));
      }
    }
  });

  it('hồ sơ thai kỳ: nhãn, mốc và phép tính', () => {
    for (const key of ['DATING_METHOD_LABELS', 'CHORIONICITY_LABELS', 'PREGNANCY_RISK_LEVEL_LABELS', 'PREGNANCY_RISK_FACTORS', 'PREGNANCY_RISK_FACTOR_LABELS', 'EPISODE_OUTCOME_LABELS', 'PREGNANCY_EPISODE_LIMITS', 'OVERDUE_DAYS', 'TERM_DAYS'] as const) {
      expect(pregnancy[key], key).toEqual(shared[key]);
    }
    const web = pregnancy as unknown as Pick<typeof shared, 'datingDueDate' | 'gestationalDaysOn' | 'formatGestationalAge' | 'ultrasoundToleranceDays' | 'compareUltrasound' | 'defaultFetusNames' | 'isEpisodeBirth' | 'toPregnancyRecord'>;
    for (const method of shared.DATING_METHODS)
      for (const referenceOn of [null, '2024-02-29', '2026-08-25'])
        for (const referenceDays of [null, 28, 75])
          for (const embryoDay of [null, 3, 5]) {
            const d = { method, referenceOn, referenceDays, embryoDay };
            expect(web.datingDueDate(d)).toBe(shared.datingDueDate(d));
          }
    for (let days = 0; days <= 310; days++) {
      expect(web.formatGestationalAge(days)).toBe(shared.formatGestationalAge(days));
      expect(web.ultrasoundToleranceDays(days)).toBe(shared.ultrasoundToleranceDays(days));
    }
    expect(web.gestationalDaysOn('2027-06-09', '2026-12-28')).toBe(shared.gestationalDaysOn('2027-06-09', '2026-12-28'));
    for (const method of shared.DATING_METHODS)
      for (const dueDate of ['2027-06-01', '2027-06-08', '2027-06-09', '2027-07-20']) {
        const args = [{ method, dueDate: '2027-06-01' }, { referenceOn: '2026-11-16', dueDate }] as const;
        expect(web.compareUltrasound(...args)).toEqual(shared.compareUltrasound(...args));
      }
    for (const n of [1, 2, 5]) expect(web.defaultFetusNames(n)).toEqual(shared.defaultFetusNames(n));
    const one = { weightGram: 3150, living: true };
    for (const outcome of shared.EPISODE_OUTCOMES) {
      expect(web.isEpisodeBirth(outcome)).toBe(shared.isEpisodeBirth(outcome));
      for (const infants of [[one], [one, { weightGram: null, living: false }], [one, one]])
        for (const names of [[], ['Bi', 'Bo']])
          for (const days of [null, 3, 273]) {
            const close = { outcome, closedOn: '2027-06-02', deliveryMethod: 'CESAREAN', abortionMethod: 'MEDICAL' as const, infants, closeNote: 'Băng huyết' };
            expect(web.toPregnancyRecord(close, days, names)).toEqual(shared.toPregnancyRecord(close, days, names));
          }
    }
  });

  it('phiếu khám thai: nhãn, ngưỡng và cảnh báo', () => {
    for (const key of ['URINE_PROTEIN_LABELS', 'EDEMA_LABELS', 'ANEMIA_LABELS', 'PELVIS_LABELS', 'FETAL_PRESENTATION_LABELS', 'FETAL_MOVEMENT_LABELS', 'BIRTH_PROGNOSIS_LABELS', 'COUNSELING_LABELS', 'ANTENATAL_LIMITS', 'ANTENATAL_ALERT_THRESHOLDS'] as const) {
      expect(antenatal[key], key).toEqual(shared[key]);
    }
    const web = antenatal as unknown as Pick<typeof shared, 'bmiOf' | 'recommendedGainGram' | 'gainBandGram' | 'fundalHeightBandMm' | 'antenatalAlerts' | 'fetusSummary' | 'isEmptyAntenatalExam'>;
    for (const weight of [null, 40_000, 54_000, 56_000, 61_000]) expect(web.bmiOf(weight, 1560)).toBe(shared.bmiOf(weight, 1560));
    for (const bmi of [18.4, 18.5, 22.9, 23, 24.9, 25]) {
      const total = shared.recommendedGainGram(bmi);
      expect(web.recommendedGainGram(bmi)).toEqual(total);
      for (let days = 0; days <= 300; days += 7) {
        expect(web.gainBandGram(days, total)).toEqual(shared.gainBandGram(days, total));
        expect(web.fundalHeightBandMm(days)).toEqual(shared.fundalHeightBandMm(days));
      }
    }
    for (const gestationalDays of [null, 100, 240])
      for (const fetusCount of [1, 2])
        for (const bpSystolic of [null, 139, 140])
          for (const urineProtein of [null, ...shared.URINE_PROTEINS])
            for (const weightGram of [null, 54_000, 70_000]) {
              const m = { gestationalDays, fetusCount, bpSystolic, bpDiastolic: 89, urineProtein, weightGram, prePregnancyWeightGram: 54_000, heightMm: 1560, fundalHeightMm: 250, fetalHeartRates: [109, null, 160] };
              expect(web.antenatalAlerts(m)).toEqual(shared.antenatalAlerts(m));
            }
    const fetus = { name: null, heartRate: 148, presentation: 'UNKNOWN', movement: 'NORMAL' } as const;
    expect(web.fetusSummary(fetus)).toBe(shared.fetusSummary(fetus));
  });

  it('khám sau sinh: mọi nhãn, hằng trùng tên, thang EPDS và kết quả hàm', async () => {
    const all = shared as unknown as Record<string, unknown>;
    const model = await webFeature('postpartum/postpartum-model.ts');
    const names = Object.keys(model);
    // Câu chữ của thang EPDS và lời dặn chỉ có ở giao diện; máy chủ chỉ giữ điểm.
    const webOnly = ['EPDS_CITATION', 'EPDS_PROMPT', 'EPDS_QUESTIONS', 'POSTPARTUM_DANGER_SIGNS', 'epdsScore'];
    expect(names.filter((key) => !(key in shared)).sort()).toEqual(webOnly);
    expect(names.length).toBeGreaterThan(20);
    for (const key of names.filter((k) => !webOnly.includes(k) && typeof model[k] !== 'function')) expect(model[key], key).toEqual(all[key]);
    const web = model as unknown as typeof shared;
    for (let days = 0; days <= 190; days++) {
      expect(web.formatPostpartumAge(days)).toBe(shared.formatPostpartumAge(days));
      for (const [typeCode, group] of [['COMBINED_PILL', 'OTHER'], ['INJECTION', 'INJECTION'], ['IUD', 'IUD']] as const)
        for (const breastfeeding of [null, true, false]) {
          const p = { typeCode, group: group as never, days, breastfeeding };
          expect(web.postpartumContraceptionWarning(p)).toBe(shared.postpartumContraceptionWarning(p));
        }
    }
    for (let total = 0; total <= 30; total++) expect(web.epdsLevel(total, { watchFrom: 9, highFrom: 13 })).toBe(shared.epdsLevel(total, { watchFrom: 9, highFrom: 13 }));
    for (const temperatureC of [null, 37.9, 38])
      for (const lochia of [null, 'HEAVY', 'FOUL'] as const)
        for (const wound of [null, 'RED', 'DISCHARGE'] as const)
          for (const epdsItem10 of [null, 0, 1]) {
            const infants = [{ infantId: 'x', weightGram: 4900, suckling: 'POOR', cord: 'INFECTED', jaundice: 'LIMBS' }] as const;
            const m = { temperatureC, bpSystolic: 140, bpDiastolic: 80, exam: { lochia, wound, breast: 'MASTITIS' as const, infants: [...infants] }, infantNames: ['bé'], cesarean: true, epdsItem10 };
            expect(web.postpartumAlerts(m)).toEqual(shared.postpartumAlerts(m));
            expect(web.postpartumInfantText(infants[0])).toBe(shared.postpartumInfantText(infants[0]));
          }
  });

  it('báo cáo và mốc sau sinh: nhãn, khoảng ngày', async () => {
    expect((await webFeature('report/obgyn/obgyn-report-model.ts')).OBGYN_PROCEDURE_LABELS).toEqual(shared.OBGYN_PROCEDURE_LABELS);
    const milestones = await webFeature('antenatal/milestone-view.ts');
    expect(milestones.POSTPARTUM_BUILTIN_KEYS).toEqual(shared.DEFAULT_POSTPARTUM_MILESTONES.map((m) => m.key));
    expect(milestones.POSTPARTUM_MILESTONE_MAX_DAY).toBe(shared.POSTPARTUM_MILESTONE_MAX_DAY);
  });

  it('siêu âm: web và shared dùng cùng một tệp số đo, đường chuẩn và chữ chỉ giới tính', () => {
    const read = (path: string) => readFileSync(resolve(__dirname, '../../../../..', path), 'utf8').replace(/\r\n/g, '\n');
    expect(read('apps/web/src/features/ultrasound/ultrasound-model.ts') === read('packages/shared/src/ultrasound-model.ts')).toBe(true);
  });

  it('PARA và câu tóm tắt từng lần mang thai', () => {
    const base: shared.Pregnancy = { id: 'x', year: 2021, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'NORMAL', deliveryMethodName: 'Sinh thường', abortionMethod: null, infantCount: 2, infantWeightGram: 3100, livingCount: 1, note: 'Băng huyết', restricted: false, careEpisodeId: null };
    const rows: shared.Pregnancy[] = [base, { ...base, livingCount: 0 }, { ...base, outcome: 'ABORTION', abortionMethod: 'MEDICAL', deliveryMethodName: null, infantCount: null, infantWeightGram: null, livingCount: null, note: null }, { ...base, outcome: 'ECTOPIC', gestationalWeeks: null, deliveryMethodName: null, infantCount: null, livingCount: null, infantWeightGram: null }];
    const web = history as unknown as Pick<typeof shared, 'computePara' | 'formatPara' | 'pregnancySummary' | 'cycleSummary'>;
    expect(web.formatPara(web.computePara(rows))).toBe(shared.formatPara(shared.computePara(rows)));
    const manual = { term: 1, preterm: 0, abortion: 1, living: 1 };
    const { resolvePara } = history as unknown as Pick<typeof shared, 'resolvePara'>;
    for (const list of [[], rows, rows.map((r) => ({ ...r, careEpisodeId: 'e' })), [{ ...base, careEpisodeId: 'e' }, base]]) for (const m of [null, manual]) expect(resolvePara(list, m)).toEqual(shared.resolvePara(list, m));
    expect(rows.map(web.pregnancySummary)).toEqual(rows.map(shared.pregnancySummary));
    for (const c of [[28, 30, 5], [28, 28, null], [null, 30, 4], [null, null, 3], [null, null, null]] as const) {
      const cycle = { cycleMinDays: c[0], cycleMaxDays: c[1], periodDays: c[2] };
      expect(web.cycleSummary(cycle)).toBe(shared.cycleSummary(cycle));
    }
  });

  it('vị trí đánh dấu trên cả mặt hình và câu kết quả khám', () => {
    const web = exam as unknown as Pick<typeof shared, 'examMarkPosition' | 'findingSummary' | 'dischargeSummary'>;
    for (const diagram of shared.EXAM_DIAGRAMS) {
      const { width, height } = shared.DIAGRAM_SHAPES[diagram];
      for (let x = 0; x <= width; x += 10) for (let y = 0; y <= height; y += 10) expect(web.examMarkPosition({ diagram, x, y })).toBe(shared.examMarkPosition({ diagram, x, y }));
    }
    for (const status of [null, ...shared.EXAM_FINDING_STATUSES]) for (const note of ['', 'Ấn đau']) expect(web.findingSummary({ status, note })).toBe(shared.findingSummary({ status, note }));
    for (const amount of [null, ...shared.DISCHARGE_OPTIONS.amount]) expect(web.dischargeSummary({ amount, color: 'Vàng', texture: null, odor: 'Hôi' })).toBe(shared.dischargeSummary({ amount, color: 'Vàng', texture: null, odor: 'Hôi' }));
  });
});
