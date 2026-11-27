import { describe, expect, it } from 'vitest';
import { normalizeIpText, parseDefaultGateway, resolveClientIp } from './client-ip';

const ROUTE = `Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT
eth0\t00000000\t010014AC\t0003\t0\t0\t0\t00000000\t0\t0\t0
eth0\t000014AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0
`;

describe('parseDefaultGateway', () => {
  it('đọc cổng ra mặc định little-endian: 010014AC = 172.20.0.1', () => {
    expect(parseDefaultGateway(ROUTE)).toBe('172.20.0.1');
  });

  it('không có tuyến mặc định (hoặc nội dung lạ) thì null', () => {
    expect(parseDefaultGateway('Iface\tDestination\tGateway\neth0\t000014AC\t00000000\t0001\n')).toBeNull();
    expect(parseDefaultGateway('')).toBeNull();
    expect(parseDefaultGateway('Iface\neth0\t00000000\tZZZZZZZZ\n')).toBeNull();
  });
});

describe('normalizeIpText', () => {
  it('bỏ lớp bọc IPv6 và khoảng trắng; rỗng thì null', () => {
    expect(normalizeIpText('::ffff:192.168.1.5')).toBe('192.168.1.5');
    expect(normalizeIpText(' 10.0.0.7 ')).toBe('10.0.0.7');
    expect(normalizeIpText('')).toBeNull();
    expect(normalizeIpText(null)).toBeNull();
    expect(normalizeIpText(undefined)).toBeNull();
  });
});

describe('resolveClientIp', () => {
  const gateways = ['172.20.0.1'];

  it('IP trùng cổng Docker là "không xác định" (null), kể cả dạng IPv6 bọc', () => {
    expect(resolveClientIp('172.20.0.1', gateways)).toBeNull();
    expect(resolveClientIp('::ffff:172.20.0.1', gateways)).toBeNull();
  });

  it('IP thật được giữ nguyên, kể cả IP LAN riêng và IP công cộng', () => {
    expect(resolveClientIp('192.168.5.102', gateways)).toBe('192.168.5.102');
    expect(resolveClientIp('203.0.113.45', gateways)).toBe('203.0.113.45');
    expect(resolveClientIp('172.20.0.2', gateways)).toBe('172.20.0.2'); // chỉ cổng ra mặc định mới bị coi là che IP
  });

  it('không biết cổng nào (máy dev không phải Linux) thì giữ mọi IP', () => {
    expect(resolveClientIp('172.20.0.1', [])).toBe('172.20.0.1');
  });
});
