'use client';
import { MAX_CUSTOMER_TAG_LENGTH } from '@saas/schema';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { Icon } from '../../../components/ui/IconButton';
import { ErrorBox } from '../../../components/ui/ui';
import { addTag, tagSuggestions } from '../lib/customers';

/** Nhãn của một khách: bấm × để bỏ, "Thêm nhãn" để gắn. Mỗi lần bấm lưu ngay. */
export function CustomerTags({ url, merchantId, initial }: { url: string; merchantId: string; initial: string[] }) {
  const t = useTranslations('customers');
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
    const r = addTag(tags, value, t);
    if ('error' in r) {
      setProblem(r.error);
      input.current?.focus();
      return;
    }
    if (await save(r.tags, t('tags.added', { tag: r.tags.at(-1)! }))) {
      setText('');
      input.current?.focus();
    }
  }

  async function remove(tag: string) {
    // Nút vừa bấm biến mất cùng nhãn, nên chuyển con trỏ về nút Thêm nhãn.
    if (await save(tags.filter((x) => x !== tag), t('tags.removed', { tag }))) (opener.current ?? input.current)?.focus();
  }

  const close = () => {
    setOpen(false);
    setText('');
    setProblem(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const suggestions = tagSuggestions(t).filter((s) => 'tags' in addTag(tags, s, t));

  return (
    <section className="customer-block" aria-labelledby="customer-tags-title">
      <h2 id="customer-tags-title">{t('tags.title')}</h2>
      <div className="customer-tags customer-tags--edit">
        {tags.map((tag) => (
          <span key={tag} className="customer-tag customer-tag--edit">
            {tag}
            <button type="button" aria-label={t('tags.remove', { tag })} disabled={busy} onClick={() => void remove(tag)}>
              <Icon icon="close" />
            </button>
          </span>
        ))}
        {!open && (
          <button ref={opener} type="button" className="btn btn--ghost customer-tags__open" onClick={() => { setOpen(true); requestAnimationFrame(() => input.current?.focus()); }}>
            <Icon icon="plus" /> {t('tags.add')}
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
          <label htmlFor="customer-tag">{t('tags.name')}</label>
          <div className="customer-tags__row">
            <input
              ref={input} id="customer-tag" value={text} maxLength={MAX_CUSTOMER_TAG_LENGTH} autoComplete="off" placeholder={t('tags.placeholder')}
              aria-invalid={!!problem} aria-describedby={problem ? 'customer-tag-error' : undefined}
              onChange={(e) => { setText(e.target.value); setProblem(undefined); }}
            />
            <button type="submit" className="btn" disabled={busy}>{t(busy ? 'tags.saving' : 'tags.attach')}</button>
          </div>
          {problem && <p className="field-error" id="customer-tag-error" role="alert">{problem}</p>}
          {suggestions.length > 0 && (
            <div className="customer-tags" role="group" aria-label={t('tags.suggestions')}>
              <span className="muted customer-tags__hint">{t('tags.quick')}</span>
              {suggestions.map((s) => (
                <button key={s} type="button" className="btn btn--ghost" disabled={busy} onClick={() => void add(s)}>{s}</button>
              ))}
            </div>
          )}
          <div><button type="button" className="btn btn--ghost" onClick={close}>{t('tags.done')}</button></div>
        </form>
      )}
      <span className="sr-only" role="status">{said}</span>
      <ErrorBox error={error} />
    </section>
  );
}
