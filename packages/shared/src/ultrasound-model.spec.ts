import { describe, expect, it } from 'vitest';
import {
  BIOMETRY_KEYS,
  DEFAULT_ULTRASOUND_TEMPLATES,
  ULTRASOUND_KINDS,
  ULTRASOUND_KIND_TOKENS,
  ULTRASOUND_TOKENS,
  WHO_FETAL_GROWTH,
  cleanMeasurements,
  cycleDay,
  emptyFetus,
  emptyMeasurements,
  equivalentDays,
  estimatedWeightGram,
  fillTemplate,
  findFetalSexWords,
  gestationalDaysFromCrl,
  hasMeasurements,
  outOfRange,
  outOfRangeText,
  percentileOf,
  tokensIn,
  ultrasoundRows,
  ultrasoundText,
  weightDiscordancePercent,
  weeksText,
  type UltrasoundMeasurements,
} from './ultrasound-model';
import { ultrasoundMeasurementsSchema } from './ultrasound';

const growth = (patch: Partial<UltrasoundMeasurements> = {}): UltrasoundMeasurements =>
  cleanMeasurements({
    ...emptyMeasurements('FETAL_GROWTH', [{ ...emptyFetus(), bpd: 84, hc: 303, ac: 275, fl: 64, heartRate: 142, presentation: 'CEPHALIC' }]),
    gestationalDays: 240,
    dueDate: '2027-02-06',
    placenta: 'ANTERIOR_HIGH',
    amniotic: 'NORMAL',
    afiCm: 11.2,
    ...patch,
  });
const words = (text: string) => findFetalSexWords(text).map((r) => text.normalize('NFC').slice(r.start, r.end));

describe('đường chuẩn WHO', () => {
  it('đủ 27 tuần, 9 cột, tăng dần theo cột và theo tuần', () => {
    for (const key of BIOMETRY_KEYS) {
      const rows = WHO_FETAL_GROWTH[key];
      expect(rows, key).toHaveLength(27);
      rows.forEach((row, i) => {
        expect(row).toHaveLength(9);
        row.forEach((v, c) => {
          if (c > 0) expect(v).toBeGreaterThanOrEqual(row[c - 1]!);
          if (i > 0) expect(v, `${key} tuần ${i + 14} cột ${c}`).toBeGreaterThanOrEqual(rows[i - 1]![c]!);
        });
      });
    }
  });

  it('đúng số ở đường 50, hai mép bảng và ngoài bảng', () => {
    expect(percentileOf('BPD', 28 * 7, 72)).toEqual({ text: '50', side: 'NORMAL' });
    expect(percentileOf('BPD', 14 * 7, 27)?.text).toBe('50');
    expect(percentileOf('BPD', 40 * 7, WHO_FETAL_GROWTH.BPD[26]![4]!)?.text).toBe('50');
    expect(percentileOf('BPD', 14 * 7 - 1, 27)).toBeNull();
    expect(percentileOf('BPD', 40 * 7 + 1, 90)).toBeNull();
    expect(percentileOf('BPD', null, 90)).toBeNull();
    expect(percentileOf('BPD', 28 * 7, 50)).toEqual({ text: 'dưới 2,5', side: 'LOW' });
    expect(percentileOf('BPD', 28 * 7, 100)).toEqual({ text: 'trên 97,5', side: 'HIGH' });
  });

  it('đúng đường 10 và 90 thì chưa phải ngoài khoảng; chữ và cờ không mâu thuẫn', () => {
    expect(percentileOf('BPD', 28 * 7, 67)).toEqual({ text: '10', side: 'NORMAL' });
    expect(percentileOf('BPD', 28 * 7, 76)).toEqual({ text: '90', side: 'NORMAL' });
    for (const key of BIOMETRY_KEYS) {
      for (let v = 1; v < 500; v += 0.7) {
        const r = percentileOf(key, 230, key === 'EFW' ? v * 9 : v)!;
        if (/dưới|trên/.test(r.text)) continue;
        expect(r.side === 'LOW' ? Number(r.text) < 10 : r.side === 'HIGH' ? Number(r.text) > 90 : Number(r.text) >= 10 && Number(r.text) <= 90, `${key} ${v} ${r.text}`).toBe(true);
      }
    }
  });

  it('tuổi thai tương ứng là tuần có đường 50 bằng số đo', () => {
    expect(weeksText(equivalentDays('BPD', 72))).toBe('28 tuần');
    expect(equivalentDays('BPD', 10)).toBeNull();
    expect(equivalentDays('BPD', 119)).toBeNull();
  });
});

