import { formatVnd, voucherOffer, voucherTerms, voucherUntil } from '@saas/blocks';
import type { VoucherOffer } from '@saas/schema';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { VOUCHER_COPY } from './shop-copy';

interface Props {
  offers: VoucherOffer[];
  /** Mã đang được tính vào đơn. */
  current?: string;
  /** Thử mã khách gõ với giỏ hiện tại; trả câu lỗi, hoặc undefined khi đã nhận mã. */
  onTry: (code: string) => Promise<string | undefined>;
  onPick: (code: string | undefined) => void;
  onClose: () => void;
}

const saving = (v: VoucherOffer) => (v.saving ? `Giảm ${formatVnd(v.saving)}` : voucherOffer(v));

/** Bảng chọn mã kéo từ dưới lên. Bấm một mã là dùng luôn; mã chưa dùng được vẫn hiện, kèm lý do. */
export function VoucherSheet({ offers, current, onTry, onPick, onClose }: Props) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const before = document.activeElement as HTMLElement | null;
    // Bảng đang trượt từ dưới mép lên: không để trình duyệt cuộn cả trang theo nó.
    box.current?.focus({ preventScroll: true });
    return () => {
      alive.current = false;
      before?.focus();
    };
  }, []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') return onClose();
    if (e.key !== 'Tab') return;
    // Giữ bàn phím trong bảng: phần phía sau đang bị che.
    const stops = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === box.current)) return;
    e.preventDefault();
    (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!code.trim()) return setError(VOUCHER_COPY.empty);
    setBusy(true);
    setError(undefined);
    const failed = await onTry(code);
    if (!alive.current) return;
    setBusy(false);
    setError(failed);
  }

  const usable = offers.filter((v) => v.usable);
  const later = offers.filter((v) => !v.usable);
  return (
    <div className="rt-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="rt-sheet__box" ref={box} role="dialog" aria-modal="true" aria-labelledby="voucher-title" tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="rt-sheet__head">
          <h2 id="voucher-title">{VOUCHER_COPY.title}</h2>
          <button type="button" aria-label={VOUCHER_COPY.close} onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="rt-sheet__body">
          <form className="rt-vc__form" onSubmit={submit} noValidate>
            <label className="rt-field">
              <span className="rt-vc__label">{VOUCHER_COPY.enter}</span>
              <input
                name="voucher"
                value={code}
                maxLength={40}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={VOUCHER_COPY.placeholder}
                aria-invalid={!!error}
                aria-describedby={error ? 'voucher-error' : undefined}
                onChange={(e) => (setCode(e.target.value), setError(undefined))}
              />
            </label>
            <button type="submit" className="blk-button" disabled={busy}>
              {busy ? VOUCHER_COPY.checking : VOUCHER_COPY.apply}
            </button>
          </form>
          {error && (
            <p id="voucher-error" className="rt-warn rt-vc__error" role="alert">
              {error}
            </p>
          )}
          {usable.length > 0 && (
            <section>
              <h3>{VOUCHER_COPY.usable}</h3>
              {usable.map((v) => (
                <button key={v.code} type="button" className="rt-vc" aria-pressed={v.code === current} onClick={() => onPick(v.code)}>
                  <span className="rt-vc__dot" aria-hidden="true" />
                  <span className="rt-vc__text">
                    <span className="rt-vc__row">
                      <b>{v.code}</b>
                      <b className="rt-vc__saving">{saving(v)}</b>
                    </span>
                    <small>{v.name || voucherTerms(v)}</small>
                    <small>{voucherUntil(v.endsAt)}</small>
                  </span>
                </button>
              ))}
            </section>
          )}
          {later.length > 0 && (
            <section>
              <h3>{VOUCHER_COPY.later}</h3>
              {later.map((v) => (
                <div key={v.code} className="rt-vc rt-vc--off">
                  <span className="rt-vc__text">
                    <span className="rt-vc__row">
                      <b>{v.code}</b>
                      <span>{voucherOffer(v)}</span>
                    </span>
                    <small className="rt-vc__reason">{v.reason}</small>
                    <small>{voucherUntil(v.endsAt)}</small>
                  </span>
                </div>
              ))}
            </section>
          )}
          {current && (
            <button type="button" className="rt-link rt-vc__none" onClick={() => onPick(undefined)}>
              {VOUCHER_COPY.none}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
