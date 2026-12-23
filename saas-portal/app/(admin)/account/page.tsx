import { DeletedShops } from '../../../features/profile/components/DeletedShops';
import { SignInMethods } from '../../../features/auth/components/SignInMethods';
import { TwoFactorSettings } from '../../../features/auth/components/TwoFactorSettings';
import { translator } from '../../../lib/i18n/messages';
import { getLocale } from '../../../lib/i18n/server';

export default async function Page() {
  const t = translator(await getLocale(), 'shell');
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('nav.account')}</h1>
      </div>
      <div className="page-cols">
        <DeletedShops />
        <SignInMethods />
        <TwoFactorSettings />
      </div>
    </div>
  );
}
