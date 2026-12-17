import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PhonePreview } from '../../../features/templates/components/TemplatePhone';
import { LoadError } from '../../../features/templates/components/Retry';
import { TemplateCard } from '../../../features/templates/components/TemplateCard';
import { templateFacts } from '../../../features/templates/lib/templates';
import { fetchTemplate, fetchTemplates } from '../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [t, all] = await Promise.all([fetchTemplate(slug), fetchTemplates()]);
  if (t === 'missing') notFound();
  if (!t) return <LoadError message="Chưa tải được mẫu này. Kiểm tra mạng rồi thử lại." />;
  const facts = templateFacts(t);
  const others = (all ?? []).filter((x) => x.slug !== t.slug).slice(0, 3);

  return (
    <>
      <Link className="btn btn--link g-back" href="/kho-mau">
        ← Kho mẫu
      </Link>
      <div className="g-detail">
        <div>
          <div className="g-big">
            <PhonePreview template={t} width={343} fit="window" scrollable />
          </div>
        </div>
        <div className="g-info">
          <div>
            <span className="g-ind">{t.industry}</span>
            <h1>{t.name}</h1>
            <p className="g-lead">{t.summary}</p>
          </div>
          <Link className="btn btn--big" href={`/kho-mau/${t.slug}/tao`}>
            Dùng mẫu này
          </Link>
          <dl className="g-facts">
            <div>
              <dt>Có sẵn trên trang chủ</dt>
              <dd>
                <ul className="g-tags">
                  {facts.blocks.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>Thanh điều hướng</dt>
              <dd>{facts.navigation}</dd>
            </div>
            <div>
              <dt>Dữ liệu mẫu</dt>
              <dd>{facts.sample}</dd>
            </div>
          </dl>
        </div>
      </div>
      {!!others.length && (
        <div>
          <h2>Mẫu khác</h2>
          <div className="g-more">
            {others.map((x) => (
              <TemplateCard key={x.slug} template={x} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
