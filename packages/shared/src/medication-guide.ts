import { z } from 'zod';
import { prescriptionItemSchema } from './prescription';

/**
 * "Phiếu hướng dẫn dùng thuốc" chữ lớn cho người nhà (docs/DECISIONS.md #351). Lấy TRỌN đơn đã ký (kể cả thuốc mua ngoài), không phải số thực phát như nhãn thuốc.
 * `GET /inventory/prescriptions/:prescriptionId/medication-guide` cho quầy phát thuốc; màn khám dựng cùng kiểu dữ liệu từ đơn đang mở.
 */
export const medicationGuideItemSchema = prescriptionItemSchema.pick({
  id: true,
  patientName: true,
  doseMorning: true,
  doseNoon: true,
  doseAfternoon: true,
  doseEvening: true,
  durationDays: true,
  doseMode: true,
  singleDose: true,
  doseUnitName: true,
  unitCode: true,
  routeName: true,
  usageTiming: true,
  instruction: true,
});
export type MedicationGuideItem = z.infer<typeof medicationGuideItemSchema>;

export const medicationGuideSchema = z.object({
  patientFullName: z.string(),
  /** `YYYY-MM-DD`. */
  patientDob: z.string(),
  /** Cân nặng (gram) đo gần nhất trong lượt khám; `null` = chưa đo. */
  weightGram: z.number().int().nullable(),
  /** Lúc ký đơn (ISO): ngày trên phiếu và mốc tính tuổi. */
  signedAt: z.string(),
  doctorName: z.string().nullable(),
  /** Lời dặn riêng của đơn, không có thì lời dặn của lượt khám. */
  advice: z.string().nullable(),
  /** `YYYY-MM-DD`. */
  followUpDate: z.string().nullable(),
  items: z.array(medicationGuideItemSchema),
});
export type MedicationGuide = z.infer<typeof medicationGuideSchema>;
