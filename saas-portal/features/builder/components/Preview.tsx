'use client';
// Kiểu và font đi cùng khung xem trước: trang nào dùng khung cũng có, không phụ thuộc đã ghé trang Giao diện hay chưa.
import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-500.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/latin-500.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import '@saas/blocks/src/blocks.css';
import { BottomNav, HomePage, themeVars, type BlockData } from '@saas/blocks';
import type { AppConfig } from '@saas/schema';
import { useEffect, useRef } from 'react';
import { DeviceFrame } from '../../../components/ui/DeviceFrame';

/** Vẽ bản nháp bằng đúng component của runtime. Bấm vào khối để mở phần sửa; liên kết không điều hướng. */
type Props = {
  config: AppConfig | null;
  data?: BlockData;
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** `null`: nơi dùng đã có tiêu đề riêng. */
  title?: string | null;
};

export function Preview({ config, data, selected = null, onSelect, title = 'Xem trước bản nháp' }: Props) {
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    const box = scroll.current;
    const el = box?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(selected)}"]`);
    if (!box || !el) return;
    // Chỉ cuộn trong khung điện thoại, không kéo cả trang Portal.
    const frame = box.getBoundingClientRect();
    // Khung đang thu nhỏ: đổi khoảng cách trên màn hình về khoảng cách thật bên trong khung.
    const scale = frame.width / box.offsetWidth || 1;
    box.scrollBy({ top: (el.getBoundingClientRect().top - frame.top) / scale, behavior: 'smooth' });
  }, [selected]);

  return (
    <div className="phone">
      {title && <strong>{title}</strong>}
      {!config ? (
        <div className="phone__frame phone__empty">Sửa lỗi ở phần giao diện chung hoặc điều hướng để xem trước.</div>
      ) : (
        <DeviceFrame>
        <div className="phone__frame blk-root" style={themeVars(config.theme)}>
          <div
            className="phone__scroll"
            ref={scroll}
            onClickCapture={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const id = (e.target as HTMLElement).closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
              if (id) onSelect?.(id);
            }}
          >
            {selected && <style>{`.phone__scroll [data-block-id="${selected.replace(/[^a-zA-Z0-9_-]/g, '')}"] { outline: 2px solid #1d4ed8; outline-offset: -2px; }`}</style>}
            <HomePage config={config} ctx={{ data, onNavigate: () => undefined, onAddToCart: () => undefined }} />
          </div>
          <BottomNav navigation={config.navigation} current="home" onSelect={() => undefined} />
        </div>
        </DeviceFrame>
      )}
    </div>
  );
}
