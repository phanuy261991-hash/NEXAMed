import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRESCRIPTION_INFO_CONFIG,
  PRINT_DOCUMENT_TYPE_REGISTRY,
  buildDefaultPrintTemplateConfig,
  buildResolvedPrintTemplate,
  deriveConfigForPaper,
  prescriptionInfoConfigSchema,
  printDocumentTypeSchema,
  printTemplateConfigSchema,
  withDefaultPrintOptions,
  type PrintDocumentType,
  type PrintTemplateConfig,
} from './print-template';

/**
 * Chứng từ in được ở NHIỀU khổ giấy: khổ chưa có bản mẫu riêng dùng `deriveConfigForPaper(khổ, bản mặc định)`. Bản mặc định do phòng khám chỉnh (đầu trang, tiêu đề, chữ ký, số liên,
 * công tắc thông tin của đơn thuốc...) PHẢI áp cả khi in ra khổ khác — nếu một trường bị quên kế thừa, lựa chọn của phòng khám âm thầm quay về mặc định ở khổ đó (lỗi đã gặp với
 * `prescriptionInfo`, #242). Test này quét MỌI chứng từ × MỌI khổ giấy và chặn trường mới quên quyết định "kế thừa hay riêng từng khổ".
 */

/** Khoá cấu hình KẾ THỪA từ bản mặc định sang khổ khác. */
const INHERITED_KEYS = ['header', 'title', 'footer', 'notice', 'prescriptionInfo', 'insurance', 'medicineLabel', 'medicationGuide', 'recordBundle', 'recordForm', 'copies'] as const;
/** Khoá RIÊNG TỪNG KHỔ có chủ đích: lề theo khổ giấy; bộ tuỳ chọn tem theo cỡ tem ("Mỗi khổ tem có bộ tuỳ chọn riêng"). */
const PER_PAPER_KEYS = ['margins', 'label'] as const;

/** Cấu hình "người dùng đã chỉnh": MỌI công tắc đảo khác mặc định, mọi chuỗi có giá trị riêng — để trường nào không được kế thừa thì lộ ra ngay. */
function customised(documentType: PrintDocumentType): PrintTemplateConfig {
  const info = PRINT_DOCUMENT_TYPE_REGISTRY[documentType];
  const base = withDefaultPrintOptions(documentType, buildDefaultPrintTemplateConfig(info.defaultPaper));
  const flip = <T extends Record<string, boolean>>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, !v])) as T;
  return {
    ...base,
    header: flip(base.header),
    title: { text: 'Tiêu đề tuỳ chỉnh' },
    footer: { note: 'Ghi chú tuỳ chỉnh', showSignature: !base.footer.showSignature, showSignatureHint: !base.footer.showSignatureHint },
    ...(base.notice ? { notice: { show: !base.notice.show, title: 'Khuyến cáo riêng', text: 'Nội dung riêng' } } : {}),
    ...(base.prescriptionInfo
      ? {
          prescriptionInfo: {
            showPatientCode: false,
            showWeight: false,
            showCourse: false,
            showReceiverBox: false,
            showPurchaseAdvice: false,
            purchaseWithinDays: 3,
          },
        }
      : {}),
    ...(base.insurance ? { insurance: { show: !base.insurance.show, whenSelfPay: base.insurance.whenSelfPay === 'hide' ? ('selfPay' as const) : ('hide' as const) } } : {}),
    ...(base.medicineLabel ? { medicineLabel: flip(base.medicineLabel) } : {}),
    ...(base.medicationGuide ? { medicationGuide: { showWeight: false, showAdvice: false, showFollowUp: false, showDoctor: false, showDangerSigns: false, dangerSigns: 'Nội dung phòng khám soạn' } } : {}),
    ...(base.recordBundle ? { recordBundle: flip(base.recordBundle) } : {}),
    ...(base.recordForm ? { recordForm: { healthDepartment: 'Hà Nội', leftSignerRole: 'Bác sĩ trưởng', leftSignerName: 'Người ký', rightSignerRole: 'Bác sĩ khám' } } : {}),
    copies: { count: 3, labels: ['Liên A', 'Liên B', 'Liên C'] },
  };
}

describe('mọi trường cấu hình bản mẫu in đã được quyết định "kế thừa" hay "riêng từng khổ"', () => {
  it('schema không có khoá nào ngoài hai danh sách trên (thêm trường mới phải chọn một bên)', () => {
    const known = new Set<string>([...INHERITED_KEYS, ...PER_PAPER_KEYS]);
    const unknown = Object.keys(printTemplateConfigSchema.shape).filter((k) => !known.has(k));
    expect(unknown, `Trường mới ${unknown.join(', ')} cần được kế thừa ở deriveConfigForPaper (rồi thêm vào INHERITED_KEYS) hoặc ghi rõ là riêng từng khổ`).toEqual([]);
  });
});

