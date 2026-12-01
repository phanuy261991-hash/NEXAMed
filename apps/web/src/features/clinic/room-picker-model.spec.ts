import { describe, expect, it } from 'vitest';
import { filterRooms, roomMetaText, shouldShowRoomSearch } from './room-picker-model';

describe('shouldShowRoomSearch', () => {
  it('chỉ hiện ô tìm từ 8 phòng trở lên', () => {
    expect(shouldShowRoomSearch(7)).toBe(false);
    expect(shouldShowRoomSearch(8)).toBe(true);
    expect(shouldShowRoomSearch(12)).toBe(true);
  });
});

describe('roomMetaText', () => {
  it('chỉ tầng khi không ai khác dùng phòng', () => {
    expect(roomMetaText({ floorName: 'Tầng 2', otherDoctorNames: [] })).toBe('Tầng 2');
  });
  it('một bác sĩ khác: hiện tên', () => {
    expect(roomMetaText({ floorName: 'Tầng 2', otherDoctorNames: ['BS. Minh Khang'] })).toBe('Tầng 2 · BS. Minh Khang đang dùng');
  });
  it('từ hai bác sĩ: hiện số lượng', () => {
    expect(roomMetaText({ floorName: 'Tầng 3', otherDoctorNames: ['BS. A', 'BS. B'] })).toBe('Tầng 3 · 2 bác sĩ đang dùng');
  });
  it('phòng chưa gán tầng: bỏ phần tầng, không để lại dấu chấm thừa', () => {
    expect(roomMetaText({ floorName: null, otherDoctorNames: ['BS. A'] })).toBe('BS. A đang dùng');
    expect(roomMetaText({ floorName: null, otherDoctorNames: [] })).toBe('');
  });
});

describe('filterRooms', () => {
  const rooms = [
    { name: 'Phòng khám Tai Mũi Họng', floorName: 'Tầng 2' },
    { name: 'Phòng khám Nhi', floorName: 'Tầng 1' },
    { name: 'Phòng khám Tim mạch', floorName: null },
  ];
  it('ô trống giữ nguyên danh sách', () => {
    expect(filterRooms(rooms, '  ')).toHaveLength(3);
  });
  it('không phân biệt hoa/thường/dấu', () => {
    expect(filterRooms(rooms, 'mui hong').map((r) => r.name)).toEqual(['Phòng khám Tai Mũi Họng']);
    expect(filterRooms(rooms, 'TIM').map((r) => r.name)).toEqual(['Phòng khám Tim mạch']);
  });
  it('tìm được theo tên tầng', () => {
    expect(filterRooms(rooms, 'tầng 1').map((r) => r.name)).toEqual(['Phòng khám Nhi']);
  });
  it('không khớp thì trả danh sách rỗng', () => {
    expect(filterRooms(rooms, 'xyz')).toEqual([]);
  });
});
