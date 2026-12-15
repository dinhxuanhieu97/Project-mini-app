'use client';
import Link from 'next/link';
import { useState } from 'react';
import { GUIDE_GROUPS, guidePath, guides } from '../content/guides';
import { matches } from '../content/search';
import { Icon } from './Icon';
import { PageHead } from './PageHead';
import { SearchBox } from './SearchBox';

const textOf = (g: (typeof guides)[number]) => [g.title, g.lead, g.note ?? '', ...g.parts.flatMap((p) => [p.heading, p.text ?? '', ...(p.steps ?? []), ...(p.points ?? [])])];

export function GuideCenter() {
  const [q, setQ] = useState('');
  const found = guides.filter((g) => matches(q, ...textOf(g)));
  return (
    <>
      <PageHead current="Hướng dẫn" title="Bạn cần làm việc gì?" lead="Hướng dẫn từng bước, đúng tên nút trên trang quản trị.">
        <SearchBox label="Tìm hướng dẫn" placeholder="Ví dụ: đơn hàng, đặt lịch, đổi mẫu" value={q} onChange={setQ} />
        <p className="search__count" role="status">
          {q.trim() && (found.length ? `Có ${found.length} bài phù hợp` : 'Không có bài nào khớp. Thử gõ ngắn hơn, ví dụ “lịch”.')}
        </p>
      </PageHead>
      <section className="section">
        <div className="wrap">
          {GUIDE_GROUPS.map((group) => {
            const items = found.filter((g) => g.group === group);
            if (!items.length) return null;
            return (
              <section key={group} className="topic">
                <h2>{group}</h2>
                <div className="cards cards--3">
                  {items.map((g) => (
                    <Link key={g.slug} href={guidePath(g.slug)} className="card card--link">
                      <span className="badge">
                        <Icon name={g.icon} />
                      </span>
                      <h3 className="card__title">{g.title}</h3>
                      <p>{g.lead}</p>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </section>
    </>
  );
}
