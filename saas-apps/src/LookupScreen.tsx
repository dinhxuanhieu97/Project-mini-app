/** Tra cứu hồ sơ (S345): nhập mã biên nhận và 4 số cuối điện thoại, xem trạng thái và ngày hẹn trả. */
import { DOSSIER_STATUS_LABELS, type DossierLookupResult, type DossierStatus } from '@saas/schema';
import { useRef, useState, type FormEvent } from 'react';
import { checkLookup, lookupDossier, viDate, type LookupDraft, type LookupErrors, type LookupField, type SavedLookup } from './lookup';

export const LOOKUP_COPY = {
  title: 'Tra cứu hồ sơ',
  intro: 'Nhập mã biên nhận in trên giấy hẹn và 4 số cuối số điện thoại bạn khai khi nộp hồ sơ.',
  code: 'Mã biên nhận',
  codeHint: 'Ví dụ: H56.241221-0001',
  phone: '4 số cuối điện thoại',
  phoneHint: 'Ví dụ: 5678',
  submit: 'Tra cứu',
  busy: 'Đang tra…',
  another: 'Tra hồ sơ khác',
  again: 'Tra lại',
  retry: 'Thử lại',
  saved: 'Hồ sơ đã tra trên máy này',
  savedNote: 'Chỉ lưu mã, tên thủ tục và 4 số cuối trên máy này để bạn xem lại nhanh.',
  open: 'Xem lại',
  forget: 'Xóa khỏi máy này',
  receivedOn: 'Ngày nhận',
  dueOn: 'Ngày hẹn trả',
  noDue: 'Chưa có ngày hẹn',
  updatedAt: 'Cập nhật lúc',
  fixFields: 'Kiểm tra lại các ô được báo đỏ.',
  previewBlocked: 'Đang xem thử nên chưa tra được. Xuất bản để người dân tra hồ sơ.',
  demoBlocked: 'Đây là mẫu xem thử nên chưa tra được hồ sơ thật. Dùng mẫu này để mở ứng dụng của bạn.',
} as const;

const STATUS_HINT: Record<DossierStatus, string> = {
  received: 'Cơ quan đã nhận hồ sơ.',
  processing: 'Hồ sơ đang được giải quyết.',
  supplement: 'Hồ sơ cần bổ sung giấy tờ. Xem lời nhắn bên dưới.',
  ready: 'Đã có kết quả. Mang giấy biên nhận đến nhận.',
  returned: 'Đã trả kết quả.',
  rejected: 'Hồ sơ không được giải quyết. Xem lý do bên dưới.',
};

const NOTE_LABEL: Record<DossierStatus, string> = {
  received: 'Lời nhắn của cơ quan',
  processing: 'Lời nhắn của cơ quan',
  supplement: 'Cần bổ sung',
  ready: 'Lời nhắn của cơ quan',
  returned: 'Lời nhắn của cơ quan',
  rejected: 'Lý do',
};

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

export function DossierCard({ dossier }: { dossier: DossierLookupResult }) {
  return (
    <section className="rt-section rt-lk__card" aria-labelledby="lk-result-title">
      <div className="rt-total rt-total--row">
        <strong id="lk-result-title" className="rt-lk__code">{dossier.code}</strong>
        <span className={`rt-status rt-status--lk-${dossier.status}`}>{DOSSIER_STATUS_LABELS[dossier.status]}</span>
      </div>
      <p className="rt-lk__procedure">{dossier.procedureName}</p>
      <p className="blk-note">{STATUS_HINT[dossier.status]}</p>
      <dl className="rt-lk__dates">
        <div>
          <dt>{LOOKUP_COPY.receivedOn}</dt>
          <dd>{viDate(dossier.receivedOn)}</dd>
        </div>
        <div>
          <dt>{LOOKUP_COPY.dueOn}</dt>
          <dd>{dossier.dueOn ? viDate(dossier.dueOn) : LOOKUP_COPY.noDue}</dd>
        </div>
      </dl>
      {dossier.note && (
        <div className={`rt-fb__reply${dossier.status === 'supplement' || dossier.status === 'rejected' ? ' rt-lk__note--warn' : ''}`}>
          <strong>{NOTE_LABEL[dossier.status]}</strong>
          <p className="rt-fb__text">{dossier.note}</p>
        </div>
      )}
      <p className="blk-note">
        {LOOKUP_COPY.updatedAt} {when(dossier.updatedAt)}
      </p>
    </section>
  );
}

interface Props {
  apiUrl: string;
  merchantId: string;
  /** Bản nháp xem thử hoặc mẫu trong Kho mẫu: không gọi API, báo vì sao. */
  blocked?: 'preview' | 'demo';
  saved: SavedLookup[];
  onFound: (item: SavedLookup) => void;
  onForget: (code: string) => void;
}

const EMPTY: LookupDraft = { code: '', phoneLast4: '' };

