import type { Block } from '../content/pages';
import { Icon, type IconName } from './Icon';

export function Cards({ items, columns, icon }: { items: (Block & { icon?: IconName })[]; columns: 3 | 4; icon?: IconName }) {
  return (
    <div className={`cards cards--${columns}`}>
      {items.map((f) => (
        <article key={f.title} className="card">
          {(f.icon ?? icon) && (
            <span className="badge">
              <Icon name={(f.icon ?? icon)!} />
            </span>
          )}
          <h3 className="card__title">{f.title}</h3>
          <p>{f.body}</p>
        </article>
      ))}
    </div>
  );
}

export function Steps({ items }: { items: Block[] }) {
  return (
    <ol className={`steps steps--${items.length}`}>
      {items.map((s) => (
        <li key={s.title}>
          <h3>{s.title}</h3>
          <p>{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
