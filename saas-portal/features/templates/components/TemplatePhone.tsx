'use client';
import { BottomNav, HomePage, themeVars } from '@saas/blocks';
import type { TemplateView } from '@saas/schema';
import { useEffect, useRef, useState } from 'react';
import { previewData } from '../lib/templates';

/** Màn hình điện thoại 375×760 vẽ bằng đúng khối của Mini App, thu nhỏ vừa chỗ đặt. */
const DESIGN_WIDTH = 375;

type Props = {
  template: TemplateView;
  width: number;
  /** `host`: co theo khung chứa; `window`: co theo cửa sổ; `fixed`: giữ nguyên. */
  fit?: 'host' | 'window' | 'fixed';
  /** Cho cuộn xem bên trong. Liên kết và nút trong khung không điều hướng. */
  scrollable?: boolean;
};

export function PhonePreview({ template, width, fit = 'fixed', scrollable = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(width);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || fit === 'fixed') return;
    const measure = () => {
      if (fit === 'window') return setW(Math.min(width, window.innerWidth - 64));
      const s = getComputedStyle(host);
      setW(Math.min(width, host.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [fit, width]);

  return (
    <div ref={ref} className={scrollable ? 'g-phone g-phone--scroll' : 'g-phone'} style={{ width: w }} inert={!scrollable}>
      <div className="phone__frame blk-root" style={{ ...themeVars(template.config.theme), zoom: w / DESIGN_WIDTH }}>
        <div
          className="phone__scroll"
          tabIndex={scrollable ? 0 : undefined}
          aria-label={scrollable ? `Trang chủ mẫu ${template.name}` : undefined}
          onClickCapture={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div inert>
            <HomePage config={template.config} ctx={{ data: previewData(template), onNavigate: () => undefined, onAddToCart: () => undefined }} />
          </div>
        </div>
        <div inert>
          <BottomNav navigation={template.config.navigation} current="home" onSelect={() => undefined} />
        </div>
      </div>
    </div>
  );
}
