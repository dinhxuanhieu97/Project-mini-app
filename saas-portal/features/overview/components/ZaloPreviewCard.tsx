import { useTranslations } from 'use-intl';
import { useShop } from '../../../components/layout/Shell';
import { PhonePreview } from '../../builder/components/PhonePreview';

export function ZaloPreviewCard({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  const t = useTranslations('overview.zalo');
  return (
    <section className="card">
      <h2>{t('title')}</h2>
      <p className="muted">{t(canEdit ? 'editor' : 'staff')}</p>
      <p><strong>{t('trial')}</strong></p>
      <p className="muted">{t('pending')}</p>
      <PhonePreview key={shop.id} runtimeUrl={runtimeUrl} />
    </section>
  );
}
