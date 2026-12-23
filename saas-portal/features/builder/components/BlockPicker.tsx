'use client';
import { Block, themeVars, type BlockData } from '@saas/blocks';
import type { AppConfig, BlockType, RawBlock } from '@saas/schema';
import { useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { newBlock, variantLabel } from '../lib/builder';
import { pickerSections } from '../lib/block-picker';
import { SAMPLE_ACTIONS } from '../lib/shop-text';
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
  const t = useTranslations('builder');
  const common = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sections = useMemo(() => pickerSections(query, t), [query, t]);
  const shown = useMemo(() => withSamples(data), [data]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  if (!open) {
    return (
      <div className="card actions">
        <button type="button" className="btn" disabled={full} aria-expanded={false} onClick={() => setOpen(true)}>
          {t('picker.open')}
        </button>
        {full && <span className="muted">{t('picker.full')}</span>}
      </div>
    );
  }
  return (
    <div className="card picker" role="group" aria-label={t('picker.label')} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="actions">
        <input type="search" aria-label={t('picker.search')} placeholder={t('picker.placeholder')} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus style={{ flex: 1, width: 'auto' }} />
        <button type="button" className="btn btn--ghost" aria-expanded onClick={close}>
          {common('close')}
        </button>
      </div>
      {sections.length === 0 && <p className="muted">{t('picker.empty', { query })}</p>}
      {sections.map((s) => (
        <section key={s.group} aria-label={s.label}>
          <h3 className="picker__group">{s.label}</h3>
          {s.items.map((i) => (
            <div key={i.type} className="picker__type">
              <p>
                <strong>{i.label}</strong>
                <small>{i.description}</small>
              </p>
              <ul className="picker__list">
                {i.variants.map((variant) => {
                  const name = i.variants.length > 1 ? variantLabel(variant, t) : i.label;
                  const block = newBlock(i.type, [], shopName, variant);
                  if (i.type === 'quick_actions' && (variant === 'scroll' || variant === 'feature')) {
                    block.props = { ...block.props, items: SAMPLE_ACTIONS };
                  }
                  return (
                    <li key={variant} className="picker__item">
                      <Shot block={block} theme={theme} data={shown} />
                      <span className="picker__name">{name}</span>
                      <button
                        type="button"
                        className="picker__choose"
                        aria-label={t(i.type === 'membership' ? 'picker.addSample' : 'picker.add', { block: i.label, variant: name })}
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
