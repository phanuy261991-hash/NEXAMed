import type { PatientConditionItem } from '@nexamed/shared';
import { RestrictedNotice } from '../obgyn-history/RestrictedInfo';
import { HistoryBoxCard } from './AllergyBanner';
import { isHabitConditionCode } from './patient-form.utils';

/**
 * Khung "Tiền sử bản thân" (bệnh lý nền + thói quen/lối sống + ghi chú tự do) — trích xuất từ
 * `EncounterConsultationPage.tsx` (2026-09-08, lần dùng thứ 2 là trang "Hồ sơ bệnh nhân"), đúng
 * nguyên tắc CLAUDE.md "trùng lặp lần 2 → trích xuất ra dùng chung". Nhận subset dữ liệu đã xác
 * nhận cả `ConsultationPatient` (màn khám) lẫn `PatientDetail` (hồ sơ bệnh nhân) đều có đủ.
 */
export function PersonalHistoryCard({
  conditions,
  personalHistory,
  restricted,
  onViewRestricted,
  onAdd,
}: {
  conditions: PatientConditionItem[];
  personalHistory: string | null;
  /** Có bệnh nền hoặc tiền sử gia đình người này không được xem (#373). */
  restricted: boolean;
  onViewRestricted: () => void;
  onAdd: () => void;
}) {
  const diseaseConditions = conditions.filter((c) => !isHabitConditionCode(c.icd10Code));
  const habitConditions = conditions.filter((c) => isHabitConditionCode(c.icd10Code));

  return (
    <HistoryBoxCard title="Tiền sử bản thân" frameKey="personal" onAdd={onAdd}>
      {restricted && (
        <div className="mb-2">
          <RestrictedNotice onView={onViewRestricted} />
        </div>
      )}
      {diseaseConditions.length === 0 && habitConditions.length === 0 && !personalHistory ? (
        !restricted && 
        <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>
      ) : (
        <div className="space-y-2">
          {diseaseConditions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {diseaseConditions.map((c) => (
                <span key={c.icd10Code} className="rounded-full border border-brand-teal bg-brand-teal-tint px-2.5 py-1 text-[12px] font-semibold text-brand-teal-active">
                  {c.icd10Name}
                </span>
              ))}
            </div>
          )}
          {habitConditions.length > 0 && (
            <p className="text-[12.5px]">
              <span className="font-semibold text-slate-700">Thói quen: </span>
              <span className="text-slate-600">{habitConditions.map((c) => c.icd10Name).join(' / ')}</span>
            </p>
          )}
          {personalHistory && (
            <p className="text-[12.5px]">
              <span className="font-semibold text-slate-700">Ghi chú: </span>
              <span className="text-slate-600">{personalHistory}</span>
            </p>
          )}
        </div>
      )}
    </HistoryBoxCard>
  );
}
