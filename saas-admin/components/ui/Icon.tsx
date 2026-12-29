import { useTranslations } from 'use-intl';
const paths = {
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  people: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  store: 'M4 12v9h16v-9M3 9l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM9 21v-6h6v6',
  bank: 'M2 9l10-6 10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
  wallet: 'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5',
  invoice: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21V3Zm4 5h6m-6 4h5',
  team: 'M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2m9-13a3 3 0 1 0-6 0 3 3 0 0 0 6 0Zm4-3a3 3 0 0 1 0 6m1 4q4 1 4 6',
  history: 'M3 4v5h5M3 9a9 9 0 1 1 0 6m9-8v5l3 2',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M6 6l12 12M18 6 6 18',
  logout: 'M10 4H4v16h6m5-13 5 5-5 5m5-5H9',
  shield: 'M12 2 3 6v5q1 8 9 11 8-3 9-11V6L12 2Zm-4 10 3 3 5-6',
  plus: 'M12 4v16M4 12h16',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  eye: 'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hide: 'm3 3 18 18M7 7l-5 5q6 8 14 6m-6-13q7-1 12 7l-3 4',
  reload: 'M20 4v6h-6m6 0a8 8 0 1 0 0 5',
  calendar: 'M8 3v4m8-4v4M4 10h16M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
  back: 'M15 6l-6 6 6 6',
  up: 'M6 15l6-6 6 6',
  check: 'm4 12 5 5 11-11',
  user: 'M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  pc: 'M4 4h16v12H4zM8 20h8M12 16v4',
  phone: 'M7 2h10v20H7zM11 18h2',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      className="size-5 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
/** Dấu của sản phẩm, cùng hình với `app/icon.svg` và Portal. */
export function Brand({ compact = false }: { compact?: boolean }) {
  const t = useTranslations();
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-primary text-surface">
        <svg aria-hidden="true" className="size-6" viewBox="0 0 24 24" fill="currentColor">
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="8" rx="4" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </svg>
      </span>
      {!compact && (
        <div>
          <strong className="text-base">Mini App</strong>
          <div className="text-xs font-semibold text-primary">{t('common.title')}</div>
        </div>
      )}
    </div>
  );
}
