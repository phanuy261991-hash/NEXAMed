import {
  ANEMIA_LABELS,
  ANTENATAL_REGISTER_MASK,
  BIRTH_PROGNOSIS_LABELS,
  FETAL_PRESENTATION_LABELS,
  PELVIS_LABELS,
  RESTRICTED_INFO_NOTICE,
  URINE_PROTEIN_LABELS,
  formatGestationalAge,
  formatPara,
  isBirthOutcome,
  isRestrictedLabUse,
  resolvePara,
  type AntenatalExamContent,
  type AntenatalFetus,
  type AntenatalLabUse,
  type AntenatalVitals,
  type Para,
  type PregnancyOutcome,
} from '@nexamed/shared';

export interface RegisterPregnancy {
  year: number;
  outcome: PregnancyOutcome;
  livingCount: number | null;
  deliveryMethodName: string | null;
  restricted: boolean;
  careEpisodeId: string | null;
}

export interface RegisterLabResult {
  encounterId: string;
  signedOn: string;
  hasHidden: boolean;
  values: { valueText: string; antenatalUse: AntenatalLabUse | null }[];
}

export interface RegisterVisit {
  index: number;
  encounterId: string;
  careEpisodeId: string;
  visitOn: string;
  patient: { fullName: string; dob: string; nationalId: string | null; insuranceCardNo: string | null; address: string; occupation: string | null; ethnicity: string | null; conditions: string[]; personalHistory: string | null };
  /** `null` = chưa ghi tiền sử sản phụ khoa. */
  history: { pregnancies: RegisterPregnancy[]; manualPara: Para | null; hasRestrictedNote: boolean; surgeries: string | null; gynecologicalDiseases: string | null } | null;
  canViewRestricted: boolean;
  lastPeriodOn: string | null;
  gestationalDays: number | null;
  dueDate: string | null;
  heightMm: number | null;
  vitals: AntenatalVitals | null;
  exam: AntenatalExamContent;
  doctorName: string | null;
  /** Kết quả đã duyệt trong thai kỳ này, cũ nhất trước. */
  results: RegisterLabResult[];
}

const day = (iso: string | null): string => iso?.split('-').reverse().join('/') ?? '';
const decimal = (value: number, unit: number): string => String(Math.round((value / unit) * 10) / 10).replace('.', ',');
const lower = (s: string): string => s.toLocaleLowerCase('vi-VN');
const FETUS_COUNT_WORDS: Record<number, string> = { 2: 'Hai thai', 3: 'Ba thai', 4: 'Bốn thai', 5: 'Năm thai' };

/** Tên đã có tiền tố thì giữ nguyên. */
export const withDoctorTitle = (name: string): string => (/^(BS|Bác sĩ|ThS|TS|PGS|GS)[\s.]/i.test(name.trim()) ? name.trim() : `BS. ${name.trim()}`);

/** "142"; đa thai "A 146, B 152". */
function byFetus(fetuses: readonly AntenatalFetus[], pick: (f: AntenatalFetus) => string): string {
  return fetuses
    .flatMap((f) => {
      const text = pick(f);
      if (text === '') return [];
      return [f.name ? `${f.name.replace(/^Thai\s+/i, '')} ${lower(text)}` : text];
    })
    .join(', ');
}

/** Kết quả mới nhất có tới ngày khám. Xét nghiệm chỉ định trong lượt này mà trả sau ngày khám vẫn ghi vào lượt này. */
function labCell(visit: RegisterVisit, use: AntenatalLabUse): { text: string; masked: boolean } {
  const latest = visit.results.filter((r) => (r.signedOn <= visit.visitOn || r.encounterId === visit.encounterId) && r.values.some((v) => v.antenatalUse === use)).at(-1);
  if (!latest) return { text: '', masked: false };
  if (isRestrictedLabUse(use) && (latest.hasHidden || !visit.canViewRestricted)) return { text: ANTENATAL_REGISTER_MASK, masked: true };
  const text = latest.values.filter((v) => v.antenatalUse === use).map((v) => v.valueText.trim().replace(/^(\d+)\.(\d+)$/, '$1,$2'));
  return { text: text.join('; '), masked: false };
}