describe('phép tính', () => {
  it('cân nặng ước tính cần đủ ba số', () => {
    expect(estimatedWeightGram({ hc: 303, ac: 275, fl: 64 })).toBe(growth().fetuses[0]!.efwGram);
    expect(estimatedWeightGram({ hc: 330, ac: 340, fl: 72 })).toBeGreaterThan(2900);
    expect(estimatedWeightGram({ hc: 330, ac: 340, fl: 72 })).toBeLessThan(3300);
    expect(estimatedWeightGram({ hc: 330, ac: null, fl: 72 })).toBeNull();
  });

  it('tuổi thai theo chiều dài đầu mông', () => {
    expect(weeksText(gestationalDaysFromCrl(62))).toBe('12 tuần 4 ngày');
    expect(weeksText(gestationalDaysFromCrl(10))).toBe('7 tuần 1 ngày');
    expect(gestationalDaysFromCrl(9)).toBeNull();
    expect(gestationalDaysFromCrl(85)).toBeNull();
    expect(gestationalDaysFromCrl(null)).toBeNull();
  });

  it('chênh cân nặng hai thai; một thai thì không tính', () => {
    expect(weightDiscordancePercent([{ efwGram: 2000 }, { efwGram: 1700 }])).toBe(15);
    expect(weightDiscordancePercent([{ efwGram: 2000 }])).toBeNull();
    expect(weightDiscordancePercent([{ efwGram: 2000 }, { efwGram: null }])).toBeNull();
  });

  it('ngày chu kỳ: ngày đầu kinh là ngày 1, trước đó thì không có', () => {
    expect(cycleDay('2026-12-16', '2026-12-28')).toBe(13);
    expect(cycleDay('2026-12-16', '2026-12-16')).toBe(1);
    expect(cycleDay('2026-12-16', '2026-12-15')).toBeNull();
    expect(cycleDay(null, '2026-12-15')).toBeNull();
  });

  it('câu nhắc nêu đúng số nằm ngoài khoảng, đa thai có tên thai', () => {
    const m = growth();
    expect(outOfRangeText(outOfRange(m.fetuses, 240))).toBe('Chu vi bụng thai và cân nặng ước tính dưới bách phân vị 10.');
    const twins = [{ ...m.fetuses[0]!, name: 'Thai A' }, { ...m.fetuses[0]!, name: 'Thai B', hc: 400, ac: 310, efwGram: null }];
    expect(outOfRangeText(outOfRange(twins, 240))).toBe('Thai A: chu vi bụng thai và cân nặng ước tính dưới bách phân vị 10. Thai B: chu vi đầu trên bách phân vị 90.');
    expect(outOfRangeText([])).toBeNull();
  });
});

