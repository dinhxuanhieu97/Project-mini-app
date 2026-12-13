'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEVICE, deviceScale } from '../../lib/device';

/** Đặt nội dung vào màn hình điện thoại cỡ chuẩn rồi thu nhỏ theo tỉ lệ cho vừa chỗ trống. Phần tử cha phải có chiều cao. */
export function DeviceFrame({ children }: { children: ReactNode }) {
  const room = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const el = room.current!;
    const measure = () => setScale(deviceScale({ width: el.clientWidth, height: el.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const percent = Math.round(scale * 100);
  return (
    <>
      <div className="device" ref={room}>
        <div className="device__fit" style={{ width: DEVICE.width * scale, height: DEVICE.height * scale }}>
          <div className="device__screen" style={{ ...DEVICE, transform: `scale(${scale})` }}>
            {children}
          </div>
        </div>
      </div>
      {percent > 0 && percent < 100 && <small className="device__note">Đang thu nhỏ còn {percent}% cho vừa màn hình của bạn</small>}
    </>
  );
}
