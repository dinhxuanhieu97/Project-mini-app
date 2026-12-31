'use client';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { useState } from 'react';
import { useData } from '../../lib/client';
import { actions, actionName, labelName, auditValue, targetName } from './audit-text';
import { addonChanges, featureChanges, freePlanChanges, supportChanges, type SalesSettingsData } from '../sales/sales-helpers';
import { useSalesText } from '../sales/sales-text';
import { Button, Dialog, Field, Label } from '../../components/ui/Controls';
import { DateRange } from '../../components/ui/DateRange';
import { type Page, Filters, Heading, Panel, Table, useFilters } from '../../components/ui/List';
type Snapshot = SalesSettingsData | Record<string, string | number | boolean | null> | null;
type Entry = {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetLabel: string;
  targetId: string;
  merchantId: string | null;
  before: Snapshot;
  after: Snapshot;
  reason: string;
  ip: string | null;
};
function isSales(value: Snapshot): value is SalesSettingsData {
  return !!value && typeof value.support === 'object' && Array.isArray(value.features);
}

export function AuditChanges({ action, before, after }: Pick<Entry, 'action' | 'before' | 'after'>) {
  const t = useTranslations();
  const { time } = useFormat();
  const { formatChange } = useSalesText();
  // Mỗi lần lưu ghi cả bốn nhóm, chỉ so sánh nhóm được sửa.
  function changes() {
    if (!isSales(before) || !isSales(after)) return [];
    switch (action) {
      case 'sales.support': return supportChanges(before.support, after.support);
      case 'sales.features': return featureChanges(before.discount24, before.features, after.discount24, after.features);
      case 'sales.addons': return addonChanges(before.addons, after.addons);
      case 'sales.free-plan': return freePlanChanges(before.freePlan, after.freePlan);
      default: return [];
    }
  }
  const lines = changes().map(formatChange);
  function values(value: Snapshot, side: 'before' | 'after') {
    if (isSales(value)) return lines.length ? lines.map((line, i) => (
      <p key={i}>{line.label} · {line[side]}</p>
    )) : '—';
    if (!value) return '—';
    return Object.entries(value).map(([k, v]) => (
      <p key={k}>
        {labelName(t, k)} · {k === 'expiresAt' ? (v ? time(String(v)) : t('customers.features.forever')) : auditValue(t, k, v)}
      </p>
    ));
  }
  return (
    <>
      <strong>{t('audit.before')}</strong>
      <div className="rounded-control bg-canvas p-3 [overflow-wrap:anywhere]">{values(before, 'before')}</div>
      <strong>{t('audit.after')}</strong>
      <div className="rounded-control bg-canvas p-3 [overflow-wrap:anywhere]">{values(after, 'after')}</div>
    </>
  );
}
const fields = ['action', 'from', 'to', 'actorId', 'merchantId'];
export function Audit({ shopId }: { shopId?: string } = {}) {
  const t = useTranslations();
  const { time } = useFormat();
  const { params, page, change } = useFilters();
  const [item, show] = useState<Entry>();
  const [round, reset] = useState(0);
  const query = new URLSearchParams({ page: String(page) });
  for (const key of fields) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  if (shopId) query.set('merchantId', shopId);
  const data = useData<Page<Entry>>('audit?' + query);
  const actor = (m: Entry) => (
    <>
      {m.actorEmail}
      <p className="text-muted">{labelName(t, m.actorRole)}</p>
    </>
  );
  // Dựng lại biểu mẫu để bỏ cả những gì đã nhập mà chưa bấm Lọc.
  const clear = () => {
    change(Object.fromEntries(fields.map((k) => [k, ''])));
    reset((n) => n + 1);
  };
  return (
    <>
      {!shopId && <Heading title={t('audit.title')} detail={t('audit.intro')} />}
      <Panel>
        {!shopId && <Filters>
          <form
            key={query.toString() + round}
            className="grid w-full min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              change(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
            }}
          >
            <Label title={t('common.action')}>
              <select name="action" defaultValue={query.get('action') || ''}>
                <option value="">{t('audit.all')}</option>
                {Object.entries(actions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </Label>
            <DateRange label={t('audit.range')} from={query.get('from') || ''} to={query.get('to') || ''} />
            {['actorId', 'merchantId'].map((k) => (
              <Field
                key={k}
                name={k}
                label={k === 'actorId' ? t('audit.actorId') : t('audit.merchantId')}
                placeholder={t('audit.example')}
                pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
                title={t('audit.hint')}
                defaultValue={query.get(k) || ''}
              />
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">{t('audit.filter')}</Button>
              <Button tone="plain" onClick={clear}>
                {t('audit.clear')}
              </Button>
            </div>
          </form>
        </Filters>}
        <Table<Entry>
          data={data.data} error={data.error} reload={data.reload}
          empty={t(shopId?'customers.emptyAudit':'audit.empty')}
          cols={[
            { label: t('audit.time'), cell: (m) => time(m.createdAt) },
            { label: t('audit.actor'), cell: actor },
            { label: t('common.action'), cell: (m) => <strong>{actionName(t, m.action)}</strong> },
            { label: t('audit.target'), cell: (m) => targetName(t, m.action, m.targetLabel) || m.targetId },
            {
              label: t('audit.title'),
              cell: (m) => (
                <Button tone="soft" onClick={() => show(m)}>
                  {t('audit.details')}
                </Button>
              ),
            },
          ]}
        />
      </Panel>
      {item && (
        <Dialog title={actionName(t, item.action)} close={() => show(undefined)}>
          <div className="grid gap-3">
            <div>
              {time(item.createdAt)} · {actor(item)}
            </div>
            <p>
              {t('audit.actorId')} · {item.actorId ?? '—'}
            </p>
            <p>
              {t('audit.target')} · {targetName(t, item.action, item.targetLabel)} · {item.targetId}
            </p>
            {item.merchantId && (
              <p>
                {t('audit.merchantId')} · {item.merchantId}
              </p>
            )}
            <p>
              {t('common.reason')} · {item.reason}
            </p>
            <AuditChanges action={item.action} before={item.before} after={item.after} />
            <p>IP · {item.ip ?? '—'}</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
