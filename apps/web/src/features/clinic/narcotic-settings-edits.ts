import type { NarcoticSettingsResponse, UpdateNarcoticSettingsRequest } from '@nexamed/shared';

/** Phần đang sửa dở của cấu hình đơn “N”, giữ riêng với dữ liệu máy chủ để tải lại không mất. */
export interface NarcoticEdits {
  enabled: boolean | null;
  added: string[];
  removed: string[];
}

export const NO_NARCOTIC_EDITS: NarcoticEdits = { enabled: null, added: [], removed: [] };

export interface NarcoticDraft extends NarcoticSettingsResponse {
  dirty: boolean;
  /** Danh sách người đã đổi, chưa lưu. */
  listDirty: boolean;
  request: UpdateNarcoticSettingsRequest;
}

/** Người đã thêm vào (kể cả người vừa bỏ ra) từ hộp chọn. */
export function addPrescribers(edits: NarcoticEdits, userIds: readonly string[]): NarcoticEdits {
  return {
    ...edits,
    removed: edits.removed.filter((id) => !userIds.includes(id)),
    added: [...edits.added, ...userIds.filter((id) => !edits.removed.includes(id) && !edits.added.includes(id))],
  };
}

export function removePrescriber(edits: NarcoticEdits, userId: string): NarcoticEdits {
  return edits.added.includes(userId) ? { ...edits, added: edits.added.filter((id) => id !== userId) } : { ...edits, removed: [...edits.removed, userId] };
}

/** Dữ liệu máy chủ cộng phần đang sửa; người không còn hợp lệ ở máy chủ thì tự rơi khỏi phần đang sửa. */
export function applyNarcoticEdits(data: NarcoticSettingsResponse, edits: NarcoticEdits): NarcoticDraft {
  const added = data.candidates.filter((c) => edits.added.includes(c.userId));
  const removed = data.prescribers.filter((p) => edits.removed.includes(p.userId));
  const enabled = edits.enabled ?? data.enabled;
  const listDirty = added.length > 0 || removed.length > 0;
  return {
    enabled,
    prescribers: [...data.prescribers.filter((p) => !removed.includes(p)), ...added.map((c) => ({ ...c, isActive: true }))],
    candidates: [...data.candidates.filter((c) => !added.includes(c)), ...removed.filter((p) => p.isActive).map(({ userId, name, licenseNo }) => ({ userId, name, licenseNo }))],
    listDirty,
    dirty: listDirty || enabled !== data.enabled,
    request: { enabled, addUserIds: added.map((c) => c.userId), removeUserIds: removed.map((p) => p.userId) },
  };
}