describe('deriveConfigForPaper — khổ giấy khác khổ đã chỉnh vẫn áp lựa chọn của phòng khám', () => {
  for (const documentType of printDocumentTypeSchema.options) {
    const info = PRINT_DOCUMENT_TYPE_REGISTRY[documentType];
    const base = customised(documentType);
    for (const size of info.allowedPapers) {
      it(`${documentType} → ${size}`, () => {
        const derived = deriveConfigForPaper(size, base, info.defaultPaper);
        const roll = size === 'K80';
        for (const key of INHERITED_KEYS) {
          if (!(key in base)) {
            expect(derived[key], `${key} không có ở bản mặc định thì khổ ${size} cũng không có`).toBeUndefined();
            continue;
          }
          let expected: unknown = base[key];
          // Giấy cuộn K80 luôn không logo, không ô chữ ký (ràng buộc khổ giấy, không phải lựa chọn của phòng khám).
          if (roll && key === 'header') expected = { ...base.header, showLogo: false };
          if (roll && key === 'footer') expected = { ...base.footer, showSignature: false };
          expect(derived[key], `${key} ở khổ ${size}`).toEqual(expected);
        }
        // Khoá riêng từng khổ lấy theo mặc định CỦA KHỔ ĐÓ (không mang lề/tuỳ chọn tem của khổ khác sang).
        const defaults = buildDefaultPrintTemplateConfig(size);
        expect(derived.margins).toEqual(defaults.margins);
        expect(derived.label).toEqual(defaults.label);
      });
    }
  }
});

describe('bản mặc định là giấy cuộn K80', () => {
  it('"không logo, không chữ ký" là ràng buộc của giấy cuộn — KHÔNG mang sang khổ A4/A5 khi in ra khổ đó', () => {
    const k80 = buildDefaultPrintTemplateConfig('K80');
    expect(k80.footer.showSignature).toBe(false);
    for (const size of ['A4', 'A5'] as const) {
      const derived = deriveConfigForPaper(size, k80, 'K80');
      expect(derived.footer.showSignature, `chữ ký ở ${size}`).toBe(true);
      expect(derived.header.showLogo, `logo ở ${size}`).toBe(true);
    }
  });
});

describe('buildResolvedPrintTemplate — các lựa chọn khổ giấy của một chứng từ', () => {
  it('đơn thuốc: bản mặc định đã chỉnh công tắc → MỌI khổ trong options đều mang công tắc đó', () => {
    const base = customised('PRESCRIPTION');
    const resolved = buildResolvedPrintTemplate('PRESCRIPTION', 'A5', base);
    expect(resolved.options.length).toBeGreaterThan(1);
    for (const option of resolved.options) {
      expect(option.config.prescriptionInfo, `khổ ${option.paperSize}`).toEqual(base.prescriptionInfo);
      expect(option.config.footer.showSignature, `chữ ký ở khổ ${option.paperSize}`).toBe(base.footer.showSignature);
    }
  });

  it('khổ đã có bản mẫu riêng thì dùng ĐÚNG bản đó, không bị bản mặc định đè', () => {
    const base = customised('PRESCRIPTION');
    const a4Own = { ...buildDefaultPrintTemplateConfig('A4'), prescriptionInfo: { ...base.prescriptionInfo!, showWeight: !base.prescriptionInfo!.showWeight } };
    const resolved = buildResolvedPrintTemplate('PRESCRIPTION', 'A5', base, { A4: a4Own });
    expect(resolved.options.find((o) => o.paperSize === 'A4')!.config.prescriptionInfo!.showWeight).toBe(a4Own.prescriptionInfo.showWeight);
    expect(resolved.options.find((o) => o.paperSize === 'A5_LANDSCAPE')!.config.prescriptionInfo).toEqual(base.prescriptionInfo);
  });
});

describe('prescriptionInfo (#356) — mục bắt buộc của Thông tư 26/2025 không tắt được', () => {
  it('bản mẫu lưu trước đó: bỏ công tắc của mục bắt buộc, giữ lựa chọn còn lại, thêm khuyến cáo mua thuốc mặc định', () => {
    const legacy = { ...buildDefaultPrintTemplateConfig('A5'), prescriptionInfo: { showPatientCode: false, showNationalId: false, nationalIdWhenMissing: 'dots', showAddress: false, showPhone: false, showWeight: true, showGuardian: false, showCourse: true, showQuantityInWords: false, showReceiverBox: false } } as unknown as PrintTemplateConfig;
    expect(withDefaultPrintOptions('PRESCRIPTION', legacy).prescriptionInfo).toEqual({ showPatientCode: false, showWeight: true, showCourse: true, showReceiverBox: false, showPurchaseAdvice: true, purchaseWithinDays: 5 });
  });

  it('số ngày nên mua thuốc: từ 1 đến 5', () => {
    const ok = (purchaseWithinDays: number) => prescriptionInfoConfigSchema.safeParse({ ...DEFAULT_PRESCRIPTION_INFO_CONFIG, purchaseWithinDays }).success;
    expect([0, 1, 5, 6, 2.5].map(ok)).toEqual([false, true, true, false, false]);
  });
});

