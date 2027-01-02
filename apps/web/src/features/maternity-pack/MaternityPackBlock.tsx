import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MaternityPackCoveredLine, PatientDetail } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { useBranchSpecialties } from '../branch/specialty-capabilities';
import { usePregnancyTag } from '../care-episode/care-episode.queries';
import { Block, Row } from '../gyn-care/GynCareBlocks';
import { ProfileCard } from '../gyn-care/GynCareProfileCard';
import { returnMaternityUsage } from './maternity-pack.api';
import { useMaternityPackAction, usePatientMaternityPackQuery } from './maternity-pack.queries';
import { STAGE_VIEW, moneyText, ordinalText, remainingOf, upcomingText, usableUntilText } from './maternity-pack-view';
import { MaternityPackDialog } from './MaternityPackDialog';
import { ChargeSeparatelyDialog } from './PackCoverage';

type Patient = { id: string; gender: string };
const HEAD_BUTTON = 'px-3 py-1.5 text-[13px]';

function useConsult(patientId: string): (() => void) | null {
  const hasObstetric = useBranchSpecialties().includes('obstetric');
  const canSell = useHasPermission('maternity_pack', 'sell') && hasObstetric;
  const navigate = useNavigate();
  return canSell ? () => navigate(`/maternity-packs?patient=${patientId}`) : null;
}

/** Khối "Gói thai sản" ở màn khám: còn bao nhiêu lượt, dịch vụ hôm nay đã tính vào gói, việc sắp tới tuần. */
export function MaternityPackBlock({ encounterId, patient, pregnant, open: encounterOpen }: { encounterId: string; patient: Patient; pregnant: boolean; /** Lượt khám chưa kết thúc nên còn đổi được cách thanh toán. */ open: boolean }) {
  const canRead = useHasPermission('maternity_pack', 'read');
  const query = usePatientMaternityPackQuery(patient, encounterId);
  const consult = useConsult(patient.id);
  const action = useMaternityPackAction();
  const [viewing, setViewing] = useState(false);
  const [target, setTarget] = useState<{ line: MaternityPackCoveredLine; action: 'charge' | 'release' } | null>(null);
  if (!canRead) return null;
  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được gói thai sản." onRetry={() => void query.refetch()} />;
  if (!query.data) return null;
  const { pack, covered } = query.data;
  if (!pack && covered.length === 0 && !pregnant) return null;
  const close = () => setTarget(null);

  return (
    <>
      <Block
        title="Gói thai sản"
        empty="Chưa mua gói."
        action={
          pack ? (
            <Button type="button" variant="info" className={HEAD_BUTTON} onClick={() => setViewing(true)}>
              Xem gói
            </Button>
          ) : (
            consult && (
              <Button type="button" variant="info" className={HEAD_BUTTON} onClick={consult}>
                Tư vấn gói
              </Button>
            )
          )
        }
      >
        {pack && (
          <Row main={`${pack.name}, ${pack.packNo}`} sub={`Còn ${remainingOf(pack)} trên ${pack.useCount} lượt${covered.length > 0 ? ' tính cả hôm nay' : ''}, dùng đến ${usableUntilText(pack)}`}>
            <StatusBadge tone={STAGE_VIEW[pack.stage].tone}>{STAGE_VIEW[pack.stage].label}</StatusBadge>
          </Row>
        )}
        {covered.map((line) => (
          <Row key={line.sourceId} main={line.quantity > 1 ? `${line.name} × ${line.quantity}` : line.name} sub={ordinalText(line)}>
            {encounterOpen && consult && (
              <Button type="button" variant="secondary" className={HEAD_BUTTON} aria-label={`Chuyển thu lẻ ${line.name}`} onClick={() => setTarget({ line, action: 'charge' })}>
                Chuyển thu lẻ
              </Button>
            )}
            {encounterOpen && consult && line.releasable && (
              <Button type="button" variant="secondary" className={HEAD_BUTTON} aria-label={`Trả lượt ${line.name}`} onClick={() => setTarget({ line, action: 'release' })}>
                Trả lượt
              </Button>
            )}
            <StatusBadge tone="success">Trong gói</StatusBadge>
          </Row>
        ))}
        {pack?.stage === 'ACTIVE' && pack.upcoming && (
          <Row main={pack.upcoming.name} sub={`${upcomingText(pack.upcoming)}, chưa làm`}>
            {pack.upcoming.soon && <StatusBadge tone="warning">Sắp tới</StatusBadge>}
          </Row>
        )}
      </Block>
      {viewing && pack && <MaternityPackDialog packId={pack.id} onClose={() => setViewing(false)} />}
      {target?.action === 'charge' && <ChargeSeparatelyDialog service={target.line.name} price={moneyText(target.line.listAmount)} onConfirm={(reason) => action.mutateAsync(() => returnMaternityUsage(target.line.usageId, 'charge', reason))} onClose={close} />}
      {target?.action === 'release' && (
        <ReasonConfirmDialog
          title="Trả lượt về gói"
          rows={[{ label: 'Dịch vụ', value: target.line.name }]}
          note="Dịch vụ này chuyển thành không làm."
          confirmLabel="Trả lượt"
          confirmVariant="danger"
          onConfirm={(reason) => action.mutateAsync(() => returnMaternityUsage(target.line.usageId, 'release', reason.trim()))}
          onDone={close}
          onClose={close}
        />
      )}
    </>
  );
}

/** Thẻ "Gói thai sản" ở hồ sơ bệnh nhân: hiện khi có gói, hoặc đang mang thai và người xem bán được gói. */
export function MaternityPackProfileCard({ patient }: { patient: PatientDetail }) {
  const query = usePatientMaternityPackQuery(patient);
  const consult = useConsult(patient.id);
  const pregnant = usePregnancyTag(patient) !== null;
  const [viewing, setViewing] = useState(false);
  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được gói thai sản." onRetry={() => void query.refetch()} />;
  const pack = query.data?.pack;
  if (!query.data || (!pack && !(pregnant && consult))) return null;
  return (
    <ProfileCard
      title="Gói thai sản"
      empty="Chưa mua gói."
      action={
        <Button type="button" variant="secondary" className={HEAD_BUTTON} onClick={pack ? () => setViewing(true) : consult!}>
          {pack ? 'Xem gói' : 'Tư vấn gói'}
        </Button>
      }
      rows={
        pack
          ? [
              ['Gói', `${pack.name}, ${pack.packNo}`],
              ['Còn lại', `${remainingOf(pack)} trên ${pack.useCount} lượt`],
              ['Dùng đến', usableUntilText(pack)],
              ...(pack.stage === 'ACTIVE' && pack.upcoming ? [['Việc sắp tới', `${pack.upcoming.name}, ${upcomingText(pack.upcoming).replace(/^T/, 't')}`] as const] : []),
            ]
          : []
      }
    >
      {viewing && pack && <MaternityPackDialog packId={pack.id} onClose={() => setViewing(false)} />}
    </ProfileCard>
  );
}
