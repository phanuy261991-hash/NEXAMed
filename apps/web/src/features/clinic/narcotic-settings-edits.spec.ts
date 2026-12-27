import { describe, expect, it } from 'vitest';
import { foldText } from '../../shared/format/fold-text';
import { NO_NARCOTIC_EDITS, addPrescribers, applyNarcoticEdits, removePrescriber } from './narcotic-settings-edits';

const person = (userId: string) => ({ userId, name: `BS ${userId}`, licenseNo: null });
const data = { enabled: false, prescribers: [{ ...person('a'), isActive: true }, { ...person('b'), isActive: false }], candidates: [person('c'), person('d')] };
const ids = (list: { userId: string }[]) => list.map((p) => p.userId).join('');

describe('cấu hình đơn N đang sửa dở', () => {
  it('chưa sửa gì thì không có gì để lưu; bật rồi tắt lại cũng vậy', () => {
    expect(applyNarcoticEdits(data, NO_NARCOTIC_EDITS)).toMatchObject({ dirty: false, listDirty: false });
    expect(applyNarcoticEdits(data, { ...NO_NARCOTIC_EDITS, enabled: false }).dirty).toBe(false);
    expect(applyNarcoticEdits(data, { ...NO_NARCOTIC_EDITS, enabled: true })).toMatchObject({ dirty: true, listDirty: false });
  });

  it('thêm và bỏ người: gửi đúng phần thay đổi; người ngừng hoạt động bỏ rồi thì không thêm lại được', () => {
    let edits = addPrescribers(NO_NARCOTIC_EDITS, ['c']);
    edits = removePrescriber(removePrescriber(edits, 'a'), 'b');
    const draft = applyNarcoticEdits(data, edits);
    expect([ids(draft.prescribers), ids(draft.candidates)]).toEqual(['c', 'da']);
    expect(draft.request).toEqual({ enabled: false, addUserIds: ['c'], removeUserIds: ['a', 'b'] });
  });

  it('bỏ người vừa thêm, thêm lại người vừa bỏ thì về như cũ', () => {
    const edits = addPrescribers(removePrescriber(removePrescriber(addPrescribers(NO_NARCOTIC_EDITS, ['c']), 'c'), 'a'), ['a']);
    expect(applyNarcoticEdits(data, edits).dirty).toBe(false);
  });

  it('máy chủ đã đổi trong lúc sửa: người không còn thêm được thì không gửi', () => {
    expect(applyNarcoticEdits({ ...data, candidates: [] }, addPrescribers(NO_NARCOTIC_EDITS, ['c'])).dirty).toBe(false);
  });

  it('tìm không dấu', () => expect(foldText(' Phạm ĐỨC ')).toBe('pham duc'));
});
