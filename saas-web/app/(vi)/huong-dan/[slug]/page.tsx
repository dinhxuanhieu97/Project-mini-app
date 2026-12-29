import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '../../../../components/Icon';
import { PageHead } from '../../../../components/PageHead';
import { Shot } from '../../../../components/Shot';
import { GUIDE_GROUPS, guidePath, guides } from '../../../../content/guides';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => guides.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const g = guides.find((x) => x.slug === slug);
  return g ? { title: g.title, description: g.lead } : {};
}

/** `**chữ**` thành chữ đậm: tên nút, tên mục. */
const rich = (s: string) => s.split('**').map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const at = guides.findIndex((x) => x.slug === slug);
  const g = guides[at];
  if (!g) notFound();
  const next = guides[at + 1];
  const list = GUIDE_GROUPS.map((group) => (
    <div key={group}>
      <p className="docs__label">{group}</p>
      {guides
        .filter((x) => x.group === group)
        .map((x) => (
          <Link key={x.slug} href={guidePath(x.slug)} aria-current={x.slug === slug ? 'page' : undefined}>
            {x.title}
          </Link>
        ))}
    </div>
  ));
  return (
    <>
      <PageHead trail={[{ href: '/huong-dan', label: 'Hướng dẫn' }]} current={g.title} title={g.title} lead={g.lead} />
      <section className="section">
        <div className="wrap docs">
          <nav className="docs__side docs__side--wide" aria-label="Các bài hướng dẫn">
            {list}
          </nav>
          <article className="docs__main prose">
            {g.shot && <Shot shot={g.shot} />}
            {g.parts.map((p) => (
              <section key={p.heading}>
                <h2>{p.heading}</h2>
                {p.text && <p>{rich(p.text)}</p>}
                {p.steps && (
                  <ol className="todo">
                    {p.steps.map((s) => (
                      <li key={s}>
                        <span>{rich(s)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {p.points && (
                  <ul>
                    {p.points.map((s) => (
                      <li key={s}>{rich(s)}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
            {g.note && (
              <p className="callout">
                <strong>Lưu ý:</strong> {rich(g.note)}
              </p>
            )}
            <div className="docs__next">
              <Link href="/huong-dan">Tất cả hướng dẫn</Link>
              {next && (
                <Link href={guidePath(next.slug)} className="docs__next-link">
                  <span>
                    <small>Bài tiếp theo</small>
                    {next.title}
                  </span>
                  <Icon name="arrow" size={20} />
                </Link>
              )}
            </div>
          </article>
        </div>
      </section>
    </>
  );
}
