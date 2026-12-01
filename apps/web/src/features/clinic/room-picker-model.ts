import type { RoomOption } from '@nexamed/shared';
import { stripDiacritics } from '../../shared/format/strip-diacritics';

/** Từ số phòng này trở lên hộp "Chọn phòng làm việc" mới hiện ô tìm (ít phòng thì không cần, giao diện phòng khám nhỏ không đổi). */
export const ROOM_SEARCH_MIN_ROOMS = 8;

export function shouldShowRoomSearch(roomCount: number): boolean {
  return roomCount >= ROOM_SEARCH_MIN_ROOMS;
}

/** Dòng phụ dưới tên phòng: "Tầng 2 · BS. A đang dùng" (một bác sĩ khác: hiện tên; từ hai trở lên: hiện số lượng). Rỗng khi không có gì để nói. */
export function roomMetaText(room: Pick<RoomOption, 'floorName' | 'otherDoctorNames'>): string {
  const parts: string[] = [];
  if (room.floorName) parts.push(room.floorName);
  const doctors = room.otherDoctorNames;
  if (doctors.length === 1) parts.push(`${doctors[0]} đang dùng`);
  else if (doctors.length > 1) parts.push(`${doctors.length} bác sĩ đang dùng`);
  return parts.join(' · ');
}

/** Lọc theo tên phòng hoặc tên tầng, không phân biệt hoa/thường/dấu. Ô trống = giữ nguyên. */
export function filterRooms<T extends Pick<RoomOption, 'name' | 'floorName'>>(rooms: readonly T[], query: string): T[] {
  const q = stripDiacritics(query.trim());
  if (!q) return [...rooms];
  return rooms.filter((room) => stripDiacritics(`${room.name} ${room.floorName ?? ''}`).includes(q));
}
