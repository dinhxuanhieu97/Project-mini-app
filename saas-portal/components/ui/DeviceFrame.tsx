'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEVICE, OUTER, deviceScale } from '../../lib/device';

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
        <div className="device__fit" style={{ width: OUTER.width * scale, height: OUTER.height * scale }}>
          <div className="device__screen" style={{ ...OUTER, transform: `scale(${scale})` }}>
            {/* Thanh trạng thái chỉ để trang trí, giống trên máy thật. */}
            <div className="device__status" aria-hidden="true">
              <span>9:41</span>
              <span className="device__island" />
              <span className="device__power">
                <span className="device__signal" />
                <span className="device__battery" />
              </span>
            </div>
            <div className="device__content" style={{ height: DEVICE.height - 40 }}>
              {children}
            </div>
          </div>
        </div>
      </div>
      {percent > 0 && percent < 100 && <small className="device__note">Đang thu nhỏ còn {percent}% cho vừa màn hình của bạn</small>}
    </>
  );
}
