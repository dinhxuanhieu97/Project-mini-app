import { BEZEL, DEVICE, OUTER, deviceScale } from './device';

describe('tỉ lệ khung điện thoại', () => {
  it('đủ chỗ thì giữ đúng cỡ chuẩn, không phóng to', () => {
    expect(deviceScale(OUTER)).toBe(1);
    expect(deviceScale({ width: 2000, height: 2000 })).toBe(1);
  });
  it('thiếu chiều cao thì thu theo chiều cao', () => {
    expect(deviceScale({ width: OUTER.width, height: OUTER.height / 2 })).toBe(0.5);
  });
  it('thiếu chiều ngang thì thu theo chiều ngang', () => {
    expect(deviceScale({ width: OUTER.width * 0.8, height: 2000 })).toBeCloseTo(0.8);
  });
  it('chưa đo được chỗ đặt thì trả 0', () => {
    expect(deviceScale({ width: 0, height: 0 })).toBe(0);
    expect(deviceScale({ width: -5, height: 300 })).toBe(0);
  });
  it('cỡ ngoài gồm cả viền máy, màn hình vẫn rộng 375 (S184)', () => {
    expect(DEVICE.width).toBe(375);
    expect(OUTER).toEqual({ width: DEVICE.width + 2 * BEZEL, height: DEVICE.height + 2 * BEZEL });
  });
});
