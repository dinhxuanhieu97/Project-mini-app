'use client';
import { MAX_CUSTOMER_TAG_LENGTH } from '@saas/schema';
import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../../lib/client';
import { Icon } from '../../../components/ui/IconButton';
import { ErrorBox } from '../../../components/ui/ui';
import { TAG_SUGGESTIONS, addTag } from '../lib/customers';

/** Nhãn của một khách: bấm × để bỏ, "Thêm nhãn" để gắn. Mỗi lần bấm lưu ngay. */
export function CustomerTags({ url, merchantId, initial }: { url: string; merchantId: string; initial: string[] }) {
  const [tags, setTags] = useState(initial);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  async function save(next: string[], message: string) {
    setBusy(true);
    setError(undefined);
    setProblem(undefined);
    try {
      const r = await api<{ tags: string[] }>(url, { method: 'PUT', json: { tags: next }, merchantId });
      setTags(r.tags);
      setSaid(message);
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(value: string) {
    if (busy) return;
    const r = addTag(tags, value);
    if ('error' in r) {
      setProblem(r.error);
      input.current?.focus();
      return;
    }
    if (await save(r.tags, `Đã gắn nhãn ${r.tags.at(-1)}`)) {
      setText('');
      input.current?.focus();
    }
  }

  async function remove(tag: string) {
    // Nút vừa bấm biến mất cùng nhãn, nên chuyển con trỏ về nút Thêm nhãn.
    if (await save(tags.filter((t) => t !== tag), `Đã bỏ nhãn ${tag}`)) (opener.current ?? input.current)?.focus();
  }

  const close = () => {
    setOpen(false);
    setText('');
    setProblem(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const suggestions = TAG_SUGGESTIONS.filter((s) => 'tags' in addTag(tags, s));

  return (
    <section className="customer-block" aria-labelledby="customer-tags-title">
      <h2 id="customer-tags-title">Nhãn</h2>
      <div className="customer-tags customer-tags--edit">
        {tags.map((t) => (
          <span key={t} className="customer-tag customer-tag--edit">
            {t}
            <button type="button" aria-label={`Bỏ nhãn ${t}`} disabled={busy} onClick={() => void remove(t)}>
              <Icon icon="close" />
            </button>
          </span>
        ))}
        {!open && (
          <button ref={opener} type="button" className="btn btn--ghost customer-tags__open" onClick={() => { setOpen(true); requestAnimationFrame(() => input.current?.focus()); }}>
            <Icon icon="plus" /> Thêm nhãn
          </button>
        )}
      </div>
      {open && (
        <form
          className="customer-tags__form"
          noValidate
          onSubmit={(e: FormEvent) => { e.preventDefault(); void add(text); }}
          onKeyDown={(e) => e.key === 'Escape' && close()}
        >
          <label htmlFor="customer-tag">Tên nhãn</label>
          <div className="customer-tags__row">
            <input
              ref={input} id="customer-tag" value={text} maxLength={MAX_CUSTOMER_TAG_LENGTH} autoComplete="off" placeholder="Ví dụ: Thích trà ít đường"
              aria-invalid={!!problem} aria-describedby={problem ? 'customer-tag-error' : undefined}
              onChange={(e) => { setText(e.target.value); setProblem(undefined); }}
            />
            <button type="submit" className="btn" disabled={busy}>{busy ? 'Đang lưu…' : 'Gắn nhãn'}</button>
          </div>
          {problem && <p className="field-error" id="customer-tag-error" role="alert">{problem}</p>}
          {suggestions.length > 0 && (
            <div className="customer-tags" role="group" aria-label="Nhãn gợi ý">
              <span className="muted customer-tags__hint">Bấm để gắn nhanh:</span>
              {suggestions.map((s) => (
                <button key={s} type="button" className="btn btn--ghost" disabled={busy} onClick={() => void add(s)}>{s}</button>
              ))}
            </div>
          )}
          <div><button type="button" className="btn btn--ghost" onClick={close}>Xong</button></div>
        </form>
      )}
      <span className="sr-only" role="status">{said}</span>
      <ErrorBox error={error} />
    </section>
  );
}