export function LookupScreen({ apiUrl, merchantId, blocked, saved, onFound, onForget }: Props) {
  const [draft, setDraft] = useState<LookupDraft>(EMPTY);
  const [errors, setErrors] = useState<LookupErrors>({});
  const [failure, setFailure] = useState<{ message: string; retry: boolean }>();
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ dossier: DossierLookupResult; query: LookupDraft }>();
  const codeInput = useRef<HTMLInputElement>(null);

  const set = (field: LookupField, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFailure(undefined);
  };

  async function run(query: LookupDraft) {
    if (busy) return;
    if (blocked) {
      setFailure({ message: blocked === 'preview' ? LOOKUP_COPY.previewBlocked : LOOKUP_COPY.demoBlocked, retry: false });
      return;
    }
    const local = checkLookup(query);
    setErrors(local);
    if (Object.values(local).some(Boolean)) {
      setFailure({ message: LOOKUP_COPY.fixFields, retry: false });
      return;
    }
    setFailure(undefined);
    setBusy(true);
    const r = await lookupDossier(apiUrl, merchantId, query);
    setBusy(false);
    if (r.ok) {
      setFound({ dossier: r.dossier, query });
      onFound({ code: r.dossier.code, phoneLast4: query.phoneLast4.trim(), procedureName: r.dossier.procedureName });
      return;
    }
    setErrors(r.errors);
    setFailure({ message: r.message, retry: r.kind === 'offline' });
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(draft);
  };

  const another = () => {
    setFound(undefined);
    setDraft(EMPTY);
    setErrors({});
    setFailure(undefined);
    requestAnimationFrame(() => codeInput.current?.focus());
  };

  if (found) {
    return (
      <>
        <div className="rt-scroll">
          <DossierCard dossier={found.dossier} />
          {failure && (
            <p className="rt-warn rt-lk__inline" role="alert">
              {failure.message}
            </p>
          )}
        </div>
        <div className="rt-buybar rt-buybar--split">
          <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={another}>
            {LOOKUP_COPY.another}
          </button>
          <button type="button" className="blk-button blk-button--block" disabled={busy} onClick={() => void run(found.query)}>
            {busy ? LOOKUP_COPY.busy : LOOKUP_COPY.again}
          </button>
        </div>
      </>
    );
  }

  const errorOf = (f: LookupField) => errors[f] && <small className="rt-warn" id={`lk-${f}-error`}>{errors[f]}</small>;
  const invalid = (f: LookupField) => ({ 'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? `lk-${f}-error` : undefined });

  return (
    <form className="rt-form" onSubmit={submit} noValidate>
      <div className="rt-scroll">
        <section className="rt-section">
          <p className="blk-note">{LOOKUP_COPY.intro}</p>
          <div className="rt-field">
            <label htmlFor="lk-code">{LOOKUP_COPY.code}</label>
            <input
              ref={codeInput}
              id="lk-code"
              name="code"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={60}
              placeholder={LOOKUP_COPY.codeHint}
              value={draft.code}
              {...invalid('code')}
              onChange={(e) => set('code', e.target.value)}
            />
            {errorOf('code')}
          </div>
          <div className="rt-field">
            <label htmlFor="lk-phone">{LOOKUP_COPY.phone}</label>
            <input
              id="lk-phone"
              name="phoneLast4"
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder={LOOKUP_COPY.phoneHint}
              value={draft.phoneLast4}
              {...invalid('phoneLast4')}
              onChange={(e) => set('phoneLast4', e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
            {errorOf('phoneLast4')}
          </div>
        </section>
        {saved.length > 0 && (
          <section className="rt-section" aria-labelledby="lk-saved-title">
            <h2 id="lk-saved-title">{LOOKUP_COPY.saved}</h2>
            <p className="blk-note">{LOOKUP_COPY.savedNote}</p>
            <ul className="rt-lk__saved">
              {saved.map((s) => (
                <li key={s.code}>
                  <div className="rt-lk__saved-text">
                    <strong>{s.code}</strong>
                    <span>{s.procedureName}</span>
                  </div>
                  <div className="rt-lk__saved-actions">
                    <button type="button" className="blk-button rt-button--ghost" disabled={busy} onClick={() => void run({ code: s.code, phoneLast4: s.phoneLast4 })}>
                      {LOOKUP_COPY.open}
                    </button>
                    <button type="button" className="rt-link rt-link--inline rt-lk__forget" aria-label={`${LOOKUP_COPY.forget}: ${s.code}`} onClick={() => onForget(s.code)}>
                      {LOOKUP_COPY.forget}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="rt-buybar">
        {failure && (
          <p className="rt-warn" role="alert">
            {failure.message}
          </p>
        )}
        <button type="submit" className="blk-button blk-button--block" disabled={busy}>
          {busy ? LOOKUP_COPY.busy : failure?.retry ? LOOKUP_COPY.retry : LOOKUP_COPY.submit}
        </button>
      </div>
    </form>
  );
}
