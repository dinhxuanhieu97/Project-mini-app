'use client';
import { CONTENT_KINDS } from '@saas/schema';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { useInShell, useShop } from '../../../components/layout/Shell';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { InputIcon } from '../../../components/ui/InputIcon';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { ErrorBox } from '../../../components/ui/ui';
import { api, ApiFail } from '../../../lib/client';
import { FLASH_KEY } from '../../../lib/session-keys';
import { openNewShop } from '../lib/new-shop';
import { shopLimitMessage, type ShopQuota } from '../lib/shop-limit';

type Goal = 'switch' | 'create';

interface Draft {
  revision: number;
  templateId: string | null;
  restorable: boolean;
  staged: { add: number; remove: number };
}

interface Props {
  slug: string;
  /** Tên mẫu theo ngôn ngữ của Portal. */
  name: string;
}

/**
 * Dùng mẫu, ở trang xem trước mẫu. Chưa có cửa hàng thì sang trang tạo;
 * đã có thì chọn đổi mẫu cho cửa hàng đang mở (S169) hoặc tạo cửa hàng mới.
 */
export function UseTemplate(props: Props) {
  const t = useTranslations('templates.detail');
  if (useInShell()) return <Choose {...props} />;
  return (
    <Link className="btn btn--big g-show__use" href={`/kho-mau/${props.slug}/tao`}>
      {t.rich('use', { arrow: (arrow) => <span key="arrow" aria-hidden="true">{arrow}</span> })}
    </Link>
  );
}

