import { MAX_QUANTITY } from '@saas/schema';
import { addToCart, cartCount, emptyCart, lineKey, parseCart, parseRefs, priceCart, rememberOrder, saveCart, setQuantity, startCart } from './cart';

let n = 0;
const ref = () => `ref-${++n}`;
const A = { id: 'a', name: 'Serum' };

describe('giỏ hàng', () => {
  it('thêm, cộng dồn, đổi số lượng; mỗi lần giỏ đổi là một mã đặt hàng mới', () => {
    const c0 = emptyCart(ref);
    const c1 = addToCart(c0, A, ref).cart;
    const c2 = addToCart(c1, A, ref).cart;
    expect(c2.lines).toEqual([{ productId: 'a', name: 'Serum', quantity: 2 }]);
    expect(new Set([c0.ref, c1.ref, c2.ref]).size).toBe(3);
    expect(cartCount(c2)).toBe(2);
    expect(setQuantity(c2, 'a', 500, ref).lines[0]!.quantity).toBe(MAX_QUANTITY);
    expect(setQuantity(c2, 'a', 0, ref).lines).toEqual([]);
    const full = setQuantity(c2, 'a', MAX_QUANTITY, ref);
    expect(addToCart(full, A, ref)).toEqual({ cart: full, added: false });
  });

  it('tính tiền theo giá đang bán; có món ngừng bán thì chưa đặt được', () => {
    const c = addToCart(addToCart(emptyCart(ref), A, ref).cart, { id: 'b', name: 'Kem' }, ref).cart;
    const priced = priceCart(c, [{ id: 'a', name: 'Serum', price: 90000 }]);
    expect(priced.total).toBe(90000);
    expect(priced.orderable).toBe(false);
    expect(priceCart(setQuantity(c, 'b', 0, ref), [{ id: 'a', name: 'Serum', price: 90000 }]).orderable).toBe(true);
    expect(priceCart(emptyCart(ref), []).orderable).toBe(false);
  });

  it('tồn kho: không thêm quá số còn; món thiếu thì chưa đặt được, món hết không tính tiền', () => {
    const one = addToCart(emptyCart(ref), { ...A, left: 1 }, ref).cart;
    expect(addToCart(one, { ...A, left: 1 }, ref)).toEqual({ cart: one, added: false, short: true });
    expect(addToCart(emptyCart(ref), { ...A, left: 0 }, ref)).toMatchObject({ added: false, short: true });
    const c = setQuantity(one, 'a', 4, ref);
    const at = (stock?: number) => priceCart(c, [{ id: 'a', name: 'Serum', price: 100, stock }]);
    expect(at()).toMatchObject({ total: 400, orderable: true });
    expect(at(4)).toMatchObject({ total: 400, orderable: true });
    expect(at(3)).toMatchObject({ orderable: false, rows: [{ left: 3, short: true }] });
    expect(at(0)).toMatchObject({ total: 0, orderable: false });
    const shirt = { id: 's', name: 'Áo', price: 100, variants: [{ id: 'M', name: 'M', price: 100, stock: 0 }, { id: 'L', name: 'L', price: 100, stock: 9 }] };
    const pick = (id: string) => priceCart(addToCart(emptyCart(ref), { id: 's', name: 'Áo', variant: { id, name: id } }, ref).cart, [shirt]).orderable;
    expect([pick('M'), pick('L')]).toEqual([false, true]);
  });

  it('dữ liệu lưu hỏng thì giỏ trống, dòng sai bị bỏ', () => {
    expect(parseCart('{hỏng', ref).lines).toEqual([]);
    expect(parseCart(null, ref).lines).toEqual([]);
    const c = parseCart(JSON.stringify({ ref: 'giu', lines: [{ productId: 'a', name: 'x', quantity: 1 }, { productId: 'b', name: 'y', quantity: -1 }] }), ref);
    expect(c).toEqual({ ref: 'giu', lines: [{ productId: 'a', name: 'x', quantity: 1 }] });
    expect(parseRefs('"x"')).toEqual([]);
    expect(rememberOrder(['a', 'b'], 'b')).toEqual(['b', 'a']);
  });

  describe('biến thể', () => {
    const ref = () => 'r';
    const shirt = { id: 's', name: 'Áo', price: 150000, variants: [{ id: 'm', name: 'Size M', price: 150000 }, { id: 'l', name: 'Size L', price: 180000 }] };
    const M = { id: 'm', name: 'Size M' };
    const L = { id: 'l', name: 'Size L' };

    it('cùng sản phẩm khác biến thể là hai dòng; cùng biến thể thì cộng số lượng', () => {
      let c = addToCart(emptyCart(ref), { id: 's', name: 'Áo', variant: M }, ref).cart;
      c = addToCart(c, { id: 's', name: 'Áo', variant: L }, ref).cart;
      c = addToCart(c, { id: 's', name: 'Áo', variant: M }, ref).cart;
      expect(c.lines).toEqual([
        { productId: 's', variantId: 'm', variant: 'Size M', name: 'Áo', quantity: 2 },
        { productId: 's', variantId: 'l', variant: 'Size L', name: 'Áo', quantity: 1 },
      ]);
      expect(lineKey(c.lines[0]!)).toBe('s:m');
      expect(setQuantity(c, 's:m', 0, ref).lines.map(lineKey)).toEqual(['s:l']);
    });

    it('tính giá theo biến thể; biến thể đã bị xóa hoặc sản phẩm thêm biến thể sau khi chọn thì không đặt được', () => {
      const c = addToCart(addToCart(emptyCart(ref), { id: 's', name: 'Áo', variant: L }, ref).cart, { id: 's', name: 'Áo', variant: M }, ref).cart;
      const priced = priceCart(c, [shirt]);
      expect(priced.rows.map((r) => r.price)).toEqual([180000, 150000]);
      expect(priced.total).toBe(330000);
      expect(priced.orderable).toBe(true);

      const removed = priceCart(c, [{ ...shirt, variants: [shirt.variants[0]!] }]);
      expect(removed.rows.map((r) => r.price)).toEqual([undefined, 150000]);
      expect(removed.orderable).toBe(false);

      const old = addToCart(emptyCart(ref), { id: 's', name: 'Áo' }, ref).cart; // giỏ cũ, chưa có biến thể
      expect(priceCart(old, [shirt]).orderable).toBe(false);
      expect(priceCart(addToCart(emptyCart(ref), { id: 's', name: 'Áo', variant: M }, ref).cart, [{ id: 's', name: 'Áo', price: 1 }]).orderable).toBe(false);
    });

    it('đọc giỏ lưu: giữ dòng có biến thể, bỏ dòng thiếu tên biến thể', () => {
      const raw = JSON.stringify({ ref: 'x', lines: [{ productId: 's', variantId: 'm', variant: 'Size M', name: 'Áo', quantity: 1 }, { productId: 's', variantId: 'l', name: 'Áo', quantity: 1 }] });
      expect(parseCart(raw, ref).lines).toHaveLength(1);
    });
  });
});

