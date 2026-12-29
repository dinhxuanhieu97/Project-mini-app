'use client';

import { useEffect, useRef, useState } from 'react';
import { HoverActionCard, PhoneMockup } from '@saas/ui';
import type { Dictionary } from '../content/i18n';
import { fill } from '../content/i18n/fill';
import type { Locale } from '../content/i18n/locales';
import { portalFor } from '../content/site';
import { solidHeaders, templateBackdrop, templateIndustries, templates, templateShot, visibleTemplates, type Industry } from '../content/templates';
import { Icon } from './Icon';

const industries = templateIndustries();

/** Kho mẫu thu nhỏ trên trang chủ: lọc theo ngành; thẻ `HoverActionCard` cùng hiệu ứng Kho mẫu Portal (S326). */
export function HomeTemplates({ locale, text }: { locale: Locale; text: Dictionary['templates'] }) {
  const portal = portalFor(locale);
  const [industry, setIndustry] = useState<Industry | null>(null);
  const [all, setAll] = useState(false);
  // Ảnh mẫu chỉ gắn khi khu này cách màn 400px, không tranh băng thông với ảnh đầu trang.
  const grid = useRef<HTMLUListElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = grid.current;
    if (!el || !('IntersectionObserver' in window)) return setNear(true);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const { list, shown, hidden } = visibleTemplates(industry, all);

  const pick = (code: Industry | null) => {
    setIndustry(code);
    setAll(false);
  };

  return (
    <section className="section band home-templates" id="mau" aria-labelledby="mau-tieu-de">
      <div className="wrap">
        <div className="home-templates__head" data-fade>
          <div>
            <h2 id="mau-tieu-de">{text.title}</h2>
            <p className="lead">{fill(text.body, { n: templates.length, industries: industries.length })}</p>
          </div>
          <a className="home-templates__all" href={portal.templates}>
            {text.open} <Icon name="arrow" size={17} />
          </a>
        </div>

        <div className="home-filter" role="group" aria-label={text.filter}>
          <button type="button" aria-pressed={industry === null} onClick={() => pick(null)}>
            {text.all} <span>{templates.length}</span>
          </button>
          {industries.map((i) => (
            <button key={i.code} type="button" aria-pressed={industry === i.code} onClick={() => pick(i.code)}>
              {text.industries[i.code]} <span>{i.count}</span>
            </button>
          ))}
        </div>

        <p className="sr-only" role="status">
          {industry ? fill(text.filtered, { n: list.length, name: text.industries[industry] }) : fill(text.shown, { n: shown.length, total: templates.length })}
        </p>

        <ul className="home-tpl-grid" ref={grid}>
          {shown.map((t) => {
            const { name, summary } = text.cards[t.slug];
            const preview = fill(text.previewLabel, { name });
            return (
              <li key={t.slug} data-fade>
                <HoverActionCard
                  titleAs="h3"
                  title={name}
                  summary={summary}
                  badge={text.industries[t.industry]}
                  backdropUrl={near ? templateBackdrop(t.slug) : undefined}
                  tone={{ primary: t.color, background: '#ffffff' }}
                  cover={{ label: preview, href: portal.template(t.slug) }}
                  actions={
                    <>
                      <a className="btn" href={portal.useTemplate(t.slug)} aria-label={fill(text.useLabel, { name })}>
                        {text.use}
                      </a>
                      <a className="btn btn--ghost" href={portal.template(t.slug)} aria-label={preview}>
                        {text.preview}
                      </a>
                    </>
                  }
                >
                  <PhoneMockup maxWidth={242} status={solidHeaders.has(t.slug) ? { background: t.color, color: '#fff' } : undefined}>
                    {near ? (
                      <img className="g-phone" src={templateShot(t.slug)} alt={fill(text.alt, { name })} width={400} height={811} decoding="async" />
                    ) : (
                      <span className="g-phone" style={{ display: 'block', aspectRatio: '400 / 811', background: '#fff' }} aria-hidden />
                    )}
                  </PhoneMockup>
                </HoverActionCard>
              </li>
            );
          })}
        </ul>

        {hidden > 0 && (
          <div className="home-templates__more">
            <button type="button" className="btn btn--ghost" onClick={() => setAll(true)}>
              {fill(text.more, { n: hidden })}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
