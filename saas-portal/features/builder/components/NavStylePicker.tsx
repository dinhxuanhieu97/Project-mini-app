'use client';
import { BottomNav, themeVars } from '@saas/blocks';
import { navCenter, type AppConfig } from '@saas/schema';
import { Fragment } from 'react';
import { useTranslations } from 'use-intl';
import { NAV_SHAPES, addNavItem, navShapeOf, withNavShape } from '../lib/builder';

type Nav = AppConfig['navigation'];

/** Hình thật của thanh menu shop đang soạn, thu nhỏ; chỉ để nhìn. */
function Shot({ nav, theme }: { nav: Nav; theme: AppConfig['theme'] }) {
  return (
    <span className="nav-shot blk-root" style={themeVars(theme)} aria-hidden="true" ref={(el) => el?.setAttribute('inert', '')}>
      <span className="nav-shot__scale">
        <BottomNav navigation={nav} current="home" onSelect={() => undefined} />
      </span>
    </span>
  );
}

/** Chọn kiểu thanh menu bằng hình (S401). Kiểu có nút giữa cần số mục lẻ: thiếu thì nhắc và cho thêm ngay. */
export function NavStylePicker({ nav, theme, onChange }: { nav: Nav; theme: AppConfig['theme']; onChange: (nav: Nav) => void }) {
  const t = useTranslations('builder.nav');
  const current = navShapeOf(nav.style);
  const more = addNavItem(nav);
  const apply = (from: Nav, style: Nav['style']): Nav => {
    const { style: _old, ...rest } = from;
    return style ? { ...rest, style } : rest;
  };
  const centered = nav.style?.shape === 'raised' || nav.style?.shape === 'notch';
  const center = navCenter(nav);
  const note = !centered ? '' : center === null ? t('centerNeeds', { n: nav.items.length }) : t('centerIs', { label: nav.items[center]!.label });

  return (
    <div className="field" role="group" aria-label={t('shapes')}>
      <span>{t('shapes')}</span>
      <small className="muted">{t('shapesHint')}</small>
      <ul className="picker__list nav-shapes">
        {NAV_SHAPES.map(({ key, style }) => {
          const look = withNavShape(nav.style, style(theme.primaryColor));
          const own = apply(nav, look);
          // Shop đang có số mục chẵn: hình vẽ sẵn kết quả sau khi bấm "Thêm một mục".
          const needsOne = (key === 'raised' || key === 'notch') && navCenter(own) === null;
          return (
            <Fragment key={key}>
              <li className="picker__item">
                <Shot nav={needsOne && more ? apply(more, look) : own} theme={theme} />
                <span className="picker__name">{t(`shape.${key}.name`)}</span>
                <small className="muted" id={`nav-shape-${key}`}>{t(`shape.${key}.hint`)}</small>
                <button type="button" className="picker__choose" aria-label={t(`shape.${key}.name`)} aria-describedby={`nav-shape-${key}`} aria-pressed={current === key} onClick={() => onChange(own)} />
              </li>
              {current === key && note && (
                <li className="nav-shapes__note">
                  <p>{note}</p>
                  {center === null && more && (
                    <button type="button" className="btn btn--ghost" onClick={() => onChange(more)}>
                      {t('centerAdd')}
                    </button>
                  )}
                </li>
              )}
            </Fragment>
          );
        })}
      </ul>
      <p role="status" className="sr-only">{note}</p>
    </div>
  );
}
