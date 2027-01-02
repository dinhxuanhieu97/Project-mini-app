'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { contactLinksOf, fetchSalesInfo, type SalesInfo } from '../lib/sales-info';

export function useSalesInfo(needs: boolean, initial?: SalesInfo | null) {
  const [info, setInfo] = useState(initial);
  useEffect(() => {
    if (!needs || initial !== undefined) return;
    let active = true;
    void fetchSalesInfo().then((data) => {
      if (active) setInfo(data);
    });
    return () => {
      active = false;
    };
  }, [needs, initial]);
  return needs ? info : null;
}

export function SupportLinks({ salesInfo, fallback }: { salesInfo?: SalesInfo | null; fallback?: ReactNode }) {
  const lock = useTranslations('common.lock');
  const contact = contactLinksOf(salesInfo);
  if (!contact.zalo && !contact.hotline && !contact.email) return salesInfo === undefined ? null : fallback ?? null;
  return (
    <>
      {contact.zalo && (
        <a className="btn btn--ghost" href={contact.zalo} target="_blank" rel="noopener noreferrer">
          {lock('chatZalo')}
        </a>
      )}
      {contact.hotline && (
        <a className="btn" href={contact.hotline.href} aria-label={`${lock('callSupport')} ${contact.hotline.display}`}>
          {lock('callSupport')}
        </a>
      )}
      {contact.email && (
        <a className="feature-lock__email" href={contact.email.href}>
          {contact.email.display}
        </a>
      )}
    </>
  );
}
