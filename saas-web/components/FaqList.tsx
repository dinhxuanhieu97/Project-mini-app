'use client';

import type { MouseEvent } from 'react';

/** `<details>` chuẩn, đóng mở êm. Không có JS thì vẫn đóng mở được; tìm trong trang vẫn tự mở đúng câu. */
export function FaqList({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="faq">
      {items.map((f) => (
        <details key={f.q}>
          <summary onClick={toggle}>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

function toggle(event: MouseEvent<HTMLElement>) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  event.preventDefault();
  const summary = event.currentTarget;
  const box = summary.parentElement as HTMLDetailsElement;
  // Bấm lại khi đang chạy dở: đi tiếp từ chiều cao hiện tại, không giật về đầu.
  const from = box.offsetHeight;
  const opening = !box.open || box.dataset.closing !== undefined;
  for (const old of box.getAnimations()) old.cancel();
  if (opening) {
    delete box.dataset.closing;
    box.open = true;
  } else box.dataset.closing = '';
  const line = box.offsetHeight - box.clientHeight;
  const to = opening ? box.offsetHeight : summary.offsetHeight + line;
  box.style.overflow = 'hidden';
  const run = box.animate({ height: [`${from}px`, `${to}px`] }, { duration: 320, easing: 'cubic-bezier(.3, .7, .2, 1)' });
  run.onfinish = () => {
    box.style.overflow = '';
    if (opening) return;
    box.open = false;
    delete box.dataset.closing;
  };
}
