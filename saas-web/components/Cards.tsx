import type { Block } from '../content/pages';

export function Cards({ items, columns }: { items: Block[]; columns: 3 | 4 }) {
  return (
    <div className={`cards cards--${columns}`}>
      {items.map((f) => (
        <article key={f.title} className="card">
          <h3 className="card__title">{f.title}</h3>
          <p>{f.body}</p>
        </article>
      ))}
    </div>
  );
}

export function Steps({ items }: { items: Block[] }) {
  return (
    <ol className="steps">
      {items.map((s) => (
        <li key={s.title}>
          <h3>{s.title}</h3>
          <p>{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
