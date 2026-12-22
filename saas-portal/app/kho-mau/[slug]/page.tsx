import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ScanPanel } from '../../../components/ui/ScanPanel';
import { ShowcaseStage } from '../../../components/ui/ShowcaseStage';
import { isLocalUrl } from '../../../features/builder/lib/qr';
import { PhonePreview } from '../../../features/templates/components/TemplatePhone';
import { LoadError } from '../../../features/templates/components/Retry';
import { TemplateCard } from '../../../features/templates/components/TemplateCard';
import { relatedTemplates, templateDemoLink, templateFacts, templateScene } from '../../../features/templates/lib/templates';
import { fetchTemplate, fetchTemplates } from '../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [t, all] = await Promise.all([fetchTemplate(slug), fetchTemplates()]);
  if (t === 'missing') notFound();
  if (!t) return <LoadError message="Chưa tải được mẫu này. Kiểm tra mạng rồi thử lại." />;
  const facts = templateFacts(t);
  const others = relatedTemplates(all ?? [], t);
  const runtimeUrl = process.env.RUNTIME_URL ?? 'http://localhost:5173';
  const demo = templateDemoLink(runtimeUrl, t.slug);

  return (
    <>
      <Link className="btn btn--link g-back" href="/kho-mau">
        ← Kho mẫu
      </Link>
      <div className="g-show">
        <ShowcaseStage backdropUrl={templateScene(t)} tone={{ primary: t.config.theme.primaryColor, background: t.config.theme.backgroundColor }}>
          <PhonePreview template={t} width={320} fit="window" reserveHeight={264} scrollable framed />
        </ShowcaseStage>
        <div className="g-show__info">
          <p className="g-ind">{t.industry}</p>
          <h1>{t.name}</h1>
          <p className="g-price">Miễn phí</p>
          <p className="g-lead">{t.summary}</p>
          <Link className="btn btn--big g-show__use" href={`/kho-mau/${t.slug}/tao`}>
            Dùng mẫu này <span aria-hidden="true">›</span>
          </Link>
          <ScanPanel
            url={demo}
            label={`Mã QR xem mẫu ${t.name} trên điện thoại`}
            openLabel="Mở bản xem mẫu"
            note="Mở Zalo, bấm biểu tượng QR ở đầu màn hình rồi quét mã để xem mẫu. Đặt hàng và đặt lịch chưa dùng được ở bản xem mẫu."
            touchNote="Xem mẫu giống như khách sẽ thấy. Đặt hàng và đặt lịch chưa dùng được ở bản xem mẫu."
          >
            {isLocalUrl(runtimeUrl) && <p className="muted">Link này chỉ mở được trên máy đang chạy bản thử.</p>}
          </ScanPanel>
        </div>
      </div>
      <section className="g-facts-wrap" aria-labelledby="g-facts-title">
        <h2 id="g-facts-title">Mẫu có gì</h2>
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
      </section>
      {!!others.length && (
        <div>
          <h2>{others[0]!.industry === t.industry ? 'Mẫu cùng ngành' : 'Mẫu khác'}</h2>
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
