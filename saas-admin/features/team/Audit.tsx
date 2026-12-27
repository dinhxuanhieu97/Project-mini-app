'use client';
import { useState } from 'react';
import { useData } from '../../lib/client';
import { roles, time } from '../../lib/rules';
import { Button, Dialog, Field, Label } from '../../components/ui/Controls';
import { type Page, Filters, Heading, Panel, Table, useFilters } from '../../components/ui/List';
const actions: Record<string, string> = {
  'auth.login': 'Đăng nhập',
  'auth.logout': 'Đăng xuất',
  'staff.add': 'Thêm quản trị viên',
  'staff.change': 'Đổi vai trò',
  'staff.remove': 'Gỡ quản trị viên',
  'security.require_2fa': 'Đổi yêu cầu 2 lớp',
  'invoice.issue': 'Ghi số hóa đơn',
  'invoice.revise': 'Sửa hóa đơn',
  'topup.assign': 'Cộng vào ví',
  'topup.close': 'Đóng khoản nạp',
};
const labels: Record<string, string> = {
  ...roles,
  CLI: 'Lệnh máy chủ',
  role: 'Vai trò',
  require2fa: 'Bắt buộc 2 lớp',
  resolution: 'Xử lý',
  merchantId: 'Mã cửa hàng',
  credits: 'Credit',
  status: 'Trạng thái',
  no: 'Số',
  series: 'Ký hiệu',
  issuedOn: 'Ngày xuất',
  action: 'Thao tác',
  ASSIGNED: 'Đã cộng',
  REFUNDED: 'Đã hoàn tiền',
  IGNORED: 'Bỏ qua',
  REPLACED: 'Thay thế',
  CORRECTED: 'Sửa số',
  PENDING: 'Chờ xuất',
  true: 'Bật',
  false: 'Tắt',
};
type Snapshot = Record<string, string | number | boolean | null> | null;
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
function Values({ value }: { value: Snapshot }) {
  return (
    <div className="rounded-control bg-canvas p-3">
      {value
        ? Object.entries(value).map(([k, v]) => (
            <p key={k}>
              {labels[k] ?? k} · {labels[String(v)] ?? v ?? '—'}
            </p>
          ))
        : '—'}
    </div>
  );
}
const fields = ['action', 'from', 'to', 'actorId', 'merchantId'];
export function Audit() {
  const { params, page, change } = useFilters();
  const [item, show] = useState<Entry>();
  const query = new URLSearchParams({ page: String(page) });
  for (const key of fields) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const data = useData<Page<Entry>>('audit?' + query);
  const actor = (m: Entry) => (
    <>
      {m.actorEmail}
      <p className="text-muted">{labels[m.actorRole] ?? m.actorRole}</p>
    </>
  );
  const clear = () => change(Object.fromEntries(fields.map((k) => [k, ''])));
  return (
    <>
      <Heading title="Nhật ký" detail="Tra cứu thao tác của đội ngũ theo giờ Việt Nam." />
      <Panel>
        <Filters>
          <form
            key={query.toString()}
            className="grid w-full min-w-0 items-end gap-3 sm:grid-cols-2 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              change(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
            }}
          >
            <Label title="Thao tác">
              <select name="action" defaultValue={query.get('action') || ''}>
                <option value="">Tất cả</option>
                {Object.entries(actions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Label>
            {['from', 'to'].map((k) => (
              <Field key={k} name={k} type="date" label={k === 'from' ? 'Từ ngày' : 'Đến ngày'} defaultValue={query.get(k) || ''} />
            ))}
            {['actorId', 'merchantId'].map((k) => (
              <Field
                key={k}
                name={k}
                label={k === 'actorId' ? 'Mã người thực hiện' : 'Mã cửa hàng'}
                placeholder="Ví dụ: 08c2a703-…"
                pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
                title="Nhập mã đầy đủ từ chi tiết nhật ký"
                defaultValue={query.get(k) || ''}
              />
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Lọc</Button>
              <Button tone="plain" onClick={clear}>
                Xóa lọc
              </Button>
            </div>
          </form>
        </Filters>
        <Table<Entry>
          {...data}
          empty="Chưa có thao tác phù hợp. Thử xóa bộ lọc."
          cols={[
            { label: 'Thời điểm', cell: (m) => time(m.createdAt) },
            { label: 'Người thực hiện', cell: actor },
            { label: 'Thao tác', cell: (m) => <strong>{actions[m.action] ?? m.action}</strong> },
            { label: 'Đối tượng', cell: (m) => m.targetLabel || m.targetId },
            {
              label: 'Nhật ký',
              cell: (m) => (
                <Button tone="soft" onClick={() => show(m)}>
                  Chi tiết
                </Button>
              ),
            },
          ]}
        />
      </Panel>
      {item && (
        <Dialog title={actions[item.action] ?? item.action} close={() => show(undefined)}>
          <div className="grid gap-3">
            <div>
              {time(item.createdAt)} · {actor(item)}
            </div>
            <p>Mã người thực hiện · {item.actorId ?? '—'}</p>
            <p>
              Đối tượng · {item.targetLabel} · {item.targetId}
            </p>
            {item.merchantId && <p>Mã cửa hàng · {item.merchantId}</p>}
            <p>Lý do · {item.reason}</p>
            <strong>Trước</strong>
            <Values value={item.before} />
            <strong>Sau</strong>
            <Values value={item.after} />
            <p>IP · {item.ip ?? '—'}</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
