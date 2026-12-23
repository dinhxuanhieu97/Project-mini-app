'use client';
import { useTranslations } from 'use-intl';
import { RUNTIME_CAPABILITIES, SYSTEM_PAGES, type AppConfig, type SystemPage } from '@saas/schema';
import { NAV_PRESETS, RUNTIME_VERSION, move, navPresetOf, patchNavStyle } from '../lib/builder';
import { OptionalColor } from './fields';
import { LevelSelect, RADIUS_LEVELS, SHADOW_LEVELS, SPACE_LEVELS } from './LevelSelect';
import { PAGE_NAMES } from '../lib/page-names';
import { ColorField } from '../../../components/ui/ColorField';
import { IconButton } from '../../../components/ui/IconButton';
import { ShopLogoField } from './ShopLogoField';
import { SelectMenu } from '../../../components/ui/SelectMenu';

type Edit = { config: AppConfig; disabled: boolean; onChange: (c: AppConfig) => void };

/** Tính năng đi kèm: bật được khi phiên bản Mini App đã được Zalo thẩm định hỗ trợ (ADR-001 D2). */
export const FEATURES = [
  { key: 'miniChat', label: 'Chat với shop', hint: 'Nút chat nổi trên thanh menu. Cần nhập mã Zalo OA trong Thông tin cửa hàng.' },
  { key: 'miniGame', label: 'Mini game', hint: 'Trò chơi nhỏ tặng ưu đãi cho khách.' },
] as const;

