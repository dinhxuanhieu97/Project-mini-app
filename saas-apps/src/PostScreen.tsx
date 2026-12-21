import { PostDetail } from '@saas/blocks';
import { useEffect, useState } from 'react';
import { loadPost, type PostResult } from './post';
import { POST_COPY } from './shop-copy';

export function PostScreen({
  apiUrl,
  merchantId,
  postId,
  preview,
  onPreviewExpired,
  onNews,
  local,
}: {
  apiUrl: string;
  merchantId: string;
  postId: string;
  preview: string | null;
  onPreviewExpired: () => void;
  onNews: () => void;
  /** Xem mẫu: lấy bài từ mẫu thay vì gọi máy chủ. */
  local?: (id: string) => PostResult;
}) {
  const [result, setResult] = useState<PostResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    if (local) {
      setResult(local(postId));
      return;
    }
    void loadPost(apiUrl, merchantId, postId, fetch, preview).then((r) => {
      if (cancelled) return;
      if (!r.ok && r.reason === 'preview_expired') onPreviewExpired();
      else setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, postId, preview, onPreviewExpired, attempt, local]);

  if (!result) {
    return (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        {POST_COPY.loading}
      </div>
    );
  }
  if (!result.ok) {
    const gone = result.reason === 'gone';
    return (
      <div className="rt-center" role="alert">
        <h2 className="rt-error__title">{gone ? POST_COPY.gone : POST_COPY.failed}</h2>
        <p className="rt-error__body">{gone ? POST_COPY.goneHint : POST_COPY.failedHint}</p>
        <button type="button" className="blk-button" onClick={gone ? onNews : () => setAttempt((n) => n + 1)}>
          {gone ? POST_COPY.seeNews : POST_COPY.retry}
        </button>
      </div>
    );
  }
  return (
    <div className="rt-scroll">
      <PostDetail key={result.post.id} post={result.post} />
    </div>
  );
}
