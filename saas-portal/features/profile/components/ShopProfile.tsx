'use client';
import type { ManageProfile } from '@saas/schema';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { PROFILE_FIELDS, profileFromForm, profileLabels, profileToForm, withShopName, type ProfileForm } from '../lib/profile';
import { useUnsaved } from '../../../lib/useUnsaved';
import { ImagePicker } from '../../../components/ui/MediaLibrary';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { SaveStatus } from '../../../components/ui/SaveStatus';
import { Loading } from '../../../components/ui/Loading';

const BASE = '/api/proxy/manage/profile';

export function ShopProfile() {
  const { shop, canEdit, renameShop } = useShop();
  const t = useTranslations('profile');
  const common = useTranslations('common');
  const [name, setName] = useState(shop.name);
  const [form, setForm] = useState<ProfileForm>();
  const [logo, setLogo] = useState<{ id: string; url: string }>();
  const [contactOnly, setContactOnly] = useState(false);
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setChanged] = useState(false);

  useUnsaved(dirty);

  const show = (p: ManageProfile) => {
    setForm(profileToForm(p));
    setContactOnly(!!p.contactOnly);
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
      const body = withShopName(profileFromForm(form, logo?.id, contactOnly), name, shop.name);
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
        <h1>{t('title')}</h1>
      </div>
      <ErrorBox error={error} labels={profileLabels(t)} />
      {!form ? (
        error ? (
          <div>
            <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
              {common('retry')}
            </button>
          </div>
        ) : (
          <section className="card"><Loading shape="fields" count={6} tall={2} /></section>
        )
      ) : (
        <form className="card" onSubmit={save}>
          <fieldset className="form-cols" disabled={busy || !canEdit}>
            <label className="field">
              <span>{t('shopName')}</span>
              <input
                value={name}
                maxLength={120}
                placeholder={t('shopNamePlaceholder')}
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
              label={t('logo')}
              url={logo?.url}
              hint={t('logoHint')}
              onPick={(m) => changeLogo(m && { id: m.id, url: m.url })}
            />
            {PROFILE_FIELDS.map((f) => {
              const props = {
                value: form[f.name],
                maxLength: f.max,
                placeholder: t(`field.${f.name}.placeholder`),
                onChange: (e: { target: { value: string } }) => {
                  setSaved(false);
                  setChanged(true);
                  setForm({ ...form, [f.name]: e.target.value });
                },
              };
              return (
                <label className="field" key={f.name}>
                  <span>{t(`field.${f.name}.label`)}</span>
                  {f.multiline ? <textarea rows={6} {...props} /> : <input {...props} />}
                  {'link' in f && (
                    <small>
                      <a href={f.link} target="_blank" rel="noreferrer">{t('newTab', { text: t(`field.${f.name}.link`) })}</a>
                    </small>
                  )}
                </label>
              );
            })}
            <div className="switch-row form-cols__full">
              <div className="switch-row__text">
                <strong id="contact-only-title">{t('contactOnly.title')}</strong>
                <p className="muted" id="contact-only-desc">{t(contactOnly ? 'contactOnly.on' : 'contactOnly.off')}</p>
                {contactOnly && !form.zaloOaId.trim() && !form.phone.trim() && <p className="field-error">{t('contactOnly.needContact')}</p>}
              </div>
              <button
                type="button"
                role="switch"
                className="switch"
                aria-checked={contactOnly}
                aria-labelledby="contact-only-title"
                aria-describedby="contact-only-desc"
                onClick={() => {
                  setSaved(false);
                  setChanged(true);
                  setContactOnly(!contactOnly);
                }}
              />
            </div>
            {canEdit && (
              <div className="actions">
                <button className="btn">{busy ? common('saving') : common('saveButton')}</button>
                <SaveStatus saved={saved} dirty={dirty} failed={!!error} />
              </div>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}
