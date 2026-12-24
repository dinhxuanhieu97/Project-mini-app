'use client';
import { BottomNav, HomePage, themeVars } from '@saas/blocks';
import type { TemplateView } from '@saas/schema';
import { PhoneMockup, SCREEN_RATIO } from '@saas/ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { statusTone } from '../../../lib/device';
import { previewData } from '../lib/templates';
import { useTemplateText } from './useTemplateText';

/** Màn hình điện thoại 375×760 vẽ bằng đúng khối của Mini App, thu nhỏ vừa chỗ đặt. */
const DESIGN_WIDTH = 375;

type Props = {
  template: TemplateView;
  width: number;
  /** `host`: co theo khung chứa; `window`: co theo cửa sổ; `fixed`: giữ nguyên. */
  fit?: 'host' | 'window' | 'fixed';
  /** Cho cuộn xem bên trong. Liên kết và nút trong khung không điều hướng. */
  scrollable?: boolean;
  /** Với `fit="window"`: chừa chừng này px chiều cao cửa sổ, để cả khung điện thoại nằm gọn trong màn hình (S336). */
  reserveHeight?: number;
  /** Vẽ khung máy (viền, thanh trạng thái) quanh màn hình. */
  framed?: boolean;
  /** Khung không cuộn được thì chỉ vẽ đủ khối cho màn đầu: khối nằm dưới không ai thấy mà vẫn tải ảnh (S412). */
  firstScreen?: boolean;
  /** Chưa vẽ nội dung, chỉ giữ chỗ. */
  empty?: boolean;
};

/** Chiều cao khung điện thoại khi chưa thu nhỏ (khớp `.g-phone .phone__frame`). */
const DESIGN_HEIGHT = 760;
/** Cộng thanh trạng thái 40px và viền trên dưới 10px của khung máy. */
const FRAMED_HEIGHT = DESIGN_HEIGHT + 60;
/** Số khối vẽ trước ở chế độ `firstScreen`; chưa kín màn thì thêm dần. */
const FIRST_BLOCKS = 3;
/** Không thu nhỏ quá mức này, kẻo chữ trong khung không đọc được. */
const MIN_WIDTH = 220;

export function PhonePreview({ template, width, fit = 'fixed', scrollable = false, reserveHeight, framed = false, firstScreen = false, empty = false }: Props) {
  const t = useTranslations('templates.card');
  const { name } = useTemplateText()(template);
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(width);
  const scroller = useRef<HTMLDivElement>(null);
  const { home } = template.config.pages;
  const [count, setCount] = useState(firstScreen ? FIRST_BLOCKS : home.blocks.length);
  const config = firstScreen ? { ...template.config, pages: { ...template.config.pages, home: { ...home, blocks: home.blocks.slice(0, count) } } } : template.config;

  // Thêm từng khối trước khi trình duyệt vẽ, tới khi kín màn (chừa 40px cho chữ đổi phông sau đó).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!firstScreen || empty || !el || count >= home.blocks.length) return;
    if ((el.firstElementChild?.scrollHeight ?? 0) < el.clientHeight + 40) setCount(count + 1);
  }, [firstScreen, empty, count, home.blocks.length]);

  // Đo trước lần vẽ đầu; đo sau thì khung thu lại, kéo cột chữ bên cạnh chạy theo (S420).
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || fit === 'fixed') return;
    const measure = () => {
      if (fit === 'window') {
        const byHeight = reserveHeight === undefined ? width : Math.max(MIN_WIDTH, ((window.innerHeight - reserveHeight) * DESIGN_WIDTH) / (framed ? FRAMED_HEIGHT : DESIGN_HEIGHT));
        return setW(Math.round(Math.min(width, window.innerWidth - 64, byHeight)));
      }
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
  }, [fit, width, reserveHeight, framed]);

  const screen = (
    <div ref={ref} className={scrollable ? 'g-phone g-phone--scroll' : 'g-phone'} style={{ width: w, height: (DESIGN_HEIGHT * w) / DESIGN_WIDTH }} inert={!scrollable}>
      <div className="phone__frame blk-root" style={{ ...themeVars(template.config.theme), transform: `scale(${w / DESIGN_WIDTH})` }}>
        <div
          ref={scroller}
          className="phone__scroll"
          tabIndex={scrollable ? 0 : undefined}
          aria-label={scrollable ? t('phone', { name }) : undefined}
          onClickCapture={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div inert>
            {!empty && <HomePage config={config} ctx={{ data: previewData(template), onNavigate: () => undefined, onAddToCart: () => undefined }} />}
          </div>
        </div>
        <div inert>
          <BottomNav navigation={template.config.navigation} current="home" onSelect={() => undefined} onChat={template.config.features.miniChat ? () => undefined : undefined} />
        </div>
      </div>
    </div>
  );
  if (!framed) return screen;
  return (
    <PhoneMockup {...(fit === 'host' ? { maxWidth: width / SCREEN_RATIO } : { screenWidth: w })} status={statusTone(template.config)}>
      {screen}
    </PhoneMockup>
  );
}
