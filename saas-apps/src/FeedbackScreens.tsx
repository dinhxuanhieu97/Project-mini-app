/** Phản ánh, kiến nghị (S337): gửi phản ánh, gửi xong, và "Phản ánh của tôi". */
import { DEFAULT_FEEDBACK_TOPICS, FEEDBACK_MAX_IMAGES, FEEDBACK_STATUS_LABELS, type FeedbackReceipt, type FeedbackSettings } from '@saas/schema';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import {
  COMPRESS_OVER, UNAVAILABLE, checkFeedback, checkImage, feedbackImageUrl, loadFeedback, loadFeedbackSettings, scaledSize, submitFeedback, uploadFeedbackImage,
  type FeedbackDraft, type FeedbackErrors, type FeedbackField,
} from './feedback';
import { ACCOUNT_COPY } from './shop-copy';

export const FEEDBACK_COPY = {
  title: 'Gửi phản ánh',
  mine: 'Phản ánh của tôi',
  intro: 'Gửi góp ý, phản ánh hoặc kiến nghị. Bạn xem câu trả lời ngay trong ứng dụng.',
  topic: 'Chủ đề',
  content: 'Nội dung',
  contentHint: 'Ví dụ: Tối thứ Hai tôi chờ 30 phút mà chưa có ai hướng dẫn.',
  images: `Ảnh (không bắt buộc, tối đa ${FEEDBACK_MAX_IMAGES} ảnh)`,
  addImage: 'Thêm ảnh',
  removeImage: 'Xóa ảnh',
  uploading: 'Đang tải ảnh…',
  contact: 'Người gửi',
  name: 'Họ và tên',
  phone: 'Số điện thoại',
  nameHint: 'Ví dụ: Nguyễn Văn A',
  phoneHint: 'Ví dụ: 0912345678',
  phoneNote: 'Số điện thoại chỉ đơn vị xem được, để liên hệ khi cần làm rõ.',
  consent: 'Tôi đồng ý để đơn vị dùng họ tên, số điện thoại, nội dung và ảnh này để xử lý phản ánh, theo',
  send: 'Gửi phản ánh',
  sending: 'Đang gửi…',
  sentTitle: 'Đã gửi phản ánh',
  sentBody: 'Đơn vị sẽ xem và trả lời trong ứng dụng. Bạn xem lại ở mục Phản ánh của tôi.',
  another: 'Gửi phản ánh khác',
  loading: 'Đang tải…',
  loadError: 'Không tải được. Kiểm tra mạng rồi thử lại.',
  retry: 'Thử lại',
  home: 'Về trang chủ',
  ask: 'Nhắn qua Zalo',
  blocked: {
    preview: 'Đang xem thử nên chưa gửi được. Xuất bản để nhận phản ánh.',
    demo: 'Đây là mẫu xem thử nên chưa gửi được. Dùng mẫu này để mở ứng dụng của bạn.',
  },
  empty: 'Bạn chưa gửi phản ánh nào trên máy này.',
  mineNote: 'Danh sách lưu trên máy này. Xóa dữ liệu Zalo hoặc đổi máy thì không xem lại được.',
  mineError: 'Có phản ánh chưa tải được. Bấm Tải lại để thử lần nữa.',
  refresh: 'Tải lại',
  reply: 'Đơn vị trả lời',
  reason: 'Lý do không xử lý',
  waiting: 'Đơn vị chưa trả lời.',
  sentAt: 'Gửi lúc',
  repliedAt: 'Trả lời lúc',
  fixFields: 'Kiểm tra lại các ô được báo đỏ.',
} as const;

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

