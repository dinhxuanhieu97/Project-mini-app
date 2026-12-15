import Link from 'next/link';
import type { ReactNode } from 'react';

/** Đầu trang con: đường dẫn, tiêu đề, câu dẫn; `children` là ô tìm hoặc nút. */
export function PageHead({ trail = [], current, title, lead, children }: { trail?: { href: string; label: string }[]; current: string; title: string; lead: string; children?: ReactNode }) {
  return (
    <section className="page-head">
      <div className="wrap">
        <nav aria-label="Đường dẫn" className="trail">
          <Link href="/">Trang chủ</Link>
          {trail.map((t) => (
            <Link key={t.href} href={t.href}>
              {t.label}
            </Link>
          ))}
          <span aria-current="page">{current}</span>
        </nav>
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
        {children}
      </div>
    </section>
  );
}
