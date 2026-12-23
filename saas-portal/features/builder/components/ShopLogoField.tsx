'use client';
/**
 * Logo cửa hàng (S101): một logo cho cả Mini App (Đầu trang, trang Giới thiệu, khối OA).
 * Lưu thẳng vào Thông tin cửa hàng nên khách thấy ngay, không theo bản nháp hay Xuất bản.
 */
import type { ManageProfile } from '@saas/schema';
import { createContext, useContext, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { profileWithLogo } from '../../../lib/media-pick';
import { ImagePicker } from '../../../components/ui/MediaLibrary';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';

/** Builder truyền vào để tải lại nội dung xem trước sau khi đổi logo. */
export const ReloadBlockData = createContext<() => void>(() => undefined);

const BASE = '/api/proxy/manage/profile';

export function ShopLogoField({ legacyUrl, onUseShopLogo }: { legacyUrl?: string; onUseShopLogo?: () => void }) {
  const { shop, isManager, canEdit } = useShop();
  const t = useTranslations('builder.logo');
  const reload = useContext(ReloadBlockData);
  const [profile, setProfile] = useState<ManageProfile>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<ManageProfile>(BASE, { merchantId: shop.id }).then(setProfile, setError);
  }, [shop.id]);

  async function change(logoId: string | undefined) {
    if (!profile) return;
    setError(undefined);
    setSaved(false);
    try {
      setProfile(await api<ManageProfile>(BASE, { method: 'PUT', merchantId: shop.id, json: profileWithLogo(profile, logoId) }));
      setSaved(true);
      reload();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="stack">
      {legacyUrl && (
        <div className="alert alert--warn">
          {t('legacy')}{' '}
          <button type="button" className="btn btn--link" onClick={onUseShopLogo}>
            {t('useShop')}
          </button>
        </div>
      )}
      {!isManager || !canEdit ? (
        <p className="muted">{t(isManager ? 'locked' : 'managerOnly')}</p>
      ) : profile ? (
        <ImagePicker
          label={t('label')}
          url={profile.logoUrl}
          hint={t('hint')}
          onPick={(m) => void change(m?.id)}
        />
      ) : (
        !error && <p className="muted">{t('loading')}</p>
      )}
      {saved && (
        <StatusNotice>
          {t('saved')}
        </StatusNotice>
      )}
      <ErrorBox error={error} />
    </div>
  );
}
