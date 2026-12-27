'use client';
import { useState } from 'react';
import { api, useSession } from '../../lib/client';
import { number, time, vnd } from '../../lib/rules';
import { Button, Field, Label } from '../../components/ui/Controls';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Heading, StatusBadge } from '../../components/ui/List';
import { invoiceRef, type PlatformInvoice as Invoice, REVISION_TEXT, todayVn, vatText } from './platform';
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
  return (
    <div className="grid gap-2">
      <p>
        {number(i.credits)} Credit Mini App Portal · Trước thuế {vnd(i.pretaxVnd)} · {vatText(i.vatRate)}{' '}
        {i.vatRate !== null && vnd(i.vatVnd)}
      </p>
      {i.buyer ? (
        <div>
          <strong>{i.buyer.legalName}</strong>
          {i.buyer.taxCode && ' · MST ' + i.buyer.taxCode}
          <p>{i.buyer.address}</p>
          {i.buyer.email}
        </div>
      ) : (
        <p>Cửa hàng chưa khai thông tin. Hóa đơn không ghi tên người mua.</p>
      )}
      {i.status === 'ISSUED' && (
        <>
          <p>
            Hóa đơn {invoiceRef(i.invoiceSeries!, i.invoiceNo!, i.issuedOn!)} · {i.issuedBy}
          </p>
          {i.history.map((h) => (
            <div key={h.at} className="border-l-2 border-line pl-2 text-muted">
              {REVISION_TEXT[h.action]} · {invoiceRef(h.series, h.no, h.issuedOn)}
              <p>Lý do · {h.reason}</p>
              {h.by} · {time(h.at)}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function RecordInvoice({ i, reload, close }: { i: Invoice; reload: () => void; close: () => void }) {
  const revise = i.status === 'ISSUED';
  const [mode, choose] = useState('REPLACED'),
    [date, setDate] = useState(todayVn()),
    [no, setNo] = useState('');
  const verb = !revise ? 'Ghi số hóa đơn' : mode === 'REPLACED' ? 'Ghi hóa đơn thay thế' : 'Lưu số đúng';
  return (
    <ConfirmDialog
      level={2}
      kind={revise ? undefined : 'issue'}
      title={revise ? 'Thay thế hoặc sửa số' : 'Ghi số hóa đơn'}
      submit={verb + ' ' + no}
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
        return (
          (revise ? (mode === 'REPLACED' ? 'Đã ghi hóa đơn thay thế' : 'Đã sửa số hóa đơn') : 'Đã ghi số hóa đơn') +
          ' ' +
          input.no +
          ' cho ' +
          i.merchantName +
          '.'
        );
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
          <Label title="Việc cần ghi">
            <select
              name="action"
              value={mode}
              onChange={(e) => {
                choose(e.target.value);
                setDate(e.target.value === 'CORRECTED' ? i.issuedOn! : todayVn());
              }}
            >
              <option value="REPLACED">Đã xuất hóa đơn thay thế</option>
              <option value="CORRECTED">Chỉ ghi nhầm số</option>
            </select>
          </Label>
          <p>
            {mode === 'REPLACED'
              ? 'Xuất thay thế trên phần mềm hóa đơn trước. Thông tin người mua sẽ lấy lại theo khai báo hiện tại của cửa hàng.'
              : 'Giữ nguyên thông tin người mua.'}{' '}
            Số cũ lưu trong lịch sử. Nếu nhập nhầm, ghi sửa số lần nữa.
          </p>
        </>
      ) : (
        <p>Chuyển từ Chờ xuất sang Đã xuất. Nếu ghi nhầm, mở Đã xuất để sửa số hoặc ghi hóa đơn thay thế.</p>
      )}
      <Field
        name="series"
        autoComplete="off"
        label="Ký hiệu hóa đơn"
        required
        pattern=".*\S.*"
        maxLength={20}
        defaultValue={i.invoiceSeries ?? lastSeries()}
        placeholder="Ví dụ: 1C26TAA"
      />
      <Field
        name="no"
        label="Số hóa đơn"
        required
        value={no}
        onChange={(e) => setNo(e.target.value)}
        inputMode="numeric"
        pattern="[0-9]{1,8}"
        title="Nhập từ 1 đến 8 chữ số"
        maxLength={8}
        placeholder="Ví dụ: 00000012"
      />
      {no && !/^[0-9]{1,8}$/.test(no) && <span className="text-danger">Số hóa đơn gồm tối đa 8 chữ số.</span>}
      <Field name="issuedOn" label="Ngày xuất" required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
    </ConfirmDialog>
  );
}
export function Invoices() {
  const { me } = useSession();
  const [selected, select] = useState<{ i: Invoice; reload: () => void }>();
  return (
    <>
      <Heading title="Hóa đơn tiền nạp" detail="Xuất trên phần mềm hóa đơn điện tử, sau đó ghi số tại đây." />
      <MoneyList<Invoice>
        resource="invoices"
        tabs={[
          ['pending', 'Chờ xuất'],
          ['issued', 'Đã xuất'],
        ]}
        match={(i) =>
          [i.merchantName, i.invoiceSeries, i.invoiceNo, i.buyer?.email, i.buyer?.taxCode, i.buyer?.legalName].join(' ')
        }
        placeholder="Tìm tên, số hóa đơn"
        empty="Không có hóa đơn trong mục này."
        notice={(rows) => {
          const n = rows.filter((i) => i.overdue).length;
          return (
            n > 0 && (
              <p role="status" className="mx-4 mb-4 rounded-control bg-warning-soft p-3 text-warning">
                {n} hóa đơn đã chờ quá 1 ngày. Hãy xuất ngay và ghi số.
              </p>
            )
          );
        }}
        cols={(reload) => [
          {
            label: 'Cửa hàng',
            cell: (i) => (
              <>
                <strong>{i.merchantName}</strong>
                <p className="text-muted">Nhận tiền {time(i.paidAt)}</p>
              </>
            ),
          },
          { label: 'Tổng tiền', right: true, cell: (i) => <strong>{vnd(i.totalVnd)}</strong> },
          {
            label: 'Thông tin xuất hóa đơn',
            cell: (i) => (
              <details>
                <summary className="cursor-pointer py-3 font-semibold text-primary">
                  {i.invoiceNo ? 'Số ' + i.invoiceNo : 'Người mua và thuế'}
                </summary>
                <Details i={i} />
              </details>
            ),
          },
          {
            label: 'Trạng thái',
            cell: (i) => (
              <StatusBadge tone={i.overdue ? 'warning' : i.invoiceNo ? 'success' : 'info'}>
                {i.overdue ? 'Quá 1 ngày' : i.invoiceNo ? 'Đã xuất' : 'Chờ xuất'}
              </StatusBadge>
            ),
          },
          {
            label: 'Thao tác',
            cell: (i) =>
              me.permissions.includes('money.settle') && (
                <Button tone="soft" onClick={() => select({ i, reload })}>
                  {i.invoiceNo ? 'Thay thế hoặc sửa số' : 'Ghi số hóa đơn'}
                </Button>
              ),
          },
        ]}
      />
      {selected && <RecordInvoice {...selected} close={() => select(undefined)} />}
    </>
  );
}
