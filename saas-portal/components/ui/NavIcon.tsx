/** Icon cho từng mục menu, khóa theo đường dẫn. Nét và kích thước giống IconButton. */
const PATHS: Record<string, string> = {
  '/': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  '/orders': 'M5 8h14l-1 12H6L5 8Zm4-3a3 3 0 0 1 6 0',
  '/bookings': 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  '/vouchers': 'M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3V7ZM9.5 14.5l5-5M10 10h.01M14 14h.01',
  '/payments': 'M3 7h18v10H3zM3 11h18M7 15h3',
  '/alerts': 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0',
  '/content/product': 'M4 7l8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4M12 11v10',
  '/content/category': 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z',
  '/content/banner': 'M3 5h18v14H3zM3 15l5-4 4 3 3-2 6 5',
  '/content/service': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4l3 2',
  '/content/promotion': 'M3 12V4h8l10 10-8 8L3 12Zm5-4h.01',
  '/content/post': 'M5 5h14v14H5zM8 9h8M8 13h8M8 17h5',
  '/content/branch': 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  '/builder': 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  '/kho-mau': 'M4 5h16v14H4zM4 9h16M9 9v10',
  '/addons': 'M12 5v14M5 12h14',
  '/profile': 'M4 9l1-5h14l1 5M5 9v11h14V9M4 9h16M10 20v-6h4v6',
  '/members': 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M17 14a6 6 0 0 1 4 6',
  '/usage': 'M4 15a8 8 0 1 1 16 0M12 15l4-4',
  '/wallet': 'M4 7h15v12H4zM16 12h4',
  '/account': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  '/customers': 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  '/loyalty': 'M3 6h18v12H3zM3 10h18M7 15h4',
  '/affiliate': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  '/feedback': 'M4 5h16v11H9l-5 4V5Zm4 4h8M8 12h5',
  '/warranty': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Zm-3.5 9 2.5 2.5L15.5 10',
  '/survey': 'M6 4h12v17H6zM9 4V2h6v2M9 10h6M9 14h6M9 18h3',
  '/queue': 'M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8Zm8 0v8',
  '/minichat': 'M4 5h16v11H10l-4 4v-4H4V5Zm4 4h8',
  '/minigame': 'M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5 2l-1-1H9l-1 1a3 3 0 0 1-5-2v-2a4 4 0 0 1 4-4Zm1 3v3M6.5 12.5h3M16 12h.01M18 14h.01',
  '/domain': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  '/platform/topups': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z',
  '/platform/invoices': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z',
};

export function NavIcon({ href, size = 20 }: { href: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[href] ?? PATHS['/']} />
    </svg>
  );
}