describe('ô số theo loại mẫu', () => {
  it('bỏ ô của loại khác, tự tính cân nặng, không tin số gửi lên', () => {
    const m = cleanMeasurements({ ...growth(), cervix: 30, endometrium: 9, fetuses: [{ ...emptyFetus(), hc: 303, ac: 275, fl: 64, efwGram: 9999, crl: 60 }] });
    expect(m.cervix).toBeNull();
    expect(m.endometrium).toBeNull();
    expect(m.fetuses[0]!.crl).toBeNull();
    expect(m.fetuses[0]!.efwGram).toBe(estimatedWeightGram({ hc: 303, ac: 275, fl: 64 }));
    expect(cleanMeasurements({ ...growth(), kind: 'GYNECOLOGY' })).toMatchObject({ fetuses: [], gestationalDays: null, dueDate: null });
  });

  it('mẫu trống không tính là có số đo', () => {
    for (const kind of ULTRASOUND_KINDS) {
      expect(hasMeasurements(emptyMeasurements(kind)), kind).toBe(false);
      expect(ultrasoundMeasurementsSchema.safeParse(emptyMeasurements(kind)).success, kind).toBe(true);
    }
    expect(hasMeasurements({ ...emptyMeasurements('FOLLICLE'), cycleStartOn: '2026-12-16' })).toBe(false);
    expect(hasMeasurements({ ...emptyMeasurements('FOLLICLE'), rightFollicles: [19] })).toBe(true);
  });

  it('chặn số ngoài khoảng, quá một số lẻ, phần khảo sát trùng', () => {
    const ok = (patch: object) => ultrasoundMeasurementsSchema.safeParse({ ...growth(), ...patch }).success;
    expect(ok({})).toBe(true);
    expect(ok({ afiCm: 11.25 })).toBe(false);
    expect(ok({ afiCm: 99 })).toBe(false);
    expect(ok({ fetuses: [{ ...emptyFetus(), bpd: 500 }] })).toBe(false);
    expect(ok({ fetuses: [{ ...emptyFetus(), nt: 1.4 }] })).toBe(true);
    const finding = { part: 'BRAIN', status: 'NORMAL', note: '' };
    expect(ok({ fetuses: [{ ...emptyFetus(), survey: [finding, finding] }] })).toBe(false);
  });
});

describe('chữ chỉ giới tính thai', () => {
  it('bắt các cách ghi thường gặp', () => {
    expect(words('Một thai sống, ngôi đầu, bé trai. Cân nặng 2.050 g.')).toEqual(['bé trai']);
    expect(words('Giới tính thai: nữ')).toEqual(['Giới tính thai: nữ']);
    expect(words('BÉ GÁI')).toEqual(['BÉ GÁI']);
    expect(words('Karyotype 46,XY')).toEqual(['46,XY']);
    expect(words('Thấy bìu và dương vật')).toEqual(['bìu', 'dương vật']);
    for (const text of ['thai nam', 'con gái', 'cháu trai', 'be trai', 'gioi tinh nam', 'giới tính là nam', 'em bé là nữ', 'baby girl', 'trai']) expect(words(text), text).toHaveLength(1);
    expect(words('bé trai'.normalize('NFD'))).toEqual(['bé trai']);
  });

  it('không bắt nhầm chữ chuyên môn', () => {
    for (const text of [
      'Buồng trứng bên trái 34 x 22 mm, bánh nhau mặt trái',
      'Buong trung ben trai binh thuong',
      'Mang thai năm tuần, theo dõi thêm một tuần nữa',
      'Bệnh nhân nữ 28 tuổi, thai lần hai',
      'Chưa xác định giới tính',
      'Bé cử động tốt, môi bé bình thường',
      'Tim bốn buồng, thất trái cân đối',
      '',
    ])
      expect(words(text), text).toEqual([]);
    expect(findFetalSexWords(null)).toEqual([]);
  });

  it('mẫu nạp sẵn không có chữ chỉ giới tính', () => {
    for (const t of DEFAULT_ULTRASOUND_TEMPLATES) expect([...findFetalSexWords(t.descriptionText), ...findFetalSexWords(t.conclusionText)], t.name).toEqual([]);
  });
});

