import type { ReactNode } from 'react';
import { LEGAL_DRAFT_NOTICE, type LegalDoc } from '../content/legal';
import { PageHead } from './PageHead';

export function LegalText({ doc }: { doc: LegalDoc }) {
  return (
    <>
      <PageHead current={doc.title} title={doc.title} lead={`Phiên bản ${doc.version}, cập nhật ${doc.updated}`} />
      <section className="section">
        <div className="wrap docs">
          <nav className="docs__side" aria-label="Mục lục">
            <p className="docs__label">Mục lục</p>
            {doc.sections.map((s, i) => (
              <a key={s.heading} href={`#muc-${i + 1}`}>
                {s.heading}
              </a>
            ))}
          </nav>
          <article className="docs__main prose">
            {doc.draft && (
              <p className="callout" role="note">
                {LEGAL_DRAFT_NOTICE}
              </p>
            )}
            <p>{doc.intro}</p>
            {doc.sections.map((s, i) => (
              <section key={s.heading} id={`muc-${i + 1}`}>
                <h2>{s.heading}</h2>
                <Body body={s.body} />
              </section>
            ))}
          </article>
        </div>
      </section>
    </>
  );
}

/** Đoạn bắt đầu bằng "- " gom thành danh sách. */
function Body({ body }: { body: string[] }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < body.length; i++) {
    if (!body[i]!.startsWith('- ')) {
      out.push(<p key={i}>{body[i]}</p>);
      continue;
    }
    const list: string[] = [];
    const key = i;
    while (body[i]?.startsWith('- ')) list.push(body[i++]!.slice(2));
    i--;
    out.push(
      <ul key={key}>
        {list.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>,
    );
  }
  return <>{out}</>;
}
