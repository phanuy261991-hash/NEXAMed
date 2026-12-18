import { useState, type FormEvent, type ReactNode } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { GetVaccinationBookResponse, VaccinationBookRecord, VaccinationConfirmation, VaccinationReaction, VaccinationSite } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn, splitDateTimeVn, toVnDateAndTime, vnDateAndTimeToIso } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TimeInput } from '../../shared/ui/TimeInput';
import { VaccinationKindBadge } from '../vaccination-order/VaccinationKindBadge';
import { VACCINATION_REACTION_LABELS, VACCINATION_SITE_LABELS } from '../vaccination-queue/vaccination-labels';
import { useProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { ExternalDoseFields, externalDoseIssues, FIELD_INPUT, FIELD_LABEL, type ExternalDoseValue } from './ExternalDoseFields';
import { ReactionChips } from './ReactionChips';
import { VaccinationConfirmPrintView } from './VaccinationConfirmPrintView';
import { getVaccinationConfirmation } from './vaccination-record.api';
import { useAmendVaccinationRecordMutation } from './vaccination-record.queries';
import { bookPlaceText, observedMinutes } from './vaccination-record-format';

const SITE_OPTIONS: ComboboxOption[] = (Object.keys(VACCINATION_SITE_LABELS) as VaccinationSite[]).map((code) => ({ value: code, label: VACCINATION_SITE_LABELS[code] }));

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-900">{children}</span>
    </div>
  );
}

/**
 * "Xem" một dòng sổ tiêm (docs/DECISIONS.md #341 lát 4c): chi tiết, lịch sử đính chính, in lại phiếu xác nhận; "Đính chính" (quyền "Ghi sổ tiêm", lý do bắt buộc) — mũi nơi
 * khác sửa mọi ô, mũi tại phòng khám chỉ giờ tiêm (cùng ngày), vị trí và tình trạng sau tiêm, và chỉ ở chi nhánh đã tiêm. Lỗi giữ nguyên dữ liệu đang nhập.
 */
