export const registerUrl = '/login?che-do=dang-ky';

export function publicLinks(site: string | null) {
  const pricing = site && `${site}/bang-gia`;
  const faq = site && `${site}/faq`;
  const product = [
    { label: 'features', href: '/#tinh-nang' },
    { label: 'templates', href: '/kho-mau' },
    ...(pricing ? [{ label: 'pricing' as const, href: pricing }] : []),
  ] as const;
  const guide = site ? [{ label: 'guides' as const, href: `${site}/huong-dan` }] : [];
  const support = [...guide, ...(faq ? [{ label: 'faq' as const, href: faq }] : [])];
  const legal = [
    { label: 'terms', href: '/dieu-khoan' },
    { label: 'privacy', href: '/chinh-sach-du-lieu' },
  ] as const;
  return { header: [...product, ...guide], footer: { product, support, legal }, pricing, faq };
}

export type PublicLinks = ReturnType<typeof publicLinks>;
