'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { PhoneMockup, type PhoneMockupProps } from '@saas/ui';
import { DEVICE, OUTER, deviceScale } from '../../lib/device';

/** Đặt nội dung vào màn hình điện thoại cỡ chuẩn rồi thu nhỏ theo tỉ lệ cho vừa chỗ trống. Phần tử cha phải có chiều cao. */
export function DeviceFrame({ children, status }: { children: ReactNode; status?: PhoneMockupProps['status'] }) {
  const t = useTranslations('common');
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
          <div className="device__screen" style={{ ...OUTER, transform: `scale(${scale})`, '--unscale': scale ? 1 / scale : 1 } as CSSProperties}>
            <PhoneMockup screenWidth={DEVICE.width} status={status}>
              <div className="device__content" style={{ height: DEVICE.height - 40 }}>
                {children}
              </div>
            </PhoneMockup>
          </div>
        </div>
      </div>
      {percent > 0 && percent < 100 && <small className="device__note">{t('device.scaled', { percent })}</small>}
    </>
  );
}
