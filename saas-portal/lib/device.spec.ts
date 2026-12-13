import { DEVICE, deviceScale } from './device';

describe('tỉ lệ khung điện thoại', () => {
  it('đủ chỗ thì giữ đúng cỡ chuẩn, không phóng to', () => {
    expect(deviceScale({ width: DEVICE.width, height: DEVICE.height })).toBe(1);
    expect(deviceScale({ width: 2000, height: 2000 })).toBe(1);
  });
  it('thiếu chiều cao thì thu theo chiều cao', () => {
    expect(deviceScale({ width: 390, height: DEVICE.height / 2 })).toBe(0.5);
  });
  it('thiếu chiều ngang thì thu theo chiều ngang', () => {
    expect(deviceScale({ width: DEVICE.width * 0.8, height: 2000 })).toBeCloseTo(0.8);
  });
  it('chưa đo được chỗ đặt thì trả 0', () => {
    expect(deviceScale({ width: 0, height: 0 })).toBe(0);
    expect(deviceScale({ width: -5, height: 300 })).toBe(0);
  });
});
