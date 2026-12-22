import { useEffect, useState } from 'react';

// Lần đo gần nhất. Khi vừa tải trang là false như máy chủ vẽ; chuyển trang sau đó thì vẽ đúng dạng ngay từ đầu.
let known = false;

/** Từ 768px: danh sách hiện dạng bảng; hẹp hơn thì dạng thẻ. */
export function useWide() {
  const [wide, setWide] = useState(known);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => {
      known = mq.matches;
      setWide(known);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return wide;
}
