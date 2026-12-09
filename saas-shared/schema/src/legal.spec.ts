import { LEGAL_DRAFT_NOTICE, PRIVACY, TERMS } from './legal';

describe('văn bản pháp lý (T6)', () => {
  it.each([TERMS, PRIVACY])('$title: là bản nháp, có ngày cập nhật, mục không trùng tên và không rỗng', (doc) => {
    expect(doc.draft).toBe(true);
    expect(doc.updated).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    const headings = doc.sections.map((s) => s.heading);
    expect(new Set(headings).size).toBe(headings.length);
    for (const s of doc.sections) expect(s.body.length).toBeGreaterThan(0);
  });

  it('chính sách dữ liệu nêu đủ các quyền chính theo Nghị định 13/2023', () => {
    const text = PRIVACY.sections.flatMap((s) => s.body).join(' ');
    for (const word of ['được biết', 'xóa', 'rút lại đồng ý', 'khiếu nại', '14 ngày']) expect(text).toContain(word);
  });

  it('không có liên kết ra website ngoài (Zalo cấm điều hướng ra ngoài)', () => {
    const text = [TERMS, PRIVACY].flatMap((d) => [d.intro, ...d.sections.flatMap((s) => s.body)]).join(' ');
    expect(text).not.toMatch(/https?:\/\//);
    expect(LEGAL_DRAFT_NOTICE).toContain('Bản nháp');
  });
});
