import { describe, expect, it } from 'vitest';
import { missingPrintDiagnosis, printPatientInfo } from '../clinical-order/clinical-order-print-info';
import { EMPTY_PATIENT_FORM } from '../patient/PatientFormFields';
import { buildHistoryUpdatePayload, toUpdatePatientRequest } from '../patient/patient-form.utils';
import { RESTRICTED_INFO_NOTICE, diagnosisListText, hasRestrictedDiagnosis } from './obgyn-history-view';

const masked = { icd10Code: '', icd10Name: RESTRICTED_INFO_NOTICE };
const gastritis = { icd10Code: 'K29.7', icd10Name: 'Viêm dạ dày' };

describe('chẩn đoán bị che (#373)', () => {
  it('ghép chẩn đoán: dòng bị che chỉ có câu báo, không có ngoặc trống', () => {
    expect(diagnosisListText([masked, gastritis])).toBe('Có thông tin hạn chế / Viêm dạ dày (K29.7)');
    expect(hasRestrictedDiagnosis([masked, gastritis])).toBe(true);
    expect(hasRestrictedDiagnosis([gastritis])).toBe(false);
  });

  it('phiếu chỉ định: in bằng chẩn đoán đủ máy chủ trả, thiếu thì không in', () => {
    const row = { patientDob: '1997-03-02', patientGender: 'female', primaryDiagnosis: { code: '', name: RESTRICTED_INFO_NOTICE } };
    const printed = [{ icd10Code: 'A54.0', icd10Name: 'Bệnh lậu', type: 'PRIMARY' as const, note: null }];
    expect(printPatientInfo(row).diagnosisLabel).toBe(RESTRICTED_INFO_NOTICE);
    expect(printPatientInfo(row, printed).diagnosisLabel).toBe('A54.0 — Bệnh lậu');
    expect(missingPrintDiagnosis(row, undefined)).toBe(true);
    expect(missingPrintDiagnosis(row, printed)).toBe(false);
    expect(missingPrintDiagnosis({ primaryDiagnosis: { code: 'K29.7', name: 'Viêm dạ dày' } }, undefined)).toBe(false);
  });

  it('lưu hồ sơ báo cho máy chủ biết người lưu có thấy hết bệnh nền không', () => {
    for (const hidden of [true, false]) {
      const values = { ...EMPTY_PATIENT_FORM, hasRestrictedHistory: hidden };
      expect(buildHistoryUpdatePayload(values, 3).sawRestrictedHistory).toBe(!hidden);
      expect(toUpdatePatientRequest(values, 3).sawRestrictedHistory).toBe(!hidden);
    }
  });
});