describe('câu mẫu', () => {
  it('điền số đang có, giữ dấu ngoặc ở ô còn thiếu', () => {
    const growthTemplate = DEFAULT_ULTRASOUND_TEMPLATES.find((t) => t.kind === 'FETAL_GROWTH')!;
    expect(fillTemplate(growthTemplate.descriptionText!, growth())).toBe('Một thai sống trong tử cung, ngôi đầu, cử động tốt. Bánh nhau mặt trước, bám cao. Nước ối bình thường.');
    expect(fillTemplate(growthTemplate.conclusionText, growth({ fetuses: [{ ...emptyFetus(), hc: 303 }] }))).toBe('Một thai sống, 34 tuần 2 ngày, ngôi [ngôi thai]. Cân nặng ước tính [cân nặng ước tính].');
    // Mọi ô tự điền đều có nhánh lấy số, kể cả tên có chữ hoa như CRL.
    const full = { ...growth(), fetuses: [{ ...emptyFetus(), crl: 62, nt: 1.4, nasalBone: 'SEEN' as const, presentation: 'CEPHALIC' as const, heartRate: 142, efwGram: 1960 }], endometrium: 9.5, rightFollicles: [19] };
    for (const token of Object.values(ULTRASOUND_TOKENS)) expect(fillTemplate(`[${token}]`, full), token).not.toContain('[');
    expect(fillTemplate('[Tim thai] và [ghi chú]', growth())).toBe('142 lần/phút và [ghi chú]');
  });

  it('đa thai ghi tên từng thai', () => {
    const m = growth({ fetuses: [{ ...emptyFetus('Thai A'), presentation: 'CEPHALIC' }, { ...emptyFetus('Thai B'), presentation: 'BREECH' }] });
    expect(fillTemplate('Ngôi [ngôi thai].', m)).toBe('Ngôi đầu (thai A) và mông (thai B).');
  });

  it('mọi ô trong mẫu nạp sẵn đều thuộc nhóm nút của loại mẫu đó', () => {
    for (const t of DEFAULT_ULTRASOUND_TEMPLATES) {
      const allowed = ULTRASOUND_KIND_TOKENS[t.kind].map((key) => `[${ULTRASOUND_TOKENS[key]}]`);
      for (const token of tokensIn(`${t.descriptionText ?? ''} ${t.conclusionText}`)) expect(allowed, `${t.name} ${token}`).toContain(token);
    }
    expect(DEFAULT_ULTRASOUND_TEMPLATES.map((t) => t.kind)).toEqual([...ULTRASOUND_KINDS]);
  });
});

describe('dòng in và đoạn chữ bệnh án', () => {
  it('siêu âm tăng trưởng', () => {
    expect(ultrasoundRows(growth(), '2026-12-28')).toEqual([
      { label: 'Ngôi thai', value: 'Đầu' },
      { label: 'Tim thai', value: '142 lần/phút' },
      { label: 'Bánh nhau', value: 'Mặt trước, bám cao' },
      { label: 'Nước ối', value: 'Bình thường, AFI 11,2 cm' },
    ]);
    const text = ultrasoundText(growth(), '2026-12-28');
    expect(text).toMatch(/^Tuổi thai 34 tuần 2 ngày\. Đường kính lưỡng đỉnh 84 mm \(bách phân vị \d+\)/);
    expect(text).toContain('Ngôi thai: đầu');
  });

  it('phụ khoa và nang noãn', () => {
    const gyn = cleanMeasurements({ ...emptyMeasurements('GYNECOLOGY'), uterusLength: 78, uterusWidth: 52, uterusDepth: 44, endometrium: 8, rightOvary: { length: 30, width: 18 }, masses: [{ location: 'Thành sau tử cung', kind: 'FIBROID', length: 28, width: 24, note: 'trong cơ' }] });
    expect(ultrasoundText(gyn, '2026-12-28')).toBe('Kích thước tử cung: 78 x 52 x 44 mm; Nội mạc: 8 mm; Buồng trứng phải: 30 x 18 mm. Khối bất thường: Nhân xơ, 28 x 24 mm, thành sau tử cung, trong cơ.');
    const follicle = cleanMeasurements({ ...emptyMeasurements('FOLLICLE'), cycleStartOn: '2026-12-16', endometrium: 9.5, endometriumPattern: 'TRILAMINAR', rightFollicles: [19, 12], leftFollicles: [10] });
    expect(ultrasoundRows(follicle, '2026-12-28').map((r) => `${r.label} ${r.value}`)).toEqual(['Ngày của chu kỳ 13', 'Nội mạc 9,5 mm, ba lá', 'Nang bên phải 19, 12 mm', 'Nang bên trái 10 mm']);
    expect(fillTemplate('Nang vượt trội [nang vượt trội], nội mạc [nội mạc].', follicle)).toBe('Nang vượt trội bên phải 19 mm, nội mạc 9,5 mm.');
  });
});
