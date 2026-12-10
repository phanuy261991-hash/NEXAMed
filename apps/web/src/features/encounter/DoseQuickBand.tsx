import { useState, type KeyboardEvent } from 'react';
import { Button } from '../../shared/ui/Button';
import type { DoseLineState, LineDoseConfig } from './DoseLineEditor';
import { DoseQuickChips, SuffixField } from './dose-controls';
import { describeSlots, inferQuickFill, MAX_TIMES_PER_DAY, spreadDose, timesFromGapHours, withGapSentence, type GapOutcome } from './dose-quick-fill';
import { formatDoseAmountPreview, formatDoseDecimalPreview, parseDoseInput } from './prescription-dose-preview';

type GapNotice = Exclude<GapOutcome, { kind: 'ok' }>;

/**
 * Dải "Nhập nhanh" của dòng thuốc kiểu "Theo buổi" (docs/DECISIONS.md #335, mockup phương án B đã duyệt): "Mỗi lần × Số lần/ngày (hoặc Cách nhau N tiếng) × Số ngày" tự rải liều vào bốn ô buổi.
 * Bốn ô buổi bên dưới vẫn là nguồn sự thật và vẫn sửa tay được: dải chỉ GHI vào chúng, rồi đọc lại (`inferQuickFill`) để hiện "Mỗi lần/Số lần" khi bốn liều đúng là một liều đều nhau theo mẫu chia buổi.
 */