export function ThemeEditor({ config, disabled, onChange }: Edit) {
  const { theme } = config;
  const bg = config.pages.home.background;
  const setTheme = (patch: Partial<AppConfig['theme']>) => onChange({ ...config, theme: { ...theme, ...patch } });
  const setBg = (background: AppConfig['pages']['home']['background']) =>
    onChange({ ...config, pages: { ...config.pages, home: { ...config.pages.home, background } } });

  return (
    <fieldset disabled={disabled} className="card">
      <ColorField label="Màu thương hiệu" value={theme.primaryColor} onChange={(primaryColor) => setTheme({ primaryColor })} />
      <ColorField label="Màu chữ" value={theme.textColor} onChange={(textColor) => setTheme({ textColor })} />
      <ColorField label="Màu nền thẻ" value={theme.backgroundColor} onChange={(backgroundColor) => setTheme({ backgroundColor })} />
      <label className="field">
        <span>Bo góc: {theme.radius}px</span>
        <input type="range" min={0} max={24} value={theme.radius} onChange={(e) => setTheme({ radius: Number(e.target.value) })} />
      </label>
      <ShopLogoField />
      <SelectMenu
        label="Nền Trang chủ"
        value={bg.kind}
        options={[
          { value: 'none', label: 'Mặc định' },
          { value: 'color', label: 'Một màu' },
          { value: 'gradient', label: 'Chuyển màu' },
          ...(bg.kind === 'image' ? [{ value: 'image', label: 'Ảnh (giữ nguyên)' }] : []),
        ]}
        onChange={(kind) => {
          if (kind === 'color') setBg({ kind, color: '#f6eff4' });
          else if (kind === 'gradient') setBg({ kind, from: '#fdf2f8', to: '#ffffff' });
          else if (kind === 'none') setBg({ kind });
        }}
      />
      {bg.kind === 'color' && <ColorField label="Màu nền" value={bg.color} onChange={(color) => setBg({ kind: 'color', color })} />}
      {bg.kind === 'gradient' && (
        <>
          <ColorField label="Màu phía trên" value={bg.from} onChange={(from) => setBg({ ...bg, from })} />
          <ColorField label="Màu phía dưới" value={bg.to} onChange={(to) => setBg({ ...bg, to })} />
        </>
      )}
      <div className="field" role="group" aria-label="Tính năng đi kèm">
        <span>Tính năng đi kèm</span>
        {FEATURES.map((f) => {
          const supported = RUNTIME_CAPABILITIES[RUNTIME_VERSION]!.features.includes(f.key);
          return (
            <label className="check" key={f.key}>
              <input
                type="checkbox"
                checked={config.features[f.key]}
                disabled={!supported && !config.features[f.key]}
                onChange={(e) => onChange({ ...config, features: { ...config.features, [f.key]: e.target.checked } })}
              />{' '}
              {f.label}
              <small className="muted"> {supported ? f.hint : 'Chưa hỗ trợ ở phiên bản Mini App hiện tại (cần Zalo OA và bản được Zalo duyệt).'}</small>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function NavEditor({ config, disabled, onChange }: Edit) {
  const t = useTranslations('content.page');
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
  const preset = navPresetOf(look, config.theme.primaryColor);

  return (
    <fieldset disabled={disabled} className="card">
      <div className="field" role="group" aria-label="Mẫu thanh menu">
        <span>Mẫu thanh menu</span>
        <div className="tabs">
          {NAV_PRESETS.map((p) => (
            <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => setLook(p.style(config.theme.primaryColor))}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <details>
        <summary>Chỉnh màu, cỡ và khung</summary>
        <div className="stack">
          <OptionalColor label="Màu nền thanh" value={look?.background} onChange={(background) => patch({ background })} />
          <OptionalColor label="Màu mục thường" value={look?.color} onChange={(color) => patch({ color })} />
          <OptionalColor label="Màu mục đang chọn" value={look?.activeColor} onChange={(activeColor) => patch({ activeColor })} />
          <OptionalColor label="Nền mục đang chọn" value={look?.activeBackground} onChange={(activeBackground) => patch({ activeBackground })} />
          <LevelSelect label="Góc mục đang chọn" levels={RADIUS_LEVELS} value={look?.activeRadius} onChange={(activeRadius) => patch({ activeRadius })} />
          <LevelSelect label="Cỡ chữ" levels={[[10, 'Nhỏ'], [12, 'Vừa'], [14, 'Lớn']]} value={look?.labelSize} onChange={(labelSize) => patch({ labelSize })} />
          <LevelSelect label="Cỡ biểu tượng" levels={[[18, 'Nhỏ'], [22, 'Vừa'], [26, 'Lớn']]} value={look?.iconSize} onChange={(iconSize) => patch({ iconSize })} />
          <LevelSelect label="Góc thanh" levels={RADIUS_LEVELS} value={look?.radius} onChange={(radius) => patch({ radius })} />
          <LevelSelect label="Khoảng cách với mép" levels={SPACE_LEVELS} value={look?.margin} onChange={(margin) => patch({ margin })} />
          <LevelSelect label="Đổ bóng" levels={SHADOW_LEVELS} value={look?.shadow} onChange={(shadow) => patch({ shadow })} />
          <LevelSelect<string> label="Đường viền" levels={[['on', 'Có'], ['off', 'Không']]} value={look?.border === undefined ? undefined : look.border ? 'on' : 'off'} onChange={(v) => patch({ border: v === undefined ? undefined : v === 'on' })} />
        </div>
      </details>
      <p className="muted">Từ 2 đến 5 mục, luôn có Trang chủ.</p>
      <label className="check">
        <input type="checkbox" checked={nav.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} /> Hiện chữ dưới biểu tượng
      </label>
      {nav.items.map((item, i) => {
        const put = (patch: Partial<typeof item>) => set({ items: nav.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
        return (
          <div className="sub-item" key={item.page}>
            <div className="actions">
              <strong style={{ flex: 1 }}>Mục {i + 1}</strong>
              <IconButton icon="up" tip="Đưa lên" aria-label={`Đưa mục ${i + 1} lên`} disabled={i === 0} onClick={() => set({ items: move(nav.items, i, i - 1) })} />
              <IconButton icon="down" tip="Đưa xuống" aria-label={`Đưa mục ${i + 1} xuống`} disabled={i === nav.items.length - 1} onClick={() => set({ items: move(nav.items, i, i + 1) })} />
              <IconButton icon="trash" tip="Xóa" aria-label={`Xóa mục ${i + 1}`} disabled={item.page === 'home' || nav.items.length <= 2} onClick={() => set({ items: nav.items.filter((_, n) => n !== i) })} />
            </div>
            <SelectMenu label="Mở trang" value={item.page} disabled={item.page === 'home'} options={[item.page, ...free].map((p) => ({ value: p, label: t(p) }))} onChange={(page) => put({ page: page as SystemPage })} />
            <label className="field">
              <span>Chữ hiển thị *</span>
              <input value={item.label} maxLength={20} onChange={(e) => put({ label: e.target.value })} />
            </label>
          </div>
        );
      })}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={nav.items.length >= 5 || !free.length}
        onClick={() => set({ items: [...nav.items, { page: free[0]!, label: PAGE_NAMES[free[0]!] }] })}
      >
        Thêm mục
      </button>
    </fieldset>
  );
}
