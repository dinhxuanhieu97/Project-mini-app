'use client';
import type { BlockType } from '@saas/schema';
import { useMemo, useState } from 'react';
import { pickerSections, type Sketch } from '../lib/block-picker';

function Thumb({ sketch }: { sketch: Sketch }) {
  return (
    <svg className="picker__thumb" viewBox="0 0 60 40" aria-hidden="true">
      <rect x="0.5" y="0.5" width="59" height="39" rx="4" fill="none" stroke="currentColor" opacity="0.25" />
      {sketch.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="1.5" fill="currentColor" opacity="0.35" />
      ))}
    </svg>
  );
}

/** Hộp "Thêm khối": tìm kiếm, nhóm, mô tả và hình phác. Mở ngay trên trang, Esc để đóng. */
export function BlockPicker({ full, onPick }: { full: boolean; onPick: (type: BlockType) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const sections = useMemo(() => pickerSections(query), [query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  if (!open) {
    return (
      <div className="card actions">
        <button type="button" className="btn" disabled={full} aria-expanded={false} onClick={() => setOpen(true)}>
          + Thêm khối
        </button>
        {full && <span className="muted">Đã đủ số khối tối đa.</span>}
      </div>
    );
  }
  return (
    <div className="card picker" role="group" aria-label="Chọn khối muốn thêm" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="actions">
        <input type="search" aria-label="Tìm loại khối" placeholder="Tìm khối: sản phẩm, ưu đãi, zalo…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus style={{ flex: 1, width: 'auto' }} />
        <button type="button" className="btn btn--ghost" aria-expanded onClick={close}>
          Đóng
        </button>
      </div>
      {sections.length === 0 && <p className="muted">Không có khối nào khớp “{query}”.</p>}
      {sections.map((s) => (
        <section key={s.group} aria-label={s.group}>
          <h3 className="picker__group">{s.group}</h3>
          <ul className="picker__list">
            {s.items.map((i) => (
              <li key={i.type}>
                <button
                  type="button"
                  className="picker__item"
                  onClick={() => {
                    onPick(i.type);
                    close();
                  }}
                >
                  <Thumb sketch={i.sketch} />
                  <span>
                    <strong>{i.label}</strong>
                    <small>{i.description}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