export function DoseQuickBand({
  idPrefix,
  line,
  config,
  unitText,
  quickDays,
  onCommit,
  onSwitchToAsNeeded,
}: {
  idPrefix: string;
  line: DoseLineState;
  config: LineDoseConfig;
  /** Hậu tố ô "Mỗi lần": "viên", "gói" hoặc đơn vị liều ("mL"). */
  unitText: string;
  /** Ghi số ngày dùng chung với ô "Số ngày" của hàng bốn buổi (logic "số ngày chung" do màn kê đơn quyết). Thiếu thì dải không có ô Số ngày. */
  quickDays?: { onChange: (v: string) => void; onCommit: () => void };
  onCommit: (patch: Partial<DoseLineState>) => void;
  /** Cách nhau quá dày (cần hơn 4 lần/ngày): chuyển dòng sang "Khi cần" với số lần tối đa và khoảng cách tối thiểu đã tính. */
  onSwitchToAsNeeded: (info: { gap: number; maxPerDay: number; singleDose: string }) => void;
}) {
  const inMl = config.doseUnitName !== null;
  // Chữ đang gõ dở (null = hiện giá trị đã chốt) và giá trị đã chốt nhưng còn chờ nửa kia (đủ Mỗi lần + Số lần mới ghi vào bốn ô buổi).
  const [perText, setPerText] = useState<string | null>(null);
  const [timesText, setTimesText] = useState<string | null>(null);
  const [gapEditing, setGapEditing] = useState<string | null>(null);
  const [gapText, setGapText] = useState('');
  const [pendingPer, setPendingPer] = useState<number | null>(null);
  const [pendingTimes, setPendingTimes] = useState<number | null>(null);
  const [notice, setNotice] = useState<GapNotice | null>(null);

  const doses = [Number(line.doseMorning) || 0, Number(line.doseNoon) || 0, Number(line.doseAfternoon) || 0, Number(line.doseEvening) || 0] as const;
  const inferred = inferQuickFill(doses);
  const format = (n: number) => (inMl ? formatDoseDecimalPreview(n) : formatDoseAmountPreview(n));
  const perValue = pendingPer ?? inferred?.perDose ?? null;
  const timesValue = pendingTimes ?? inferred?.times ?? null;

  /** Đủ cả hai thì ghi vào bốn ô buổi (kèm `extra`, ví dụ câu dặn), thiếu thì giữ lại chờ. */
  function applyOrHold(per: number | null, times: number | null, extra?: Partial<DoseLineState>) {
    const spread = per !== null && times !== null ? spreadDose(per, times) : null;
    if (spread) {
      const v = (n: number) => (n > 0 ? String(n) : '');
      onCommit({ doseMorning: v(spread[0]), doseNoon: v(spread[1]), doseAfternoon: v(spread[2]), doseEvening: v(spread[3]), ...extra });
      setPendingPer(null);
      setPendingTimes(null);
      return;
    }
    setPendingPer(per);
    setPendingTimes(times);
    if (extra) onCommit(extra);
  }

  function commitPer(text: string) {
    setPerText(null);
    const parsed = parseDoseInput(text, config.doseStep);
    // Trống hoặc sai định dạng: quay về giá trị cũ, không đổi bốn ô buổi.
    if (parsed === null || parsed === '' || parsed <= 0) return;
    applyOrHold(parsed, timesValue);
  }

  function commitTimes(text: string) {
    setTimesText(null);
    const times = Number(text.trim());
    if (!Number.isInteger(times) || times < 1 || times > MAX_TIMES_PER_DAY) return;
    setGapText('');
    setNotice(null);
    applyOrHold(perValue, times);
  }

  function commitGap(text: string) {
    setGapEditing(null);
    const t = text.trim();
    if (t === '') {
      setGapText('');
      setNotice(null);
      return;
    }
    const gap = Number(t);
    const outcome = timesFromGapHours(gap);
    if (outcome === null) return;
    setGapText(String(gap));
    if (outcome.kind === 'ok') {
      setNotice(null);
      applyOrHold(perValue, outcome.times, { instruction: withGapSentence(line.instruction, gap) });
    } else {
      setNotice(outcome);
    }
  }

  function pickQuick(value: number | null) {
    setPerText(null);
    if (value === null) {
      setPendingPer(null);
      setPendingTimes(null);
      setGapText('');
      setNotice(null);
      onCommit({ doseMorning: '', doseNoon: '', doseAfternoon: '', doseEvening: '' });
      return;
    }
    applyOrHold(value, timesValue);
  }

  /** Enter chốt ô rồi nhảy sang ô kế tiếp theo mockup: Mỗi lần → Số lần → Số ngày → Hướng dẫn dùng (Cách nhau bỏ qua, vào bằng Tab hoặc chuột). */
  function handleEnter(e: KeyboardEvent<HTMLInputElement>, commit: (text: string) => void, nextId: string) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    commit(e.currentTarget.value);
    const next = document.getElementById(nextId) ?? document.getElementById(`${idPrefix}-doseMorning`);
    next?.focus();
  }

  const slotText = timesValue !== null ? describeSlots(timesValue) : '';

  return (
    <div className="mt-2.5 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-3">
      <div className="flex flex-wrap items-end gap-3.5">
        <div className="w-[130px]">
          <SuffixField
            id={`${idPrefix}-quick-per`}
            label="Mỗi lần"
            value={perText ?? (perValue !== null ? format(perValue) : '')}
            suffix={unitText}
            suffixWidthClass="pr-12"
            onChange={setPerText}
            onBlur={() => perText !== null && commitPer(perText)}
            onKeyDown={(e) => handleEnter(e, commitPer, `${idPrefix}-quick-times`)}
          />
        </div>
        <span className="pb-1.5 text-lg font-semibold text-slate-400">×</span>
        <div className="w-[140px]">
          <SuffixField
            id={`${idPrefix}-quick-times`}
            label="Số lần"
            value={timesText ?? (timesValue !== null ? String(timesValue) : '')}
            suffix="lần/ngày"
            suffixWidthClass="pr-[4.5rem]"
            inputMode="numeric"
            onChange={(v) => setTimesText(v.replace(/[^\d]/g, ''))}
            onBlur={() => timesText !== null && commitTimes(timesText)}
            onKeyDown={(e) => handleEnter(e, commitTimes, `${idPrefix}-quick-days`)}
          />
        </div>
        <span className="pb-2 text-[13px] text-slate-600">hoặc</span>
        <div className="w-[140px]">
          <SuffixField
            id={`${idPrefix}-quick-gap`}
            label="Cách nhau"
            value={gapEditing ?? gapText}
            suffix="tiếng"
            suffixWidthClass="pr-14"
            inputMode="numeric"
            onChange={(v) => setGapEditing(v.replace(/[^\d]/g, ''))}
            onBlur={() => gapEditing !== null && commitGap(gapEditing)}
            onKeyDown={(e) => handleEnter(e, commitGap, `${idPrefix}-quick-days`)}
          />
        </div>
        {quickDays && (
          <>
            <span className="pb-1.5 text-lg font-semibold text-slate-400">×</span>
            <div className="w-[110px]">
              <SuffixField
                id={`${idPrefix}-quick-days`}
                label="Số ngày"
                value={line.durationDays}
                suffix="ngày"
                suffixWidthClass="pr-12"
                inputMode="numeric"
                onChange={(v) => quickDays.onChange(v.replace(/[^\d]/g, ''))}
                onBlur={quickDays.onCommit}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  quickDays.onCommit();
                  (document.getElementById(`${idPrefix}-instruction`) ?? document.getElementById(`${idPrefix}-doseMorning`))?.focus();
                }}
              />
            </div>
          </>
        )}
        <span className="pb-2 text-[13px] text-slate-600">{slotText ? `Chia vào ${slotText}. ` : ''}Sửa tay từng buổi ở hàng dưới.</span>
      </div>

      {!inMl && <DoseQuickChips label="Điền nhanh mỗi lần" onPick={pickQuick} />}

      {notice && (
        <div role="alert" className="flex items-center gap-3.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5">
          <div className="flex-1">
            <div className="text-sm font-semibold text-amber-800">
              {notice.kind === 'tooMany'
                ? `Cách nhau ${notice.gap} tiếng là ${24 % notice.gap === 0 ? '' : 'hơn '}${24 % notice.gap === 0 ? 24 / notice.gap : notice.maxPerDay} lần mỗi ngày, nhiều hơn ${MAX_TIMES_PER_DAY} buổi`
                : `Cách nhau ${notice.gap} tiếng không chia đều 24 tiếng`}
            </div>
            <div className="mt-0.5 text-[13px] text-slate-700">{`Kê theo kiểu Khi cần để ghi tối đa ${notice.maxPerDay} lần và cách nhau tối thiểu ${notice.gap} tiếng.`}</div>
          </div>
          <Button
            type="button"
            variant="info"
            onClick={() => onSwitchToAsNeeded({ gap: notice.gap, maxPerDay: notice.maxPerDay, singleDose: perValue !== null ? String(perValue) : '' })}
          >
            Chuyển sang Khi cần
          </Button>
        </div>
      )}
    </div>
  );
}
