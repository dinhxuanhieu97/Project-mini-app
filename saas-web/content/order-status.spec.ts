import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { orderStatuses } from './order-status';

const schema = readFileSync(join(__dirname, '../../saas-shared/schema/src/order.ts'), 'utf8');
const block = schema.slice(schema.indexOf('ORDER_STATUS_LABELS'));
const labels = Object.fromEntries([...block.slice(0, block.indexOf('};')).matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]));

describe('trạng thái đơn trên trang chủ', () => {
  it('bốn trạng thái theo BR-011, chữ giống ORDER_STATUS_LABELS, không có Đã hủy', () => {
    expect(orderStatuses).toEqual([labels.new, labels.confirmed, labels.shipping, labels.done]);
  });
});
