'use client';
import type { ManageProfile } from '@saas/schema';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../../lib/client';
import { PROFILE_FIELDS, profileFromForm, profileLabels, profileToForm, withShopName, type ProfileForm } from '../lib/profile';
import { useUnsaved } from '../../../lib/useUnsaved';
import { ImagePicker } from '../../../components/ui/MediaLibrary';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { SaveStatus } from '../../../components/ui/SaveStatus';

const BASE = '/api/proxy/manage/profile';

export function ShopProfile() {
  const { shop, canEdit, renameShop } = useShop();
  const [name, setName] = useState(shop.name);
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
      const body = withShopName(profileFromForm(form, logo?.id), name, shop.name);
      show(await api<ManageProfile>(BASE, { method: 'PUT', merchantId: shop.id, json: body }));
      if (body.shopName) renameShop(body.shopName);
      setName(body.shopName ?? shop.name);
      setSaved(true);
      setChanged(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Thông tin cửa hàng</h1>
      </div>
      <ErrorBox error={error} labels={profileLabels} />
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
          <fieldset className="form-cols" disabled={busy || !canEdit}>
            <label className="field">
              <span>Tên cửa hàng</span>
              <input
                value={name}
                maxLength={120}
                placeholder="Ví dụ: Tiệm Hoa Mai"
                required
                pattern=".*\S.*"
                onChange={(e) => {
                  setSaved(false);
                  setChanged(true);
                  setName(e.target.value);
                }}
              />
            </label>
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
                placeholder: f.placeholder,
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
                  {'link' in f && (
                    <small>
                      <a href={f.link.href} target="_blank" rel="noreferrer">{f.link.text} (mở tab mới)</a>
                    </small>
                  )}
                </label>
              );
            })}
            {canEdit && (
              <div className="actions">
                <button className="btn">{busy ? 'Đang lưu…' : 'Lưu'}</button>
                <SaveStatus saved={saved} dirty={dirty} failed={!!error} />
              </div>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}
