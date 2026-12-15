'use client';
import { useState } from 'react';
import { FAQ_GROUPS, faq } from '../content/faq';
import { matches } from '../content/search';
import { FaqList } from './FaqList';
import { PageHead } from './PageHead';
import { SearchBox } from './SearchBox';

export function FaqCenter() {
  const [q, setQ] = useState('');
  const found = faq.filter((f) => matches(q, f.q, f.a));
  const groups = FAQ_GROUPS.map((name, i) => ({ name, id: `nhom-${i + 1}`, items: found.filter((f) => f.group === name) })).filter((g) => g.items.length);
  return (
    <>
      <PageHead current="Câu hỏi thường gặp" title="Câu hỏi thường gặp" lead="Những điều chủ cửa hàng hay hỏi trước và sau khi bắt đầu.">
        <SearchBox label="Tìm câu hỏi" placeholder="Ví dụ: chi phí, chuyển khoản, nhân viên" value={q} onChange={setQ} />
        <p className="search__count" role="status">
          {q.trim() && (found.length ? `Có ${found.length} câu phù hợp` : 'Không có câu nào khớp. Thử gõ ngắn hơn, ví dụ “tiền”.')}
        </p>
      </PageHead>
      <section className="section">
        <div className="wrap docs">
          <nav className="docs__side" aria-label="Nhóm câu hỏi">
            <p className="docs__label">Chủ đề</p>
            {groups.map((g) => (
              <a key={g.id} href={`#${g.id}`}>
                {g.name}
              </a>
            ))}
          </nav>
          <div className="docs__main">
            {groups.map((g) => (
              <section key={g.id} id={g.id} className="topic">
                <h2>{g.name}</h2>
                <FaqList items={g.items} />
              </section>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
