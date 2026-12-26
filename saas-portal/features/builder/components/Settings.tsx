'use client';
import { useTranslations } from 'use-intl';
import { RUNTIME_CAPABILITIES, SYSTEM_PAGES, type AppConfig, type SystemPage } from '@saas/schema';
import { NAV_TONES, RUNTIME_VERSION, ZALO_MAX_TABS, addNavItem, move, navToneOf, patchNavStyle, withNavTone } from '../lib/builder';
import { OptionalColor } from './fields';
import { LevelSelect, RADIUS_LEVELS, SHADOW_LEVELS, SPACE_LEVELS } from './LevelSelect';
import { ColorField } from '../../../components/ui/ColorField';
import { IconButton } from '../../../components/ui/IconButton';
import { NavStylePicker } from './NavStylePicker';
import { ShopLogoField } from './ShopLogoField';
import { SelectMenu } from '../../../components/ui/SelectMenu';

type Edit = { config: AppConfig; disabled: boolean; onChange: (c: AppConfig) => void };

/** Tính năng đi kèm: bật được khi phiên bản Mini App đã được Zalo thẩm định hỗ trợ (ADR-001 D2). */
const FEATURES = ['miniChat', 'miniGame'] as const;

export function ThemeEditor({ config, disabled, onChange }: Edit) {
  const t = useTranslations('builder.theme');
  const { theme } = config;
  const bg = config.pages.home.background;
  const setTheme = (patch: Partial<AppConfig['theme']>) => onChange({ ...config, theme: { ...theme, ...patch } });
  const setBg = (background: AppConfig['pages']['home']['background']) =>
    onChange({ ...config, pages: { ...config.pages, home: { ...config.pages.home, background } } });

  return (
    <fieldset disabled={disabled} className="card">
      <ColorField label={t('primary')} value={theme.primaryColor} onChange={(primaryColor) => setTheme({ primaryColor })} />
      <ColorField label={t('text')} value={theme.textColor} onChange={(textColor) => setTheme({ textColor })} />
      <ColorField label={t('card')} value={theme.backgroundColor} onChange={(backgroundColor) => setTheme({ backgroundColor })} />
      <label className="field">
        <span>{t('radius', { radius: theme.radius })}</span>
        <input type="range" min={0} max={24} value={theme.radius} onChange={(e) => setTheme({ radius: Number(e.target.value) })} />
      </label>
      <ShopLogoField />
      <SelectMenu
        label={t('page')}
        value={bg.kind}
        options={[
          { value: 'none', label: t('pageKind.none') },
          { value: 'color', label: t('pageKind.color') },
          { value: 'gradient', label: t('pageKind.gradient') },
          ...(bg.kind === 'image' ? [{ value: 'image', label: t('pageKind.image') }] : []),
        ]}
        onChange={(kind) => {
          if (kind === 'color') setBg({ kind, color: '#f6eff4' });
          else if (kind === 'gradient') setBg({ kind, from: '#fdf2f8', to: '#ffffff' });
          else if (kind === 'none') setBg({ kind });
        }}
      />
      {bg.kind === 'color' && <ColorField label={t('pageColor')} value={bg.color} onChange={(color) => setBg({ kind: 'color', color })} />}
      {bg.kind === 'gradient' && (
        <>
          <ColorField label={t('pageFrom')} value={bg.from} onChange={(from) => setBg({ ...bg, from })} />
          <ColorField label={t('pageTo')} value={bg.to} onChange={(to) => setBg({ ...bg, to })} />
        </>
      )}
      <div className="field" role="group" aria-label={t('features')}>
        <span>{t('features')}</span>
        {FEATURES.map((f) => {
          const supported = RUNTIME_CAPABILITIES[RUNTIME_VERSION]!.features.includes(f);
          return (
            <label className="check" key={f}>
              <input
                type="checkbox"
                checked={config.features[f]}
                disabled={!supported && !config.features[f]}
                onChange={(e) => onChange({ ...config, features: { ...config.features, [f]: e.target.checked } })}
              />{' '}
              {t(`feature.${f}.label`)}
              <small className="muted"> {supported ? t(`feature.${f}.hint`) : t('unsupported')}</small>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function NavEditor({ config, disabled, onChange }: Edit) {
  const pageName = useTranslations('content.page');
  const t = useTranslations('builder.nav');
  const moveText = useTranslations('builder.move');
  const nav = config.navigation;
  const set = (patch: Partial<AppConfig['navigation']>) => onChange({ ...config, navigation: { ...nav, ...patch } });
  const used = new Set(nav.items.map((i) => i.page));
  const free = SYSTEM_PAGES.filter((p) => !used.has(p));

  const look = nav.style;
  const setLook = (style: AppConfig['navigation']['style']) => {
    const { style: _old, ...rest } = nav;
    onChange({ ...config, navigation: style ? { ...rest, style } : rest });
  };
  const patch = (p: Parameters<typeof patchNavStyle>[1]) => setLook(patchNavStyle(look, p));
  const tone = navToneOf(look, config.theme.primaryColor);
  const more = addNavItem(nav);

  return (
    <fieldset disabled={disabled} className="card">
      <NavStylePicker nav={nav} miniChat={config.features.miniChat} theme={config.theme} onChange={(navigation) => onChange({ ...config, navigation })} />
      <div className="field" role="group" aria-label={t('tones')}>
        <span>{t('tones')}</span>
        <div className="tabs">
          {NAV_TONES.map((p) => (
            <button key={p.key} type="button" aria-pressed={tone === p.key} onClick={() => setLook(withNavTone(look, p.style(config.theme.primaryColor)))}>
              {t(`tone.${p.key}`)}
            </button>
          ))}
        </div>
      </div>
      <details>
        <summary>{t('look')}</summary>
        <div className="stack">
          <OptionalColor label={t('background')} value={look?.background} onChange={(background) => patch({ background })} />
          <OptionalColor label={t('color')} value={look?.color} onChange={(color) => patch({ color })} />
          <OptionalColor label={t('activeColor')} value={look?.activeColor} onChange={(activeColor) => patch({ activeColor })} />
          {!look?.shape && <OptionalColor label={t('activeBackground')} value={look?.activeBackground} onChange={(activeBackground) => patch({ activeBackground })} />}
          {!look?.shape && <LevelSelect label={t('activeRadius')} levels={RADIUS_LEVELS} value={look?.activeRadius} onChange={(activeRadius) => patch({ activeRadius })} />}
          <LevelSelect label={t('labelSize')} levels={[[10, 'size.sm'], [12, 'size.md'], [14, 'size.lg']]} value={look?.labelSize} onChange={(labelSize) => patch({ labelSize })} />
          <LevelSelect label={t('iconSize')} levels={[[18, 'size.sm'], [22, 'size.md'], [26, 'size.lg']]} value={look?.iconSize} onChange={(iconSize) => patch({ iconSize })} />
          <LevelSelect label={t('radius')} levels={RADIUS_LEVELS} value={look?.radius} onChange={(radius) => patch({ radius })} />
          <LevelSelect label={t('margin')} levels={SPACE_LEVELS} value={look?.margin} onChange={(margin) => patch({ margin })} />
          {look?.shape !== 'notch' && <LevelSelect label={t('shadow')} levels={SHADOW_LEVELS} value={look?.shadow} onChange={(shadow) => patch({ shadow })} />}
          {look?.shape !== 'notch' && <LevelSelect<string> label={t('border')} levels={[['on', 'border.on'], ['off', 'border.off']]} value={look?.border === undefined ? undefined : look.border ? 'on' : 'off'} onChange={(v) => patch({ border: v === undefined ? undefined : v === 'on' })} />}
        </div>
      </details>
      <p className="muted">{t('help')}</p>
      {nav.items.length > ZALO_MAX_TABS && <p className="alert alert--warn" role="status">{t('zaloMax', { max: ZALO_MAX_TABS })}</p>}
      <label className="check">
        <input type="checkbox" checked={nav.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} /> {t(look?.shape === 'pill' ? 'labelsPill' : 'labels')}
      </label>
      {nav.items.map((item, i) => {
        const put = (patch: Partial<typeof item>) => set({ items: nav.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
        return (
          <div className="sub-item" key={item.page}>
            <div className="actions">
              <strong style={{ flex: 1 }}>{t('item', { n: i + 1 })}</strong>
              <IconButton icon="up" tip={moveText('up')} aria-label={t('upItem', { n: i + 1 })} disabled={i === 0} onClick={() => set({ items: move(nav.items, i, i - 1) })} />
              <IconButton icon="down" tip={moveText('down')} aria-label={t('downItem', { n: i + 1 })} disabled={i === nav.items.length - 1} onClick={() => set({ items: move(nav.items, i, i + 1) })} />
              <IconButton icon="trash" tip={moveText('delete')} aria-label={t('deleteItem', { n: i + 1 })} disabled={item.page === 'home' || nav.items.length <= 2} onClick={() => set({ items: nav.items.filter((_, n) => n !== i) })} />
            </div>
            <SelectMenu label={t('page')} value={item.page} disabled={item.page === 'home'} options={[item.page, ...free].map((p) => ({ value: p, label: pageName(p) }))} onChange={(page) => put({ page: page as SystemPage })} />
            <label className="field">
              <span>{t('label')}</span>
              <input value={item.label} aria-required placeholder={t('labelExample')} maxLength={20} onChange={(e) => put({ label: e.target.value })} />
            </label>
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={!more}
        onClick={() => more && onChange({ ...config, navigation: more })}
      >
        {t('add')}
      </button>
    </fieldset>
  );
}