/** Thu nhỏ ảnh lớn ở máy trước khi tải (JPEG, cạnh dài 1.600px). Không giải mã được thì gửi nguyên để máy chủ báo. */
async function shrink(file: File): Promise<Blob> {
  const keep = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= COMPRESS_OVER;
  if (keep || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const size = scaledSize(bitmap.width, bitmap.height) ?? { width: bitmap.width, height: bitmap.height };
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

interface FormProps {
  apiUrl: string;
  merchantId: string;
  /** Bản xem thử và bản xem mẫu không gửi gì; xem mẫu không có cửa hàng nên cũng không hỏi máy chủ (S444). */
  blocked?: 'preview' | 'demo';
  draft: FeedbackDraft;
  onDraft: (update: (d: FeedbackDraft) => FeedbackDraft) => void;
  mineCount: number;
  onMine: () => void;
  onHome: () => void;
  /** Có thì màn "chưa nhận góp ý" mời nhắn Zalo; chỉ truyền khi đã nối Zalo OA. */
  onAsk?: () => void;
  onPrivacy: () => void;
  onSent: (ref: string, receipt: FeedbackReceipt) => void;
}

const DEMO_SETTINGS: FeedbackSettings = { enabled: true, topics: [...DEFAULT_FEEDBACK_TOPICS] };

/** Chưa bật nhận phản ánh. Không gọi "cửa hàng" hay "đơn vị" vì app không biết đây là tiệm, trường hay cơ quan. */
export function FeedbackClosed({ onAsk, onHome, children }: { onAsk?: () => void; onHome: () => void; children?: ReactNode }) {
  return (
    <div className="rt-center" role="status">
      <p className="rt-error__body">{UNAVAILABLE}</p>
      {onAsk && (
        <button type="button" className="blk-button" onClick={onAsk}>
          {FEEDBACK_COPY.ask}
        </button>
      )}
      <button type="button" className={onAsk ? 'blk-button rt-button--ghost' : 'blk-button'} onClick={onHome}>
        {FEEDBACK_COPY.home}
      </button>
      {children}
    </div>
  );
}

export function FeedbackScreen({ apiUrl, merchantId, blocked, draft, onDraft, mineCount, onMine, onHome, onAsk, onPrivacy, onSent }: FormProps) {
  const [settings, setSettings] = useState<FeedbackSettings | 'closed' | 'error' | undefined>(blocked === 'demo' ? DEMO_SETTINGS : undefined);
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<FeedbackErrors>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (blocked === 'demo') return;
    let cancelled = false;
    setSettings(undefined);
    void loadFeedbackSettings(apiUrl, merchantId).then((r) => {
      if (cancelled) return;
      setSettings(r.ok ? (r.settings.enabled ? r.settings : 'closed') : r.reason);
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, blocked, attempt]);

  if (!settings) {
    return (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        {FEEDBACK_COPY.loading}
      </div>
    );
  }
  const mine = mineCount > 0 && (
    <button type="button" className="rt-link" onClick={onMine}>
      {FEEDBACK_COPY.mine} ({mineCount})
    </button>
  );
  if (settings === 'closed') return <FeedbackClosed onAsk={onAsk} onHome={onHome}>{mine}</FeedbackClosed>;
  if (settings === 'error') {
    return (
      <div className="rt-center" role="alert">
        <p className="rt-error__body">{FEEDBACK_COPY.loadError}</p>
        <button type="button" className="blk-button" onClick={() => setAttempt((n) => n + 1)}>
          {FEEDBACK_COPY.retry}
        </button>
        {mine}
      </div>
    );
  }
  const topics = settings.topics;

  const set = <K extends FeedbackField & keyof FeedbackDraft>(field: K, value: FeedbackDraft[K]) => {
    onDraft((d) => ({ ...d, [field]: value }));
    // Sửa ô nào thì bỏ lỗi của ô đó, các ô khác giữ nguyên.
    setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  };

  function pickImages() {
    // Bản xem thử không ghi gì vào cửa hàng thật, kể cả ảnh: báo ngay, không để chọn ảnh xong mới biết.
    if (blocked) setErrors((x) => ({ ...x, images: FEEDBACK_COPY.blocked[blocked] }));
    else fileInput.current?.click();
  }

  async function addImages(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    setErrors((x) => ({ ...x, images: undefined }));
    let count = draft.images.length;
    for (const file of files) {
      const blob = await shrink(file);
      const problem = checkImage(blob, count);
      if (problem) {
        setErrors((x) => ({ ...x, images: problem }));
        break;
      }
      count++;
      setUploading((n) => n + 1);
      const r = await uploadFeedbackImage(apiUrl, merchantId, blob);
      setUploading((n) => n - 1);
      if (!r.ok) {
        count--;
        setErrors((x) => ({ ...x, images: r.message }));
        if (r.closed) setSettings('closed');
        break;
      }
      const url = URL.createObjectURL(blob);
      onDraft((d) => (d.images.length >= FEEDBACK_MAX_IMAGES ? d : { ...d, images: [...d.images, { id: r.id, url }] }));
    }
  }

  const removeImage = (id: string) => {
    onDraft((d) => ({ ...d, images: d.images.filter((i) => i.id !== id) }));
    setErrors((x) => ({ ...x, images: undefined }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || uploading) return;
    if (blocked) {
      setFailure(FEEDBACK_COPY.blocked[blocked]);
      return;
    }
    const found = checkFeedback(draft, topics);
    setErrors(found);
    setFailure(undefined);
    if (Object.values(found).some(Boolean)) {
      setFailure(FEEDBACK_COPY.fixFields);
      return;
    }
    setBusy(true);
    const r = await submitFeedback(apiUrl, merchantId, draft);
    setBusy(false);
    if (r.ok) return onSent(draft.clientRef, r.receipt);
    setErrors(r.errors);
    setFailure(r.message);
    if (r.closed) setSettings('closed');
  }

  const errorOf = (f: FeedbackField) => errors[f] && <small className="rt-warn" id={`fb-${f}-error`}>{errors[f]}</small>;
  const invalid = (f: FeedbackField) => ({ 'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? `fb-${f}-error` : undefined });

  return (
    <form className="rt-form" onSubmit={submit} noValidate>
      <div className="rt-scroll">
        <section className="rt-section">
          <p className="blk-note">{FEEDBACK_COPY.intro}</p>
          {mineCount > 0 && (
            <button type="button" className="rt-link rt-link--inline rt-fb__mine" onClick={onMine}>
              {FEEDBACK_COPY.mine} ({mineCount})
            </button>
          )}
        </section>
        <section className="rt-section">
          <fieldset className="rt-fieldset" {...invalid('topic')}>
            <legend>{FEEDBACK_COPY.topic}</legend>
            {topics.map((t) => (
              <label key={t} className="rt-choice">
                <input type="radio" name="topic" value={t} required checked={draft.topic === t} onChange={() => set('topic', t)} />
                <span>{t}</span>
              </label>
            ))}
            {errorOf('topic')}
          </fieldset>
          <div className="rt-field">
            <label htmlFor="fb-content">{FEEDBACK_COPY.content}</label>
            <textarea
              id="fb-content"
              name="content"
              required
              rows={5}
              maxLength={2000}
              placeholder={FEEDBACK_COPY.contentHint}
              value={draft.content}
              {...invalid('content')}
              onChange={(e) => set('content', e.target.value)}
            />
            <small className="rt-fb__count" aria-hidden="true">
              {draft.content.length}/2000
            </small>
            {errorOf('content')}
          </div>
          <div className="rt-field">
            <span>{FEEDBACK_COPY.images}</span>
            {draft.images.length > 0 && (
              <ul className="rt-fb__thumbs">
                {draft.images.map((img, n) => (
                  <li key={img.id}>
                    <img src={img.url} alt={`Ảnh ${n + 1}`} />
                    <button type="button" aria-label={`${FEEDBACK_COPY.removeImage} ${n + 1}`} onClick={() => removeImage(img.id)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {uploading > 0 && <small role="status">{FEEDBACK_COPY.uploading}</small>}
            {draft.images.length + uploading < FEEDBACK_MAX_IMAGES && (
              <button type="button" className="blk-button rt-button--ghost rt-fb__add" disabled={uploading > 0 || busy} onClick={pickImages}>
                {FEEDBACK_COPY.addImage}
              </button>
            )}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => void addImages(e)} />
            {errorOf('images')}
          </div>
        </section>
        <section className="rt-section">
          <h2>{FEEDBACK_COPY.contact}</h2>
          <label className="rt-field">
            <span>{FEEDBACK_COPY.name}</span>
            <input name="name" required placeholder={FEEDBACK_COPY.nameHint} autoComplete="name" maxLength={80} value={draft.name} {...invalid('name')} onChange={(e) => set('name', e.target.value)} />
            {errorOf('name')}
          </label>
          <label className="rt-field">
            <span>{FEEDBACK_COPY.phone}</span>
            <input name="phone" required placeholder={FEEDBACK_COPY.phoneHint} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={draft.phone} {...invalid('phone')} onChange={(e) => set('phone', e.target.value)} />
            {errorOf('phone')}
          </label>
          <p className="blk-note">{FEEDBACK_COPY.phoneNote}</p>
          <div className="rt-fb__consent">
            <label className="rt-choice">
              <input type="checkbox" name="consent" required checked={draft.consent} {...invalid('consent')} onChange={(e) => set('consent', e.target.checked)} />
              <span>{FEEDBACK_COPY.consent}</span>
            </label>
            <button type="button" className="rt-link rt-link--inline rt-fb__privacy" onClick={onPrivacy}>
              {ACCOUNT_COPY.privacy}
            </button>
            {errorOf('consent')}
          </div>
        </section>
      </div>
      <div className="rt-buybar">
        {failure && (
          <p className="rt-warn" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="blk-button blk-button--block" disabled={busy || uploading > 0}>
          {busy ? FEEDBACK_COPY.sending : FEEDBACK_COPY.send}
        </button>
      </div>
    </form>
  );
}

function FeedbackCard({ item, imageUrl }: { item: FeedbackReceipt; imageUrl: (id: string) => string }) {
  return (
    <section className="rt-section rt-fb__card">
      <div className="rt-total rt-total--row">
        <strong>{item.code}</strong>
        <span className={`rt-status rt-status--fb-${item.status}`}>{FEEDBACK_STATUS_LABELS[item.status]}</span>
      </div>
      <p className="blk-note">
        {FEEDBACK_COPY.sentAt} {when(item.createdAt)} · {item.topic}
      </p>
      <p className="rt-fb__text">{item.content}</p>
      {item.imageIds.length > 0 && (
        <ul className="rt-fb__thumbs">
          {item.imageIds.map((id, n) => (
            <li key={id}>
              <img src={imageUrl(id)} alt={`Ảnh ${n + 1} của ${item.code}`} loading="lazy" />
            </li>
          ))}
        </ul>
      )}
      {item.reply ? (
        <div className="rt-fb__reply">
          <strong>{item.status === 'rejected' ? FEEDBACK_COPY.reason : FEEDBACK_COPY.reply}</strong>
          <p className="rt-fb__text">{item.reply}</p>
          {item.repliedAt && (
            <p className="blk-note">
              {FEEDBACK_COPY.repliedAt} {when(item.repliedAt)}
            </p>
          )}
        </div>
      ) : (
        <p className="blk-note">{FEEDBACK_COPY.waiting}</p>
      )}
    </section>
  );
}

export function FeedbackSent({ apiUrl, merchantId, feedbackRef, receipt, onMine, onAnother }: { apiUrl: string; merchantId: string; feedbackRef: string; receipt: FeedbackReceipt; onMine: () => void; onAnother: () => void }) {
  return (
    <>
      <div className="rt-scroll">
        <div className="rt-done" role="status">
          <div className="rt-done__tick" aria-hidden="true">
            ✓
          </div>
          <h2 className="rt-error__title">{FEEDBACK_COPY.sentTitle}</h2>
          <p className="rt-error__body">{FEEDBACK_COPY.sentBody}</p>
        </div>
        <FeedbackCard item={receipt} imageUrl={(id) => feedbackImageUrl(apiUrl, merchantId, feedbackRef, id)} />
      </div>
      <div className="rt-buybar rt-buybar--split">
        <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={onAnother}>
          {FEEDBACK_COPY.another}
        </button>
        <button type="button" className="blk-button blk-button--block" onClick={onMine}>
          {FEEDBACK_COPY.mine}
        </button>
      </div>
    </>
  );
}

export function MyFeedbackScreen({ apiUrl, merchantId, refs, onNew }: { apiUrl: string; merchantId: string; refs: string[]; onNew: () => void }) {
  const [state, setState] = useState<{ items: { ref: string; item: FeedbackReceipt }[]; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const key = refs.join(',');

  useEffect(() => {
    let cancelled = false;
    setState(undefined);
    const list = key ? key.split(',') : [];
    void Promise.all(list.map((ref) => loadFeedback(apiUrl, merchantId, ref))).then((results) => {
      if (cancelled) return;
      setState({
        items: results.flatMap((r, n) => (r.ok ? [{ ref: list[n]!, item: r.receipt }] : [])),
        failed: results.some((r) => !r.ok && r.reason === 'error'),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, key, attempt]);

  if (!state) {
    return (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        {FEEDBACK_COPY.loading}
      </div>
    );
  }
  if (!state.items.length) {
    return (
      <div className="rt-center">
        <p className="rt-error__body">{state.failed ? FEEDBACK_COPY.loadError : FEEDBACK_COPY.empty}</p>
        <button type="button" className="blk-button" onClick={state.failed ? () => setAttempt((n) => n + 1) : onNew}>
          {state.failed ? FEEDBACK_COPY.retry : FEEDBACK_COPY.title}
        </button>
      </div>
    );
  }
  return (
    <div className="rt-scroll">
      <div className="rt-section rt-fb__bar">
        <p className="blk-note">{state.failed ? FEEDBACK_COPY.mineError : FEEDBACK_COPY.mineNote}</p>
        <button type="button" className="blk-button rt-button--ghost" onClick={() => setAttempt((n) => n + 1)}>
          {FEEDBACK_COPY.refresh}
        </button>
      </div>
      {state.items.map(({ ref, item }) => (
        <FeedbackCard key={ref} item={item} imageUrl={(id) => feedbackImageUrl(apiUrl, merchantId, ref, id)} />
      ))}
      <p className="rt-section">
        <button type="button" className="blk-button blk-button--block" onClick={onNew}>
          {FEEDBACK_COPY.title}
        </button>
      </p>
    </div>
  );
}
