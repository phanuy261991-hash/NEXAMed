import { describe, expect, it } from 'vitest';
import { suggestClosestNames } from './suggest-names';

const CATALOG = ['Amoxicillin', 'Ampicillin', 'Acid acetylsalicylic', 'Ciclosporin', 'Warfarin', 'Penicillin V', 'Paracetamol'];

describe('suggestClosestNames', () => {
  it('gợi ý tên gõ sai 1–2 ký tự, không phân biệt hoa thường/dấu', () => {
    expect(suggestClosestNames('Amoxicilin', CATALOG)[0]).toBe('Amoxicillin');
    expect(suggestClosestNames('WARFARINE', CATALOG)).toEqual(['Warfarin']);
    expect(suggestClosestNames('paracetamoll', CATALOG)).toEqual(['Paracetamol']);
  });

  it('tên chứa/bắt đầu bằng chữ gõ được gợi ý dù dài hơn vài ký tự', () => {
    expect(suggestClosestNames('Penicillin', CATALOG)[0]).toBe('Penicillin V');
  });

  it('chữ đã khớp đúng (sau chuẩn hoá) thì không gợi ý chính nó; chữ quá ngắn hoặc quá xa thì không gợi ý gì', () => {
    expect(suggestClosestNames('warfarin', CATALOG)).toEqual([]);
    expect(suggestClosestNames('Wa', CATALOG)).toEqual([]);
    expect(suggestClosestNames('Thuốc không liên quan gì cả', CATALOG)).toEqual([]);
  });

  it('giới hạn số gợi ý và không lặp tên trùng sau chuẩn hoá', () => {
    expect(suggestClosestNames('Ampicilin', ['Ampicillin', 'AMPICILLIN', 'Ampicilina', 'Ampicilin B', 'Amoxicillin'], 2)).toEqual(['Ampicilina', 'Ampicillin']);
    expect(suggestClosestNames('Ampicilin', ['Ampicillin', 'AMPICILLIN'])).toEqual(['Ampicillin']);
  });
});
