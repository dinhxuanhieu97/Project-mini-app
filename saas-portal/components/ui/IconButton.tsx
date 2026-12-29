import type { ButtonHTMLAttributes } from 'react';

const PATHS = {
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  up: 'M12 19V5m0 0-6 6m6-6 6 6',
  down: 'M12 5v14m0 0 6-6m-6 6-6-6',
  chevron: 'm6 9 6 6 6-6',
  sort: 'm8 9 4-4 4 4M8 15l4 4 4-4',
  reload: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5',
  download: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.500 9.500 6.500a17 17 0 0 1-2.6 3.400M6.400 7.400C3.900 9.200 2.500 12 2.500 12S6 18.500 12 18.500c1.500 0 2.800-.4 4-1M9.900 9.900a3 3 0 0 0 4.200 4.200',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Zm-4 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-.9 12.100a1 1 0 0 1-1 .9H7.900a1 1 0 0 1-1-.9L6 7m4 4v5m4-5v5',
  plus: 'M12 5v14M5 12h14',
  check: 'M20 6 9 17l-5-5',
  back: 'M19 12H5m0 0 7 7m-7-7 7-7',
  more: 'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-1.500-6h3l.500 2.500 2 .900 2.300-1.300 2 2-1.300 2.300.900 2 2.500.500v3l-2.500.500-.900 2 1.300 2.300-2 2-2.300-1.300-2 .900-.500 2.500h-3l-.500-2.500-2-.900-2.300 1.300-2-2 1.300-2.300-.900-2L1.600 13.500v-3l2.500-.500.900-2L3.700 5.700l2-2L8 5l2-.900Z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8h.01',
} as const;

export function Icon({ icon }: { icon: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[icon]} />
    </svg>
  );
}

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'className' | 'children'> & {
  icon: keyof typeof PATHS;
  /** Tên ngắn hiện khi rê chuột hoặc khi chọn bằng bàn phím. */
  tip: string;
  /** Tên đầy đủ cho trình đọc màn hình (phân biệt các nút cùng loại). */
  'aria-label': string;
};

export function IconButton({ icon, tip, ...rest }: Props) {
  return (
    <button {...rest} type="button" className="icon-btn" data-tip={tip}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={PATHS[icon]} />
      </svg>
    </button>
  );
}
