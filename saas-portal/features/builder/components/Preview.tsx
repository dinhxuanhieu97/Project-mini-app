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
import { BottomNav, ChatBubble, HomePage, shownNav, themeVars, type BlockData } from '@saas/blocks';
import { chatInNavCenter, type AppConfig, type RawBlock, type SystemPage } from '@saas/schema';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { BlockTools } from './BlockTools';
import { PreviewPage } from './PreviewPage';
import { DeviceFrame } from '../../../components/ui/DeviceFrame';
import { statusTone } from '../../../lib/device';
import { NAV_BLOCK_ID, previewPages } from '../lib/builder';

/** Vẽ bản nháp bằng đúng component của runtime. Bấm vào khối để mở phần sửa; liên kết không điều hướng. */
type Props = {
  config: AppConfig | null;
  data?: BlockData;
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** Không truyền: "Xem trước bản nháp". `null`: nơi dùng đã có tiêu đề riêng. */
  title?: string | null;
  /** Có thì khối đang chọn hiện nút đổi vị trí, ẩn, xóa. */
  onBlocksChange?: (blocks: RawBlock[]) => void;
  shopName?: string;
};

export function Preview({ config, data, selected = null, onSelect, title, onBlocksChange, shopName = '' }: Props) {
  const t = useTranslations('builder.preview');
  const locale = useLocale();
  const pageName = useTranslations('content.page');
  const scroll = useRef<HTMLDivElement>(null);
  const selectedSelector = `.phone__scroll [data-block-id="${selected?.replace(/[^a-zA-Z0-9_-]/g, '')}"]`;
  const [toolsTop, setToolsTop] = useState<number | null>(null);
  const [page, setPage] = useState<SystemPage>('home');

  // Chọn một khối (từ danh sách) thì quay về Trang chủ, nơi khối đó nằm.
  useEffect(() => {
    if (selected && selected !== NAV_BLOCK_ID) setPage('home');
  }, [selected]);

  useLayoutEffect(() => {
    const box = scroll.current;
    const el = selected ? box?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(selected)}"]`) : null;
    if (!box || !el) return setToolsTop(null);
    const frame = box.getBoundingClientRect();
    const scale = frame.width / box.offsetWidth || 1;
    setToolsTop(Math.max(0, (el.getBoundingClientRect().top - frame.top) / scale + box.scrollTop) + 6);
  }, [selected, config, page]);

  // Khối đổi vị trí (nút mũi tên) thì khung xem trước cuộn theo.
  const selectedAt = config?.pages.home.blocks.findIndex((b) => b.id === selected);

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
  }, [selected, selectedAt, page]);

  return (
    <div className="phone">
      {title !== null && <strong>{title ?? t('title')}</strong>}
      {/* Portal đổi tiếng thì khách của shop vẫn thấy tiếng Việt (ADR-006). */}
      {locale !== 'vi' && <small className="muted">{t('vietnamese')}</small>}
      {!config ? (
        <div className="phone__frame phone__empty">{t('broken')}</div>
      ) : (
        <DeviceFrame status={page === 'home' ? statusTone(config) : undefined}>
        <div className="phone__frame blk-root" style={themeVars(config.theme)}>
          {page !== 'home' ? (
            <PreviewPage page={page} data={data} shopName={shopName} />
          ) : (
          <div
            className="phone__scroll"
            ref={scroll}
            onClickCapture={(e) => {
              if ((e.target as HTMLElement).closest('.phone__tools')) return;
              e.preventDefault();
              e.stopPropagation();
              const id = (e.target as HTMLElement).closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
              if (id) onSelect?.(id);
            }}
          >
            {selected && <style>{`
              ${selectedSelector} {
                outline: 2px solid var(--primary);
                outline-offset: -2px;
              }
              ${onBlocksChange ? `${selectedSelector}[data-member-sample] { padding-top: 60px; }` : ''}
            `}</style>}
            <HomePage config={config} ctx={{ data, preview: 'builder', onNavigate: () => undefined, onAddToCart: data?.contactOnly ? undefined : () => undefined }} />
            {onBlocksChange && selected && toolsTop !== null && <BlockTools blocks={config.pages.home.blocks} id={selected} top={toolsTop} onChange={onBlocksChange} />}
          </div>
          )}
          {config.features.miniChat && page !== 'cart' && !chatInNavCenter(shownNav(config.navigation, data?.contactOnly), true) && <ChatBubble onClick={() => undefined} />}
          {/* Bấm thanh menu cũng mở phần sửa, như bấm vào một khối. */}
          <div
            className={selected === NAV_BLOCK_ID ? 'phone__nav phone__nav--selected' : 'phone__nav'}
            onClickCapture={(e) => {
              e.stopPropagation();
              // Bấm mục nào thì xem trang đó, đồng thời mở phần sửa thanh menu.
              const at = [...e.currentTarget.querySelectorAll('button:not(.blk-nav__item--chat)')].indexOf((e.target as HTMLElement).closest('button')!);
              const item = shownNav(config.navigation, data?.contactOnly).items[at];
              if (item) setPage(item.page);
              onSelect?.(NAV_BLOCK_ID);
            }}
          >
            <BottomNav navigation={shownNav(config.navigation, data?.contactOnly)} current={page} onSelect={() => undefined} onChat={config.features.miniChat ? () => undefined : undefined} />
          </div>
        </div>
        </DeviceFrame>
      )}
      {config && (
        <div className="tabs phone__pages" role="group" aria-label={t('pages')}>
          {previewPages(config.navigation).map((p) => (
            <button key={p} type="button" aria-pressed={page === p} onClick={() => setPage(p)}>
              {pageName(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
