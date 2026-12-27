'use client';
import { useTranslations } from 'use-intl';
import { useState } from 'react';
import { useData } from '../../lib/client';
import { Button } from '../../components/ui/Controls';
import { Filters, Table, useFilters, type Column, Panel } from '../../components/ui/List';
export function MoneyList<T extends { id: string }>({
  resource,
  cols,
  tabs,
  match,
  placeholder,
  empty,
  notice,
}: {
  resource: string;
  cols: (reload: () => void) => Column<T>[];
  tabs: [string, string][];
  match: (row: T) => string;
  placeholder: string;
  empty: string;
  notice?: (rows: T[]) => React.ReactNode;
}) {
  const t = useTranslations();
  const { params, page, change } = useFilters();
  const status = tabs.find(([k]) => k === params.get('status'))?.[0] ?? tabs[0]![0];
  const [q, set] = useState('');
  const { data, error, reload } = useData<T[]>(resource + '?status=' + status);
  const rows = data?.filter((t) => match(t).toLowerCase().includes(q.trim().toLowerCase())) ?? [];
  const size = 20,
    current = Math.min(page, Math.ceil(rows.length / size) || 1);
  const limit = resource === 'topups' ? 100 : 200;
  return (
    <Panel>
      <Filters
        search={(s) => {
          set(s);
          if (page !== 1) change({});
        }}
        placeholder={placeholder}
      >
        <div className="flex flex-wrap gap-1">
          {tabs.map(([key, label]) => (
            <Button
              key={key}
              tone={key === status ? 'soft' : 'quiet'}
              aria-pressed={key === status}
              onClick={() => change({ status: key })}
            >
              {label}
            </Button>
          ))}
        </div>
      </Filters>
      {data && notice?.(data)}
      {data?.length === limit && <p className="px-4 pb-3 text-muted">{t('common.limit', { limit })}</p>}
      <Table
        cols={cols(reload)}
        data={data && { items: rows.slice((current - 1) * size, current * size), total: rows.length, page: current, size }}
        error={error}
        reload={reload}
        empty={q ? t('common.noMatch') : empty}
      />
    </Panel>
  );
}