/** Tiền sử và lần có thai, tính tới lần khám này: bỏ lần mang thai do chính hồ sơ này ghi khi kết thúc và các lần sau đó. */
function historyCells(visit: RegisterVisit): { background: string; gravida: { text: string; masked: boolean } } {
  const { history, patient } = visit;
  const health = [...patient.conditions, patient.personalHistory, history?.surgeries && `phẫu thuật: ${history.surgeries}`, history?.gynecologicalDiseases];
  const join = (parts: (string | null | undefined | false)[]) => parts.map((p) => (p ? p.trim() : '')).filter(Boolean).join(', ');
  if (!history) return { background: join(health), gravida: { text: '', masked: false } };

  const year = Number(visit.visitOn.slice(0, 4));
  const earlier = history.pregnancies.filter((p) => p.careEpisodeId !== visit.careEpisodeId && p.year <= year);
  // Số thứ ba của PARA cộng cả phá thai nên che cả PARA lẫn lần có thai.
  const hidden = !visit.canViewRestricted && (history.hasRestrictedNote || history.pregnancies.some((p) => p.restricted));
  const para = hidden ? null : resolvePara(earlier, history.manualPara);
  const births = earlier.filter((p) => isBirthOutcome(p.outcome) && (visit.canViewRestricted || !p.restricted)).map((p) => `${p.deliveryMethodName ? lower(p.deliveryMethodName) : 'sinh'} ${p.year}`);
  return {
    background: join([hidden ? RESTRICTED_INFO_NOTICE : para && `PARA ${formatPara(para)}`, ...births, ...health]),
    gravida: hidden ? { text: ANTENATAL_REGISTER_MASK, masked: true } : { text: para ? String(para.term + para.preterm + para.abortion + 1) : '', masked: false },
  };
}

/** Một dòng Sổ khám thai: 29 ô theo mẫu A3/CSYT. */
export function buildAntenatalRegisterRow(visit: RegisterVisit): { cells: string[]; masked: number[] } {
  const { patient, vitals: v, exam: e } = visit;
  const { background, gravida } = historyCells(visit);
  const plain = (text: string | null | undefined) => ({ text: text ?? '', masked: false });
  const protein = e.urineProtein ?? v?.urineProtein ?? null;
  const fundal = e.fundalHeightMm ?? v?.fundalHeightMm ?? null;
  const girth = e.abdominalGirthMm ?? v?.abdominalGirthMm ?? null;
  const anemia = [e.anemia && ANEMIA_LABELS[e.anemia], e.hemoglobinGPerL !== null && decimal(e.hemoglobinGPerL, 10)].filter(Boolean).join(', ');
  const cells = [
    plain(String(visit.index)),
    plain(patient.fullName),
    plain(day(patient.dob)),
    plain(patient.nationalId),
    plain(patient.insuranceCardNo),
    plain(patient.address),
    plain(patient.occupation),
    plain(patient.ethnicity),
    plain(day(visit.visitOn)),
    plain(background),
    plain([day(visit.lastPeriodOn), visit.gestationalDays === null ? '' : formatGestationalAge(visit.gestationalDays), day(visit.dueDate)].filter(Boolean).join('\n')),
    gravida,
    plain(v?.weightGram ? decimal(v.weightGram, 1000) : ''),
    plain(visit.heightMm ? decimal(visit.heightMm, 10) : ''),
    plain(v?.bpSystolic && v.bpDiastolic ? `${v.bpSystolic}/${v.bpDiastolic}` : ''),
    plain(fundal === null ? '' : decimal(fundal, 10)),
    plain(girth === null ? '' : decimal(girth, 10)),
    plain(e.pelvis && PELVIS_LABELS[e.pelvis]),
    plain(anemia),
    plain(protein && URINE_PROTEIN_LABELS[protein]),
    labCell(visit, 'HIV'),
    labCell(visit, 'SYPHILIS'),
    labCell(visit, 'HBSAG'),
    labCell(visit, 'GLUCOSE'),
    plain(byFetus(e.fetuses, (f) => (f.heartRate === null ? '' : String(f.heartRate)))),
    plain(byFetus(e.fetuses, (f) => (f.presentation === null ? '' : FETAL_PRESENTATION_LABELS[f.presentation]))),
    plain(e.birthPrognosis && e.birthPrognosis !== 'NOT_ASSESSED' ? BIRTH_PROGNOSIS_LABELS[e.birthPrognosis] : ''),
    plain(visit.doctorName && withDoctorTitle(visit.doctorName)),
    plain([FETUS_COUNT_WORDS[e.fetuses.length], e.conclusion.trim()].filter(Boolean).join('. ')),
  ];
  return { cells: cells.map((c) => c.text), masked: cells.flatMap((c, i) => (c.masked ? [i] : [])) };
}
