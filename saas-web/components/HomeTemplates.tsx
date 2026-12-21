'use client';

import { useEffect, useRef, useState } from 'react';
import { HoverActionCard } from '@saas/ui';
import { portal } from '../content/site';
import { templateBackdrop, templateIndustries, templates, templateShot } from '../content/templates';
import { Icon } from './Icon';

/** Số mẫu hiện trước khi bấm "Xem thêm" (khi đang xem Tất cả). */
const FIRST = 8;
const industries = templateIndustries();

/** Kho mẫu thu nhỏ trên trang chủ: lọc theo ngành; thẻ `HoverActionCard` cùng hiệu ứng Kho mẫu Portal (S326). */
export function HomeTemplates() {
  const [industry, setIndustry] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // Ảnh mẫu chỉ gắn khi khu này cách màn 400px, không tranh băng thông với ảnh đầu trang.
  const section = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = section.current;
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
  const list = industry ? templates.filter((t) => t.industry === industry) : templates;
  const shown = industry || all ? list : list.slice(0, FIRST);

  const pick = (name: string | null) => {
    setIndustry(name);
    setAll(false);
  };

  return (
    <section className="section home-templates" id="mau" aria-labelledby="mau-tieu-de" ref={section}>
      <div className="wrap">
        <div className="home-templates__head">
          <div>
            <h2 id="mau-tieu-de">Mẫu theo ngành</h2>
            <p className="lead">{templates.length} mẫu dựng sẵn. Chọn một mẫu rồi thay tên, ảnh và giá của cửa hàng bạn.</p>
          </div>
          <a className="home-templates__all" href={portal.templates}>
            Mở Kho mẫu <Icon name="arrow" size={17} />
          </a>
        </div>

        <div className="home-filter" role="group" aria-label="Lọc mẫu theo ngành">
          <button type="button" aria-pressed={industry === null} onClick={() => pick(null)}>
            Tất cả <span>{templates.length}</span>
          </button>
          {industries.map((i) => (
            <button key={i.name} type="button" aria-pressed={industry === i.name} onClick={() => pick(i.name)}>
              {i.name} <span>{i.count}</span>
            </button>
          ))}
        </div>

        <p className="sr-only" role="status">
          {industry ? `${list.length} mẫu ngành ${industry}` : `${shown.length} trên ${templates.length} mẫu`}
        </p>

        <ul className="home-tpl-grid">
          {shown.map((t) => (
            <li key={t.slug}>
              <HoverActionCard
                titleAs="h3"
                title={t.name}
                summary={t.summary}
                badge={t.industry}
                backdropUrl={near ? templateBackdrop(t.slug) : undefined}
                tone={{ primary: t.color, background: '#ffffff' }}
                cover={{ label: `Xem trước ${t.name}`, href: portal.template(t.slug) }}
                actions={
                  <>
                    <a className="btn" href={portal.useTemplate(t.slug)} aria-label={`Dùng mẫu ${t.name}`}>
                      Dùng mẫu
                    </a>
                    <a className="btn btn--ghost" href={portal.template(t.slug)} aria-label={`Xem trước ${t.name}`}>
                      Xem trước
                    </a>
                  </>
                }
              >
                <div className="g-device">
                  {near ? (
                    <img className="g-phone" src={templateShot(t.slug)} alt={`Trang chủ Mini App mẫu ${t.name}`} width={400} height={811} decoding="async" />
                  ) : (
                    <span className="g-phone" style={{ display: 'block', aspectRatio: '400 / 811', background: '#fff' }} aria-hidden />
                  )}
                </div>
              </HoverActionCard>
            </li>
          ))}
        </ul>

        {!industry && !all && list.length > FIRST && (
          <div className="home-templates__more">
            <button type="button" className="btn btn--ghost" onClick={() => setAll(true)}>
              Xem thêm {list.length - FIRST} mẫu
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