describe('giỏ khi xem thử (S209)', () => {
  const saved = JSON.stringify({ ref: 'r1', lines: [{ productId: 'p1', name: 'Kem', quantity: 2 }] });

  it('bản công khai đọc giỏ đã lưu', () => {
    expect(startCart(saved, false).lines).toHaveLength(1);
  });

  it('bản xem thử không đọc giỏ đã lưu của bản công khai', () => {
    expect(startCart(saved, true).lines).toEqual([]);
  });

  describe('bản xem thử không ghi giỏ công khai (S210)', () => {
    const shelf = () => {
      const data = new Map<string, string>();
      const calls: string[] = [];
      return {
        calls,
        data,
        get: (k: string) => data.get(k) ?? null,
        set: (k: string, v: unknown) => {
          calls.push(k);
          data.set(k, JSON.stringify(v));
        },
      };
    };

    it('thêm món trong xem thử rồi lưu: không ghi gì, giỏ đã lưu của bản công khai còn nguyên', () => {
      const s = shelf();
      const pub = addToCart(emptyCart(ref), A, ref).cart;
      saveCart(s, 'saas.cart.m', pub, false);
      const saved = s.data.get('saas.cart.m');
      s.calls.length = 0;

      // Xem thử: đọc giỏ đã lưu nhưng bắt đầu trống, mọi thay đổi chỉ nằm trong bộ nhớ.
      let preview = startCart(s.get('saas.cart.m'), true, ref);
      expect(preview.lines).toEqual([]);
      preview = addToCart(preview, { id: 'b', name: 'Kem' }, ref).cart;
      preview = setQuantity(preview, 'a', 7, ref);
      saveCart(s, 'saas.cart.m', preview, true);

      expect(s.calls).toEqual([]);
      expect(s.data.get('saas.cart.m')).toBe(saved);
    });

    it('mở bản công khai sau xem thử: giỏ là giỏ đã lưu, không có món của xem thử', () => {
      const s = shelf();
      saveCart(s, 'saas.cart.m', addToCart(emptyCart(ref), A, ref).cart, false);
      saveCart(s, 'saas.cart.m', addToCart(emptyCart(ref), { id: 'b', name: 'Kem' }, ref).cart, true);
      const pub = startCart(s.get('saas.cart.m'), false, ref);
      expect(pub.lines).toEqual([{ productId: 'a', name: 'Serum', quantity: 1 }]);
    });
  });
});