function Choose({ slug, name }: Props) {
  const { shop, isManager } = useShop();
  const templates = useTranslations('templates');
  const t = useTranslations('templates.use');
  const router = useRouter();
  const m = shop.id;
  const base = `/api/proxy/manage/apps/${shop.appId}/draft`;
  const [selected, setGoal] = useState<Goal>(isManager ? 'switch' : 'create');
  const suspended = !!shop.suspended;
  const goal = suspended ? 'create' : selected;
  const [clearOld, setClearOld] = useState(false);
  const [demo, setDemo] = useState(false);
  const [newDemo, setNewDemo] = useState(true);
  const [quota, setQuota] = useState<ShopQuota>();
  const [current, setCurrent] = useState<string | null>();
  const [asking, setAsking] = useState<{ draft: Draft; old: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // Máy chủ đã nhận mà phản hồi hỏng: khóa nút tạo đến khi tải lại, kẻo tạo thêm một cửa hàng nữa (S481).
  const [maybeMade, setMaybeMade] = useState(false);
  const limitMessage = shopLimitMessage(quota, templates);

  useEffect(() => {
    // Hai thông tin này chỉ để báo trước; đọc lỗi thì máy chủ vẫn kiểm lúc bấm.
    api<{ shops?: ShopQuota }>('/api/proxy/auth/me').then((me) => setQuota(me.shops), () => undefined);
    if (!suspended) api<Draft>(base, { merchantId: m }).then((d) => setCurrent(d.templateId), () => undefined);
  }, [base, m, suspended]);

  /** Giữ `busy` khi thành công: trang đang chuyển đi. */
  async function run(action: () => Promise<boolean | void>) {
    setBusy(true);
    setError(undefined);
    try {
      if (await action()) setBusy(false);
    } catch (e) {
      setAsking(undefined);
      setError(e);
      setBusy(false);
      if (goal === 'create' && e instanceof ApiFail && e.code === 'BAD_RESPONSE') setMaybeMade(true);
    }
  }

  async function change(draft: Draft) {
    await api(`${base}/template`, { method: 'POST', merchantId: m, json: { revision: draft.revision, templateSlug: slug, clearOld, importSample: demo } });
    sessionStorage.setItem(FLASH_KEY, t('switched', { name }));
    router.push('/builder');
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const shopName = String(new FormData(e.currentTarget).get('shopName') ?? '');
    void run(async () => {
      if (goal === 'create') return openNewShop({ shopName, templateSlug: slug, importSample: newDemo }, templates('create.done'));
      const draft = await api<Draft>(base, { merchantId: m });
      // Chỉ hỏi lại khi có thứ sẽ mất: dữ liệu cũ, hoặc phần đã sửa sau lần đổi trước (giao diện, dữ liệu demo).
      if (!clearOld && !draft.staged.add && !draft.restorable) return change(draft);
      const lists = clearOld ? await Promise.all(CONTENT_KINDS.map((k) => api<{ staged: string | null }[]>(`/api/proxy/manage/content/${k}`, { merchantId: m }))) : [];
      setAsking({ draft, old: lists.flat().filter((i) => i.staged !== 'add').length });
      return true;
    });
  }

  const option = (value: Goal, title: string, help: ReactNode, locked: boolean, fields: ReactNode) => (
    <div className="g-use__option">
      <label className="g-use__pick">
        <input type="radio" name="goal" value={value} checked={goal === value} disabled={locked} onChange={() => setGoal(value)} />
        <span>
          <strong>{title}</strong>
          <small className="muted">{help}</small>
        </span>
      </label>
      {goal === value && !locked && <div className="g-use__fields">{fields}</div>}
    </div>
  );
  const tick = (on: boolean, set: (on: boolean) => void, title: string, help: string) => (
    <label className="g-use__pick">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>
        <strong>{title}</strong>
        <small className="muted">{help}</small>
      </span>
    </label>
  );
  const blocked = goal === 'switch' ? !isManager : !!limitMessage;

  return (
    <form className="g-use" onSubmit={submit} method="post">
      <fieldset disabled={busy}>
        <legend>{t('title')}</legend>
        {!suspended && option(
          'switch',
          t('switch', { shop: shop.name }),
          !isManager ? t('managerOnly') : t(current === slug ? 'switchCurrent' : 'switchHelp'),
          !isManager,
          <>
            {tick(clearOld, setClearOld, t('clear'), t('clearHelp'))}
            {tick(demo, setDemo, t('demo'), t('demoHelp'))}
            {clearOld && !demo && <p className="alert alert--warn" role="status">{t('willBeEmpty')}</p>}
          </>,
        )}
        {option(
          'create',
          t('create'),
          limitMessage ?? t('createHelp'),
          !!limitMessage,
          <>
            <label className="field">
              <span>{templates('create.shopName')}</span>
              <InputIcon icon="shop">
                <input name="shopName" required maxLength={120} placeholder={templates('create.shopNameHint', { name })} />
              </InputIcon>
            </label>
            {tick(newDemo, setNewDemo, t('newDemo'), t('newDemoHelp'))}
          </>,
        )}
      </fieldset>
      <ErrorBox error={error} />
      <button className="btn btn--big" disabled={busy || blocked || (maybeMade && goal === 'create')}>
        {goal === 'create' ? templates(busy ? 'create.creating' : 'create.submit') : t(busy ? 'switching' : 'submitSwitch')}
      </button>
      {goal === 'create' && <LegalNotice action="createShop" />}
      {asking && (
        <ConfirmDialog
          title={t('askTitle', { name })}
          busy={busy}
          onCancel={() => setAsking(undefined)}
          summary={
            <>
              {clearOld && <p>{t('askClear', { n: asking.old })}</p>}
              {asking.draft.restorable && <p>{t('askEdited')}</p>}
              {asking.draft.staged.add > 0 && <p>{t('askDemo', { n: asking.draft.staged.add })}</p>}
              <p>{t('askLive')}</p>
            </>
          }
          actions={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setAsking(undefined)} disabled={busy} autoFocus>
                {t('askBack')}
              </button>
              <button type="button" className="btn" onClick={() => void run(() => change(asking.draft))} disabled={busy}>
                {t(busy ? 'switching' : 'submitSwitch')}
              </button>
            </>
          }
        />
      )}
    </form>
  );
}
