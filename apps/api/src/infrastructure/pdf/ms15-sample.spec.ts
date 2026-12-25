import { join } from 'node:path';
import { MS15_CSS, MS15_FIT_FUNCTION, renderMs15FormPages, type EncounterMedicalRecordDocument } from '@nexamed/core';
import { describe, expect, it } from 'vitest';

/**
 * Bản xem trước ở "Quản lý mẫu in" dùng NGUYÊN VĂN hai trang mẫu MS 15/BV-01 của bản in (docs/DECISIONS.md #348). Web không import được `@nexamed/core` nên chép qua tệp sinh sẵn; test này
 * vừa sinh vừa canh tệp đó. Đổi mẫu ở core thì chạy: `npx vitest run src/infrastructure/pdf/ms15-sample.spec.ts -u` (trong apps/api).
 */
const TARGET = join(__dirname, '../../../../web/src/features/print-template/ms15-sample.generated.ts');

const VISIT = '2026-10-01T01:15:00.000Z';

const SAMPLE: EncounterMedicalRecordDocument = {
  clinic: { name: '[[clinicName]]', address: null, phone: null },
  patient: {
    patientCode: 'BN2610000123',
    fullName: 'Lý Thị Hoài Thương',
    dob: '1987-03-14',
    genderLabel: 'Nữ',
    phone: '0900000001',
    address: '',
    nationalId: null,
    occupation: 'Giáo viên',
    ethnicity: 'Kinh',
    nationality: 'Việt Nam',
    personalHistory: 'Không hút thuốc, không uống rượu',
    allergenNames: ['Penicillin'],
    conditionNames: [],
    familyHistoryLines: ['Mẹ: Tăng huyết áp'],
    relative: 'Trần Văn Khoa (chồng), cùng địa chỉ',
    relativePhone: '0900000002',
    addressParts: { street: '45/7', neighborhood: 'Trần Hưng Đạo', ward: 'Phường Cầu Ông Lãnh', province: 'TP. Hồ Chí Minh', provinceCode: '29' },
    ethnicityCode: '1',
    foreignNationality: null,
  },
  record: { archiveNo: 'LT2026-000042', encounterNo: 'LK2610000471', checkedInAt: VISIT, doctorName: 'BS. Đặng Quốc Hưng', departmentName: 'Nội tổng hợp', branchName: null, signedAt: '2026-10-01T02:30:00.000Z' },
  insurance: { selfPay: false, cardNo: 'GD4790123456789', cardNoUnreadable: false, kind: 'OLD_15', validFrom: null, validTo: '2026-12-31T00:00:00.000Z', benefitRate: 80, facilityName: null },
  vitalSigns: { measuredAt: VISIT, pulse: 88, temperatureC: 37.8, bpSystolic: 120, bpDiastolic: 75, respiratoryRate: 18, spo2: 98, weightGram: 54000, heightMm: 1580 },
  diagnoses: [{ icd10Code: 'J20.9', icd10Name: 'Viêm phế quản cấp', type: 'PRIMARY', note: null }],
  notes: {
    reason: 'Ho khan, sốt nhẹ 2 ngày',
    illness: 'Ho khan tăng về đêm, sốt nhẹ 37,8 °C, không khó thở, chưa dùng thuốc.',
    preliminaryDiagnosis: 'Viêm đường hô hấp',
    generalExam: 'Tỉnh, tiếp xúc tốt, da niêm hồng.',
    regionalExam: 'Hô hấp: phổi thô, không rales.\nTuần hoàn: tim đều, không âm thổi.\nTiêu hoá: bụng mềm.',
    summary: 'Bệnh nhân nữ 39 tuổi, ho khan kèm sốt nhẹ 2 ngày, phổi thô, không khó thở.',
    prognosis: 'Ổn định, tiếp tục điều trị ngoại trú.',
    advice: 'Uống nhiều nước, nghỉ ngơi. Khám lại ngay nếu sốt cao hoặc khó thở.',
  },
  treatment: { directionLabels: ['Kê đơn thuốc', 'Hẹn tái khám'], content: 'Kháng sinh và thuốc long đờm 7 ngày', advice: '', followUpDate: '2026-10-08T00:00:00.000Z', followUpDateLabel: 'Thứ Năm, 08/10/2026' },
  paraclinicalResults: [
    {
      itemId: 'sample',
      serviceName: 'Công thức máu',
      serviceKind: 'LAB',
      signedAt: VISIT,
      indicators: [{ name: 'Bạch cầu', valueText: '11,2', referenceText: '4,0 – 10,0', unit: 'G/L', abnormal: true }],
      descriptionText: null,
      conclusionText: 'Bạch cầu tăng nhẹ',
      imageCount: 0,
    },
  ],
  declinedOrderItems: [{ orderItemId: 'sample', serviceName: 'Siêu âm ổ bụng', reasonLabel: 'Khách không đồng ý làm', note: null, declinedAt: VISIT, declinedByName: null }],
  prescriptionItems: [
    { drugName: 'Amoxicillin 500 mg', doseSummary: 'Sáng 1 – Tối 1', durationDays: 7, quantity: 14, unitCode: 'viên', instruction: null },
    { drugName: 'Acetylcysteine 200 mg', doseSummary: 'Sáng 1 – Chiều 1', durationDays: 7, quantity: 14, unitCode: 'gói', instruction: null },
  ],
  generatedAt: VISIT,
  reason: '',
};

const HEADER = { showLogo: true, showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true };

const pagesOf = (showInsurance: boolean, includeDeclined: boolean, leftSignerRole: string): [string, string] => {
  const html = renderMs15FormPages(SAMPLE, {
    title: '',
    footerNote: '',
    header: HEADER,
    insurance: { show: showInsurance, whenSelfPay: 'hide' },
    bundle: { includeParaclinical: true, includePrescriptions: true, includeDeclined },
    form: { healthDepartment: '[[healthDepartment]]', leftSignerRole, leftSignerName: '[[leftSignerName]]', rightSignerRole: '[[rightSignerRole]]' },
  });
  const [, first, second] = html.split('<section class="ms15">');
  return [`<section class="ms15">${first!.trimEnd()}`, `<section class="ms15">${second!.trimEnd()}`];
};

describe('trang mẫu MS 15 cho bản xem trước', () => {
  it('tệp sinh sẵn ở web khớp bản dựng của core', async () => {
    const signers = (i: boolean, d: boolean) => ({ twoSigners: pagesOf(i, d, '[[leftSignerRole]]')[0], oneSigner: pagesOf(i, d, '')[0] });
    const byDeclined = (i: boolean) => ({ declined: signers(i, true), noDeclined: signers(i, false) });
    const pages = { first: { insurance: byDeclined(true), noInsurance: byDeclined(false) }, second: pagesOf(true, true, '')[1] };
    const content = `/* eslint-disable */
// @ts-nocheck
// TỆP SINH TỰ ĐỘNG từ bản dựng ở packages/core — KHÔNG sửa tay. Cách sinh lại: apps/api/src/infrastructure/pdf/ms15-sample.spec.ts.

type Signers = { twoSigners: string; oneSigner: string };
type Declined = { declined: Signers; noDeclined: Signers };

export const MS15_SAMPLE_CSS: string = ${JSON.stringify(MS15_CSS)};

export const MS15_SAMPLE_PAGES: { first: { insurance: Declined; noInsurance: Declined }; second: string } = ${JSON.stringify(pages, null, 2)};

export const fitMs15Pages: (root: ParentNode) => void = ${MS15_FIT_FUNCTION};
`;
    await expect(content).toMatchFileSnapshot(TARGET);
  });
});
