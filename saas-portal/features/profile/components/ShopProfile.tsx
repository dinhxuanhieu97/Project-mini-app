'use client';
import type { ManageProfile } from '@saas/schema';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../../lib/client';
import { PROFILE_FIELDS, profileFromForm, profileLabels, profileToForm, type ProfileForm } from '../lib/profile';
import { useUnsaved } from '../../../lib/useUnsaved';
import { ImagePicker } from '../../../components/ui/MediaLibrary';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

const BASE = '/api/proxy/manage/profile';

export function ShopProfile() {
  const { shop, canEdit } = useShop();
  const [form, setForm] = useState<ProfileForm>();
  const [logo, setLogo] = useState<{ id: string; url: string }>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setChanged] = useState(false);

  useUnsaved(dirty);

  const show = (p: ManageProfile) => {
    setForm(profileToForm(p));
    setLogo(p.logoId && p.logoUrl ? { id: p.logoId, url: p.logoUrl } : undefined);
  };

  function changeLogo(next: typeof logo) {
    setLogo(next);
    setSaved(false);
    setChanged(true);
  }

  useEffect(() => {
    api<ManageProfile>(BASE, { merchantId: shop.id }).then(show, setError);
  }, [shop.id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      show(await api<ManageProfile>(BASE, { method: 'PUT', merchantId: shop.id, json: profileFromForm(form, logo?.id) }));
      setSaved(true);
      setChanged(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="head">
        <h1>Thông tin cửa hàng</h1>
      </div>
      <ErrorBox error={error} labels={profileLabels} />
      {saved && (
        <div className="alert alert--ok" role="status">
          Đã lưu. Khách thấy ngay trong Mini App.
        </div>
      )}
      {!form ? (
        error ? (
          <div>
            <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
              Thử lại
            </button>
          </div>
        ) : (
          <p>Đang tải…</p>
        )
      ) : (
        <form className="card" onSubmit={save}>
          <fieldset disabled={busy || !canEdit}>
            <ImagePicker
              label="Logo"
              url={logo?.url}
              hint="Nên dùng ảnh vuông. Logo hiện ở Đầu trang, trang Giới thiệu và khối OA."
              onPick={(m) => changeLogo(m && { id: m.id, url: m.url })}
            />
            {PROFILE_FIELDS.map((f) => {
              const props = {
                value: form[f.name],
                maxLength: f.max,
                onChange: (e: { target: { value: string } }) => {
                  setSaved(false);
                  setChanged(true);
                  setForm({ ...form, [f.name]: e.target.value });
                },
              };
              return (
                <label className="field" key={f.name}>
                  <span>{f.label}</span>
                  {f.multiline ? <textarea rows={6} {...props} /> : <input {...props} />}
                  <small className="muted">{f.hint}</small>
                </label>
              );
            })}
            {canEdit && (
              <div className="actions">
                <button className="btn">{busy ? 'Đang lưu…' : 'Lưu'}</button>
              </div>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}
