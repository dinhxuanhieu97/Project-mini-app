'use client';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { useState } from 'react';
import { api, useSession } from '../../lib/client';
import { todayVn } from '../../lib/i18n/format';
import { Button, Field, Label } from '../../components/ui/Controls';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Heading, StatusBadge } from '../../components/ui/List';
import { invoiceRef, type PlatformInvoice as Invoice, vatText } from './platform';
import { MoneyList } from './List';
const key = 'platform.invoiceSeries';
function lastSeries() {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
function Details({ i }: { i: Invoice }) {
  const t = useTranslations();
  const f = useFormat();
  const { time, number, vnd } = f;
  return (
    <div className="grid gap-2">
      <p>
        {t('invoices.details', { credits: number(i.credits), amount: vnd(i.pretaxVnd), vat: vatText(t, f, i.vatRate) })}{' '}
        {i.vatRate !== null && vnd(i.vatVnd)}
      </p>
      {i.buyer ? (
        <div>
          <strong>{i.buyer.legalName}</strong>
          {i.buyer.taxCode && ' · ' + t('invoices.taxCode', { code: i.buyer.taxCode })}
          <p>{i.buyer.address}</p>
          {i.buyer.email}
        </div>
      ) : (
        <p>{t('invoices.noBuyer')}</p>
      )}
      {i.status === 'ISSUED' && (
        <>
          <p>
            {t('invoices.invoice', { ref: invoiceRef(t, f, i.invoiceSeries!, i.invoiceNo!, i.issuedOn!), by: i.issuedBy ?? '' })}
          </p>
          {i.history.map((h) => (
            <div key={h.at} className="border-l-2 border-line pl-2 text-muted">
              {t(`invoices.${h.action}`)} · {invoiceRef(t, f, h.series, h.no, h.issuedOn)}
              <p>
                {t('common.reason')} · {h.reason}
              </p>
              {h.by} · {time(h.at)}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function RecordInvoice({ i, reload, close }: { i: Invoice; reload: () => void; close: () => void }) {
  const t = useTranslations();
  const { vnd } = useFormat();
  const revise = i.status === 'ISSUED';
  const [mode, choose] = useState('REPLACED'),
    [date, setDate] = useState(todayVn()),
    [no, setNo] = useState('');
  const verb = !revise ? 'invoices.record' : mode === 'REPLACED' ? 'invoices.replace' : 'invoices.correct';
  return (
    <ConfirmDialog
      level={2}
      kind={revise ? undefined : 'issue'}
      title={revise ? t('invoices.revise') : t('invoices.issue')}
      submit={t(verb, { no })}
      close={close}
      save={async (input) => {
        await api('invoices/' + i.id + (revise ? '/revise' : '/issue'), input);
        if (!revise) {
          try {
            localStorage.setItem(key, input.series!.trim().toUpperCase());
          } catch {
            /* Trình duyệt chặn lưu tùy chọn. */
          }
        }
        reload();
        return t(!revise ? 'invoices.recorded' : mode === 'REPLACED' ? 'invoices.replaced' : 'invoices.corrected', {
          no: input.no!,
          shop: i.merchantName,
        });
      }}
    >
      <div className="grid gap-2 rounded-control bg-canvas p-3">
        <strong>
          {i.merchantName} · {vnd(i.totalVnd)}
        </strong>
        <Details i={i} />
      </div>
      {revise ? (
        <>
          <Label title={t('invoices.mode')}>
            <select
              name="action"
              value={mode}
              onChange={(e) => {
                choose(e.target.value);
                setDate(e.target.value === 'CORRECTED' ? i.issuedOn! : todayVn());
              }}
            >
              <option value="REPLACED">{t('invoices.replacement')}</option>
              <option value="CORRECTED">{t('invoices.typo')}</option>
            </select>
          </Label>
          <p>
            {mode === 'REPLACED' ? t('invoices.replaceHint') : t('invoices.correctHint')} {t('invoices.history')}
          </p>
        </>
      ) : (
        <p>{t('invoices.issueHint')}</p>
      )}
      <div className="grid items-start gap-4 md:grid-cols-3">
        <Field
          name="series"
          autoComplete="off"
          label={t('invoices.series')}
          required
          pattern=".*\S.*"
          maxLength={20}
          defaultValue={i.invoiceSeries ?? lastSeries()}
          placeholder={t('invoices.seriesExample')}
        />
        <Field
          name="no"
          label={t('invoices.no')}
          required
          value={no}
          onChange={(e) => setNo(e.target.value)}
          inputMode="numeric"
          pattern="[0-9]{1,8}"
          title={t('invoices.noHint')}
          maxLength={8}
          placeholder={t('invoices.noExample')}
        />
        <Field
          name="issuedOn"
          label={t('common.issuedOn')}
          required
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      {no && !/^[0-9]{1,8}$/.test(no) && <span className="text-danger">{t('invoices.noError')}</span>}
    </ConfirmDialog>
  );
}
export function Invoices() {
  const t = useTranslations();
  const { time, vnd } = useFormat();
  const { me } = useSession();
  const [selected, select] = useState<{ i: Invoice; reload: () => void }>();
  return (
    <>
      <Heading title={t('invoices.title')} detail={t('invoices.intro')} />
      <MoneyList<Invoice>
        resource="invoices"
        tabs={[
          ['pending', t('invoices.pending')],
          ['issued', t('invoices.issued')],
        ]}
        match={(i) =>
          [i.merchantName, i.invoiceSeries, i.invoiceNo, i.buyer?.email, i.buyer?.taxCode, i.buyer?.legalName].join(' ')
        }
        placeholder={t('invoices.search')}
        empty={t('invoices.empty')}
        notice={(rows) => {
          const n = rows.filter((i) => i.overdue).length;
          return (
            n > 0 && (
              <p role="status" className="mx-4 mb-4 rounded-control bg-warning-soft p-3 text-warning">
                {t('invoices.notice', { n })}
              </p>
            )
          );
        }}
        cols={(reload) => [
          {
            label: t('invoices.shop'),
            cell: (i) => (
              <>
                <strong>{i.merchantName}</strong>
                <p className="text-muted">{t('invoices.received', { time: time(i.paidAt) })}</p>
              </>
            ),
          },
          { label: t('invoices.total'), right: true, cell: (i) => <strong>{vnd(i.totalVnd)}</strong> },
          {
            label: t('invoices.billing'),
            cell: (i) => (
              <details>
                <summary className="cursor-pointer py-3 font-semibold text-primary">
                  {i.invoiceNo ? t('invoices.number', { no: i.invoiceNo }) : t('invoices.buyer')}
                </summary>
                <Details i={i} />
              </details>
            ),
          },
          {
            label: t('common.status'),
            cell: (i) => (
              <StatusBadge tone={i.overdue ? 'warning' : i.invoiceNo ? 'success' : 'info'}>
                {i.overdue ? t('invoices.late') : i.invoiceNo ? t('invoices.issued') : t('invoices.pending')}
              </StatusBadge>
            ),
          },
          {
            label: t('common.action'),
            cell: (i) =>
              me.permissions.includes('money.settle') && (
                <Button tone="soft" onClick={() => select({ i, reload })}>
                  {i.invoiceNo ? t('invoices.revise') : t('invoices.issue')}
                </Button>
              ),
          },
        ]}
      />
      {selected && <RecordInvoice {...selected} close={() => select(undefined)} />}
    </>
  );
}
