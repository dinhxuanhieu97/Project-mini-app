import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ScanPanel } from '../../../components/ui/ScanPanel';
import { ShowcaseStage } from '../../../components/ui/ShowcaseStage';
import { isLocalUrl } from '../../../features/builder/lib/qr';
import { PhonePreview } from '../../../features/templates/components/TemplatePhone';
import { LoadError } from '../../../features/templates/components/Retry';
import { TemplateCard } from '../../../features/templates/components/TemplateCard';
import { relatedTemplates, templateDemoLink, templateFacts, templateScene, templateText } from '../../../features/templates/lib/templates';
import { translator } from '../../../lib/i18n/messages';
import { getLocale } from '../../../lib/i18n/server';
import { fetchTemplate, fetchTemplates } from '../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [template, all, locale] = await Promise.all([fetchTemplate(slug), fetchTemplates(), getLocale()]);
  const t = translator(locale, 'templates');
  if (template === 'missing') notFound();
  if (!template) return <LoadError message={t('loadOneFailed')} />;
  const facts = templateFacts(template, t);
  const text = templateText(template, locale, t);
  const others = relatedTemplates(all ?? [], template);
  const runtimeUrl = process.env.RUNTIME_URL ?? 'http://localhost:5173';
  const demo = templateDemoLink(runtimeUrl, template.slug);

  return (
    <>
      <Link className="btn btn--link g-back" href="/kho-mau">
        {t('detail.back')}
      </Link>
      <div className="g-show">
        <ShowcaseStage backdropUrl={templateScene(template)} tone={{ primary: template.config.theme.primaryColor, background: template.config.theme.backgroundColor }}>
          <PhonePreview template={template} width={320} fit="window" reserveHeight={264} scrollable framed />
        </ShowcaseStage>
        <div className="g-show__info">
          <p className="g-ind">{text.industry}</p>
          <h1>{text.name}</h1>
          <p className="g-price">{t('detail.free')}</p>
          <p className="g-lead">{text.summary}</p>
          <Link className="btn btn--big g-show__use" href={`/kho-mau/${template.slug}/tao`}>
            {t.rich('detail.use', { arrow: (arrow) => <span key="arrow" aria-hidden="true">{arrow}</span> })}
          </Link>
          <ScanPanel
            url={demo}
            label={t('detail.qr', { name: text.name })}
            openLabel={t('detail.open')}
            note={t('detail.note')}
            touchNote={t('detail.touchNote')}
          >
            {isLocalUrl(runtimeUrl) && <p className="muted">{t('detail.local')}</p>}
          </ScanPanel>
        </div>
      </div>
      <section className="g-facts-wrap" aria-labelledby="g-facts-title">
        <h2 id="g-facts-title">{t('detail.facts')}</h2>
        <dl className="g-facts">
          <div>
            <dt>{t('detail.blocks')}</dt>
            <dd>
              <ul className="g-tags">
                {facts.blocks.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </dd>
          </div>
          <div>
            <dt>{t('detail.navigation')}</dt>
            <dd>{facts.navigation}</dd>
          </div>
          <div>
            <dt>{t('detail.sample')}</dt>
            <dd>{facts.sample}</dd>
          </div>
        </dl>
      </section>
      {!!others.length && (
        <div>
          <h2>{t(others[0]!.industry === template.industry ? 'detail.same' : 'detail.others')}</h2>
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