describe('medicationGuide (#351) — phiếu hướng dẫn dùng thuốc', () => {
  it('chỉ chứng từ này có khối riêng; khổ mặc định A5; mục đi khám ngay để trống, phần mềm không đưa sẵn nội dung', () => {
    expect(PRINT_DOCUMENT_TYPE_REGISTRY.MEDICATION_GUIDE).toMatchObject({ defaultPaper: 'A5', allowedPapers: ['A5', 'A4'] });
    const base = buildDefaultPrintTemplateConfig('A5');
    expect(withDefaultPrintOptions('MEDICATION_GUIDE', base).medicationGuide).toEqual({ showWeight: true, showAdvice: true, showFollowUp: true, showDoctor: true, showDangerSigns: true, dangerSigns: '' });
    expect(withDefaultPrintOptions('PRESCRIPTION', withDefaultPrintOptions('MEDICATION_GUIDE', base)).medicationGuide).toBeUndefined();
  });
});

describe('recordForm (#348) — Sở Y tế và vai trò người ký trên mẫu MS 15/BV-01', () => {
  it('CHỈ bản mẫu Bệnh án có khối này; bản lưu trước đó (chưa có khối) dùng đúng chữ của mẫu', () => {
    expect(withDefaultPrintOptions('MEDICAL_RECORD', buildDefaultPrintTemplateConfig('A4')).recordForm).toEqual({ healthDepartment: '', leftSignerRole: 'Giám đốc bệnh viện', leftSignerName: '', rightSignerRole: 'Bác sỹ khám bệnh' });
    const saved = { ...buildDefaultPrintTemplateConfig('A4'), recordForm: { healthDepartment: 'Hà Nội', leftSignerRole: '', leftSignerName: '', rightSignerRole: 'Bác sĩ khám' } };
    expect(withDefaultPrintOptions('MEDICAL_RECORD', saved).recordForm).toEqual(saved.recordForm);
    expect(withDefaultPrintOptions('INVOICE', saved).recordForm).toBeUndefined();
  });
});

describe('recordBundle (#272) — bộ hồ sơ khi in một lượt khám', () => {
  it('CHỈ bản mẫu Bệnh án có khối này, mặc định kèm hết (giữ hành vi trước đó)', () => {
    const record = withDefaultPrintOptions('MEDICAL_RECORD', buildDefaultPrintTemplateConfig('A4'));
    expect(record.recordBundle).toEqual({ includeParaclinical: true, includePrescriptions: true, includeDeclined: true });
    for (const type of printDocumentTypeSchema.options.filter((x) => x !== 'MEDICAL_RECORD')) {
      const config = withDefaultPrintOptions(type, buildDefaultPrintTemplateConfig(PRINT_DOCUMENT_TYPE_REGISTRY[type].defaultPaper));
      expect(config.recordBundle, type).toBeUndefined();
    }
  });

  it('giữ lựa chọn đã lưu của phòng khám; chứng từ khác không mang khối này dù cấu hình lưu có', () => {
    const saved = { ...buildDefaultPrintTemplateConfig('A4'), recordBundle: { includeParaclinical: false, includePrescriptions: true } };
    expect(withDefaultPrintOptions('MEDICAL_RECORD', saved).recordBundle).toEqual({ includeParaclinical: false, includePrescriptions: true });
    expect(withDefaultPrintOptions('INVOICE', saved).recordBundle).toBeUndefined();
  });

  it('schema từ chối khối thiếu trường hoặc sai kiểu', () => {
    const base = buildDefaultPrintTemplateConfig('A4');
    expect(printTemplateConfigSchema.safeParse({ ...base, recordBundle: { includeParaclinical: true } }).success).toBe(false);
    expect(printTemplateConfigSchema.safeParse({ ...base, recordBundle: { includeParaclinical: 'x', includePrescriptions: true } }).success).toBe(false);
    expect(printTemplateConfigSchema.safeParse({ ...base, recordBundle: { includeParaclinical: false, includePrescriptions: false } }).success).toBe(true);
  });

  it('ô gợi ý tiêu đề của Bệnh án khớp tiêu đề thật của tờ khám ("Bệnh án ngoại trú")', () => {
    expect(PRINT_DOCUMENT_TYPE_REGISTRY.MEDICAL_RECORD.defaultTitle).toBe('Bệnh án ngoại trú');
  });
});
