import type { CareEpisode, CareEpisodeKind } from '@nexamed/shared';
import { formatDateStringVi } from '../encounter/follow-up-date';

/** Chữ theo loại hồ sơ dài hạn; thêm loại mới ở shared thì chỗ này báo lỗi biên dịch cho tới khi khai đủ. */
export const EPISODE_KIND_TEXT: Record<CareEpisodeKind, { name: string; defaultTitle: string }> = {
  PREGNANCY: { name: 'hồ sơ thai kỳ', defaultTitle: 'Thai kỳ' },
};

/** Tên điền sẵn khi mở hồ sơ: "Thai kỳ 2026". `today` dạng `YYYY-MM-DD`. */
export function suggestedEpisodeTitle(kind: CareEpisodeKind, today: string): string {
  return `${EPISODE_KIND_TEXT[kind].defaultTitle} ${today.slice(0, 4)}`;
}

/** "Mở 05/10/2026 · 3 lượt" hoặc "11/03/2024 đến 02/10/2024 · 1 lượt". */
export function episodePeriodText(episode: CareEpisode): string {
  const from = formatDateStringVi(episode.openedOn);
  const period = episode.closedOn ? `${from} đến ${formatDateStringVi(episode.closedOn)}` : `Mở ${from}`;
  return `${period} · ${episode.completedCount} lượt`;
}

export type ConsultationEpisodeState =
  | { kind: 'attached'; episode: CareEpisode }
  | { kind: 'detached'; episode: CareEpisode }
  | { kind: 'none' }
  | { kind: 'hidden' };

/** Khối hồ sơ ở đầu màn khám: lượt đã gắn / đang có hồ sơ mở mà lượt chưa gắn / chưa có (chỉ lượt loại Sản phụ khoa mới gợi ý mở) / không hiện gì. */
export function consultationEpisodeState(episodes: readonly CareEpisode[], careEpisodeId: string | null, canOpenPregnancy: boolean): ConsultationEpisodeState {
  const attached = careEpisodeId === null ? undefined : episodes.find((e) => e.id === careEpisodeId);
  if (attached) return { kind: 'attached', episode: attached };
  const open = episodes.find((e) => e.closedOn === null);
  if (open) return { kind: 'detached', episode: open };
  return canOpenPregnancy ? { kind: 'none' } : { kind: 'hidden' };
}

const DAY_MS = 86_400_000;
/** Hai lần sinh cách nhau ít nhất chừng này ngày; lần sinh xa hơn thì đang nói tới một lần sinh khác. */
const MIN_BIRTH_GAP_DAYS = 180;
export type PostpartumEntry = { kind: 'attach' | 'expired'; episode: CareEpisode } | { kind: 'elsewhere' };
/** Nút "Khám sau sinh": gắn vào lần sinh trong 12 tuần, báo quá hạn, hoặc hỏi lần sinh ở nơi khác. */
export function postpartumEntry(episodes: readonly CareEpisode[], visitOn: string, maxDays: number): PostpartumEntry {
  const days = (e: CareEpisode) => Math.round((Date.parse(visitOn) - Date.parse(e.closedOn!)) / DAY_MS);
  const [last] = episodes.filter((e) => isDelivered(e) && days(e) > 0 && days(e) <= MIN_BIRTH_GAP_DAYS).sort((a, b) => days(a) - days(b));
  return last ? { kind: days(last) <= maxDays ? 'attach' : 'expired', episode: last } : { kind: 'elsewhere' };
}
export const isDelivered = (e: Pick<CareEpisode, 'closedOn' | 'outcome'>): boolean => e.closedOn !== null && (e.outcome === 'TERM' || e.outcome === 'PRETERM');

/** Số lượt đã hoàn tất không thuộc hồ sơ nào. */
export function unassignedVisitCount(completedCount: number, episodes: readonly CareEpisode[]): number {
  return Math.max(0, completedCount - episodes.reduce((sum, e) => sum + e.completedCount, 0));
}
