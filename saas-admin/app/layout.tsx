import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './globals.css';
import { PortalProvider } from '../components/layout/PortalProvider';
import { getLocale } from '../lib/i18n/server';
import { messagesOf, translator } from '../lib/i18n/messages';
import { I18nProvider } from '../lib/i18n/provider';
export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const title = translator(await getLocale())('common.title');
  return {
    title: { default: title, template: '%s · ' + title },
    robots: { index: false, follow: false },
  };
}
export default async function Layout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale} messages={messagesOf(locale)}>
          <PortalProvider value={(process.env.PORTAL_URL ?? 'http://localhost:3200').replace(/\/$/, '') + '/account'}>
            {children}
          </PortalProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
