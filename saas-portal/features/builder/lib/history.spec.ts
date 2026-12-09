import { COALESCE_MS, MAX_HISTORY, canRedo, canUndo, commit, redo, replacePresent, startHistory, undo } from './history';

const eq = (a: number, b: number) => a === b;

describe('lịch sử hoàn tác', () => {
  it('sửa rồi hoàn tác, làm lại về đúng giá trị; sửa mới sau hoàn tác xóa phần làm lại', () => {
    let h = startHistory(0);
    h = commit(h, 1, 1000, eq);
    h = commit(h, 2, 5000, eq);
    expect([h.present, canUndo(h), canRedo(h)]).toEqual([2, true, false]);
    h = undo(h);
    expect(h.present).toBe(1);
    h = undo(h);
    expect([h.present, canUndo(h)]).toEqual([0, false]);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(1);
    h = commit(h, 9, 9000, eq);
    expect([h.present, canRedo(h)]).toEqual([9, false]);
    expect(redo(h)).toBe(h);
  });

  it('các lần sửa liên tiếp trong khoảng ngắn gộp thành một bước; cách xa thì tách', () => {
    let h = startHistory(0);
    h = commit(h, 1, 1000, eq); // bước đầu luôn tạo bước mới
    h = commit(h, 2, 1000 + COALESCE_MS - 1, eq);
    h = commit(h, 3, 1000 + 2 * COALESCE_MS - 2, eq);
    expect(h.past).toEqual([0]);
    h = commit(h, 4, 1000 + 10 * COALESCE_MS, eq);
    expect(h.past).toEqual([0, 3]);
    expect(undo(h).present).toBe(3);
    expect(undo(undo(h)).present).toBe(0);
  });

  it('sau khi hoàn tác, sửa ngay không bị gộp vào bước cũ', () => {
    let h = commit(commit(startHistory(0), 1, 1000, eq), 2, 5000, eq);
    h = undo(h);
    h = commit(h, 7, 5001, eq);
    expect([h.present, h.past]).toEqual([7, [0, 1]]);
  });

  it('giá trị không đổi thì không thêm bước; giới hạn số bước; replacePresent không thêm bước', () => {
    const h0 = startHistory(5);
    expect(commit(h0, 5, 1, eq)).toBe(h0);
    let h = h0;
    for (let i = 1; i <= MAX_HISTORY + 20; i++) h = commit(h, 5 + i, i * 10_000, eq);
    expect(h.past).toHaveLength(MAX_HISTORY);
    const r = replacePresent(h, -1);
    expect([r.present, r.past, r.future]).toEqual([-1, h.past, h.future]);
  });
});