export function VaccinationRecordDialog({
  patientId,
  record,
  vaccines,
  dob,
  canAmend,
  multiBranch,
  onClose,
  onAmended,
}: {
  patientId: string;
  record: VaccinationBookRecord;
  vaccines: GetVaccinationBookResponse['vaccines'];
  dob: string | null;
  canAmend: boolean;
  multiBranch: boolean;
  onClose: () => void;
  onAmended: (next: VaccinationBookRecord) => void;
}) {
  const productNames = useProductNameLookup();
  const mutation = useAmendVaccinationRecordMutation(patientId);
  const { saveError, run } = useSaveAttempt();
  const { job, print } = usePrintJob<VaccinationConfirmation>();
  const [printError, setPrintError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [amending, setAmending] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const clinic = record.source === 'CLINIC';
  const obs = record.observation;
  const day = splitDateTimeVn(record.administeredAt);
  const vnDay = toVnDateAndTime(new Date(record.administeredAt)).date;

  const [reason, setReason] = useState('');
  const [external, setExternal] = useState<ExternalDoseValue>({
    administeredDate: vnDay,
    vaccineId: record.vaccineId,
    doseNo: String(record.doseNo),
    place: record.externalPlace ?? '',
    note: record.note ?? '',
  });
  const [time, setTime] = useState(day.time);
  const [siteCode, setSiteCode] = useState<VaccinationSite | ''>(record.siteCode ?? '');
  const [siteNote, setSiteNote] = useState(record.siteNote ?? '');
  const [reaction, setReaction] = useState<VaccinationReaction | ''>(obs?.reaction ?? '');
  const [reactionNote, setReactionNote] = useState(obs?.reactionNote ?? '');

  // Giờ không đổi thì giữ nguyên thời điểm gốc (kể cả giây).
  const newAt = !clinic ? null : time === day.time ? record.administeredAt : vnDateAndTimeToIso(vnDay, time);
  const extIssues = externalDoseIssues(external, dob);
  const issues = {
    reason: !reason.trim() ? 'Ghi lý do đính chính.' : null,
    ...(clinic
      ? {
          time: !newAt ? 'Nhập giờ tiêm.' : new Date(newAt).getTime() > Date.now() + 60_000 ? 'Giờ tiêm không được sau thời điểm hiện tại.' : null,
          site: !siteCode ? 'Chọn vị trí tiêm.' : siteCode === 'OTHER' && !siteNote.trim() ? 'Ghi rõ vị trí tiêm.' : null,
          reaction: obs && reaction !== '' && reaction !== 'NORMAL' && !reactionNote.trim() ? 'Mô tả phản ứng sau tiêm.' : null,
        }
      : extIssues),
  };
  const shown: Record<string, string | null | undefined> = showIssues ? issues : {};

  async function reprint() {
    setPrintError(null);
    setPrinting(true);
    try {
      print(await getVaccinationConfirmation(record.id));
    } catch (err) {
      setPrintError(describeSaveError(err));
    } finally {
      setPrinting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!amending) return;
    setShowIssues(true);
    if (Object.values(issues).some(Boolean)) return;
    const reactionChanged = !!obs && reaction !== '' && (reaction !== obs.reaction || reactionNote.trim() !== (obs.reactionNote ?? ''));
    const body = clinic
      ? {
          version: record.version,
          reason: reason.trim(),
          clinic: {
            administeredAt: newAt as string,
            siteCode: siteCode as VaccinationSite,
            siteNote: siteCode === 'OTHER' ? siteNote.trim() : undefined,
            reaction: reactionChanged ? (reaction as VaccinationReaction) : undefined,
            reactionNote: reactionChanged ? reactionNote.trim() || undefined : undefined,
          },
        }
      : {
          version: record.version,
          reason: reason.trim(),
          external: { vaccineId: external.vaccineId, doseNo: Number(external.doseNo), administeredDate: external.administeredDate, place: external.place.trim(), note: external.note.trim() || undefined },
        };
    const box: { book?: GetVaccinationBookResponse } = {};
    const ok = await run(async () => {
      box.book = await mutation.mutateAsync({ recordId: record.id, body });
    });
    if (!ok || !box.book) return;
    // Bản đính chính là dòng mới — mở tiếp đúng dòng đó (mũi tại phòng khám: cùng mũi chỉ định; nơi khác: dòng vừa có lịch sử mới nhất).
    const next = box.book.records.find((r) => r.history[0]?.reason === reason.trim() && r.source === record.source) ?? null;
    setAmending(false);
    setReason('');
    setShowIssues(false);
    if (next) onAmended(next);
    else onClose();
  }

  const product = record.product ? productLabel(record.product, productNames) : null;
  const site = record.siteCode ? (record.siteCode === 'OTHER' && record.siteNote ? record.siteNote : VACCINATION_SITE_LABELS[record.siteCode]) : null;
  const amendable = canAmend && record.amendableHere;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-10" role="dialog" aria-modal="true" aria-label="Chi tiết mũi tiêm">
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="w-full max-w-[720px] rounded-xl bg-white p-6 shadow-xl">
        <ModalHeader icon={Syringe} title={`${record.vaccineName} · mũi ${record.doseNo}/${record.doseCount}`} onClose={onClose} />

        <div className="divide-y divide-slate-100">
          <Row label="Ngày tiêm">{clinic ? `${day.date} ${day.time}` : day.date}</Row>
          <Row label="Nơi tiêm">{bookPlaceText(record, multiBranch)}</Row>
          {clinic && (
            <>
              <Row label="Sản phẩm">
                <span className="inline-flex flex-wrap items-center gap-2">
                  {record.kind && <VaccinationKindBadge kind={record.kind} />}
                  {product}
                </span>
              </Row>
              <Row label="Lô · HSD">{`${record.batchNo ?? '—'}${record.expiryDate ? ` · ${formatDobDisplay(record.expiryDate)}` : ''}`}</Row>
              {record.lotChangeReason && <Row label="Lý do đổi lô">{record.lotChangeReason}</Row>}
              <Row label="Vị trí tiêm">{site ?? '—'}</Row>
              <Row label="Người tiêm">{[record.nurseName, record.stationName].filter(Boolean).join(' · ') || '—'}</Row>
              <Row label="Theo dõi sau tiêm">
                {obs ? (
                  <span>
                    {VACCINATION_REACTION_LABELS[obs.reaction]} · {observedMinutes(record.administeredAt, obs.observedAt)} phút
                    {obs.earlyLeaveReason ? ` (về trước giờ: ${obs.earlyLeaveReason})` : ''} · phiếu {obs.confirmNo}
                    {obs.reactionNote && <span className="block text-slate-600">{obs.reactionNote}</span>}
                  </span>
                ) : (
                  <StatusBadge tone="warning">Đang theo dõi</StatusBadge>
                )}
              </Row>
            </>
          )}
          {record.note && <Row label="Ghi chú">{record.note}</Row>}
          <Row label="Người ghi sổ">{record.recordedByName}</Row>
        </div>

        {record.history.length > 0 && (
          <div className="mt-4">
            <div className={FIELD_LABEL}>Lịch sử đính chính</div>
            <ul className="space-y-1 text-sm text-slate-700">
              {record.history.map((h, i) => (
                <li key={i}>
                  <span className="tabular-nums text-slate-500">{formatDateTimeVn(h.at)}</span> · {h.byName}: {h.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {amending && (
          <div className="mt-5 space-y-4 rounded-lg border border-slate-200 p-4">
            {clinic ? (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="vx-amend-time" className={FIELD_LABEL}>
                      Giờ tiêm ({day.date})
                    </label>
                    <TimeInput id="vx-amend-time" value={time} onChange={setTime} className={FIELD_INPUT} required />
                    {shown.time && <p className="mt-1 text-[13px] text-rose-600">{shown.time}</p>}
                  </div>
                  <div>
                    <label htmlFor="vx-amend-site" className={FIELD_LABEL}>
                      Vị trí tiêm <span className="text-rose-500">*</span>
                    </label>
                    <Combobox id="vx-amend-site" value={siteCode} options={SITE_OPTIONS} placeholder="Chọn vị trí" onChange={(v) => setSiteCode(v as VaccinationSite)} />
                    {shown.site && siteCode !== 'OTHER' && <p className="mt-1 text-[13px] text-rose-600">{shown.site}</p>}
                  </div>
                </div>
                {siteCode === 'OTHER' && (
                  <div>
                    <label htmlFor="vx-amend-site-note" className={FIELD_LABEL}>
                      Ghi rõ vị trí tiêm <span className="text-rose-500">*</span>
                    </label>
                    <input id="vx-amend-site-note" className={FIELD_INPUT} maxLength={200} value={siteNote} onChange={(e) => setSiteNote(e.target.value)} />
                    {shown.site && <p className="mt-1 text-[13px] text-rose-600">{shown.site}</p>}
                  </div>
                )}
                {obs && (
                  <div>
                    <div className={FIELD_LABEL}>Tình trạng sau tiêm</div>
                    <ReactionChips value={reaction} onChange={setReaction} />
                    <textarea
                      aria-label="Mô tả phản ứng sau tiêm"
                      rows={2}
                      maxLength={1000}
                      className={`${FIELD_INPUT} mt-2`}
                      placeholder="Mô tả chi tiết (bắt buộc nếu có phản ứng)"
                      value={reactionNote}
                      onChange={(e) => setReactionNote(e.target.value)}
                    />
                    {shown.reaction && <p className="mt-1 text-[13px] text-rose-600">{shown.reaction}</p>}
                  </div>
                )}
              </>
            ) : (
              <ExternalDoseFields idPrefix="vx-amend" value={external} onChange={setExternal} vaccines={vaccines} issues={shown} />
            )}
            <div>
              <label htmlFor="vx-amend-reason" className={FIELD_LABEL}>
                Lý do đính chính <span className="text-rose-500">*</span>
              </label>
              <input id="vx-amend-reason" className={FIELD_INPUT} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              {shown.reason && <p className="mt-1 text-[13px] text-rose-600">{shown.reason}</p>}
            </div>
            <RecordFormNotice saveError={saveError} />
          </div>
        )}

        {printError && (
          <div className="mt-4">
            <ErrorBanner message={printError} />
          </div>
        )}
        {canAmend && !record.amendableHere && <p className="mt-4 text-[13px] text-slate-500">Mũi này tiêm ở chi nhánh khác — đính chính ở chi nhánh đã tiêm.</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={amending ? () => setAmending(false) : onClose}>
            {amending ? 'Huỷ đính chính' : 'Đóng'}
          </Button>
          {!amending && clinic && obs && (
            <Button type="button" variant="secondary" loading={printing} onClick={() => void reprint()}>
              In phiếu xác nhận
            </Button>
          )}
          {amendable && !amending && (
            <Button type="button" onClick={() => setAmending(true)}>
              Đính chính
            </Button>
          )}
          {amending && (
            <Button type="submit" loading={mutation.isPending}>
              Lưu đính chính
            </Button>
          )}
        </div>
      </form>
      {job && <VaccinationConfirmPrintView key={job.key} data={job.data} productNames={productNames} printedAt={job.at} />}
    </div>
  );
}
