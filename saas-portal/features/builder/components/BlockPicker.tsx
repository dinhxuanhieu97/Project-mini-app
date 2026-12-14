'use client';
import { Block, themeVars, type BlockData } from '@saas/blocks';
import type { AppConfig, BlockType, RawBlock } from '@saas/schema';
import { useMemo, useState } from 'react';
import { VARIANT_LABELS, newBlock } from '../lib/builder';
import { pickerSections } from '../lib/block-picker';
import { withSamples } from '../lib/sample-data';

interface Props {
  full: boolean;
  theme: AppConfig['theme'];
  data: BlockData | undefined;
  shopName: string;
  onPick: (type: BlockType, variant: string) => void;
}

/** Hình thật của một khối, thu nhỏ; chỉ để nhìn. */
function Shot({ block, theme, data }: { block: RawBlock; theme: AppConfig['theme']; data: BlockData }) {
  return (
    <span className="picker__shot blk-root" style={themeVars(theme)} aria-hidden="true" ref={(el) => el?.setAttribute('inert', '')}>
      <span className="picker__scale">
        <Block block={block} ctx={{ data, preview: 'picker', onNavigate: () => undefined, onAddToCart: () => undefined }} />
      </span>
    </span>
  );
}

/** Hộp "Thêm khối": tìm kiếm, nhóm, hình thật của từng kiểu. Mở ngay trên trang, Esc để đóng. */
export function BlockPicker({ full, theme, data, shopName, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sections = useMemo(() => pickerSections(query), [query]);
  const shown = useMemo(() => withSamples(data), [data]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  if (!open) {
    return (
      <div className="card actions">
        <button type="button" className="btn" disabled={full} aria-expanded={false} onClick={() => setOpen(true)}>
          + Thêm khối
        </button>
        {full && <span className="muted">Đã đủ số khối tối đa.</span>}
      </div>
    );
  }
  return (
    <div className="card picker" role="group" aria-label="Chọn khối muốn thêm" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="actions">
        <input type="search" aria-label="Tìm loại khối" placeholder="Tìm khối: sản phẩm, ưu đãi, zalo…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus style={{ flex: 1, width: 'auto' }} />
        <button type="button" className="btn btn--ghost" aria-expanded onClick={close}>
          Đóng
        </button>
      </div>
      {sections.length === 0 && <p className="muted">Không có khối nào khớp “{query}”.</p>}
      {sections.map((s) => (
        <section key={s.group} aria-label={s.group}>
          <h3 className="picker__group">{s.group}</h3>
          {s.items.map((i) => (
            <div key={i.type} className="picker__type">
              <p>
                <strong>{i.label}</strong>
                <small>{i.description}</small>
              </p>
              <ul className="picker__list">
                {i.variants.map((variant) => {
                  const name = i.variants.length > 1 ? (VARIANT_LABELS[variant] ?? variant) : i.label;
                  const block = newBlock(i.type, [], shopName, variant);
                  if (i.type === 'quick_actions' && (variant === 'scroll' || variant === 'feature')) {
                    const items = ['Đặt lịch', 'Sản phẩm', 'Ưu đãi', 'Tin tức', 'Cá nhân'].map((label, index) => ({
                      label,
                      icon: (['calendar', 'bag', 'gift', 'news', 'user'] as const)[index],
                      link: { kind: 'page', page: 'home' },
                    }));
                    block.props = { ...block.props, items };
                  }
                  return (
                    <li key={variant} className="picker__item">
                      <Shot block={block} theme={theme} data={shown} />
                      <span className="picker__name">{name}</span>
                      <button
                        type="button"
                        className="picker__choose"
                        aria-label={`Thêm ${i.label}, ${name}${i.type === 'membership' ? ' (Mẫu)' : ''}`}
                        onClick={() => {
                          onPick(i.type, variant);
                          close();
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
