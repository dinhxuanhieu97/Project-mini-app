import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEGAL_DRAFT_NOTICE, type LegalDoc } from '@saas/schema';
import { getLocale } from '../../lib/i18n/server';
import { translator } from '../../lib/i18n/messages';
import { ProductBrand } from './ProductBrand';

/** Trang công khai hiển thị một văn bản pháp lý (T6). Nội dung lấy từ `@saas/schema` legal.ts, chỉ có tiếng Việt (Q15). */
export async function LegalPage({ doc }: { doc: LegalDoc }) {
  const locale = await getLocale();
  const t = translator(locale, 'common');
  return (
    <div className="center">
      <article className="card legal">
        <ProductBrand />
        <h1>{doc.title}</h1>
        <p className="muted">
          {t('legal.version', { version: doc.version, updated: doc.updated })}
        </p>
        {locale !== 'vi' && <div className="alert">{t('legal.vietnameseOnly')}</div>}
        {doc.draft && (
          <div className="alert alert--warn" role="note">
            {LEGAL_DRAFT_NOTICE}
          </div>
        )}
        <p>{doc.intro}</p>
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            <LegalBody body={s.body} />
          </section>
        ))}
        <p className="legal__links">
          <Link href="/dieu-khoan">{t('legal.terms')}</Link> · <Link href="/chinh-sach-du-lieu">{t('legal.privacy')}</Link> · <Link href="/login">{t('legal.signIn')}</Link>
        </p>
      </article>
    </div>
  );
}

/** Đoạn bắt đầu bằng "- " gom thành danh sách gạch đầu dòng. */
function LegalBody({ body }: { body: string[] }) {
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={out.length}>{list.map((t) => <li key={t}>{t}</li>)}</ul>);
    list = [];
  };
  for (const p of body) {
    if (p.startsWith('- ')) list.push(p.slice(2));
    else {
      flush();
      out.push(<p key={out.length}>{p}</p>);
    }
  }
  flush();
  return <>{out}</>;
}
