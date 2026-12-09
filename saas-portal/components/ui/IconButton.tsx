import type { ButtonHTMLAttributes } from 'react';

const PATHS = {
  up: 'M12 19V5m0 0-6 6m6-6 6 6',
  down: 'M12 5v14m0 0 6-6m-6 6-6-6',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  eyeOff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.500 9.500 6.500a17 17 0 0 1-2.6 3.400M6.400 7.400C3.900 9.200 2.500 12 2.500 12S6 18.500 12 18.500c1.500 0 2.800-.4 4-1M9.900 9.900a3 3 0 0 0 4.200 4.200',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Zm-4 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-.9 12.100a1 1 0 0 1-1 .9H7.900a1 1 0 0 1-1-.9L6 7m4 4v5m4-5v5',
} as const;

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
